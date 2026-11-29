const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');

const run = promisify(execFile);

// Each job owns its previews. A rename publishes only complete image files.
async function previewImage(job, page, isImage) {
  const cache = path.join(job, 'page-' + page + '.png');
  try { return await fs.readFile(cache); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }

  let buffer;
  if (isImage) {
    buffer = await sharp(path.join(job, 'source.png')).resize({ width: 1500, height: 1500, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  } else {
    const { stdout } = await run('pdftoppm', ['-f', String(page + 1), '-l', String(page + 1), '-singlefile', '-cropbox', '-scale-to', '1500', '-png', path.join(job, 'source.pdf')], {
      encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, timeout: 30000, windowsHide: true
    });
    buffer = stdout;
  }
  const temp = cache + '.' + randomUUID();
  await fs.writeFile(temp, buffer, { mode: 0o600 });
  try { await fs.rename(temp, cache); } finally { await fs.rm(temp, { force: true }); }
  return buffer;
}

module.exports = { previewImage };
