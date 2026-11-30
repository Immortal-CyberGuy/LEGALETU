import { io, type Socket } from 'socket.io-client';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth } from '../firebase';
import { API_BASE_URL } from './api';

interface Visitor { id: string; name: string }
interface VisitorSession { token: string; visitor: Visitor }
interface VisitorOwner { key: string; user: FirebaseUser | null }
interface AdvocateSession { token: string; advocate: { id: string; full_name: string; [field: string]: any } }

const advocateKey = 'legalsetu:advotalk:advocate';
const pendingVisitors = new Map<string, Promise<VisitorSession>>();
function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function advoRequest(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(API_BASE_URL + path, { ...options, headers, cache: 'no-store' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new RequestError(response.status, result.error || 'AdvoTalk is unavailable. Please try again.');
  return result;
}
function withToken(options: RequestInit, token: string): RequestInit {
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer ' + token);
  return { ...options, headers };
}

async function visitorOwner(): Promise<VisitorOwner> {
  await auth?.authStateReady();
  const user = auth?.currentUser ?? null;
  return { key: 'legalsetu:advotalk:visitor:' + (user?.uid || 'guest'), user };
}
function checkOwner(owner: VisitorOwner) {
  if (auth?.currentUser?.uid !== owner.user?.uid) throw new RequestError(409, 'The signed-in account changed. Reopen AdvoTalk.');
}
async function getVisitorSession(owner: VisitorOwner): Promise<VisitorSession> {
  checkOwner(owner);
  const stored = read<VisitorSession>(owner.key);
  if (stored?.token && typeof stored.visitor?.id === 'string') {
    const validOwner = owner.user ? stored.visitor.id === 'firebase:' + owner.user.uid : !stored.visitor.id.startsWith('firebase:');
    if (validOwner) return stored;
  }
  const pending = pendingVisitors.get(owner.key);
  if (pending) return pending;
  const create = (async () => {
    const body = owner.user ? { firebaseIdToken: await owner.user.getIdToken() } : {};
    checkOwner(owner);
    const result = await advoRequest('/api/advocate-chat/visitors', { method: 'POST', body: JSON.stringify(body) });
    checkOwner(owner);
    const session = { token: result.token, visitor: result.visitor };
    localStorage.setItem(owner.key, JSON.stringify(session));
    return session;
  })();
  pendingVisitors.set(owner.key, create);
  try { return await create; } finally { pendingVisitors.delete(owner.key); }
}
async function renewVisitor(owner: VisitorOwner, rejectedToken: string) {
  checkOwner(owner);
  if (read<VisitorSession>(owner.key)?.token === rejectedToken) localStorage.removeItem(owner.key);
  return getVisitorSession(owner);
}
export async function getVisitor(): Promise<Visitor> {
  return (await getVisitorSession(await visitorOwner())).visitor;
}
export async function visitorRequest(path: string, options: RequestInit = {}) {
  const owner = await visitorOwner();
  const first = await getVisitorSession(owner);
  checkOwner(owner);
  try {
    const result = await advoRequest(path, withToken(options, first.token));
    checkOwner(owner);
    return result;
  } catch (err) {
    if (!(err instanceof RequestError) || err.status !== 401) throw err;
    const session = await renewVisitor(owner, first.token);
    checkOwner(owner);
    const result = await advoRequest(path, withToken(options, session.token));
    checkOwner(owner);
    return result;
  }
}

export function getAdvocateSession(): AdvocateSession | null { return read<AdvocateSession>(advocateKey); }
export function saveAdvocateSession(session: AdvocateSession) { localStorage.setItem(advocateKey, JSON.stringify(session)); }
export function clearAdvocateSession() { localStorage.removeItem(advocateKey); }
export async function advocateRequest(path: string, options: RequestInit = {}) {
  const session = getAdvocateSession();
  if (!session?.token) throw new RequestError(401, 'Sign in to your advocate account.');
  return advoRequest(path, withToken(options, session.token));
}

export async function openAdvoSocket(role: 'visitor' | 'advocate', signal?: AbortSignal): Promise<Socket> {
  const owner = role === 'visitor' ? await visitorOwner() : null;
  const session = owner ? await getVisitorSession(owner) : getAdvocateSession();
  if (!session?.token) throw new Error('Sign in to connect to AdvoTalk.');
  if (owner) checkOwner(owner);
  signal?.throwIfAborted();
  let token = session.token;
  const socket = io(new URL(API_BASE_URL || window.location.origin, window.location.origin).origin, {
    auth: { token }, transports: ['websocket'], forceNew: true, autoConnect: false
  });
  if (owner) {
    let attempted = false;
    async function recover() {
      if (attempted || signal?.aborted || !owner) return;
      attempted = true;
      try {
        const renewed = await renewVisitor(owner, token);
        if (signal?.aborted) return;
        checkOwner(owner);
        token = renewed.token;
        socket.auth = { token };
        socket.connect();
      } catch { /* REST failures are reported in the visitor UI. */ }
    }
    socket.on('connect', () => { attempted = false; });
    socket.on('connect_error', err => {
      if ((err as Error & { data?: { code?: string } }).data?.code === 'ADVO_SESSION_INVALID') void recover();
    });
    socket.on('disconnect', reason => {
      if (reason === 'io server disconnect') void recover();
    });
  }
  signal?.addEventListener('abort', () => socket.disconnect(), { once: true });
  socket.connect();
  return socket;
}
