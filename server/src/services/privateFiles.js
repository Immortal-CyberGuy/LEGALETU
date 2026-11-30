const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const hosted = () => process.env.VERCEL === '1' || process.env.LEGALSETU_VERCEL === '1';
const blobEnabled = () => hosted() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const localRoot = () => path.resolve('uploads');
const scratchRoot = () => blobEnabled() ? os.tmpdir() : localRoot();

function checkedKey(key) {
  if (typeof key !== 'string' || key.length > 500 || !key.split('/').every(s => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(s))) {
    throw new Error('Invalid private file key.');
  }
  return key;
}
function localPath(key) {
  return path.join(localRoot(), checkedKey(key));
}

function missing() {
  return Object.assign(new Error('Private file not found.'), { code: 'ENOENT', status: 404 });
}

async function writePrivate(key, data, contentType = 'application/octet-stream') {
  checkedKey(key);
  if (blobEnabled()) {
    const { put } = require('@vercel/blob');
    await put(key, data, { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType });
  } else {
    const filename = localPath(key);
    await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
    await fs.writeFile(filename, data, { flag: 'wx', mode: 0o600 });
  }
}

async function openBlob(key) {
  const { get } = require('@vercel/blob');
  const result = await get(checkedKey(key), { access: 'private' });
  if (!result) throw missing();
  if (result.statusCode !== 200 || !result.stream) throw new Error('Private storage returned no file data.');
  return result.stream;
}

async function readPrivate(key) {
  if (!blobEnabled()) return fs.readFile(localPath(key));
  return Buffer.from(await new Response(await openBlob(key)).arrayBuffer());
}

async function removePrivate(key) {
  if (blobEnabled()) await require('@vercel/blob').del(checkedKey(key));
  else await fs.rm(localPath(key), { force: true });
}

// Stream large generated files on hosts with buffered response limits.
async function sendBuffer(res, value, type) {
  res.type(type).set('Cache-Control', 'private, no-store');
  if (!blobEnabled() || value.byteLength < 4 * 1024 * 1024) return res.send(value);
  function* chunks() {
    for (let offset = 0; offset < value.length; offset += 65536) yield value.subarray(offset, offset + 65536);
  }
  await pipeline(Readable.from(chunks()), res);
}

async function sendPrivate(res, key, contentType) {
  res.type(contentType).set('Cache-Control', 'private, no-store');
  if (blobEnabled()) {
    await pipeline(Readable.fromWeb(await openBlob(key)), res);
  } else {
    const file = localPath(key);
    await fs.access(file);
    await new Promise((resolve, reject) => res.sendFile(file, err => err ? reject(err) : resolve()));
  }
}

module.exports = { blobEnabled, localRoot, scratchRoot, writePrivate, readPrivate, removePrivate, sendPrivate, sendBuffer };
