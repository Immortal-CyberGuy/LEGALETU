const express = require('express');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { questionsForNativeFields } = require('../services/aiVisionService');
const { nativeFields, detectFlatFields } = require('../services/formFieldService');
const { fillForm, inputError } = require('../services/formFillingService');
const { previewImage } = require('../utils/pdfToImage');

const router = express.Router();
const root = path.resolve('uploads');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const upload = multer({ limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1, fieldSize: 100 }, storage: multer.memoryStorage() });

function jobPath(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw inputError('Invalid form ID.');
  return path.join(root, 'forms', id);
}
function checkPage(number, count) {
  if (!Number.isInteger(number) || number < 0 || number >= count) throw inputError('Invalid page.');
}

router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

router.get('/sample', async (req, res) => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('LegalSetu practice form', { x: 56, y: 760, font, size: 23 });
  page.drawText('Use fictional details to try the form assistant.', { x: 56, y: 728, font, size: 12 });
  for (const [index, label] of ['Full name', 'District'].entries()) {
    const y = 640 - index * 85;
    page.drawText(label, { x: 56, y: y + 32, font, size: 13 });
    pdf.getForm().createTextField(label).addToPage(page, { x: 56, y, width: 370, height: 25, font });
  }
  res.type('application/pdf').send(Buffer.from(await pdf.save()));
});

router.post('/upload', upload.single('form'), async (req, res) => {
  if (!req.file) throw inputError('Choose a PDF, JPG or PNG form.');
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!['.pdf', '.png', '.jpg', '.jpeg'].includes(ext)) throw inputError('Choose a PDF, JPG or PNG form.');
  const formId = randomUUID();
  const job = jobPath(formId);
  await fs.mkdir(path.dirname(job), { recursive: true });
  await fs.mkdir(job, { mode: 0o700 });
  try {
    const image = ext !== '.pdf';
    let pageCount = 1, native = [];
    if (image) {
      try {
        const input = sharp(req.file.buffer, { limitInputPixels: 36_000_000 });
        const info = await input.metadata();
        if (!['png', 'jpeg'].includes(info.format)) throw new Error();
        await input.rotate().resize({ width: 2500, height: 2500, fit: 'inside', withoutEnlargement: true }).png().toFile(path.join(job, 'source.png'));
      } catch { throw inputError('Choose a readable PNG or JPG image under 36 megapixels.'); }
    } else {
      let pdf;
      try { pdf = await PDFDocument.load(req.file.buffer); native = nativeFields(pdf); }
      catch { throw inputError('Choose a readable, unlocked PDF.'); }
      pageCount = pdf.getPageCount();
      if (!pageCount) throw inputError('This PDF has no pages.');
      await fs.writeFile(path.join(job, 'source.pdf'), req.file.buffer, { mode: 0o600 });
    }
    const language = /^[a-z]{2}(?:-[A-Z]{2})?$/.test(req.body.language || '') ? req.body.language : 'en';
    const metadata = { image, pageCount, language, native };
    const formFields = native.length
      ? await questionsForNativeFields(native, language)
      : await detectFlatFields(await previewImage(job, 0, image), 0, language);
    await fs.writeFile(path.join(job, 'info.json'), JSON.stringify(metadata), { mode: 0o600 });
    res.json({ success: true, formId, formFields, pageCount, native: Boolean(native.length), originalName: req.file.originalname });
  } catch (error) {
    // All files in this newly created UUID folder belong to this failed upload.
    await fs.rm(job, { recursive: true, force: true });
    throw error;
  }
});

router.get('/:id/page/:index', async (req, res) => {
  const job = jobPath(req.params.id);
  const metadata = JSON.parse(await fs.readFile(path.join(job, 'info.json'), 'utf8'));
  const page = Number(req.params.index);
  checkPage(page, metadata.pageCount);
  const buffer = await previewImage(job, page, metadata.image);
  if (req.query.fields === '1') {
    const formFields = metadata.native.length ? [] : await detectFlatFields(buffer, page, metadata.language);
    return res.json({ success: true, formFields });
  }
  res.type('image/png').send(buffer);
});

router.post('/fill', async (req, res) => {
  const { formId, formData, formFields = [] } = req.body;
  const job = jobPath(formId);
  const metadata = JSON.parse(await fs.readFile(path.join(job, 'info.json'), 'utf8'));
  if (!formData || typeof formData !== 'object' || Array.isArray(formData) || !Array.isArray(formFields) || formFields.length > 1500)
    throw inputError('Invalid form answers.');
  const overlays = formFields.filter(field => !metadata.native.some(n => n.id === field?.id));
  for (const field of overlays) {
    if (!field || typeof field.id !== 'string' || !/^(manual|overlay)-[a-zA-Z0-9-]{1,70}$/.test(field.id) ||
        !Array.isArray(field.rect) || field.rect.length !== 4 || !field.rect.every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
        field.rect[0] >= field.rect[2] || field.rect[1] >= field.rect[3]) throw inputError('Invalid position for a field.');
    checkPage(field.page, metadata.pageCount);
  }
  const bytes = await fillForm(job, metadata, formData, overlays);
  const id = randomUUID();
  const directory = path.join(root, 'filled');
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, id + '.pdf'), bytes, { flag: 'wx', mode: 0o600 });
  res.json({ success: true, downloadUrl: '/api/forms/download/' + id + '.pdf' });
});

router.get('/download/:fileName', async (req, res) => {
  const file = req.params.fileName;
  if (!file.endsWith('.pdf') || !uuid.test(file.slice(0, -4))) throw inputError('Invalid download ID.');
  const source = path.join(root, 'filled', file);
  await fs.access(source);
  if (req.query.preview === '1') return res.type('pdf').set('Content-Disposition', 'inline').sendFile(source);
  res.download(source, 'legalsetu-filled-form.pdf');
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError) return res.status(400).json({ success: false, error: 'Upload one form, up to 10 MB.' });
  if (error.code === 'ENOENT' && error.syscall?.startsWith('spawn'))
    return res.status(503).json({ success: false, error: 'Page previews require Poppler. Use the Docker package or a PDF with built-in fields.' });
  if (error.code === 'ENOENT') return res.status(404).json({ success: false, error: 'Form not found.' });
  res.status(error.status || 500).json({ success: false, error: error.status === 400 ? error.message : 'Unable to process this form.' });
});
module.exports = router;
