const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright-core');

async function demoServer(t) {
  if (process.env.ADVO_TEST_URL) {
    const url = new URL(process.env.ADVO_TEST_URL);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
      ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash, 'ADVO_TEST_URL must be a loopback origin for a disposable test server.');
    return url.origin;
  }
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'legalsetu-voice-test-'));
  const child = spawn(process.execPath, ['-e',
    "const server = require(process.argv[1]).listen(0, '127.0.0.1', () => process.send(server.address().port));",
    require.resolve('../server/app.js')], {
    cwd: directory, stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true,
    env: { ...process.env, ADVO_STUN_URLS: '', ADVO_TURN_URLS: '', ADVO_TURN_SECRET: '',
      GOOGLE_API_KEY: '', GEMINI_API_KEY: '', DB_HOST: '', AWS_S3_BUCKET_NAME: '' }
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    if (path.dirname(directory) === path.resolve(os.tmpdir()) && path.basename(directory).startsWith('legalsetu-voice-test-')) {
      await fs.rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
    }
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local LegalSetu server startup timed out.')), 510000);
    child.once('message', value => { clearTimeout(timer); resolve(value); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Local LegalSetu server exited with ' + code)); });
  });
  return 'http://127.0.0.1:' + port;
}

async function testAdvocate(base) {
  const id = randomUUID();
  const email = id + '@example.invalid';
  const name = 'Voice Test ' + id.slice(0, 8);
  const data = new FormData();
  const fields = { fullName: name, email, password: id, confirmPassword: id,
    phone: '0000000000', barCouncilNumber: 'TEST-' + id, experience: '2', education: 'Demo LLB',
    courtsPracticing: 'Demo court', consultationFee: '0', city: 'Pune', state: 'Maharashtra',
    bio: 'Fictional voice test profile', languages: 'Hindi,Tamil', specializations: 'Civil Law' };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  const response = await fetch(base + '/api/advocate-auth/register', { method: 'POST', body: data, redirect: 'error' });
  assert.equal(response.status, 201, 'Register test advocate');
  return { name, email, password: id };
}

// Only Web Speech is deterministic. Calls use real browser WebRTC and fake hardware input.
function observeBrowser() {
  const state = window.voiceTest = { spoken: [], peers: [], captures: [], recognition: null };
  class Recognition {
    start() { state.recognition = this; }
    abort() { state.recognition = null; }
    stop() { this.onend?.(); state.recognition = null; }
  }
  Object.defineProperty(window, 'SpeechRecognition', { value: Recognition, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } }, configurable: true });
  Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => [], cancel() {},
    speak(item) { state.spoken.push({ lang: item.lang, text: item.text }); setTimeout(() => item.onend?.(), 0); }
  }, configurable: true });
  const BrowserPeer = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends BrowserPeer {
    constructor(...args) { super(...args); state.peers.push(this); }
  };
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async options => {
    const stream = await capture(options);
    state.captures.push(stream);
    return stream;
  };
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
async function openAdvoTalk(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation').getByRole('button', { name: 'AdvoTalk', exact: true }).click();
}

async function dictate(sender, recipient, inputLabel, lang, text, corrected) {
  await sender.getByRole('combobox', { name: 'Speech language' }).selectOption(lang);
  await button(sender, 'Dictate message').click();
  const actual = await sender.evaluate(words => {
    const recognition = window.voiceTest.recognition;
    recognition.onresult({ results: [[{ transcript: words }]] });
    recognition.stop();
    return recognition.lang;
  }, text);
  assert.equal(actual, lang + '-IN');
  const draft = sender.getByRole('textbox', { name: inputLabel, exact: true });
  await sender.waitForFunction(({ label, words }) => document.querySelector('input[aria-label="' + label + '"]')?.value === words,
    { label: inputLabel, words: text });
  assert.equal(await recipient.getByRole('log').getByText(text, { exact: true }).count(), 0);
  await draft.fill(corrected);
  await button(sender, 'Send message').click();
  await recipient.getByRole('log').getByText(corrected, { exact: true }).waitFor();
}

async function checkSpoken(page, lang, message) {
  await page.waitForFunction(({ lang, message }) => window.voiceTest.spoken.some(item => item.lang === lang && item.text === message),
    { lang, message });
}

