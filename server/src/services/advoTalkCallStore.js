const { redis, prefix } = require('./advoTalkRedis');

// Compare the complete previous record so concurrent accepts, hangups, redials
// and lease renewals can never overwrite a newer decision on another instance.
const compareAndSet = `
local current = redis.call('GET', KEYS[1]) or ''
if current ~= ARGV[1] then return 0 end
if ARGV[1] == '' and (redis.call('EXISTS', KEYS[2]) == 1 or redis.call('EXISTS', KEYS[3]) == 1) then return -1 end
if ARGV[2] == '' then
  redis.call('DEL', KEYS[1])
  for i = 2, 3 do
    if redis.call('GET', KEYS[i]) == ARGV[3] then redis.call('DEL', KEYS[i]) end
  end
else
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[4])
  for i = 2, 3 do redis.call('SET', KEYS[i], ARGV[3], 'PX', ARGV[4]) end
end
return 1`;

function createCallStore() {
  const calls = new Map();
  const busy = new Set();
  const key = id => prefix + ':{calls}:' + id;

  async function read(id) {
    const raw = redis ? await redis.get(key('consultation:' + id)) : calls.get(id);
    return raw ? JSON.parse(raw) : null;
  }

  async function replace(previous, next) {
    const call = previous || next;
    const { consultationId, callId } = call.envelope;
    const before = previous ? JSON.stringify(previous) : '';
    const after = next ? JSON.stringify(next) : '';
    if (redis) {
      const ttl = next?.receiver ? 100_000 : Math.max(1000, call.ringUntil + 65_000 - Date.now());
      const applied = await redis.eval(compareAndSet, 3, key('consultation:' + consultationId),
        ...call.members.map(member => key('busy:' + member)), before, after, callId, ttl);
      if (applied === -1) throw new Error('A participant is already in a call.');
      return applied === 1;
    }
    if ((calls.get(consultationId) || '') !== before) return false;
    if (!previous && call.members.some(member => busy.has(member))) throw new Error('A participant is already in a call.');
    if (next) {
      calls.set(consultationId, after);
      for (const member of call.members) busy.add(member);
    } else {
      calls.delete(consultationId);
      for (const member of call.members) busy.delete(member);
    }
    return true;
  }

  return { read, replace };
}

module.exports = { createCallStore };
