import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Briefcase, Eye, EyeOff, LogOut, MessageCircle, Scale, UserRound, X } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import AdvoTalkCall from './AdvoTalkCall';
import { AdvoTalkSpeech, ReadMessage, VoiceComposer } from './AdvoTalkSpeech';
import LocalizedText from './LocalizedText';
import { advoRequest, advocateRequest, clearAdvocateSession, getAdvocateSession, openAdvoSocket, saveAdvocateSession } from '../services/advoTalk';

type Props = { onNavigate: (section: string) => void };
type Advocate = { id: string; full_name: string; rating?: number; consultation_fee?: number };
type Consultation = { id: string; user_name: string; status: 'active' | 'completed'; started_at: string; fee_amount?: number; last_message?: string };
type ChatMessage = { id: string; sender_type: 'user' | 'advocate'; message: string; language?: string; created_at: string };
type RoomEvent = { consultationId?: string; userType?: string };
const primaryButton = 'rounded-xl bg-purple-600 px-5 py-3 font-medium text-white hover:bg-purple-700 disabled:opacity-50';
const inputStyle = 'mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-200';
function reason(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }
function json(method: string, data?: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined };
}

function SignIn({ onClose, onSuccess }: { onClose: () => void; onSuccess: (profile: Advocate) => void }) {
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [visible,setVisible] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); if (busy) return;
    setError(''); setBusy(true);
    try {
      const data = await advoRequest('/api/advocate-auth/login', json('POST',{ email: email.trim(),password }));
      saveAdvocateSession({token:data.token, advocate:data.advocate});
      onSuccess(data.advocate);
    } catch (failure) { setError(reason(failure)); } finally { setBusy(false); }
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
    <section aria-modal="true" role="dialog" aria-labelledby="adv-login" className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
      <div className="mb-5 flex items-center justify-between"><h2 id="adv-login" className="text-2xl font-bold text-gray-900"><LocalizedText text="Advocate Login" /></h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="rounded-full p-2 hover:bg-gray-100"><X size={20}/></button></div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium"><LocalizedText text="Email Address" /><input className={inputStyle} name="email" autoComplete="username" type="email" required autoFocus value={email} onChange={e=>setEmail(e.target.value)} /></label>
        <label className="block text-sm font-medium"><LocalizedText text="Password" /><span className="relative block"><input className={inputStyle} name="password" autoComplete="current-password" type={visible?'text':'password'} required value={password} onChange={e=>setPassword(e.target.value)} />
          <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)} className="absolute right-3 top-5 text-gray-500">{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className={primaryButton+' w-full'} type="submit"><LocalizedText text={busy?'Signing in…':'Sign In'} /></button>
      </form>
    </section>
  </div>;
}

