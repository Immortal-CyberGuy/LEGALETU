const { Server } = require('socket.io');
const { session, requireMember } = require('./advoTalkStore');

const { createCallManager } = require('./advoTalkCalls');

let io;
let calls;
const room = (role, id) => role + ':' + id;
const typing = new Map();

function isOnline(id) {
  return Boolean(io?.sockets.adapter.rooms.get(room('advocate', id))?.size);
}

function notify(consultation, event, payload) {
  io?.to(room('user', consultation.user_id)).to(room('advocate', consultation.advocate_id)).emit(event, payload);
}

function status(id) {
  io?.emit('advocate-status-update', { advocateId: id, id, isOnline: isOnline(id), is_online: isOnline(id) });
}

function setTyping(actor, consultationId, active) {
  const c = requireMember(actor, consultationId);
  if (c.status !== 'active') return;
  const key = consultationId + ':' + actor.role + ':' + actor.id;
  clearTimeout(typing.get(key)?.timer);
  typing.delete(key);
  const payload = { consultationId, userId: actor.id, id: actor.id, name: actor.name, userName: actor.name, userType: actor.role };
  const peer = actor.role === 'advocate' ? room('user', c.user_id) : room('advocate', c.advocate_id);
  if (active) {
    const timer = setTimeout(() => {
      typing.delete(key);
      io?.to(peer).emit('user-stopped-typing', payload);
    }, 4500);
    timer.unref();
    typing.set(key, { consultationId, actorId: actor.id, name: actor.name, timer });
  }
  io?.to(peer).emit(active ? 'user-typing' : 'user-stopped-typing', payload);
}

function getTyping(id, actor) {
  return [...typing.values()].filter(t => t.consultationId === id && t.actorId !== actor.id)
    .map(t => ({ id: t.actorId, name: t.name }));
}

function attach(server) {
  const origin = process.env.ADVO_CLIENT_ORIGIN?.trim();
  const options = { serveClient: false, maxHttpBufferSize: 32 * 1024 };
  if (origin) {
    const allowed = new URL(origin);
    if (!['https:', 'http:'].includes(allowed.protocol) || allowed.origin !== origin || allowed.hostname.includes('*')) throw new Error('ADVO_CLIENT_ORIGIN must be one exact HTTP(S) origin');
    options.cors = { origin: allowed.origin, methods: ['GET', 'POST'] };
  }
  io = new Server(server, options);
  calls = createCallManager(io);
  io.use((socket, next) => {
    const actor = session(socket.handshake.auth?.token);
    if (!actor) {
      const err = new Error('Sign in to open your consultation connection.');
      err.data = { code: 'ADVO_SESSION_INVALID' };
      return next(err);
    }
    socket.data.actor = actor;
    next();
  });
  io.on('connection', socket => {
    const actor = socket.data.actor;
    calls.register(socket);
    socket.join(room(actor.role, actor.id));
    socket.join('session:' + actor.hash);
    if (actor.role === 'advocate') status(actor.id);
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(1, actor.expires - Date.now()));
    expiry.unref();
    // Room membership always comes from the authenticated session, even for legacy clients.
    socket.on('join-room', () => socket.join(room(actor.role, actor.id)));
    socket.on('join-consultation', (value, ack) => {
      try {
        const c = requireMember(actor, typeof value === 'string' ? value : value?.consultationId);
        calls.join(socket, c.id);
        if (typeof ack === 'function') ack({ success: true });
      } catch {
        if (typeof ack === 'function') ack({ success: false });
      }
    });
    socket.on('leave-consultation', value => calls.leave(socket, typeof value === 'string' ? value : value?.consultationId));
    for (const event of ['typing-start', 'typing-stop']) {
      socket.on(event, value => {
        try { setTyping(actor, value?.consultationId, event === 'typing-start'); } catch { /* No access to this room. */ }
      });
    }
    socket.on('disconnect', () => {
      clearTimeout(expiry);
      if (actor.role === 'advocate') status(actor.id);
    });
  });
}

function disconnectSession(hash) {
  io?.in('session:' + hash).disconnectSockets(true);
}

function endConsultation(id) {
  calls?.endConsultation(id);
}

module.exports = { attach, isOnline, notify, status, setTyping, getTyping, disconnectSession, endConsultation };
