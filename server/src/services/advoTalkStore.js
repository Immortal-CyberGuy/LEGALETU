const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { redis, prefix } = require('./advoTalkRedis');

const directory = path.resolve('uploads', 'advotalk');
const filename = path.join(directory, 'consultations.json');
const redisKey = prefix + ':state:v1';
let data;

function emptyState() {
  return { advocates: [], sessions: [], consultations: [], messages: [], reviews: [] };
}

function localState() {
  if (!data) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    data = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : emptyState();
  }
  return data;
}

async function state() {
  if (!redis) return localState();
  const value = await redis.hget(redisKey, 'state');
  return value === null ? emptyState() : JSON.parse(value);
}

function updateLocal(operation) {
  const next = structuredClone(localState());
  const result = operation(next);
  const tmp = path.join(directory, crypto.randomUUID() + '.tmp');
  try {
    fs.writeFileSync(tmp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
    fs.renameSync(tmp, filename);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
  data = next;
  return result;
}

const commit = `
  local current = redis.call('HGET', KEYS[1], 'revision') or '0'
  if current ~= ARGV[1] then return 0 end
  redis.call('HSET', KEYS[1], 'state', ARGV[2])
  redis.call('HINCRBY', KEYS[1], 'revision', 1)
  return 1
`;

// A callback can run more than once. Send notifications or write evidence files after it commits.
async function update(operation) {
  if (!redis) return updateLocal(operation);
  for (let attempt = 0; attempt < 10; attempt++) {
    const [revision, raw] = await redis.hmget(redisKey, 'revision', 'state');
    const next = raw === null ? emptyState() : JSON.parse(raw);
    const result = operation(next);
    const saved = await redis.eval(commit, 1, redisKey, revision || '0', JSON.stringify(next));
    if (saved === 1) return result;
    await delay(crypto.randomInt(3, Math.min(180, 8 * 2 ** attempt)));
  }
  throw error(503, 'The consultation service is busy. Try again shortly.');
}

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function issueSession(draft, role, id, name) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  draft.sessions = draft.sessions.filter(record => record.expires > now);
  draft.sessions.push({ hash: tokenHash(token), role, id, name, expires: now + 7 * 86400000 });
  return token;
}

async function session(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = tokenHash(token);
  return (await state()).sessions.find(record => record.hash === hash && record.expires > Date.now()) || null;
}

function requireMember(record, id, source) {
  if (!source) return state().then(snapshot => requireMember(record, id, snapshot));
  const consultation = source.consultations.find(item => item.id === id &&
    (record.role === 'advocate' ? item.advocate_id === record.id : item.user_id === record.id));
  if (!consultation) throw error(404, 'Consultation not found.');
  return consultation;
}

module.exports = { directory, state, update, error, issueSession, session, requireMember };
