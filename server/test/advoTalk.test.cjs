const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

const auth = '/api/advocate-auth';
const chat = '/api/advocate-chat';

async function startLocal(directory) {
  // Each boot loads a fresh process, using the same isolated data directory after a restart.
  const child = spawn(process.execPath, ['-e', [
    "const app = require(process.argv[1]);",
    "const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));",
    "process.on('disconnect', () => process.exit(0));"
  ].join('\n'), require.resolve('../app')], {
    cwd: directory, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: { ...process.env, GEMINI_API_KEY: '', GOOGLE_API_KEY: '', DB_HOST: '', AWS_S3_BUCKET_NAME: '' }
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error('AdvoTalk startup timed out')); }, 300000);
    child.once('message', value => { clearTimeout(timer); resolve(value); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('AdvoTalk process exited with ' + code)); });
  });
  return {
    url: 'http://127.0.0.1:' + port,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const stopped = once(child, 'exit');
      child.disconnect();
      await stopped;
    }
  };
}

function nextEvent(socket, name, match = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error('Timed out waiting for ' + name));
    }, 20000);
    function receive(data) {
      if (!match(data)) return;
      clearTimeout(timeout);
      socket.off(name, receive);
      resolve(data);
    }
    socket.on(name, receive);
  });
}

test('two AdvoTalk participants exchange private live messages and reopen their history', { timeout: 780000 }, async t => {
  const external = process.env.ADVO_TEST_URL;
  const peer = process.env.ADVO_TEST_PEER_URL;
  if (peer && !external) throw new Error('Set ADVO_TEST_URL and ADVO_TEST_PEER_URL to two disposable server origins sharing Redis.');
  const directory = external ? null : await fs.mkdtemp(path.join(os.tmpdir(), 'legalsetu-advotalk-test-'));
  const sockets = [];
  let local;
  t.after(async () => {
    sockets.forEach(socket => socket.disconnect());
    if (local) await local.stop();
    if (directory && path.dirname(directory) === path.resolve(os.tmpdir()) && path.basename(directory).startsWith('legalsetu-advotalk-test-')) {
      await fs.rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  });
  if (directory) local = await startLocal(directory);
  const base = () => (external || local.url).replace(/\/$/, '');

  async function request(route, { token, body, status = 200 } = {}) {
    const headers = token ? { authorization: 'Bearer ' + token } : {};
    const form = body instanceof FormData;
    if (body !== undefined && !form) headers['content-type'] = 'application/json';
    const response = await fetch(base() + route, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined || form ? body : JSON.stringify(body)
    });
    const data = await response.json();
    assert.equal(response.status, status, route + ': ' + (data.error || response.status));
    return data;
  }

  async function connect(token, url = base()) {
    const socket = io(url, { auth: { token }, transports: ['websocket'], autoConnect: false, reconnection: false, forceNew: true });
    sockets.push(socket);
    const ready = nextEvent(socket, 'connect');
    socket.connect();
    await ready;
    return socket;
  }

  const suffix = randomUUID();
  const profile = {
    fullName: 'Fictional Test Advocate', email: suffix + '@example.invalid', password: suffix, confirmPassword: suffix,
    phone: '0000000000', barCouncilNumber: 'TEST-' + suffix, experience: '2', education: 'Test LLB',
    courtsPracticing: 'Fictional practice', consultationFee: '0', city: 'Pune', state: 'Maharashtra',
    bio: 'Fictional integration test profile', languages: 'English,Hindi', specializations: 'Civil Law'
  };
  const registration = new FormData();
  for (const [key, value] of Object.entries(profile)) registration.set(key, value);
  const registered = await request(auth + '/register', { body: registration, status: 201 });
  const advocate = await request(auth + '/login', { body: { email: profile.email, password: profile.password } });
  const advocateId = registered.advocate.id;
  assert.equal(advocate.advocate.id, advocateId);
  const createVisitor = name => request(chat + '/visitors', { body: { name }, status: 201 });
  const visitor = await createVisitor('Fictional Client');
  const outsider = await createVisitor('Another Fictional Client');
  const clientSocket = await connect(visitor.token);
  const online = nextEvent(clientSocket, 'advocate-status-update', event => event.advocateId === advocateId && event.isOnline);
  const advocateSocket = await connect(advocate.token, peer || base());
  await online;
  const listed = await request(chat + '/advocates', { token: visitor.token });
  const listing = listed.advocates.find(person => person.id === advocateId);
  assert.equal(listing?.is_online, true);

  const opened = nextEvent(advocateSocket, 'new-consultation', event => event.user_id === visitor.visitor.id);
  const session = await request(chat + '/consultations/start', { token: visitor.token, body: { advocateId, consultationType: 'chat' } });
  const id = session.consultationId;
  assert.equal((await opened).consultationId, id);
  const messages = chat + '/consultations/' + id + '/messages';
  if (peer) {
    const typing = nextEvent(advocateSocket, 'user-typing', value => value.consultationId === id);
    await request(chat + '/consultations/' + id + '/typing', { token: visitor.token, body: { typing: true } });
    await typing;
    const reply = await fetch(peer + messages, { headers: { authorization: 'Bearer ' + advocate.token } });
    assert.equal(reply.status, 200);
    assert.deepEqual((await reply.json()).typing, [{ id: visitor.visitor.id, name: visitor.visitor.name }]);
  }
  const fromClient = 'Could we discuss this fictional lease?';
  const fromAdvocate = 'Yes, which part of the fictional lease?';
  async function send(sender, recipient, message, role, language) {
    const incoming = nextEvent(recipient, 'new-message', event => event.consultationId === id && event.senderType === role);
    const result = await request(chat + '/messages', { token: sender.token, body: { consultationId: id, message, messageType: 'text', language } });
    const event = await incoming;
    assert.equal(event.id, result.message.id);
    assert.equal(event.senderType, role);
    assert.equal(event.message, message);
    assert.equal(event.language, language);
    assert.equal(result.message.language, language);
  }
  await send(visitor, advocateSocket, fromClient, 'user', 'en-IN');
  await send(advocate, clientSocket, fromAdvocate, 'advocate');
  await request(messages, { token: outsider.token, status: 404 });
  await request(chat + '/messages', { token: outsider.token, body: { consultationId: id, message: 'unrelated' }, status: 404 });

  const ack = (socket, event, data) => socket.timeout(15000).emitWithAck(event, data);
  const outsiderSocket = await connect(outsider.token);
  const secondDevice = await connect(advocate.token, peer || base());
  const envelope = () => ({ consultationId: id, callId: randomUUID() });

  await t.test('only the two devices on an accepted audio call can exchange signaling', async () => {
    assert.equal((await ack(outsiderSocket, 'join-consultation', id)).success, false);
    assert.equal((await ack(outsiderSocket, 'call-invite', envelope())).ok, false);
    assert.equal((await ack(clientSocket, 'join-consultation', id)).success, true);
    assert.equal((await ack(clientSocket, 'call-invite', envelope())).ok, false);
    for (const device of [advocateSocket, secondDevice]) {
      assert.equal((await ack(device, 'join-consultation', id)).success, true);
    }

    let call = envelope();
    const ringing = nextEvent(secondDevice, 'call-invite');
    const invite = await ack(clientSocket, 'call-invite', call);
    assert.equal(invite.ok, true);
    assert.ok(Array.isArray(invite.iceServers));
    assert.deepEqual(await ringing, call);
    assert.equal((await ack(advocateSocket, 'call-invite', envelope())).ok, false);
    assert.equal((await ack(clientSocket, 'call-accept', call)).ok, false);
    assert.equal((await ack(clientSocket, 'call-signal', { ...call, candidate: { candidate: '' } })).ok, false);
    const cancelled = nextEvent(advocateSocket, 'call-end');
    assert.equal((await ack(clientSocket, 'call-end', call)).ok, true);
    assert.equal((await cancelled).reason, 'cancelled');
    assert.equal((await ack(clientSocket, 'call-invite', call)).ok, false);
    assert.equal((await ack(advocateSocket, 'call-accept', call)).ok, false);

    call = envelope();
    assert.equal((await ack(clientSocket, 'call-invite', call)).ok, true);
    const declined = nextEvent(clientSocket, 'call-end');
    assert.equal((await ack(secondDevice, 'call-decline', call)).ok, true);
    assert.equal((await declined).reason, 'declined');

    call = envelope();
    assert.equal((await ack(clientSocket, 'call-invite', call)).ok, true);
    const accepted = nextEvent(clientSocket, 'call-accept');
    const dismissed = nextEvent(advocateSocket, 'call-end');
    const pickedUp = await ack(secondDevice, 'call-accept', call);
    assert.equal(pickedUp.ok, true);
    assert.ok(Array.isArray(pickedUp.iceServers));
    assert.deepEqual(await accepted, call);
    assert.equal((await dismissed).reason, 'answered-elsewhere');
    assert.equal((await ack(advocateSocket, 'call-accept', call)).ok, false);

    const offer = { description: { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' } };
    const ice = { candidate: { candidate: 'candidate:1 1 udp 1 127.0.0.1 10000 typ host', sdpMid: '0', sdpMLineIndex: 0 } };
    for (const device of [advocateSocket, outsiderSocket]) {
      assert.equal((await ack(device, 'call-signal', { ...call, ...ice })).ok, false);
      assert.equal((await ack(device, 'call-end', call)).ok, false);
    }
    let leaked = false;
    const leak = () => { leaked = true; };
    advocateSocket.on('call-signal', leak);
    outsiderSocket.on('call-signal', leak);
    const offerAtPeer = nextEvent(secondDevice, 'call-signal');
    assert.equal((await ack(clientSocket, 'call-signal', { ...call, ...offer })).ok, true);
    assert.deepEqual(await offerAtPeer, { ...call, ...offer });
    const iceAtCaller = nextEvent(clientSocket, 'call-signal');
    assert.equal((await ack(secondDevice, 'call-signal', { ...call, ...ice })).ok, true);
    assert.deepEqual(await iceAtCaller, { ...call, ...ice });
    const lost = nextEvent(clientSocket, 'call-end');
    secondDevice.disconnect();
    assert.equal((await lost).reason, 'disconnected');

    // Acknowledgements flush earlier packets on these individual transports.
    await ack(advocateSocket, 'join-consultation', id);
    await ack(outsiderSocket, 'join-consultation', id);
    assert.equal(leaked, false);
    advocateSocket.off('call-signal', leak);
    outsiderSocket.off('call-signal', leak);
  });

  const finalCall = envelope();
  assert.equal((await ack(advocateSocket, 'call-invite', finalCall)).ok, true);
  assert.equal((await ack(clientSocket, 'call-accept', finalCall)).ok, true);
  const hangup = nextEvent(advocateSocket, 'call-end');
  const ended = nextEvent(clientSocket, 'consultation-ended', event => event.consultationId === id);
  await request(chat + '/consultations/' + id + '/end', { token: advocate.token, body: {} });
  await ended;
  assert.equal((await hangup).reason, 'consultation-ended');
  assert.equal((await ack(clientSocket, 'call-invite', envelope())).ok, false);
  const offline = nextEvent(clientSocket, 'advocate-status-update', event => event.advocateId === advocateId && !event.isOnline);
  const revoked = nextEvent(advocateSocket, 'disconnect');
  await request(auth + '/logout', { token: advocate.token, body: {} });
  await Promise.all([revoked, offline]);
  await request(auth + '/me', { token: advocate.token, status: 401 });
  clientSocket.disconnect();

  if (local) {
    await local.stop();
    local = await startLocal(directory);
  }
  const restored = await request(messages, { token: visitor.token });
  assert.equal(restored.status, 'completed');
  assert.deepEqual(restored.messages.map(message => message.language), ['en-IN', undefined]);
  assert.deepEqual(restored.messages.map(message => message.message), [fromClient, fromAdvocate]);
  const { chatHistory } = await request(chat + '/user-chat-history', { token: visitor.token });
  assert.equal(chatHistory.find(room => room.consultation_id === id)?.message_count, 2);
  await request(chat + '/messages', { token: visitor.token, body: { consultationId: id, message: 'after end' }, status: 409 });
});
