const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');

const endpoint = process.env.ADVO_STORE_TEST_REDIS_URL;
const isWorker = process.env.ADVO_REDIS_TEST_WORKER === '1';

async function writeMessages(label) {
  const { update } = require('../src/services/advoTalkStore');
  const { redis } = require('../src/services/advoTalkRedis');
  try {
    for (let index = 0; index < 12; index++) {
      await update(draft => { draft.messages.push({ id: label + index, consultation_id: 'test-chat' }); });
    }
  } finally { redis.disconnect(); }
}

function writer(label, environment) {
  const child = spawn(process.execPath, [__filename, label], {
    env: { ...environment, ADVO_REDIS_TEST_WORKER: '1' }, stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true
  });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('Redis writer failed: ' + code)));
  });
}

if (isWorker) {
  writeMessages(process.argv[2]).catch(err => { console.error(err.message); process.exitCode = 1; });
} else {
  test('separate AdvoTalk processes preserve concurrent Redis updates and session membership', { skip: !endpoint, timeout: 120000 }, async t => {
    const url = new URL(endpoint);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Run this integration test against a disposable local Redis instance.');
    process.env.REDIS_URL = endpoint;
    process.env.ADVO_REDIS_PREFIX = 'integration-' + randomUUID();
    process.env.LEGALSETU_VERCEL = '0';
    process.env.VERCEL = '0';
    const store = require('../src/services/advoTalkStore');
    const { redis, prefix } = require('../src/services/advoTalkRedis');
    t.after(async () => {
      try { await redis.del(prefix + ':state:v1'); } finally { redis.disconnect(); }
    });
    const token = await store.update(draft => {
      draft.consultations.push({ id: 'test-chat', user_id: 'visitor', advocate_id: 'advocate' });
      return store.issueSession(draft, 'user', 'visitor', 'Test visitor');
    });
    const writers = await Promise.allSettled([writer('client-', process.env), writer('advocate-', process.env)]);
    for (const result of writers) if (result.status === 'rejected') throw result.reason;

    const saved = await store.state();
    assert.equal(saved.messages.length, 24);
    assert.equal(new Set(saved.messages.map(m => m.id)).size, 24);
    assert.ok(saved.sessions.every(s => s.hash !== token));
    const owner = await store.session(token);
    assert.equal((await store.requireMember(owner, 'test-chat')).id, 'test-chat');
    await assert.rejects(store.requireMember({ role: 'user', id: 'other' }, 'test-chat'), { status: 404 });
    await store.update(draft => { draft.sessions = []; });
    assert.equal(await store.session(token), null);
  });
}
