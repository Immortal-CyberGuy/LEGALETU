const { createHmac, randomUUID } = require('node:crypto');
const { requireMember } = require('./advoTalkStore');

const ringTime = 30_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function iceServers() {
  const urls = (value, scheme) => (value || '').split(',').map(url => url.trim())
    .filter(url => scheme.test(url) && !/[\s@]/.test(url));
  const servers = [];
  const stun = urls(process.env.ADVO_STUN_URLS, /^stuns?:[^/]/i);
  if (stun.length) servers.push({ urls: stun });
  const turn = urls(process.env.ADVO_TURN_URLS, /^turns?:[^/]/i);
  if (turn.length && process.env.ADVO_TURN_SECRET) {
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    const username = expiry + ':' + randomUUID();
    const credential = createHmac('sha1', process.env.ADVO_TURN_SECRET).update(username).digest('base64');
    servers.push({ urls: turn, username, credential });
  }
  return servers;
}

function signalFor(input, caller) {
  if (input.description && input.candidate == null) {
    const { type, sdp } = input.description;
    if (type === (caller ? 'offer' : 'answer') && typeof sdp === 'string' && sdp.length <= 24_576 &&
        /^m=audio /m.test(sdp) && !/^m=(?!audio )/m.test(sdp)) return { description: { type, sdp } };
  } else if (input.candidate && input.description == null) {
    const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = input.candidate;
    const short = value => value == null || (typeof value === 'string' && value.length <= 256);
    if (typeof candidate === 'string' && candidate.length <= 4096 && short(sdpMid) && short(usernameFragment) &&
        (sdpMLineIndex == null || (Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex <= 65535))) {
      return { candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } };
    }
  }
  throw new Error('Invalid audio connection details.');
}

function createCallManager(io) {
  const byConsultation = new Map();
  const busy = new Set();
  const consultationRoom = id => 'consultation:' + id;

  function finish(call, reason) {
    clearTimeout(call.timer);
    byConsultation.delete(call.consultationId);
    for (const key of call.members) busy.delete(key);
    const recipients = [call.caller, ...call.ringing];
    if (call.receiver) recipients.push(call.receiver);
    for (const id of recipients) io.to(id).emit('call-end', { ...call.envelope, reason });
  }

  function leave(socket, id, reason = 'left') {
    if (!id || socket.data.callConsultation !== id) return;
    delete socket.data.callConsultation;
    socket.leave(consultationRoom(id));
    const call = byConsultation.get(id);
    if (!call) return;
    if (socket.id === call.caller || socket.id === call.receiver) {
      finish(call, reason);
    } else if (call.ringing.delete(socket.id) && call.ringing.size === 0) {
      finish(call, reason);
    }
  }

  function join(socket, id) {
    if (socket.data.callConsultation !== id) leave(socket, socket.data.callConsultation);
    socket.data.callConsultation = id;
    socket.join(consultationRoom(id));
  }

  function register(socket) {
    const actor = socket.data.actor;
    const recentInvites = new Set();
    function handle(event, action) {
      socket.on(event, (input, reply) => {
        const ack = typeof reply === 'function' ? reply : () => {};
        try {
          if (!input || typeof input.callId !== 'string' || !uuid.test(input.callId) ||
              typeof input.consultationId !== 'string' || socket.data.callConsultation !== input.consultationId) {
            throw new Error('Open the active consultation to use voice calls.');
          }
          const c = requireMember(actor, input.consultationId);
          if (c.status !== 'active') throw new Error('This consultation has ended.');
          const current = byConsultation.get(c.id);
          if (event !== 'call-invite' && (!current || current.envelope.callId !== input.callId)) {
            throw new Error('This call has already ended.');
          }
          action(input, c, current, ack);
        } catch (err) {
          ack({ ok: false, error: err.message });
        }
      });
    }

    handle('call-invite', (input, c, current, ack) => {
      if (recentInvites.has(input.callId)) throw new Error('This invitation has already been used.');
      const members = ['user:' + c.user_id, 'advocate:' + c.advocate_id];
      if (current || members.some(key => busy.has(key))) throw new Error('A participant is already in a call.');
      const peerRoom = members[actor.role === 'advocate' ? 0 : 1];
      const room = io.sockets.adapter.rooms.get(consultationRoom(c.id));
      const peer = io.sockets.adapter.rooms.get(peerRoom);
      const ringing = new Set([...(peer || [])].filter(id => room?.has(id)));
      if (!ringing.size) throw new Error('Ask the other participant to open this consultation, then try again.');
      const envelope = { consultationId: c.id, callId: input.callId };
      const call = { consultationId: c.id, envelope, members, caller: socket.id, receiver: null, ringing };
      call.timer = setTimeout(() => finish(call, 'timeout'), ringTime);
      call.timer.unref();
      byConsultation.set(c.id, call);
      recentInvites.add(input.callId);
      if (recentInvites.size > 32) recentInvites.delete(recentInvites.values().next().value);
      for (const key of members) busy.add(key);
      ack({ ok: true, iceServers: iceServers() });
      for (const id of ringing) io.to(id).emit('call-invite', envelope);
    });

    handle('call-accept', (_input, _c, call, ack) => {
      if (call.receiver || !call.ringing.has(socket.id)) throw new Error('This call is no longer ringing on this device.');
      clearTimeout(call.timer);
      call.receiver = socket.id;
      for (const id of call.ringing) {
        if (id !== socket.id) io.to(id).emit('call-end', { ...call.envelope, reason: 'answered-elsewhere' });
      }
      call.ringing.clear();
      ack({ ok: true, iceServers: iceServers() });
      io.to(call.caller).emit('call-accept', call.envelope);
    });

    handle('call-decline', (_input, _c, call, ack) => {
      if (!call.ringing.has(socket.id)) throw new Error('This call is no longer ringing on this device.');
      finish(call, 'declined');
      ack({ ok: true });
    });

    handle('call-end', (_input, _c, call, ack) => {
      if (socket.id !== call.caller && socket.id !== call.receiver) throw new Error('This device is not in the call.');
      finish(call, call.receiver ? 'ended' : 'cancelled');
      ack({ ok: true });
    });

    handle('call-signal', (input, _c, call, ack) => {
      const caller = socket.id === call.caller;
      if (!call.receiver || (!caller && socket.id !== call.receiver)) throw new Error('This device is not in the call.');
      const signal = signalFor(input, caller);
      io.to(caller ? call.receiver : call.caller).emit('call-signal', { ...call.envelope, ...signal });
      ack({ ok: true });
    });

    socket.on('disconnect', () => leave(socket, socket.data.callConsultation, 'disconnected'));
  }

  function endConsultation(id) {
    const call = byConsultation.get(id);
    if (call) finish(call, 'consultation-ended');
  }

  return { register, join, leave, endConsultation };
}

module.exports = { createCallManager };
