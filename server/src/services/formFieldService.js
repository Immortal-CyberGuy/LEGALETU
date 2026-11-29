const path = require('node:path');
const sharp = require('sharp');
const { createWorker, PSM } = require('tesseract.js');
const { PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList } = require('pdf-lib');
const { detectWithVision } = require('./aiVisionService');

function nativeFields(pdf) {
  const fields = [];
  for (const field of pdf.getForm().getFields()) {
    if (field.isReadOnly()) continue;
    const name = field.getName();
    const label = name.split('.').pop().replace(/[_-]+/g, ' ') || name;
    const base = { id: 'native-' + fields.length, name, label, required: field.isRequired() };
    if (field instanceof PDFTextField) {
      fields.push({ ...base, type: 'text', value: field.getText() || '', maxLength: field.getMaxLength(), multiline: field.isMultiline() });
    } else if (field instanceof PDFCheckBox) {
      fields.push({ ...base, type: 'checkbox', value: field.isChecked() ? 'yes' : '' });
    } else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) {
      const selected = field.getSelected();
      const multiple = typeof field.isMultiselect === 'function' && field.isMultiselect();
      fields.push({ ...base, type: 'select', options: field.getOptions(), multiple,
        value: multiple ? (selected || []) : (Array.isArray(selected) ? selected[0] || '' : selected || '') });
    }
  }
  return fields;
}

async function detectWithOCR(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  const worker = await createWorker('eng', 1, { langPath: path.join(__dirname, '../..'), gzip: false, cacheMethod: 'none' });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await worker.recognize(buffer);
    const rows = [];
    for (const line of data.lines || []) {
      const label = line.text.trim().match(/^(.{1,100}?)(?::\s*[_\-. ]*|\s+_{2,})$/);
      if (!label) continue;
      const words = line.words.filter(word => !/^[_\-.]+$/.test(word.text));
      const last = words.at(-1);
      if (!last) continue;
      const left = Math.min(1, (last.bbox.x1 + 4) / width);
      const top = Math.max(0, (line.bbox.y0 - 3) / height);
      const bottom = Math.min(1, Math.max(top + .018, (line.bbox.y1 + 3) / height));
      if (left >= .95) continue;
      rows.push({ label: label[1].trim(), rect: [left, top, Math.min(.99, left + .36), bottom] });
    }
    return rows;
  } finally {
    await worker.terminate();
  }
}

async function detectFlatFields(buffer, page, language) {
  let rows = [];
  if (process.env.GEMINI_API_KEY) {
    try { rows = await detectWithVision(buffer, language); }
    catch { /* The local recognizer can still read printed English labels. */ }
  }
  const source = rows.length ? 'vision' : 'ocr';
  if (!rows.length) {
    try { rows = await detectWithOCR(buffer); }
    catch { /* The preview also accepts fields placed directly by the user. */ }
  }
  return rows.slice(0, 150).map((row, index) => ({ ...row, source, page, type: 'text', id: 'overlay-' + page + '-' + index, value: '' }));
}

module.exports = { nativeFields, detectFlatFields };
