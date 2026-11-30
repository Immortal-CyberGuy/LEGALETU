const { createHmac, randomUUID } = require('node:crypto');
const { requireMember } = require('./advoTalkStore');

const { createCallStore } = require('./advoTalkCallStore');
const { consultationRoom } = require('./advoTalkPresence');
const { redis } = require('./advoTalkRedis');

class CallError extends Error {}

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
  throw new CallError('Invalid audio connection details.');
}

function createCallManager(io, presence) {
  const store = createCallStore();
  const ringTimers = new Map();

  function endDevices(call, reason) {
    const id = call.envelope.callId;
    clearTimeout(ringTimers.get(id));
    ringTimers.delete(id);
    const devices = [call.caller, ...call.ringing];
    if (call.receiver) devices.push(call.receiver);
    io.to(devices).emit('call-end', { ...call.envelope, reason });
  }

  // Re-run the pure decision when another server wins a simultaneous transition.
  async function change(id, decide) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const call = await store.read(id);
      if (!call) return false;
      const decision = decide(call);
      if (!decision) return false;
      if (!await store.replace(call, decision.next || null)) continue;
      if (!decision.next) endDevices(call, decision.reason);
      return call;
    }
    throw new CallError('The call just changed. Please try again.');
  }

  async function leave(socket, id, reason = 'left') {
    if (!id || socket.data.callConsultation !== id) return;
    delete socket.data.callConsultation;
    await socket.leave(consultationRoom(id));
    await presence.remove(socket, id);
    await change(id, call => {
      if (socket.id === call.caller || socket.id === call.receiver) return { reason };
      if (!call.ringing.includes(socket.id)) return;
      const ringing = call.ringing.filter(device => device !== socket.id);
      return ringing.length ? { next: { ...call, ringing } } : { reason };
    });
  }

  async function join(socket, id) {
    if (socket.data.callConsultation !== id) await leave(socket, socket.data.callConsultation);
    if (!socket.connected) return;
    socket.data.callConsultation = id;
    await socket.join(consultationRoom(id));
    await presence.refresh(socket);
  }

  // The shared lease also releases busy users after an instance vanishes without
  // sending disconnect. At rest, only an active caller/callee renews a live call.
  async function maintain(socket) {
    const id = socket.data.callConsultation;
    if (!redis || !id) return;
    const call = await store.read(id);
    if (!call || ![call.caller, call.receiver, ...call.ringing].includes(socket.id)) return;
    if (!call.receiver && call.ringUntil <= Date.now()) {
      await change(id, current => current.envelope.callId === call.envelope.callId && !current.receiver && { reason: 'timeout' });
      return;
    }
    const devices = await presence.connectedDevices(call);
    if (!devices.includes(call.caller) || (call.receiver && !devices.includes(call.receiver))) {
      if (await store.replace(call, null)) endDevices(call, 'disconnected');
    } else if (call.receiver) {
      await store.replace(call, call);
    }
  }

  function register(socket) {
    const actor = socket.data.actor;
    const recent = new Set();

    function handle(event, action) {
      socket.on(event, async (input, reply) => {
        const ack = typeof reply === 'function' ? reply : () => {};
        try {
          if (!input || typeof input.callId !== 'string' || !uuid.test(input.callId) ||
              typeof input.consultationId !== 'string' || socket.data.callConsultation !== input.consultationId) {
            throw new CallError('Open the active consultation to use voice calls.');
          }
          const c = await requireMember(actor, input.consultationId);
          if (c.status !== 'active') throw new CallError('This consultation has ended.');
          if (!socket.connected || socket.data.callConsultation !== c.id) throw new CallError('Reopen this consultation.');
          await action(input, c, ack);
        } catch (err) {
          ack({ ok: false, error: err instanceof CallError || err.status || err.message === 'A participant is already in a call.'
            ? err.message : 'Unable to reach the consultation service.' });
        }
      });
    }

    function matching(input, call) {
      if (!call || call.envelope.callId !== input.callId) throw new CallError('This call has already ended.');
    }

    handle('call-invite', async (input, c, ack) => {
      if (recent.has(input.callId)) throw new CallError('This invitation has already been used.');
      const ringing = await presence.peers(c, actor.role === 'advocate' ? 'user' : 'advocate');
      if (!ringing.length) throw new CallError('Ask the other participant to open this consultation, then try again.');
      const envelope = { consultationId: c.id, callId: input.callId };
      const call = { envelope, members: ['user:' + c.user_id, 'advocate:' + c.advocate_id],
        caller: socket.id, receiver: null, ringing, ringUntil: Date.now() + ringTime };
      if (!await store.replace(null, call)) throw new CallError('A participant is already in a call.');
      recent.add(input.callId);
      if (recent.size > 32) recent.delete(recent.values().next().value);
      // A disconnect or consultation closure can race peer discovery and reservation.
      try {
        if (!socket.connected || socket.data.callConsultation !== c.id || (await requireMember(actor, c.id)).status !== 'active') {
          throw new CallError('This consultation is no longer open.');
        }
      } catch (error) {
        await store.replace(call, null);
        throw error;
      }
      const timer = setTimeout(() => {
        ringTimers.delete(input.callId);
        void change(c.id, current => current.envelope.callId === input.callId && !current.receiver && { reason: 'timeout' })
          .catch(() => {});
      }, ringTime);
      timer.unref();
      ringTimers.set(input.callId, timer);
      ack({ ok: true, iceServers: iceServers() });
      io.to(ringing).emit('call-invite', envelope);
    });

    handle('call-accept', async (input, c, ack) => {
      const previous = await change(c.id, call => {
        matching(input, call);
        if (call.receiver || !call.ringing.includes(socket.id) || Date.now() >= call.ringUntil) {
          throw new CallError('This call is no longer ringing on this device.');
        }
        return { next: { ...call, receiver: socket.id, ringing: [] } };
      });
      matching(input, previous);
      const otherDevices = previous.ringing.filter(id => id !== socket.id);
      if (otherDevices.length) io.to(otherDevices).emit('call-end', { ...previous.envelope, reason: 'answered-elsewhere' });
      ack({ ok: true, iceServers: iceServers() });
      io.to(previous.caller).emit('call-accept', previous.envelope);
    });

    handle('call-decline', async (input, c, ack) => {
      const previous = await change(c.id, call => {
        matching(input, call);
        if (!call.ringing.includes(socket.id)) throw new CallError('This call is no longer ringing on this device.');
        return { reason: 'declined' };
      });
      matching(input, previous);
      ack({ ok: true });
    });

    handle('call-end', async (input, c, ack) => {
      const previous = await change(c.id, call => {
        matching(input, call);
        if (socket.id !== call.caller && socket.id !== call.receiver) throw new CallError('This device is not in the call.');
        return { reason: call.receiver ? 'ended' : 'cancelled' };
      });
      matching(input, previous);
      ack({ ok: true });
    });

    handle('call-signal', async (input, c, ack) => {
      const call = await store.read(c.id);
      matching(input, call);
      const caller = socket.id === call.caller;
      if (!call.receiver || (!caller && socket.id !== call.receiver)) throw new CallError('This device is not in the call.');
      const signal = signalFor(input, caller);
      io.to(caller ? call.receiver : call.caller).emit('call-signal', { ...call.envelope, ...signal });
      ack({ ok: true });
    });
  }

  function endConsultation(id) { return change(id, () => ({ reason: 'consultation-ended' })); }

  return { register, join, leave, maintain, endConsultation };
}

module.exports = { createCallManager };
