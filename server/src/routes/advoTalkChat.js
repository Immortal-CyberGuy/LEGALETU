const express = require('express');
const { randomUUID } = require('node:crypto');
const multer = require('multer');
const { actor, profile, text, createVisitor } = require('./advoTalkAuth');
const { state, update, requireMember, error } = require('../services/advoTalkStore');
const { sendPrivate } = require('../services/privateFiles');
const live = require('../services/advoTalkSocket');

const router = express.Router();
const timestamp = () => new Date().toISOString();
router.post('/visitors', createVisitor);

function getAdvocate(id, source) {
  const a = source.advocates.find(item => item.id === id);
  if (!a) throw error(404, 'Advocate not found.');
  return a;
}

router.get('/advocates/:id/photo', async (req, res) => {
  const a = getAdvocate(req.params.id, await state());
  if (!a.photo) throw error(404, 'No profile photo.');
  await sendPrivate(res, 'advotalk/registrations/' + a.id + '/photo.jpg', 'image/jpeg');
});

router.use(actor);

router.get('/advocates', async (req, res) => {
  const q = req.query;
  const matches = (value, terms) => !value || terms.some(v => v.toLowerCase() === String(value).toLowerCase());
  const source = await state();
  const directory = await Promise.all(source.advocates.map(a => profile(a, source)));
  const advocates = directory.filter(a =>
    matches(q.specialization, a.specializations) && matches(q.language, a.languages) &&
    (!q.minRating || a.rating >= Number(q.minRating)) && (!q.maxFee || a.consultation_fee <= Number(q.maxFee)) &&
    (q.isOnline !== 'true' || a.is_online));
  advocates.sort((a,b) => Number(b.is_online) - Number(a.is_online) || b.rating - a.rating || a.full_name.localeCompare(b.full_name));
  res.json({ success: true, advocates });
});
router.get('/advocates/:id', async (req, res) => {
  const source = await state();
  res.json({ success: true, advocate: await profile(getAdvocate(req.params.id, source), source) });
});
router.get('/advocates/:id/reviews', async (req, res) => {
  const source = await state();
  const a = getAdvocate(req.params.id, source);
  const reviews = source.reviews.filter(r => r.advocate_id === a.id)
    .map(({ rating, review_text, review_date }) => ({ rating, review_text, review_date, user_name: 'Consultation client' }));
  res.json({ success: true, reviews });
});

function consultationsFor(who, source) {
  const key = who.role === 'advocate' ? 'advocate_id' : 'user_id';
  return source.consultations.filter(c => c[key] === who.id).slice().reverse();
}

function describe(c, a) {
  return { ...c, advocate_name: a.full_name, profile_photo_url: a.profile_photo_url,
    advocate_photo_url: a.profile_photo_url, advocate_is_online: a.is_online, advocate_rating: a.rating };
}

async function describeAll(consultations, source) {
  const ids = [...new Set(consultations.map(c => c.advocate_id))];
  const profiles = new Map(await Promise.all(ids.map(async id => [id, await profile(getAdvocate(id, source), source)])));
  return consultations.map(c => describe(c, profiles.get(c.advocate_id)));
}

router.get('/consultations', async (req, res) => {
  const source = await state();
  res.json({ success: true, consultations: await describeAll(consultationsFor(req.actor, source), source) });
});

router.post('/consultations/start', async (req, res) => {
  const who = req.actor;
  if (who.role !== 'user') throw error(403, 'Start a consultation from the client view.');
  const { c, created } = await update(draft => {
    const a = getAdvocate(req.body?.advocateId, draft);
    const existing = draft.consultations.find(c => c.user_id === who.id && c.advocate_id === a.id && c.status === 'active');
    if (existing) {
      existing.hidden = false;
      return { c: existing, created: false };
    }
    const c = { id: randomUUID(), advocate_id: a.id, user_id: who.id, user_name: who.name, consultation_type: 'chat',
      fee_amount: a.profile.consultation_fee, started_at: timestamp(), ended_at: null, status: 'active', hidden: false, last_message: '', last_message_time: null };
    draft.consultations.push(c);
    return { c, created: true };
  });
  const source = await state();
  const view = describe(c, await profile(getAdvocate(c.advocate_id, source), source));
  if (created) await live.notify(c, 'new-consultation', { ...view, consultationId: c.id, userName: who.name, consultation: view });
  res.json({ success: true, consultationId: c.id, consultation: view });
});

