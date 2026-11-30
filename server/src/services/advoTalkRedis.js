const { createHash } = require('node:crypto');

const hosted = process.env.VERCEL === '1' || process.env.LEGALSETU_VERCEL === '1';
const url = process.env.REDIS_URL || process.env.KV_URL;
const environment = process.env.VERCEL_ENV || 'production';
const branch = process.env.VERCEL_GIT_COMMIT_REF || process.env.VERCEL_URL || 'unlinked-preview';
const project = process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'legalsetu';
const scope = process.env.ADVO_REDIS_PREFIX || (hosted ? project : 'local');
const stage = hosted && environment === 'preview'
  ? 'preview:' + createHash('sha256').update(branch).digest('hex').slice(0, 16)
  : hosted ? environment : 'development';
const prefix = 'legalsetu:advotalk:' + scope + ':' + stage;

if (hosted && !url) throw new Error('Set REDIS_URL or KV_URL to enable hosted AdvoTalk.');
if (url && !(hosted ? /^rediss:\/\//i : /^rediss?:\/\//i).test(url)) {
  throw new Error('Use a Redis connection URL with TLS (rediss://) for hosted AdvoTalk.');
}
const redis = url ? new (require('ioredis'))(url, {
  lazyConnect: true, connectTimeout: 8000, maxRetriesPerRequest: 2,
  commandTimeout: 10000, enableAutoPipelining: true, autoResendUnfulfilledCommands: false
}) : null;
if (redis) redis.on('error', err => console.error('AdvoTalk Redis connection failed:', err.code || err.name));

module.exports = { redis, prefix };
