const { Server } = require('socket.io');
const { session, requireMember } = require('./advoTalkStore');
const { redis, prefix } = require('./advoTalkRedis');
const { createCallManager } = require('./advoTalkCalls');
const { createPresence, accountRoom } = require('./advoTalkPresence');

let io;
let calls;
let presence;
const typing = new Map();
const typingKey = (id, role) => prefix + ':typing:' + id + ':' + role;
const otherRole = role => role === 'advocate' ? 'user' : 'advocate';
const logFailure = () => console.error('AdvoTalk realtime service unavailable.');

// A cold HTTP-only instance can publish to sockets on other instances; drain the
// Redis command queue before allowing the request to return to the platform.
async function flushBroadcast() {
  if (redis) await redis.ping();
}

async function isOnline(id) {
  return presence ? presence.isOnline(id) : false;
}

async function notify(consultation, event, payload) {
  io?.to(accountRoom('user', consultation.user_id)).to(accountRoom('advocate', consultation.advocate_id)).emit(event, payload);
  await flushBroadcast();
}

async function status(id) {
  const online = await isOnline(id);
  io?.emit('advocate-status-update', { advocateId: id, id, isOnline: online, is_online: online });
  await flushBroadcast();
}

async function setTyping(actor, consultationId, active) {
  const c = await requireMember(actor, consultationId);
  if (c.status !== 'active') return;
  const key = typingKey(consultationId, actor.role);
  const payload = { consultationId, userId: actor.id, id: actor.id, name: actor.name, userName: actor.name, userType: actor.role };
  const peer = actor.role === 'advocate' ? accountRoom('user', c.user_id) : accountRoom('advocate', c.advocate_id);
  const record = { id: actor.id, name: actor.name };
  if (redis) {
    // Clients also expire the visible typing indicator if its owner disappears.
    if (active) await redis.set(key, JSON.stringify(record), 'PX', 4500);
    else await redis.del(key);
  } else {
    clearTimeout(typing.get(key)?.timer);
    typing.delete(key);
    if (active) {
      const timer = setTimeout(() => {
        typing.delete(key);
        io?.to(peer).emit('user-stopped-typing', payload);
      }, 4500);
      timer.unref();
      typing.set(key, { record, timer });
    }
  }
  io?.to(peer).emit(active ? 'user-typing' : 'user-stopped-typing', payload);
  await flushBroadcast();
}

async function getTyping(id, actor) {
  const key = typingKey(id, otherRole(actor.role));
  const record = redis ? JSON.parse(await redis.get(key)) : typing.get(key)?.record;
  return record ? [record] : [];
}

function attach(server) {
  const origin = process.env.ADVO_CLIENT_ORIGIN?.trim();
  const options = { serveClient: false, maxHttpBufferSize: 32 * 1024 };
  if (origin) {
    const allowed = new URL(origin);
    if (!['https:', 'http:'].includes(allowed.protocol) || allowed.origin !== origin || allowed.hostname.includes('*')) throw new Error('ADVO_CLIENT_ORIGIN must be one exact HTTP(S) origin');
    options.cors = { origin: allowed.origin, methods: ['GET', 'POST'] };
  }
  if (redis) {
    const { createAdapter } = require('@socket.io/redis-adapter');
    const sub = redis.duplicate();
    sub.on('error', logFailure);
    options.adapter = createAdapter(redis, sub, { key: prefix + ':socket.io' });
    server.once('close', () => { sub.disconnect(); });
  }
  io = new Server(server, options);
  presence = createPresence(io);
  calls = createCallManager(io, presence);
  io.use(async (socket, next) => {
    try {
      const actor = await session(socket.handshake.auth?.token);
      if (!actor) {
        const err = new Error('Sign in to open your consultation connection.');
        err.data = { code: 'ADVO_SESSION_INVALID' };
        return next(err);
      }
      socket.data.actor = actor;
      next();
    } catch { next(new Error('The consultation service is temporarily unavailable.')); }
  });
  io.on('connection', socket => {
    const actor = socket.data.actor;
    socket.join(accountRoom(actor.role, actor.id));
    socket.join('session:' + actor.hash);
    calls.register(socket);
    let queue = Promise.resolve();
    const inOrder = action => { queue = queue.then(action).catch(logFailure); };
    inOrder(async () => {
      // Catch a logout that committed between handshake authentication and joining the revocation room.
      if (!await session(socket.handshake.auth?.token)) { socket.disconnect(true); return; }
      await presence.refresh(socket);
      if (actor.role === 'advocate') await status(actor.id);
    });
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(1, actor.expires - Date.now()));
    expiry.unref();
    const heartbeat = redis ? setInterval(() => inOrder(async () => {
      if (!socket.connected) return;
      await presence.refresh(socket);
      await calls.maintain(socket);
    }), 20_000).unref() : undefined;

    socket.on('join-room', () => socket.join(accountRoom(actor.role, actor.id)));
    socket.on('join-consultation', (value, ack) => inOrder(async () => {
      try {
        const c = await requireMember(actor, typeof value === 'string' ? value : value?.consultationId);
        await calls.join(socket, c.id);
        if (typeof ack === 'function') ack({ success: true });
      } catch {
        if (typeof ack === 'function') ack({ success: false });
      }
    }));
    socket.on('leave-consultation', value => inOrder(() => calls.leave(socket, typeof value === 'string' ? value : value?.consultationId)));
    for (const event of ['typing-start', 'typing-stop']) {
      socket.on(event, value => inOrder(() => setTyping(actor, value?.consultationId, event === 'typing-start')));
    }
    socket.on('disconnect', () => {
      clearTimeout(expiry);
      clearInterval(heartbeat);
      inOrder(async () => {
        await calls.leave(socket, socket.data.callConsultation, 'disconnected');
        await presence.remove(socket);
        if (actor.role === 'advocate') await status(actor.id);
      });
    });
  });
}

async function disconnectSession(hash) {
  io?.in('session:' + hash).disconnectSockets(true);
  await flushBroadcast();
}

async function endConsultation(id) {
  await calls?.endConsultation(id);
  await flushBroadcast();
}

module.exports = { attach, isOnline, notify, status, setTyping, getTyping, disconnectSession, endConsultation };
