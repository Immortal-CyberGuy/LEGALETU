const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const directory = path.resolve('uploads', 'advotalk');
const filename = path.join(directory, 'consultations.json');
let data;

function state() {
  if (data) return data;
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  data = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : {
    advocates: [], sessions: [], consultations: [], messages: [], reviews: []
  };
  return data;
}

// The single application process commits a complete snapshot before publishing an event.
function update(operation) {
  const next = structuredClone(state());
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

function session(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = tokenHash(token);
  return state().sessions.find(record => record.hash === hash && record.expires > Date.now()) || null;
}

function requireMember(record, id, source = state()) {
  const consultation = source.consultations.find(item => item.id === id &&
    (record.role === 'advocate' ? item.advocate_id === record.id : item.user_id === record.id));
  if (!consultation) throw error(404, 'Consultation not found.');
  return consultation;
}

module.exports = { directory, state, update, error, issueSession, session, requireMember };
