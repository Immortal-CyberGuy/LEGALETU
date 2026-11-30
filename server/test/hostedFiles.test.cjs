const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const { PDFDocument } = require('pdf-lib');

test('a second instance can fill, download and reopen files through private Blob storage', async t => {
  // No provider credentials or live uploads. These two routers share only the simulated Blob store.
  process.env.LEGALSETU_VERCEL = '1';
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  const objects = new Map();
  const sdk = require.resolve('@vercel/blob');
  require.cache[sdk] = { id: sdk, filename: sdk, loaded: true, exports: {
    async put(key, bytes, options) {
      assert.equal(options.access, 'private');
      assert.equal(options.allowOverwrite, false);
      assert.ok(!objects.has(key));
      objects.set(key, Buffer.from(bytes));
    },
    async get(key, options) {
      assert.equal(options.access, 'private');
      if (!objects.has(key)) return null;
      return { statusCode: 200, stream: new Response(objects.get(key)).body };
    },
    async del(key) { objects.delete(key); }
  }};
  const endpoints = [];
  for (let i = 0; i < 2; i++) {
    delete require.cache[require.resolve('../analyze')];
    delete require.cache[require.resolve('../src/routes/forms')];
    const app = express();
    app.use(express.json());
    app.use('/api', require('../analyze'));
    app.use('/api/forms', require('../src/routes/forms'));
    app.use(require('../src/routes/tts'));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    endpoints.push('http://127.0.0.1:' + server.address().port);
  }
  async function post(base, route, body) {
    const multipart = body instanceof FormData;
    const res = await fetch(base + route, { method: 'POST', headers: multipart ? {} : { 'content-type': 'application/json' },
      body: multipart ? body : JSON.stringify(body) });
    const data = await res.json();
    assert.equal(res.status, 200, data.error);
    return data;
  }
  const [first, second] = endpoints;
  const sample = await (await fetch(first + '/api/forms/sample')).blob();
  const body = new FormData();
  body.set('form', sample, 'practice.pdf');
  const form = await post(first, '/api/forms/upload', body);
  const values = { 'Full name': 'Fictional Name', 'District': 'Pune' };
  const answers = Object.fromEntries(form.formFields.map(field => [field.id, values[field.label]]));
  const filled = await post(second, '/api/forms/fill', { formId: form.formId, formData: answers });
  const download = await fetch(first + filled.downloadUrl);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('cache-control'), 'private, no-store');
  const pdf = await PDFDocument.load(await download.arrayBuffer());
  for (const [label, answer] of Object.entries(values)) assert.equal(pdf.getForm().getTextField(label).getText(), answer);
  assert.deepEqual([...objects.keys()].filter(key => key.startsWith('forms/')).sort(), [
    'forms/' + form.formId + '/info.json', 'forms/' + form.formId + '/source.pdf'
  ]);
  const doc = new FormData();
  const text = await fs.readFile(path.resolve(__dirname, '../../public/sample-rental-agreement.pdf'));
  doc.set('file', new Blob([text], { type: 'application/pdf' }), 'lease.pdf');
  const analysis = await post(first, '/api/analyze', doc);
  assert.match(analysis.analysisId, /^[0-9a-f-]{36}$/);
  const info = await fetch(second + '/api/analysis/' + analysis.analysisId + '?lang=en');
  assert.equal(info.status, 200);
  assert.equal((await info.json()).fullText, analysis.analysis.fullText);
  const answer = await post(second, '/api/chat', { analysisId: analysis.analysisId, query: 'How much notice to vacate?', language: 'en' });
  assert.match(answer.reply, /30 days/);
  const missing = await fetch(second + '/api/forms/download/11111111-1111-4111-8111-111111111111.pdf');
  assert.equal(missing.status, 404);
  const sound = Buffer.from('test MPEG bytes');
  const audioKey = 'audio/tts_11111111-1111-4111-8111-111111111111.mp3';
  await require('../src/services/privateFiles').writePrivate(audioKey, sound, 'audio/mpeg');
  const output = await fetch(second + '/uploads/' + audioKey);
  assert.equal(output.status, 200);
  assert.deepEqual(Buffer.from(await output.arrayBuffer()), sound);
});
