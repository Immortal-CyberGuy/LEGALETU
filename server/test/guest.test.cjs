const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { PDFDocument } = require('pdf-lib');
const { createHash } = require('node:crypto');

test('a guest can use the bundled sources and take a completed form away without credentials', async t => {
  const original = process.cwd();
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'legalsetu-guest-test-'));
  process.chdir(scratch);
  t.after(async () => {
    process.chdir(original);
    if (path.dirname(scratch) === path.resolve(os.tmpdir()) && path.basename(scratch).startsWith('legalsetu-guest-test-')) {
      await fs.rm(scratch, { recursive: true, force: true });
    }
  });
  for (const name of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'DB_HOST', 'AWS_S3_BUCKET_NAME']) delete process.env[name];
  const server = require('../app').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;

  async function post(route, body) {
    const multipart = body instanceof FormData;
    const response = await fetch(url + route, {
      method: 'POST', headers: multipart ? {} : { 'Content-Type': 'application/json' },
      body: multipart ? body : JSON.stringify(body)
    });
    const data = await response.json();
    assert.equal(response.status, 200, route + ': ' + (data.error || response.status));
    return data;
  }

  const health = await (await fetch(url + '/health')).json();
  assert.equal(health.services.storage, 'local');
  const advice = await post('/api/assist', { query: 'Article 14', language: 'en' });
  assert.equal(advice.mode, 'local');
  assert.match(advice.reply, /equality/i);

  const sample = await fs.readFile(path.resolve(__dirname, '../../public/sample-rental-agreement.pdf'));
  const leaseBody = new FormData();
  leaseBody.set('file', new Blob([sample], { type: 'application/pdf' }), 'sample.pdf');
  const lease = await post('/api/analyze', leaseBody);
  assert.equal(lease.analysis._meta.mode, 'local');
  const answer = await post('/api/chat', { query: 'How much notice to vacate?', fullText: lease.analysis.fullText, language: 'en' });
  assert.equal(answer.mode, 'local');
  assert.match(answer.reply, /30 days/);

  const blank = await fetch(url + '/api/forms/sample');
  assert.equal(blank.status, 200);
  const originalForm = await blank.blob();
  assert.equal(createHash('sha256').update(Buffer.from(await originalForm.arrayBuffer())).digest('hex'),
    'cadf0d3975a3730c9577938a680feb78d7c9ccbc130d19cde3278ce2fd6454e9');
  const formBody = new FormData();
  formBody.set('form', originalForm, 'test_form.pdf');
  const form = await post('/api/forms/upload', formBody);
  assert.equal(form.native, true);
  const values = { 'Full name': 'Asha Demo', Age: '22', College: 'Demo College' };
  assert.deepEqual(form.formFields.map(field => field.label).sort(), Object.keys(values).sort());
  const formData = Object.fromEntries(form.formFields.map(field => [field.id, values[field.label]]));
  const filled = await post('/api/forms/fill', { formId: form.formId, formData });
  const response = await fetch(url + filled.downloadUrl);
  assert.match(response.headers.get('content-type'), /pdf/);
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  assert.equal(pdf.getForm().getTextField('Age').acroField.getWidgets().length, 2);
  for (const [name, value] of Object.entries(values)) {
    assert.equal(pdf.getForm().getTextField(name).getText(), value);
  }
});
