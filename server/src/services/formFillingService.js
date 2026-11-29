const fs = require('node:fs/promises');
const path = require('node:path');
const fontkit = require('fontkit');
const { PDFDocument, StandardFonts, degrees } = require('pdf-lib');

const scripts = [
  [/\p{Script=Devanagari}/u, 'Devanagari'], [/\p{Script=Bengali}/u, 'Bengali'],
  [/\p{Script=Tamil}/u, 'Tamil'], [/\p{Script=Telugu}/u, 'Telugu'],
  [/\p{Script=Gujarati}/u, 'Gujarati'], [/\p{Script=Gurmukhi}/u, 'Gurmukhi'],
  [/\p{Script=Kannada}/u, 'Kannada'], [/\p{Script=Malayalam}/u, 'Malayalam'],
  [/\p{Script=Oriya}/u, 'Oriya'], [/\p{Script=Arabic}/u, 'Arabic']
];

function fontPicker(pdf) {
  const cache = new Map();
  return async text => {
    const script = scripts.find(([regex]) => regex.test(text));
    const name = script ? 'NotoSans' + script[1] : /^[\x20-\x7e\r\n]*$/.test(text) ? 'Helvetica' : 'NotoSans';
    if (!cache.has(name)) {
      const source = name === 'Helvetica' ? StandardFonts.Helvetica :
        await fs.readFile(path.join(__dirname, '..', 'fonts', name + '-Regular.ttf'));
      cache.set(name, await pdf.embedFont(source));
    }
    return cache.get(name);
  };
}

function inputError(message) { return Object.assign(new Error(message), { status: 400 }); }

async function fillForm(job, metadata, answers, overlays) {
  let pdf;
  if (metadata.image) {
    pdf = await PDFDocument.create();
    const image = await pdf.embedPng(await fs.readFile(path.join(job, 'source.png')));
    const page = pdf.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  } else {
    pdf = await PDFDocument.load(await fs.readFile(path.join(job, 'source.pdf')));
  }
  pdf.registerFontkit(fontkit);
  const fontFor = fontPicker(pdf);
  const form = pdf.getForm();
  for (const spec of metadata.native) {
    if (!Object.hasOwn(answers, spec.id)) continue;
    const value = answers[spec.id];
    const field = form.getField(spec.name);
    if (spec.type === 'select') {
      const selected = Array.isArray(value) && spec.multiple ? value : value === '' ? [] : [value];
      if (!selected.every(option => spec.options.includes(option))) throw inputError('Choose one of the available options for ' + spec.label + '.');
      if (!selected.length) field.clear();
      else field.select(spec.multiple ? selected : selected[0]);
      if (field.defaultUpdateAppearances && typeof field.getOptions === 'function' && typeof field.isMultiselect === 'function')
        field.defaultUpdateAppearances(await fontFor(spec.options.join(' ')));
    } else if (spec.type === 'checkbox') {
      if (value === 'yes') field.check();
      else field.uncheck();
    } else {
      if (typeof value !== 'string' || value.length > Math.min(12000, spec.maxLength ?? Infinity))
        throw inputError('Shorten the answer for ' + spec.label + '.');
      field.setText(value);
      field.defaultUpdateAppearances(await fontFor(value));
    }
  }

  // Coordinates are relative to the visible, rotated crop box, measured from its top left.
  for (const field of overlays) {
    const value = answers[field.id];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > 2000) throw inputError('Each placed answer must be 2,000 characters or fewer.');
    const text = value.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const page = pdf.getPage(field.page);
    const box = page.getCropBox();
    const angle = (page.getRotation().angle % 360 + 360) % 360;
    const sideways = angle === 90 || angle === 270;
    const width = sideways ? box.height : box.width;
    const height = sideways ? box.width : box.height;
    const [l, t, r, b] = field.rect;
    const font = await fontFor(text);
    const fontSize = Math.min((b - t) * height * .8, 0.022 * height, (r - l) * width / Math.max(.01, font.widthOfTextAtSize(text, 1)));
    const u = l, v = b - fontSize * .18 / height;
    const [x, y] = angle === 90 ? [v, u] : angle === 180 ? [1-u, v] : angle === 270 ? [1-v, 1-u] : [u, 1-v];
    page.drawText(text, { x: box.x + x * box.width, y: box.y + y * box.height,
      font, size: fontSize, rotate: degrees(angle) });
  }
  return pdf.save();
}

module.exports = { fillForm, inputError };
