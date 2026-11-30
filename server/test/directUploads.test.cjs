const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const multer = require('multer');
const express = require('express');
const { createRouter } = require('../src/routes/directUploads');

test('large files reach the existing upload routes through a bounded single-use private receipt', async t => {
  const original = process.cwd();
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'legalsetu-direct-test-'));
  process.chdir(work);
  await fs.mkdir('uploads');
  t.after(async () => {
    process.chdir(original);
    if (path.dirname(work) === path.resolve(os.tmpdir()) && path.basename(work).startsWith('legalsetu-direct-test-')) await fs.rm(work, { recursive: true, force: true, maxRetries: 3 });
  });
  const grants = new Map(), staged = new Map(), manifests = [];
  const store = {
    async eval() { return 1; },
    async set(key, value, mode, ttl) {
      assert.equal(mode, 'EX'); assert.ok(ttl <= 900);
      grants.set(key, value); manifests.push(value);
    },
    async getdel(key) { const value = grants.get(key); grants.delete(key); return value; }
  };
  // Simulate the Blob control plane. Only application-generated stage keys are exposed to this fixture.
  const app = express();
  app.use(express.json());
  app.use('/api', createRouter({ enabled: () => true, redis: store, prefix: 'test',
    async signFile(file, expiry) {
      assert.match(file.key, /^staging\/[a-f0-9]+\/[a-f0-9-]+\.(pdf|png|txt)$/);
      assert.ok(expiry > Date.now() && expiry <= Date.now() + 900000);
      staged.set(file.key, Buffer.alloc(file.size));
      return 'https://upload.invalid/' + file.key;
    },
    async readFile(key) { assert.ok(staged.has(key)); return staged.get(key); },
    async deleteFile(key) { staged.delete(key); }
  }));
  const upload = multer({ storage: multer.memoryStorage() });
  app.post('/api/forms/upload', upload.single('form'), (req, res) => {
    res.json({ bytes: req.file.buffer.length, name: req.file.originalname, language: req.body.language });
  });
  app.post('/api/advocate-auth/register', upload.fields([{ name: 'profilePhoto' }, { name: 'documents' }]), (req, res) => {
    assert.equal(req.body.password, 'test-password');
    res.json({ bytes: Object.values(req.files).flat().reduce((n, file) => n + file.buffer.length, 0) });
  });
  app.post('/api/analyze', upload.single('file'), async (req, res) => {
    const bytes = await fs.readFile(req.file.path);
    res.json({ bytes: bytes.length, name: req.file.originalname });
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const post = (endpoint, body) => fetch(base + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  async function grant(purpose, files) {
    const response = await post('/direct-uploads', { purpose, files });
    assert.equal(response.status, 201);
    return response.json();
  }
  const form = { field: 'form', name: 'sample.pdf', size: 5 * 1024 * 1024 };
  const ready = await grant('form', [form]);
  const capture = { directUpload: ready.receipt, fields: { language: 'hi' } };
  assert.equal((await post('/analyze', capture)).status, 410);
  const answers = await Promise.all([post('/forms/upload', capture), post('/forms/upload', capture)]);
  assert.deepEqual(answers.map(r => r.status).sort(), [200, 410]);
  assert.deepEqual(await answers.find(r => r.ok).json(), { bytes: form.size, name: form.name, language: 'hi' });
  assert.equal(staged.size, 0);
  const photo = { field: 'profilePhoto', name: 'profile.png', size: 3100000 };
  const document = { field: 'documents', name: 'registration.pdf', size: 1500000 };
  const batch = await grant('registration', [photo, ...Array(5).fill(document)]);
  assert.equal(batch.files.length, 6);
  const completed = await post('/advocate-auth/register', { directUpload: batch.receipt, fields: { password: 'test-password' } });
  assert.equal(completed.status, 200);
  assert.equal((await completed.json()).bytes, photo.size + 5 * document.size);
  assert.ok(manifests.every(data => !data.includes('test-password')));
  assert.equal(staged.size, 0);
  const documentGrant = await grant('document', [{ field: 'file', name: 'lease.txt', size: 4500111 }]);
  const analysis = await post('/analyze', { directUpload: documentGrant.receipt, fields: { language: 'en' } });
  assert.deepEqual(await analysis.json(), { bytes: 4500111, name: 'lease.txt' });
  assert.equal(staged.size, 0);
  const invalid = await Promise.all([
    post('/direct-uploads', { purpose: 'registration', files: Array(6).fill(document) }),
    post('/direct-uploads', { purpose: 'form', files: [{ ...form, name: '../other.pdf' }] }),
    post('/direct-uploads', { purpose: 'form', files: [{ ...form, size: 11 * 1024 * 1024 }] }),
    post('/forms/upload', { directUpload: 'advotalk/registrations/other/evidence-1', fields: {} })
  ]);
  assert.ok(invalid.every(r => r.status === 400));
});