async function packets(page) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const count = await page.evaluate(async () => {
      const peer = window.voiceTest.peers.at(-1);
      const remote = document.querySelector('section[aria-label="Voice call"] audio');
      if (peer?.connectionState !== 'connected' || !remote?.srcObject?.getAudioTracks().length || remote.paused) return 0;
      const inbound = [...(await peer.getStats()).values()].find(r => r.type === 'inbound-rtp' && r.kind === 'audio');
      return inbound?.bytesReceived > 0 ? inbound.packetsReceived : 0;
    });
    if (Number.isInteger(count) && count >= 5) return count;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.fail('Expected at least five inbound audio RTP packets and an active speaker on this participant.');
}

test('citizen and advocate dictate multilingual messages and exchange live WebRTC audio', { timeout: 900000 }, async t => {
  const base = await demoServer(t);
  const profile = await testAdvocate(base);
  const browser = await chromium.launch({
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }),
    headless: true, timeout: 90000, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling']
  });
  try {
    const contexts = await Promise.all([0, 1].map(() => browser.newContext({
      permissions: ['microphone'], viewport: { width: 1450, height: 900 }
    })));
    for (const context of contexts) {
      context.setDefaultTimeout(45000);
      await context.addInitScript(observeBrowser);
    }
    const [citizen, advocate] = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all([openAdvoTalk(citizen, base), openAdvoTalk(advocate, base)]);
    await button(advocate, 'Advocate Portal').click();
    await button(advocate, 'Sign In as Advocate').click();
    const dialog = advocate.getByRole('dialog');
    await dialog.locator('input[name="email"]').fill(profile.email);
    await dialog.locator('input[name="password"]').fill(profile.password);
    await dialog.getByRole('button', { name: 'Sign In', exact: true }).click();
    await advocate.getByRole('heading', { name: 'Advocate Dashboard' }).waitFor();
    const card = citizen.getByRole('article').filter({ has: citizen.getByRole('heading', { name: profile.name }) });
    await card.getByRole('button', { name: 'Chat Now' }).click();
    await advocate.getByRole('button', { name: /active/i }).filter({ has: advocate.locator('time') }).first().click();
    await Promise.all([citizen, advocate].map(p => button(p, 'Start voice call').waitFor()));
    const hindi = 'मुझे किराये की रसीद चाहिए';
    const tamil = 'நாளை சந்திக்கலாம்';
    await advocate.getByRole('checkbox', { name: 'Read new replies aloud' }).check();
    await dictate(citizen, advocate, 'Your message', 'hi', hindi, hindi + '।');
    await checkSpoken(advocate, 'hi-IN', hindi + '।');
    await dictate(advocate, citizen, 'Message', 'ta', tamil, tamil + '.');
    assert.equal(await citizen.evaluate(() => window.voiceTest.spoken.length), 0);
    await button(citizen, 'Read message aloud').click();
    await checkSpoken(citizen, 'ta-IN', tamil + '.');
    t.diagnostic('Hindi and Tamil dictation reached editable drafts and were read in the sender’s language.');

    await button(citizen, 'Start voice call').click();
    await button(advocate, 'Decline').waitFor();
    assert.equal(await advocate.evaluate(() => window.voiceTest.captures.length), 0);
    await button(advocate, 'Decline').click();
    await citizen.getByText('Call declined.', { exact: true }).waitFor();
    await citizen.waitForFunction(() => window.voiceTest.captures.every(s => s.getTracks().every(track => track.readyState === 'ended')));
    await button(advocate, 'Start voice call').click();
    await button(citizen, 'Answer call').click();
    const counts = await Promise.all([packets(citizen), packets(advocate)]);
    t.diagnostic('Received live audio RTP packets, citizen ' + counts[0] + ', advocate ' + counts[1] + '.');
    for (const participant of [citizen, advocate]) {
      assert.ok(await button(participant, 'Dictate message').isDisabled());
      await button(participant, 'Mute microphone').click();
      assert.ok(await participant.evaluate(() => window.voiceTest.captures.at(-1).getAudioTracks().every(track => !track.enabled)));
      await button(participant, 'Unmute microphone').click();
      assert.ok(await participant.evaluate(() => window.voiceTest.captures.at(-1).getAudioTracks().every(track => track.enabled)));
    }
    await button(citizen, 'End call').click();
    for (const participant of [citizen, advocate]) {
      await button(participant, 'Start voice call').waitFor();
      await participant.waitForFunction(() => window.voiceTest.peers.every(p => p.connectionState === 'closed') &&
        window.voiceTest.captures.every(s => s.getTracks().every(track => track.readyState === 'ended')));
      assert.ok(await button(participant, 'Dictate message').isEnabled());
    }
  } finally { await browser.close(); }
});