function Dashboard({ profile, onLogout }: { profile: Advocate; onLogout: () => void }) {
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [room, setRoom] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesReady, setMessagesReady] = useState(false);
  const [callBusy, setCallBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [connected, setConnected] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [clientTyping, setClientTyping] = useState(false);
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');
  const roomRef = useRef<string | null>(null);
  const typingUntil = useRef<ReturnType<typeof setTimeout>>();
  const remoteTypingUntil = useRef<ReturnType<typeof setTimeout>>();
  const listSequence = useRef(0);
  const messageSequence = useRef(0);
  const tail = useRef<HTMLDivElement>(null);
  const selected = consultations.find(c => c.id === room);
  const refreshList = useCallback(async () => {
    const sequence = ++listSequence.current;
    try {
      const data = await advocateRequest('/api/advocate-chat/consultations');
      if (sequence === listSequence.current) setConsultations(data.consultations);
    } catch (failure) { if(sequence === listSequence.current) setError(reason(failure)); }
  },[]);
  const refreshMessages = useCallback(async (id: string) => {
    const sequence = ++messageSequence.current;
    try {
      const data = await advocateRequest('/api/advocate-chat/consultations/'+encodeURIComponent(id)+'/messages');
      if (sequence === messageSequence.current && roomRef.current === id) {
        setMessages(data.messages);
        setMessagesReady(true);
      }
    } catch (failure) { if(sequence === messageSequence.current && roomRef.current === id) setError(reason(failure)); }
  },[]);
  useEffect(()=>{
    let active = true;
    let client: Socket | undefined;
    const onChange = () => { if(active) { void refreshList(); if(roomRef.current) void refreshMessages(roomRef.current); } };
    const onConnect = () => { if(active) { setConnected(true); if(roomRef.current) client?.emit('join-consultation',roomRef.current); onChange(); } };
    const onTyping = (event: RoomEvent) => {
      if(event?.consultationId !== roomRef.current || event?.userType !== 'user') return;
      clearTimeout(remoteTypingUntil.current); setClientTyping(true); remoteTypingUntil.current=setTimeout(()=>setClientTyping(false),3000);
    };
    const onStopTyping = (event: RoomEvent) => { if(event?.consultationId === roomRef.current && event?.userType === 'user') { clearTimeout(remoteTypingUntil.current); setClientTyping(false); } };
    void refreshList();
    openAdvoSocket('advocate').then(s => {
      if(!active){s.disconnect();return;}
      client = s; setSocket(s);
      s.on('connect',onConnect).on('disconnect',()=>setConnected(false)).on('connect_error',()=>setConnected(false));
      s.on('new-consultation',onChange).on('new-message',onChange).on('consultation-ended',onChange);
      s.on('user-typing',onTyping).on('user-stopped-typing',onStopTyping);
      if(s.connected) onConnect();
    }).catch(()=>{ if(active)setConnected(false); });
    const fallback=setInterval(()=>{ if(!client?.connected) onChange(); },5000);
    return ()=>{active=false; ++listSequence.current; ++messageSequence.current; clearInterval(fallback); clearTimeout(typingUntil.current); clearTimeout(remoteTypingUntil.current); client?.removeAllListeners(); client?.disconnect(); };
  },[profile.id,refreshList,refreshMessages]);
  useEffect(()=>{tail.current?.scrollIntoView({block:'nearest'});},[messages.length]);
  function showRoom(next: string | null) {
    if(roomRef.current) {socket?.emit('typing-stop',{consultationId:roomRef.current});socket?.emit('leave-consultation',roomRef.current);}
    clearTimeout(typingUntil.current); clearTimeout(remoteTypingUntil.current); ++messageSequence.current;
    roomRef.current=next; setRoom(next); setMessages([]); setMessagesReady(false); setDraft(''); setClientTyping(false); setError('');
    if(next){socket?.emit('join-consultation',next); void refreshMessages(next);}
  }
  function updateDraft(value: string) {
    setDraft(value); clearTimeout(typingUntil.current);
    if(!room)return;
    socket?.emit(value.trim()?'typing-start':'typing-stop',{consultationId:room});
    if(value.trim())typingUntil.current=setTimeout(()=>socket?.emit('typing-stop',{consultationId:room}),1100);
  }
  async function send(e: FormEvent, language: string) {
    e.preventDefault();
    if(!room || !draft.trim() || sending || selected?.status!=='active')return;
    const id=room; const sent=draft.trim(); setError(''); setSending(true);
    try {
      await advocateRequest('/api/advocate-chat/messages',json('POST',{consultationId:id,message:sent,language,messageType:'text'}));
      if(roomRef.current===id){setDraft(''); socket?.emit('typing-stop',{consultationId:id}); await refreshMessages(id);}
      void refreshList();
    } catch(failure){if(roomRef.current===id)setError(reason(failure));} finally{setSending(false);}
  }
  async function endRoom() {
    if(!room || ending)return;
    setEnding(true); setError('');
    try { await advocateRequest('/api/advocate-chat/consultations/'+encodeURIComponent(room)+'/end',json('POST')); await refreshList(); }
    catch(failure){setError(reason(failure));} finally{setEnding(false);}
  }
  async function logout(){
    try{await advocateRequest('/api/advocate-auth/logout',json('POST'));clearAdvocateSession();onLogout();}
    catch(failure){setError(reason(failure));}
  }
  return <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-blue-50 px-4 py-10"><div className="mx-auto max-w-6xl">
    <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-sm text-gray-600"><LocalizedText text="Welcome back" />{', '+profile.full_name}</p><h1 className="text-3xl font-bold text-gray-900"><LocalizedText text="Advocate Dashboard" /></h1></div>
      <div className="flex items-center gap-4"><span role="status" className={connected?'text-green-700':'text-gray-600'}><LocalizedText text={connected?'Online':'Connecting…'} /></span><button onClick={logout} className="flex gap-2 rounded-lg border bg-white px-4 py-2"><LogOut size={18}/><LocalizedText text="Logout" /></button></div>
    </header>
    {error && <p role="alert" className="my-3 rounded-xl bg-red-50 p-3 text-red-700">{error}</p>}
    {!selected ? <>
      <h2 className="text-xl font-semibold"><LocalizedText text="Active Consultations" /></h2>
      <p className="mb-5 text-gray-600"><LocalizedText text="Manage your client consultations" /></p>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Total Consultations',consultations.length],['Rating',Number(profile.rating)>0?Number(profile.rating).toFixed(1):'—'],['Active Chats',consultations.filter(c=>c.status==='active').length],['Fee per Session','₹'+(Number(profile.consultation_fee)||0)]].map(([label,value])=><div key={label} className="rounded-xl border bg-white p-5 shadow-sm"><span className="text-sm text-gray-600"><LocalizedText text={String(label)} /></span><p className="text-2xl font-bold">{value}</p></div>)}
      </div>
      <section className="overflow-hidden rounded-xl border bg-white shadow-lg"><h3 className="border-b p-5 text-lg font-semibold"><LocalizedText text="Recent Consultations" /></h3>
        {!consultations.length && <div className="p-8 text-center text-gray-500"><MessageCircle className="mx-auto mb-3 text-gray-400"/><LocalizedText text="No consultations yet" /></div>}
        {consultations.map(c=><button key={c.id} className="flex w-full items-center justify-between gap-4 border-b px-5 py-4 text-left hover:bg-gray-50" onClick={()=>showRoom(c.id)}>
          <span className="min-w-0"><span className="block font-semibold">{c.user_name || 'Client'}</span><span className="block truncate text-sm text-gray-600">{c.last_message}</span></span>
          <span className="text-right text-sm"><span className="block">{c.status}</span><time className="text-gray-600">{new Date(c.started_at).toLocaleDateString()}</time></span>
        </button>)}
      </section>
    </> : <AdvoTalkSpeech key={selected.id} messages={messages} ready={messagesReady} self="advocate" callBusy={callBusy} active={selected.status==='active'}>
    <section className="mx-auto flex h-[min(640px,75vh)] flex-col rounded-2xl border bg-white shadow-lg">
      <header className="flex items-center justify-between gap-2 border-b p-4"><div className="flex items-center gap-3"><button type="button" aria-label="Back to consultations" className="rounded-lg p-2 hover:bg-gray-100" onClick={()=>showRoom(null)}><ArrowLeft size={20}/></button><h2 className="font-semibold">{selected.user_name || 'Client'}</h2></div>
        {selected.status==='active' && <button disabled={ending} className="text-sm text-red-700" onClick={endRoom}><LocalizedText text="End consultation" /></button>}</header>
      <AdvoTalkCall socket={socket} consultationId={selected.id} active={selected.status==='active'} onBusyChange={setCallBusy} />
      <div className="flex-1 overflow-y-auto p-4" role="log" aria-live="polite">
        {!messages.length && <p className="py-5 text-center text-gray-500"><LocalizedText text="No messages yet. Start the conversation!" /></p>}
        {messages.map(m=><div key={m.id} className={'mb-3 flex '+(m.sender_type==='advocate'?'justify-end':'justify-start')}><div className={'max-w-[85%] rounded-2xl px-4 py-2 '+(m.sender_type==='advocate'?'bg-purple-600 text-white':'bg-gray-100 text-gray-900')}>
          <p dir="auto" lang={m.language} className="whitespace-pre-wrap break-words">{m.message}</p><time className="text-xs opacity-80">{new Date(m.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>
          {m.sender_type!=='advocate' && <div><ReadMessage message={m} /></div>}
        </div></div>)}
        {clientTyping && <p className="text-sm text-gray-500"><LocalizedText text="Client is typing…" /></p>}<div ref={tail} />
      </div>
      <VoiceComposer draft={draft} update={updateDraft} send={send} sending={sending} ended={selected.status!=='active'} label="Message" />
    </section></AdvoTalkSpeech>}
  </div></div>;
}

export default function AdvoTalkPortal({ onNavigate }: Props) {
  const [profile,setProfile] = useState<Advocate | null>(null);
  const [signIn,setSignIn] = useState(false);
  const [checking,setChecking] = useState(()=>Boolean(getAdvocateSession()));
  const [restoreError,setRestoreError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if(!getAdvocateSession()){setChecking(false); return;}
    let current=true;
    setChecking(true); setRestoreError('');
    advocateRequest('/api/advocate-auth/me').then(data=>{if(current)setProfile(data.advocate);})
      .catch(err=>{if(current){if(err?.status===401 || err?.status===403)clearAdvocateSession();else setRestoreError(reason(err));}})
      .finally(()=>{if(current)setChecking(false);});
    return ()=>{current=false;};
  },[retry]);
  if(checking)return <p className="p-12 text-center" role="status"><LocalizedText text="Opening advocate portal…" /></p>;
  if(profile)return <Dashboard key={profile.id} profile={profile} onLogout={()=>{setProfile(null);setSignIn(false);}} />;
  return <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-blue-50 px-4 py-12">
    <div className="mx-auto max-w-4xl"><header className="mb-12 text-center">
      <span className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-xl"><Scale size={40}/></span>
      <h1 className="mb-4 bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-4xl font-bold text-transparent md:text-5xl"><LocalizedText text="Advocate Portal" /></h1>
      <p className="mx-auto max-w-2xl text-lg text-gray-600"><LocalizedText text="Connect with clients, manage consultations, and provide legal assistance through our advanced platform." /></p>
    </header>
    <div className="mb-10 grid gap-6 md:grid-cols-3">
      {[{label:'Client Chat',desc:'Real-time messaging with clients seeking legal advice',icon:MessageCircle,theme:'bg-blue-600'},{label:'Professional Profile',desc:'Display your practice areas, languages and listed consultation fee.',icon:UserRound,theme:'bg-purple-600'},{label:'Consultations',desc:'Open current and completed conversations with clients.',icon:Briefcase,theme:'bg-green-600'}].map(({label,desc,icon:Icon,theme})=><section key={label} className="rounded-2xl border bg-white p-6 shadow-lg"><span className={'mb-4 flex h-12 w-12 items-center justify-center rounded-xl text-white '+theme}><Icon size={24}/></span><h2 className="mb-2 text-lg font-bold"><LocalizedText text={label} /></h2><p className="text-sm text-gray-600"><LocalizedText text={desc} /></p></section>)}
    </div>
    <section className="rounded-3xl border bg-white p-8 text-center shadow-xl">
      <h2 className="text-2xl font-bold"><LocalizedText text="Ready to start helping clients?" /></h2>
      <p className="my-5 text-gray-600"><LocalizedText text="Sign in to access your advocate dashboard." /></p>
      {restoreError && <div role="alert" className="mb-3 text-sm text-red-700">{restoreError} <button onClick={()=>setRetry(retry+1)} className="underline"><LocalizedText text="Retry" /></button></div>}
      <div className="flex flex-wrap justify-center gap-3"><button className={primaryButton} onClick={()=>setSignIn(true)}><LocalizedText text="Sign In as Advocate" /></button><button className="rounded-xl border px-5 py-3" onClick={()=>onNavigate('advocate-registration')}><LocalizedText text="Register as an Advocate" /></button></div>
    </section></div>
    {signIn && <SignIn onClose={()=>setSignIn(false)} onSuccess={p=>{setProfile(p);setSignIn(false);setRestoreError('');}} />}
  </div>;
}