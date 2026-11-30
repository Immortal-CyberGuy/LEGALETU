const express = require('express');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { issueSignedToken, presignUrl } = require('@vercel/blob');
const files = require('../services/privateFiles');
const shared = require('../services/advoTalkRedis');

const MiB = 1024 * 1024;
const duration = 15 * 60;
const routes = { document: '/analyze', form: '/forms/upload', registration: '/advocate-auth/register' };
const types = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  bmp: 'image/bmp', tiff: 'image/tiff', tif: 'image/tiff', gif: 'image/gif', avif: 'image/avif',
  txt: 'text/plain', json: 'application/json', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const slots = {
  document: { file: ['pdf', 'docx', 'txt', 'json', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'gif', 'avif'] },
  form: { form: ['pdf', 'jpg', 'jpeg', 'png'] },
  registration: { profilePhoto: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif'], documents: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'] }
};
const registrationFields = new Set(['fullName', 'email', 'phone', 'password', 'confirmPassword', 'barCouncilNumber', 'experience', 'education',
  'courtsPracticing', 'consultationFee', 'city', 'state', 'bio', 'specializations', 'languages']);

const failure = (status, message) => Object.assign(new Error(message), { status });
const digest = value => createHash('sha256').update(value).digest('hex');

function describeFiles(purpose, list) {
  if (!Object.hasOwn(slots, purpose) || !Array.isArray(list) || !list.length || list.length > (purpose === 'registration' ? 6 : 1)) {
    throw failure(400, 'Choose the files for a single upload.');
  }
  const counts = new Map();
  return list.map(entry => {
    if (!entry || typeof entry !== 'object') throw failure(400, 'Invalid file details.');
    const { field, name, size } = entry;
    if (!Object.hasOwn(slots[purpose], field) || typeof name !== 'string' || !name.length || name.length > 250 || /[\\/\x00-\x1f\x7f]/.test(name)) {
      throw failure(400, 'Choose a supported file with a valid name.');
    }
    const count = (counts.get(field) || 0) + 1;
    if (count > (field === 'documents' ? 5 : 1)) throw failure(400, 'Too many files for this upload.');
    counts.set(field, count);
    const ext = path.extname(name).slice(1).toLowerCase();
    if (!slots[purpose][field].includes(ext) || !Number.isSafeInteger(size) || size < 1 || size > (purpose === 'registration' ? 5 : 10) * MiB) {
      throw failure(400, 'Check the file type and size before uploading.');
    }
    return { field, name, size, contentType: types[ext] };
  });
}

function readFields(purpose, fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw failure(400, 'Invalid form details.');
  const allowed = purpose === 'registration' ? registrationFields : new Set(['language']);
  for (const [key, value] of Object.entries(fields)) {
    if (!allowed.has(key) || typeof value !== 'string' || value.length > (purpose === 'registration' ? 4096 : 100)) throw failure(400, 'Invalid form details.');
  }
  return fields;
}

async function sign(file, validUntil) {
  const options = { pathname: file.key, validUntil, maximumSizeInBytes: file.size, allowedContentTypes: [file.contentType] };
  const delegation = await issueSignedToken({ ...options, operations: ['put'] });
  const { presignedUrl } = await presignUrl(delegation, { ...options, access: 'private', operation: 'put', allowOverwrite: false,
    addRandomSuffix: false, ttlDays: 1 });
  return presignedUrl;
}

// Public guest uploads reserve bytes before presigning with an expiring, per-client Redis budget.
const reserve = `
  local used = tonumber(redis.call('GET', KEYS[1]) or '0')
  if used + tonumber(ARGV[1]) > tonumber(ARGV[2]) then return 0 end
  redis.call('INCRBY', KEYS[1], ARGV[1])
  if used == 0 then redis.call('EXPIRE', KEYS[1], ARGV[3]) end
  return 1
`;