router.get('/consultations/:id/messages', async (req, res) => {
  const source = await state();
  const id = req.params.id;
  const unread = m => m.consultation_id === id && m.sender_type !== req.actor.role && !m.is_read;
  function read(draft, mark) {
    const c = requireMember(req.actor, id, draft);
    const messages = draft.messages.filter(m => m.consultation_id === id);
    if (mark) for (const m of messages) if (unread(m)) m.is_read = true;
    return { status: c.status, messages };
  }
  const result = source.messages.some(unread) ? await update(d => read(d, true)) : read(source, false);
  res.json({ success: true, ...result, typing: await live.getTyping(id, req.actor) });
});

router.post('/messages', async (req, res) => {
  const { consultationId, message, clientMessageId, language } = req.body || {};
  if (typeof message !== 'string' || !message.trim() || message.length > 5000) throw error(400, 'Enter a message of 1–5,000 characters.');
  if (language != null && (typeof language !== 'string' || language.length > 12 ||
      !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/i.test(language))) {
    throw error(400, 'Choose a supported message language.');
  }
  const key = text(clientMessageId, 80);
  const { c, m, created } = await update(draft => {
    const c = requireMember(req.actor, consultationId, draft);
    const prior = key && draft.messages.find(m => m.consultation_id === c.id && m.sender_id === req.actor.id && m.client_message_id === key);
    if (prior) return { c, m: prior, created: false };
    if (c.status !== 'active') throw error(409, 'This consultation has ended.');
    const m = { id: randomUUID(), consultation_id: c.id, sender_id: req.actor.id, sender_type: req.actor.role,
      message: message.trim(), message_type: 'text', ...(language && { language }),
      created_at: timestamp(), is_read: false, client_message_id: key };
    draft.messages.push(m);
    c.last_message = m.message; c.last_message_time = m.created_at; c.hidden = false;
    return { c, m, created: true };
  });
  if (created) {
    await live.setTyping(req.actor, c.id, false);
    await live.notify(c, 'new-message', { ...m, consultationId: c.id, senderId: m.sender_id, senderType: m.sender_type, messageType: 'text', timestamp: m.created_at });
  }
  res.json({ success: true, message: m });
});

router.post('/consultations/:id/typing', async (req, res) => {
  await live.setTyping(req.actor, req.params.id, req.body?.typing === true);
  res.json({ success: true });
});
router.post('/consultations/:id/end', async (req, res) => {
  const { c, ended } = await update(draft => {
    const c = requireMember(req.actor, req.params.id, draft);
    if (c.status !== 'active') return { c, ended: false };
    c.status = 'completed'; c.ended_at = timestamp();
    return { c, ended: true };
  });
  if (ended) {
    await live.endConsultation(c.id);
    await live.notify(c, 'consultation-ended', { consultationId: c.id, status: 'completed' });
  }
  res.json({ success: true, status: 'completed' });
});
router.post('/consultations/:id/review', async (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw error(400, 'Choose a rating from 1 to 5.');
  await update(draft => {
    const c = requireMember(req.actor, req.params.id, draft);
    if (req.actor.role !== 'user' || c.status !== 'completed') throw error(403, 'A client can review a completed consultation.');
    const review = { consultation_id: c.id, advocate_id: c.advocate_id, rating, review_text: text(req.body.comment, 1000), review_date: timestamp() };
    draft.reviews = [...draft.reviews.filter(r => r.consultation_id !== c.id), review];
  });
  res.json({ success: true });
});
router.get('/user-chat-history', async (req, res) => {
  if (req.actor.role !== 'user') throw error(403, 'Open history from the client view.');
  const source = await state();
  const views = await describeAll(consultationsFor(req.actor, source).filter(c => !c.hidden), source);
  const chatHistory = views.map(c => {
    const messages = source.messages.filter(m => m.consultation_id === c.id);
    return { ...c, consultation_id: c.id, consultation_status: c.status, consultation_fee: c.fee_amount, message_count: messages.length, messages };
  });
  res.json({ success: true, chatHistory });
});
router.delete('/user-chat-history/:id', async (req, res) => {
  if (req.actor.role !== 'user') throw error(403, 'Open history from the client view.');
  await update(d => { requireMember(req.actor, req.params.id, d).hidden = true; });
  res.json({ success: true });
});
function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) return res.status(400).json({ success: false, error: 'Choose one photo and up to five documents, each under 5 MB.' });
  if (!err.status) console.error('AdvoTalk request failed:', err.code || err.name);
  res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'Unable to complete this consultation request.' });
}

module.exports = { router, errors };
