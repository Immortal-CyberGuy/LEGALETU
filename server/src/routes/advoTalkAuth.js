const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { state, update, directory, error, issueSession, session } = require('../services/advoTalkStore');
const { disconnectSession, isOnline } = require('../services/advoTalkSocket');

const router = express.Router();
const scrypt = promisify(crypto.scrypt);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 6, fileSize: 5 * 1024 * 1024, fields: 22, fieldSize: 4096 }
}).fields([{ name: 'profilePhoto', maxCount: 1 }, { name: 'documents', maxCount: 5 }]);

function text(value, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function actor(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer /i, '');
  req.actor = session(token);
  if (!req.actor) return next(error(401, 'Your session has expired. Please reconnect.'));
  next();
}

function profile(a) {
  const reviews = state().reviews.filter(r => r.advocate_id === a.id);
  return {
    ...a.profile, id: a.id, bar_council_number: a.bar, is_online: isOnline(a.id), is_verified: false,
    profile_photo_url: a.photo ? '/api/advocate-chat/advocates/' + a.id + '/photo' : null,
    rating: reviews.length ? reviews.reduce((total, r) => total + r.rating, 0) / reviews.length : 0,
    total_consultations: state().consultations.filter(c => c.advocate_id === a.id && c.status === 'completed').length
  };
}

function list(value) {
  return [...new Set((Array.isArray(value) ? value : text(value, 500).split(',')).map(v => text(v, 100)).filter(Boolean))].slice(0, 25);
}

function checkDuplicate(draft, email, bar) {
  if (draft.advocates.some(a => a.email === email || a.bar === bar)) throw error(409, 'An advocate account already uses these details.');
}

router.post('/register', upload, async (req, res) => {
  const b = req.body || {};
  const email = text(b.email).toLowerCase(), name = text(b.fullName), bar = text(b.barCouncilNumber).toUpperCase();
  if (!name || !bar || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw error(400, 'Enter your full name, email and bar registration number.');
  const password = b.password;
  if (typeof password !== 'string' || password.length < 6 || password.length > 200 || (b.confirmPassword !== undefined && b.confirmPassword !== password)) {
    throw error(400, 'Use a matching password of 6–200 characters.');
  }
  const fee = Number(b.consultationFee), experience = Number(b.experience);
  if (!Number.isFinite(fee) || fee < 0 || !Number.isInteger(experience) || experience < 0) throw error(400, 'Check the consultation fee and years of practice.');
  checkDuplicate(state(), email, bar);
  const id = crypto.randomUUID(), salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)).toString('hex');
  const folder = path.join(directory, 'registrations', id);
  const documents = req.files?.documents || [], photo = req.files?.profilePhoto?.[0];
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  try {
    if (photo) {
      try {
        await sharp(photo.buffer, { limitInputPixels: 24000000 }).rotate().resize(400, 400, { fit: 'inside', withoutEnlargement: true }).jpeg().toFile(path.join(folder, 'photo.jpg'));
      } catch { throw error(400, 'Choose a readable profile photo.'); }
    }
    for (let i = 0; i < documents.length; i++) {
      const file = documents[i];
      if (!['application/pdf', 'image/jpeg', 'image/png', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.mimetype)) throw error(400, 'Registration documents may be PDF, JPG, PNG, DOC or DOCX.');
      await fs.writeFile(path.join(folder, 'evidence-' + i), file.buffer, { mode: 0o600, flag: 'wx' });
    }
    const a = { id, email, salt, hash, bar, phone: text(b.phone, 45), photo: !!photo, documents: documents.length, profile: {
      full_name: name, experience, consultation_fee: fee, specializations: list(b.specializations), languages: list(b.languages),
      city: text(b.city), state: text(b.state), bio: text(b.bio, 3000), education: text(b.education, 500), courts_practicing: text(b.courtsPracticing, 500)
    } };
    update(draft => { checkDuplicate(draft, email, bar); draft.advocates.push(a); });
    res.status(201).json({ success: true, advocate: profile(a) });
  } catch (err) {
    await fs.rm(folder, { recursive: true, force: true });
    throw err;
  }
});

router.post('/login', async (req, res) => {
  const a = state().advocates.find(person => person.email === text(req.body?.email).toLowerCase());
  const password = req.body?.password;
  if (typeof password !== 'string' || password.length > 200) throw error(401, 'Check your email and password.');
  const candidate = await scrypt(password, a?.salt || 'unused-account', 64);
  if (!a || !crypto.timingSafeEqual(candidate, Buffer.from(a.hash, 'hex'))) throw error(401, 'Check your email and password.');
  const token = update(d => issueSession(d, 'advocate', a.id, a.profile.full_name));
  res.json({ success: true, token, advocate: profile(a) });
});

router.get('/me', actor, (req, res) => {
  const a = state().advocates.find(a => req.actor.role === 'advocate' && a.id === req.actor.id);
  if (!a) throw error(403, 'Sign in to the advocate portal.');
  res.json({ success: true, advocate: profile(a) });
});

router.post('/logout', actor, (req, res) => {
  update(d => { d.sessions = d.sessions.filter(s => s.hash !== req.actor.hash); });
  disconnectSession(req.actor.hash);
  res.json({ success: true });
});

async function createVisitor(req, res) {
  let id = crypto.randomUUID(), name = text(req.body?.name, 80) || 'Guest client';
  if (req.body?.firebaseIdToken) {
    const key = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API;
    if (!key) throw error(503, 'The server needs the public Firebase web configuration for signed-in consultations.');
    const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
    url.searchParams.set('key', key);
    let response;
    try {
      response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: req.body.firebaseIdToken }), signal: AbortSignal.timeout(10000) });
    } catch { throw error(503, 'Firebase could not confirm your sign-in. Try again shortly.'); }
    if (!response.ok) throw error(response.status >= 500 ? 503 : 401, 'Firebase could not confirm your sign-in.');
    const [user] = (await response.json()).users || [];
    if (!user?.localId || user.disabled) throw error(401, 'Sign in again to open your consultations.');
    id = 'firebase:' + user.localId;
    name = text(user.displayName, 80) || 'LegalSetu client';
  }
  const token = update(d => issueSession(d, 'user', id, name));
  res.status(201).json({ success: true, token, visitor: { id, name } });
}

module.exports = { router, actor, profile, text, createVisitor };