function createRouter({ enabled, redis, prefix, signFile, readFile, deleteFile }) {
  const router = express.Router();
  const receiptKey = (purpose, token) => prefix + ':upload:' + purpose + ':' + digest(token);
  router.post('/direct-uploads', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!enabled()) throw failure(404, 'Direct uploads are unavailable.');
    const { purpose, files: metadata } = req.body || {};
    const manifest = describeFiles(purpose, metadata);
    const budget = manifest.reduce((size, file) => size + Math.max(file.size, 256 * 1024), 0);
    const ip = req.get('x-vercel-forwarded-for')?.split(',')[0].trim() || req.ip || '';
    if (!await redis.eval(reserve, 1, prefix + ':upload-budget:' + digest(ip), budget, 120 * MiB, duration)) throw failure(429, 'Too many uploads. Please try again later.');
    const token = randomBytes(32).toString('hex');
    const validUntil = Date.now() + duration * 1000;
    const urls = await Promise.all(manifest.map(async file => {
      file.key = 'staging/' + digest(prefix).slice(0, 20) + '/' + randomUUID() + path.extname(file.name).toLowerCase();
      return { url: await signFile(file, validUntil), contentType: file.contentType };
    }));
    await redis.set(receiptKey(purpose, token), JSON.stringify(manifest), 'EX', duration);
    res.status(201).json({ receipt: token, files: urls });
  });

  for (const [purpose, route] of Object.entries(routes)) {
    router.post(route, async (req, res, next) => {
      if (!req.is('application/json') || !Object.hasOwn(req.body || {}, 'directUpload')) return next();
      const { directUpload, fields } = req.body;
      if (!enabled() || typeof directUpload !== 'string' || !/^[a-f0-9]{64}$/.test(directUpload)) throw failure(400, 'Invalid upload receipt.');
      req.body = readFields(purpose, fields);
      // GETDEL makes the receipt single-use even when two instances receive the same completion.
      const raw = await redis.getdel(receiptKey(purpose, directUpload));
      if (!raw) throw failure(410, 'This upload expired or was already used. Select the files again.');
      const manifest = JSON.parse(raw);
      let scratch;
      try {
        for (const file of manifest) {
          const buffer = await readFile(file.key);
          if (buffer.length !== file.size) throw failure(400, 'The upload was incomplete. Select the files again.');
          const uploaded = { fieldname: file.field, originalname: file.name, mimetype: file.contentType, size: buffer.length };
          if (purpose === 'document') {
            scratch = path.join(files.scratchRoot(), 'legalsetu-upload-' + randomUUID());
            await fs.writeFile(scratch, buffer, { mode: 0o600, flag: 'wx' });
            req.file = { ...uploaded, path: scratch };
          } else if (purpose === 'form') {
            req.file = { ...uploaded, buffer };
          } else {
            req.files ??= Object.create(null);
            (req.files[file.field] ??= []).push({ ...uploaded, buffer });
          }
        }
      } catch (err) {
        if (scratch) await fs.rm(scratch, { force: true });
        if (err.code === 'ENOENT') throw failure(400, 'The upload was incomplete. Select the files again.');
        throw err;
      } finally {
        // The signed one-day Blob TTL also handles abandoned uploads and transient deletion failures.
        await Promise.allSettled(manifest.map(file => deleteFile(file.key)));
      }
      if (scratch) {
        if (res.destroyed) { await fs.rm(scratch, { force: true }); return; }
        res.once('close', () => { void fs.rm(scratch, { force: true }).catch(() => {}); });
      }
      next();
    });
  }
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status <= 499 ? err.status : 503;
    res.status(status).json({ success: false, error: status === 503 ? 'The upload service is unavailable. Please try again.' : err.message });
  });
  return router;
}

module.exports = createRouter({ enabled: () => process.env.VERCEL === '1' || process.env.LEGALSETU_VERCEL === '1',
  redis: shared.redis, prefix: shared.prefix, signFile: sign, readFile: files.readPrivate, deleteFile: files.removePrivate });
module.exports.createRouter = createRouter;
