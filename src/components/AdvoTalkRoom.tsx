import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import AdvoTalkCall from './AdvoTalkCall';
import { AdvoTalkSpeech, ReadMessage, VoiceComposer } from './AdvoTalkSpeech';
import LocalizedText from './LocalizedText';
import { visitorRequest } from '../services/advoTalk';

export type Consultation = {
  id: string;
  name: string;
  advocateId: string;
  online: boolean;
  status: string;
};

type Message = { id: string; sender_type: string; message: string; language?: string; created_at: string };
type RoomEvent = { consultationId?: string; consultation_id?: string; userType?: string; senderType?: string };

export default function AdvoTalkRoom({ room, socket, connected, onBack }: {
  room: Consultation;
  socket: Socket | null;
  connected: boolean;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState(room.status);
  const [online, setOnline] = useState(room.online);
  const [typing, setTyping] = useState(false);
  const [callBusy, setCallBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const sending = useRef(false);
  const pendingSend = useRef<{ text: string; id: string }>();
  const refreshRoom = useRef<() => void>(() => {});
  const typingStop = useRef<ReturnType<typeof setTimeout>>();
  const transcript = useRef<HTMLDivElement>(null);
  const path = '/api/advocate-chat/consultations/' + encodeURIComponent(room.id);
  const ended = ['completed', 'closed', 'ended', 'cancelled'].includes(status);

  useEffect(() => {
    let active = true;
    let issued = 0;
    let typingExpiry: ReturnType<typeof setTimeout>;
    const matches = (event: RoomEvent) => String(event.consultationId ?? event.consultation_id) === room.id;
    async function refresh() {
      const seq = ++issued;
      try {
        const result = await visitorRequest(path + '/messages');
        if (!active || seq !== issued) return;
        setMessages(result.messages);
        if (result.status || result.consultation?.status) setStatus(result.status || result.consultation.status);
        setReady(true);
        setError('');
      } catch (err) {
        if (active && seq === issued) setError(err instanceof Error ? err.message : 'Could not load the conversation.');
      }
    }
    let presenceRevision = 0;
    async function refreshPresence() {
      const request = ++presenceRevision;
      try {
        const data = await visitorRequest('/api/advocate-chat/advocates/' + encodeURIComponent(room.advocateId));
        if (active && request === presenceRevision) setOnline(Boolean(data.advocate?.is_online));
      } catch { /* Retain the last received presence until the next update. */ }
    }
    const onPresence = (data: { advocateId: string; isOnline: boolean }) => {
      if (String(data.advocateId) !== room.advocateId) return;
      presenceRevision++;
      setOnline(data.isOnline);
    };
    const join = () => { socket?.emit('join-consultation', room.id); void refresh(); void refreshPresence(); };
    const onMessage = (event: RoomEvent) => { if (matches(event)) { setTyping(false); void refresh(); } };
    const onEnd = (event: RoomEvent) => { if (matches(event)) { setStatus('completed'); setTyping(false); void refresh(); } };
    const onTyping = (event: RoomEvent) => {
      if (!matches(event) || event.userType !== 'advocate') return;
      setTyping(true);
      clearTimeout(typingExpiry);
      typingExpiry = setTimeout(() => setTyping(false), 4000);
    };
    const onStop = (event: RoomEvent) => {
      if (matches(event) && event.userType === 'advocate') setTyping(false);
    };
    refreshRoom.current = refresh;
    if (socket?.connected) join(); else { void refresh(); void refreshPresence(); }
    socket?.on('connect', join);
    socket?.on('advocate-status-update', onPresence);
    socket?.on('new-message', onMessage);
    socket?.on('consultation-ended', onEnd);
    socket?.on('user-typing', onTyping);
    socket?.on('user-stopped-typing', onStop);
    const fallback = setInterval(() => { if (!socket?.connected) { void refresh(); void refreshPresence(); } }, 4000);
    return () => {
      active = false;
      refreshRoom.current = () => {};
      clearInterval(fallback);
      clearTimeout(typingExpiry);
      clearTimeout(typingStop.current);
      if (socket?.connected) {
        socket.emit('typing-stop', { consultationId: room.id });
        socket.emit('leave-consultation', room.id);
      }
      socket?.off('connect', join);
      socket?.off('advocate-status-update', onPresence);
      socket?.off('new-message', onMessage);
      socket?.off('consultation-ended', onEnd);
      socket?.off('user-typing', onTyping);
      socket?.off('user-stopped-typing', onStop);
    };
  }, [room.id, room.advocateId, path, socket]);

  useEffect(() => {
    const view = transcript.current;
    if (view) view.scrollTop = view.scrollHeight;
  }, [messages.length, typing]);

  function edit(value: string) {
    setDraft(value);
    if (pendingSend.current?.text !== value.trim()) pendingSend.current = undefined;
    if (!socket?.connected) return;
    clearTimeout(typingStop.current);
    if (value.trim()) {
      socket.emit('typing-start', { consultationId: room.id });
      typingStop.current = setTimeout(() => socket.emit('typing-stop', { consultationId: room.id }), 1000);
    } else socket.emit('typing-stop', { consultationId: room.id });
  }

  async function send(event: React.FormEvent, language: string) {
    event.preventDefault();
    if (!draft.trim() || sending.current || ended) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const text = draft.trim();
      pendingSend.current ??= { text, id: crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16))).join('-') };
      await visitorRequest('/api/advocate-chat/messages', {
        method: 'POST', body: JSON.stringify({ consultationId: room.id, message: text, language, messageType: 'text', clientMessageId: pendingSend.current.id })
      });
      edit('');
      refreshRoom.current();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your message.');
    } finally { sending.current = false; setBusy(false); }
  }

  return <AdvoTalkSpeech messages={messages} ready={ready} self="user" callBusy={callBusy} active={!ended}>
    <section aria-label="Consultation chat" className="flex h-[600px] flex-col rounded-2xl bg-white shadow-lg">
    <div className="flex items-center gap-3 border-b border-gray-200 p-4">
      <button type="button" aria-label="Back to AdvoTalk" onClick={onBack} className="rounded-lg p-2 hover:bg-gray-100"><ArrowLeft size={20} /></button>
      <div>
        <h2 className="font-semibold text-gray-800">{room.name}</h2>
        <p className="text-sm text-gray-600">{ended ? 'Consultation completed' : online ? 'Online' : 'Offline'}{connected && ' · Real-time'}</p>
      </div>
    </div>
    <AdvoTalkCall socket={socket} consultationId={room.id} active={!ended} onBusyChange={setCallBusy} />
    <div ref={transcript} role="log" aria-label="Consultation messages" className="flex-1 space-y-4 overflow-y-auto p-4">
      {!ready && !error && <p className="text-center text-gray-500"><LocalizedText text="Loading messages…" /></p>}
      {ready && !messages.length && <div className="py-8 text-center text-gray-500"><MessageCircle className="mx-auto mb-3 h-12 w-12 text-gray-300" /><LocalizedText text="Start your conversation with the advocate" /></div>}
      {messages.map(item => <div key={item.id} className={'flex ' + (item.sender_type === 'user' ? 'justify-end' : 'justify-start')}>
        <div className={'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 sm:max-w-md ' + (item.sender_type === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800')}>
          <p dir="auto" lang={item.language} className="text-sm">{item.message}</p><time className="mt-1 block text-xs opacity-80" dateTime={item.created_at}>{new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          {item.sender_type !== 'user' && <ReadMessage message={item} />}
        </div>
      </div>)}
      {typing && <p role="status" className="text-sm text-gray-500">{room.name} is typing…</p>}
    </div>
    {error && <p role="alert" className="px-4 py-2 text-sm text-red-700">{error} <button onClick={() => refreshRoom.current()} className="underline">Retry</button></p>}
    <VoiceComposer draft={draft} update={edit} send={send} sending={busy} ended={ended} label="Your message" />
    </section>
  </AdvoTalkSpeech>;
}
