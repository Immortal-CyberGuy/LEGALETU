const { redis, prefix } = require('./advoTalkRedis');

const accountRoom = (role, id) => role + ':' + id;
const consultationRoom = id => 'consultation:' + id;
const leaseMs = 65_000;
const key = name => prefix + ':presence:' + name;
const roomFor = (actor, id) => consultationRoom(id) + ':' + accountRoom(actor.role, actor.id);

function createPresence(io) {
  // Sorted-set leases bound stale presence when an entire instance disappears.
  async function refresh(socket) {
    if (!redis || !socket.connected) return;
    const actor = socket.data.actor;
    const rooms = [accountRoom(actor.role, actor.id)];
    if (socket.data.callConsultation) rooms.push(roomFor(actor, socket.data.callConsultation));
    const batch = redis.multi();
    const now = Date.now();
    for (const name of rooms) {
      const target = key(name);
      batch.zremrangebyscore(target, '-inf', now).zadd(target, now + leaseMs, socket.id).pexpire(target, leaseMs + 1000);
    }
    const replies = await batch.exec();
    const error = replies.find(([err]) => err);
    if (error) throw error[0];
  }

  async function remove(socket, consultationId) {
    if (!redis) return;
    const actor = socket.data.actor;
    const name = consultationId ? roomFor(actor, consultationId) : accountRoom(actor.role, actor.id);
    await redis.zrem(key(name), socket.id);
  }

  async function isOnline(id) {
    const name = accountRoom('advocate', id);
    if (!redis) return Boolean(io.sockets.adapter.rooms.get(name)?.size);
    return (await redis.zcount(key(name), '(' + Date.now(), '+inf')) > 0;
  }

  async function peers(c, role) {
    const id = role === 'advocate' ? c.advocate_id : c.user_id;
    if (redis) return redis.zrangebyscore(key(roomFor({ role, id }, c.id)), '(' + Date.now(), '+inf');
    const devices = io.sockets.adapter.rooms.get(accountRoom(role, id));
    const inRoom = io.sockets.adapter.rooms.get(consultationRoom(c.id));
    return [...(devices || [])].filter(socketId => inRoom?.has(socketId));
  }

  async function connectedDevices(call) {
    if (!redis) return [];
    const now = '(' + Date.now();
    const batch = redis.pipeline();
    for (const member of call.members) batch.zrangebyscore(key(consultationRoom(call.envelope.consultationId) + ':' + member), now, '+inf');
    const replies = await batch.exec();
    const error = replies.find(([err]) => err);
    if (error) throw error[0];
    return replies.flatMap(([, sockets]) => sockets);
  }

  return { refresh, remove, isOnline, peers, connectedDevices };
}

module.exports = { createPresence, accountRoom, consultationRoom };
