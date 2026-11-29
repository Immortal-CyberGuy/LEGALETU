const express = require('express');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const multer = require('multer');
const { actor, profile, text, createVisitor } = require('./advoTalkAuth');
const { directory, state, update, requireMember, error } = require('../services/advoTalkStore');
const live = require('../services/advoTalkSocket');

const router = express.Router();
const timestamp = () => new Date().toISOString();
router.post('/visitors', createVisitor);

function getAdvocate(id) {
  const a = state().advocates.find(item => item.id === id);
  if (!a) throw error(404, 'Advocate not found.');
  return a;
}

router.get('/advocates/:id/photo', (req, res) => {
  const a = getAdvocate(req.params.id);
  if (!a.photo) throw error(404, 'No profile photo.');
  res.type('jpeg').sendFile(path.join(directory, 'registrations', a.id, 'photo.jpg'));
});

router.use(actor);

router.get('/advocates', (req, res) => {
  const q = req.query;
  const matches = (value, terms) => !value || terms.some(v => v.toLowerCase() === String(value).toLowerCase());
  const advocates = state().advocates.map(profile).filter(a =>
    matches(q.specialization, a.specializations) && matches(q.language, a.languages) &&
    (!q.minRating || a.rating >= Number(q.minRating)) && (!q.maxFee || a.consultation_fee <= Number(q.maxFee)) &&
    (q.isOnline !== 'true' || a.is_online));
  advocates.sort((a,b) => Number(b.is_online) - Number(a.is_online) || b.rating - a.rating || a.full_name.localeCompare(b.full_name));
  res.json({ success: true, advocates });
});
router.get('/advocates/:id', (req, res) => res.json({ success: true, advocate: profile(getAdvocate(req.params.id)) }));
router.get('/advocates/:id/reviews', (req, res) => {
  const a = getAdvocate(req.params.id);
  const reviews = state().reviews.filter(r => r.advocate_id === a.id)
    .map(({ rating, review_text, review_date }) => ({ rating, review_text, review_date, user_name: 'Consultation client' }));
  res.json({ success: true, reviews });
});

function consultationsFor(who) {
  const key = who.role === 'advocate' ? 'advocate_id' : 'user_id';
  return state().consultations.filter(c => c[key] === who.id).slice().reverse();
}

function describe(c) {
  const a = profile(getAdvocate(c.advocate_id));
  return { ...c, advocate_name: a.full_name, profile_photo_url: a.profile_photo_url,
    advocate_photo_url: a.profile_photo_url, advocate_is_online: a.is_online, advocate_rating: a.rating };
}

router.get('/consultations', (req, res) => res.json({ success: true, consultations: consultationsFor(req.actor).map(describe) }));

router.post('/consultations/start', (req, res) => {
  const who = req.actor;
  if (who.role !== 'user') throw error(403, 'Start a consultation from the client view.');
  const a = getAdvocate(req.body?.advocateId);
  const existing = state().consultations.find(c => c.user_id === who.id && c.advocate_id === a.id && c.status === 'active');
  if (existing?.hidden) update(d => { requireMember(who, existing.id, d).hidden = false; });
  const c = existing || update(d => {
    const record = { id: randomUUID(), advocate_id: a.id, user_id: who.id, user_name: who.name, consultation_type: 'chat',
      fee_amount: a.profile.consultation_fee, started_at: timestamp(), ended_at: null, status: 'active', hidden: false, last_message: '', last_message_time: null };
    d.consultations.push(record);
    return record;
  });
  const view = describe(c);
  if (!existing) live.notify(c, 'new-consultation', { ...view, consultationId: c.id, userName: who.name, consultation: view });
  res.json({ success: true, consultationId: c.id, consultation: view });
});

router.get('/consultations/:id/messages', (req, res) => {
  const c = requireMember(req.actor, req.params.id);
  const unread = m => m.consultation_id === c.id && m.sender_type !== req.actor.role && !m.is_read;
  if (state().messages.some(unread)) update(d => { for (const m of d.messages.filter(unread)) m.is_read = true; });
  res.json({ success: true, status: c.status, messages: state().messages.filter(m => m.consultation_id === c.id), typing: live.getTyping(c.id, req.actor) });
});

router.post('/messages', (req, res) => {
  const { consultationId, message, clientMessageId, language } = req.body || {};
  const c = requireMember(req.actor, consultationId);
  if (c.status !== 'active') throw error(409, 'This consultation has ended.');
  if (typeof message !== 'string' || !message.trim() || message.length > 5000) throw error(400, 'Enter a message of 1–5,000 characters.');
  if (language != null && (typeof language !== 'string' || language.length > 12 ||
      !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/i.test(language))) {
    throw error(400, 'Choose a supported message language.');
  }
  const key = text(clientMessageId, 80);
  const prior = key && state().messages.find(m => m.consultation_id === c.id && m.sender_id === req.actor.id && m.client_message_id === key);
  if (prior) return res.json({ success: true, message: prior });
  const m = update(d => {
    const item = { id: randomUUID(), consultation_id: c.id, sender_id: req.actor.id, sender_type: req.actor.role,
      message: message.trim(), message_type: 'text', ...(language && { language }),
      created_at: timestamp(), is_read: false, client_message_id: key };
    d.messages.push(item);
    const entry = requireMember(req.actor, c.id, d);
    entry.last_message = item.message; entry.last_message_time = item.created_at; entry.hidden = false;
    return item;
  });
  live.setTyping(req.actor, c.id, false);
  live.notify(c, 'new-message', { ...m, consultationId: c.id, senderId: m.sender_id, senderType: m.sender_type, messageType: 'text', timestamp: m.created_at });
  res.json({ success: true, message: m });
});

router.post('/consultations/:id/typing', (req, res) => {
  live.setTyping(req.actor, req.params.id, req.body?.typing === true);
  res.json({ success: true });
});
router.post('/consultations/:id/end', (req, res) => {
  const c = requireMember(req.actor, req.params.id);
  if (c.status === 'active') {
    update(d => {
      const item = requireMember(req.actor, c.id, d);
      item.status = 'completed'; item.ended_at = timestamp();
    });
    live.endConsultation(c.id);
    live.notify(c, 'consultation-ended', { consultationId: c.id, status: 'completed' });
  }
  res.json({ success: true, status: 'completed' });
});
router.post('/consultations/:id/review', (req, res) => {
  const c = requireMember(req.actor, req.params.id);
  if (req.actor.role !== 'user' || c.status !== 'completed') throw error(403, 'A client can review a completed consultation.');
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw error(400, 'Choose a rating from 1 to 5.');
  update(d => {
    const review = { consultation_id: c.id, advocate_id: c.advocate_id, rating, review_text: text(req.body.comment, 1000), review_date: timestamp() };
    d.reviews = [...d.reviews.filter(r => r.consultation_id !== c.id), review];
  });
  res.json({ success: true });
});
router.get('/user-chat-history', (req, res) => {
  if (req.actor.role !== 'user') throw error(403, 'Open history from the client view.');
  const chatHistory = consultationsFor(req.actor).filter(c => !c.hidden).map(c => {
    const view = describe(c);
    const messages = state().messages.filter(m => m.consultation_id === c.id);
    return { ...view, consultation_id: c.id, consultation_status: c.status, consultation_fee: c.fee_amount, message_count: messages.length, messages };
  });
  res.json({ success: true, chatHistory });
});
router.delete('/user-chat-history/:id', (req, res) => {
  if (req.actor.role !== 'user') throw error(403, 'Open history from the client view.');
  update(d => { requireMember(req.actor, req.params.id, d).hidden = true; });
  res.json({ success: true });
});
function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) return res.status(400).json({ success: false, error: 'Choose one photo and up to five documents, each under 5 MB.' });
  if (!err.status) console.error('AdvoTalk request failed:', err.code || err.name);
  res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'Unable to complete this consultation request.' });
}

module.exports = { router, errors };
