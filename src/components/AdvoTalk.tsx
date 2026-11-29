import { useEffect, useRef, useState } from 'react';
import { MapPin, MessageCircle, RefreshCw, Search, Star, Trash2, User, Wifi, WifiOff, X } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import ChatHeader from './ChatHeader';
import { API_BASE_URL } from '../services/api';
import LocalizedText from './LocalizedText';
import AdvoTalkRoom, { type Consultation } from './AdvoTalkRoom';
import { getVisitor, openAdvoSocket, visitorRequest } from '../services/advoTalk';

type Advocate = {
  id: string; full_name: string; city?: string; state?: string; bio?: string;
  profile_photo_url?: string; specializations: string[]; languages: string[];
  consultation_fee: number; is_online: boolean; rating: number; total_consultations: number;
  experience?: number; bar_council_number?: string; education?: string; courts_practicing?: string | string[];
  reviews?: { user_name?: string; review_text: string; rating: number; review_date?: string }[];
};
type HistoryItem = {
  consultation_id: string; advocate_id: string; advocate_name: string; advocate_photo_url?: string;
  advocate_is_online: boolean; advocate_rating?: number; consultation_status: string;
  message_count: number; last_message: string; last_message_time?: string; started_at?: string;
};
const specialties = ['Criminal Law', 'Civil Law', 'Corporate Law', 'Family Law', 'Property Law', 'Labor Law', 'Tax Law', 'Constitutional Law'];
const languages = ['English', 'Hindi', 'Bengali', 'Telugu', 'Tamil', 'Marathi', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Urdu'];
const base = '/api/advocate-chat';
const card = 'rounded-2xl border border-gray-100 bg-white p-6 shadow-lg';
const outline = 'rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const problem = (err: unknown) => err instanceof Error ? err.message : 'Could not load AdvoTalk. Please try again.';

function Avatar({ name, photo, online }: { name: string; photo?: string; online?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = photo?.startsWith('/api/') ? API_BASE_URL + photo : photo;
  useEffect(() => setFailed(false), [photo]);
  return <div className="relative h-14 w-14 shrink-0 sm:h-16 sm:w-16">
    {photo && !failed ? <img src={src} referrerPolicy="no-referrer" onError={() => setFailed(true)} alt={name} className="h-full w-full rounded-2xl object-cover" /> :
      <div className="flex h-full w-full items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 text-white"><User size={28} /></div>}
    {online && <span title="Online" className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-white bg-green-500" />}
  </div>;
}

function Profile({ advocate, close, start, busy }: { advocate: Advocate; close: () => void; start: () => void; busy: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<'Overview' | 'Documents' | 'Reviews'>('Overview');
  const [reviews, setReviews] = useState<NonNullable<Advocate['reviews']>>([]);
  const [reviewState, setReviewState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (tab !== 'Reviews') return;
    let active = true;
    setReviewState('loading');
    visitorRequest(base + '/advocates/' + encodeURIComponent(advocate.id) + '/reviews')
      .then(result => { if (active) { setReviews(result.reviews || []); setReviewState('ready'); } })
      .catch(() => { if (active) setReviewState('error'); });
    return () => { active = false; };
  }, [advocate.id, tab]);
  useEffect(() => { const el = box.current; el?.showModal(); return () => el?.close(); }, []);
  const rows = [
    ['Experience', advocate.experience !== undefined ? advocate.experience + ' years' : ''],
    ['Bar Council', advocate.bar_council_number], ['Education', advocate.education],
    ['Specializations', advocate.specializations?.join(', ')], ['Languages', advocate.languages?.join(', ')],
    ['Courts Practicing', Array.isArray(advocate.courts_practicing) ? advocate.courts_practicing.join(', ') : advocate.courts_practicing]
  ];
  return <dialog ref={box} onCancel={close} aria-label="Advocate profile" className="w-[min(94vw,38rem)] rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/50">
    <div className="max-h-[85vh] space-y-5 overflow-auto p-6">
      <div className="flex items-start gap-4"><Avatar name={advocate.full_name} photo={advocate.profile_photo_url} online={advocate.is_online} />
        <div className="flex-1"><h2 className="text-xl font-semibold">{advocate.full_name}</h2><p className="text-sm text-gray-600">{[advocate.city, advocate.state].filter(Boolean).join(', ')}</p><p className="text-sm">{advocate.is_online ? 'Online' : 'Offline'}</p></div>
        <button onClick={close} type="button" aria-label="Close profile" className="rounded p-2 hover:bg-gray-100"><X size={20} /></button>
      </div>
      <div className="flex gap-2 border-b pb-3">{(['Overview', 'Documents', 'Reviews'] as const).map(name => <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)} className={name === tab ? primary : outline}><LocalizedText text={name} /></button>)}</div>
      {tab === 'Overview' && <>{advocate.bio && <section><h3 className="font-semibold"><LocalizedText text="About" /></h3><p>{advocate.bio}</p></section>}
      <section><h3 className="font-semibold"><LocalizedText text="Professional Details" /></h3><dl className="mt-2 space-y-2">
        {rows.filter(([, value]) => value).map(([label, value]) => <div key={label} className="grid grid-cols-[8rem_1fr] gap-2 text-sm"><dt className="text-gray-600">{label}</dt><dd>{value}</dd></div>)}
      </dl></section></>}
      {tab === 'Documents' && <section><h3 className="font-semibold"><LocalizedText text="Uploaded Documents" /></h3><p className="text-sm text-gray-600"><LocalizedText text="Registration documents are private. This profile has no public documents." /></p></section>}
      {tab === 'Reviews' && <section><h3 className="font-semibold"><LocalizedText text="Client Reviews" /></h3>
        {reviewState !== 'ready' ? <p role="status">{reviewState === 'loading' ? 'Loading reviews…' : 'Could not load reviews.'}</p> : reviews.length ? reviews.map((review, i) => <p className="mt-2 text-sm" key={i}>{review.user_name} · {review.rating}/5 — {review.review_text}</p>) : <p className="text-sm text-gray-500"><LocalizedText text="No reviews yet" /></p>}
      </section>}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4"><span className="mr-auto text-sm">₹{Number(advocate.consultation_fee) || 0} per consultation</span>
        <button className={outline} onClick={close}><LocalizedText text="Close" /></button><button onClick={start} disabled={!advocate.is_online || busy} className={primary}><LocalizedText text="Start Consultation" /></button>
      </div>
    </div>
  </dialog>;
}

export default function AdvoTalk({ onNavigate }: { onNavigate: (section: string) => void }) {
  const [view, setView] = useState<'list' | 'history'>('list');
  const [advocates, setAdvocates] = useState<Advocate[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [room, setRoom] = useState<Consultation | null>(null);
  const [profile, setProfile] = useState<Advocate | null>(null);
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [language, setLanguage] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [revision, setRevision] = useState(0);
  const [authAttempt, setAuthAttempt] = useState(0);
  const startingRef = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    let active = true;
    let connection: Socket | undefined;
    const lifetime = new AbortController();
    mounted.current = true;
    const refresh = () => { if (active) setRevision(n => n + 1); };
    async function setup() {
      try {
        let visitorId = (await getVisitor()).id;
        if (!active) return;
        setReady(true);
        connection = await openAdvoSocket('visitor', lifetime.signal);
        if (!active) { connection.disconnect(); return; }
        setSocket(connection);
        setConnected(connection.connected);
        connection.on('connect', async () => {
          if (!active) return;
          setConnected(true);
          try {
            const visitor = await getVisitor();
            if (!active) return;
            if (visitor.id !== visitorId) {
              visitorId = visitor.id;
              setRoom(null); setHistory([]); setProfile(null);
            }
            refresh();
          } catch (err) { if (active) setError(problem(err)); }
        });
        connection.on('disconnect', () => setConnected(false));
        for (const name of ['advocate-status-update', 'advocate-deleted', 'new-consultation', 'consultation-ended']) connection.on(name, refresh);
      } catch (err) {
        if (active) { setError(problem(err)); setLoading(false); }
      }
    }
    void setup();
    return () => { active = false; mounted.current = false; lifetime.abort(); connection?.disconnect(); };
  }, [authAttempt]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const query = new URLSearchParams();
    if (specialty) query.set('specialization', specialty);
    if (language) query.set('language', language);
    if (onlineOnly) query.set('isOnline', 'true');
    async function refresh() {
      try {
        const [people, previous] = await Promise.all([
          visitorRequest(base + '/advocates?' + query.toString()),
          view === 'history' ? visitorRequest(base + '/user-chat-history') : Promise.resolve(null)
        ]);
        if (!active) return;
        setAdvocates(people.advocates || []);
        if (previous) setHistory(previous.chatHistory || []);
        setError('');
      } catch (err) { if (active) setError(problem(err)); }
      finally { if (active) setLoading(false); }
    }
    void refresh();
    const timer = setInterval(() => { if (!connected || view === 'history') void refresh(); }, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [ready, specialty, language, onlineOnly, view, revision, connected]);

  function reload() {
    setLoading(true);
    if (!ready) setAuthAttempt(n => n + 1);
    else setRevision(n => n + 1);
  }

  async function begin(advocate: Advocate) {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setError('');
    try {
      const result = await visitorRequest(base + '/consultations/start', {
        method: 'POST', body: JSON.stringify({ advocateId: advocate.id, consultationType: 'chat' })
      });
      if (!mounted.current) return;
      setProfile(null);
      setRoom({ id: String(result.consultation?.id ?? result.consultationId), name: advocate.full_name, advocateId: String(advocate.id), online: advocate.is_online, status: result.consultation?.status || 'active' });
    } catch (err) { if (mounted.current) { setProfile(null); setError(problem(err)); } }
    finally { startingRef.current = false; if (mounted.current) setStarting(false); }
  }

  async function openProfile(advocate: Advocate) {
    try {
      const result = await visitorRequest(base + '/advocates/' + encodeURIComponent(advocate.id));
      if (mounted.current) setProfile(result.advocate || advocate);
    } catch (err) { if (mounted.current) setError(problem(err)); }
  }

  async function removeHistory(id: string) {
    if (!window.confirm('Remove this consultation from your chat history?')) return;
    try {
      await visitorRequest(base + '/user-chat-history/' + encodeURIComponent(id), { method: 'DELETE' });
      setRevision(n => n + 1);
    } catch (err) { setError(problem(err)); }
  }

  const term = search.toLowerCase().trim();
  const filtered = advocates.filter(person => [person.full_name, ...(person.specializations || [])].some(value => value.toLowerCase().includes(term)));
  const selectStyle = 'rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500';
  return <div className="min-h-screen bg-gradient-to-br from-[#e0f2ff] via-white to-[#f3e8ff] px-4 py-12">
    <div className="mx-auto w-full max-w-7xl space-y-6 sm:px-6 lg:px-8">
      <ChatHeader title="Connect with Legal Experts" subtitle="Start a live text consultation with a registered advocate." />
      {room ? <AdvoTalkRoom key={room.id} room={room} socket={socket} connected={connected} onBack={() => { setRoom(null); setRevision(n => n + 1); }} /> : <>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-4 text-sm shadow-sm">
          <span role="status" className={'inline-flex items-center gap-2 ' + (connected ? 'text-green-700' : 'text-gray-600')}>{connected ? <Wifi size={19} /> : <WifiOff size={19} />}<LocalizedText text={connected ? 'Connected - Real-time updates active' : 'Connecting to live chat…'} /></span>
          <span>{advocates.filter(p => p.is_online).length} advocates online</span>
        </div>
        <div className="flex gap-2 rounded-2xl bg-white p-4 shadow-lg">
          {(['list', 'history'] as const).map(tab => <button key={tab} onClick={() => setView(tab)} aria-pressed={view === tab} className={'flex-1 rounded-lg py-2 text-sm font-medium ' + (view === tab ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700')}><LocalizedText text={tab === 'list' ? 'Find Advocates' : 'Chat History'} /></button>)}
        </div>
        {view === 'list' && <div className={card + ' flex flex-wrap items-center gap-3'}>
          <div className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-xl border border-gray-200 px-3"><Search size={18} className="text-gray-500" /><input aria-label="Search advocates" placeholder="Search advocates by name or specialization..." className="min-w-0 flex-1 py-3 text-sm" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <select aria-label="Specialization" value={specialty} onChange={e => setSpecialty(e.target.value)} className={selectStyle}><option value="">All Specializations</option>{specialties.map(x => <option key={x}>{x}</option>)}</select>
          <select aria-label="Advocate language" value={language} onChange={e => setLanguage(e.target.value)} className={selectStyle}><option value="">All Languages</option>{languages.map(x => <option key={x}>{x}</option>)}</select>
          <label className={selectStyle + ' flex items-center gap-2'}><input type="checkbox" checked={onlineOnly} onChange={e => setOnlineOnly(e.target.checked)} /><LocalizedText text="Online Only" /></label>
          <button type="button" onClick={reload} className={primary}><RefreshCw size={15} /><LocalizedText text="Refresh" /></button>
        </div>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error} <button onClick={reload} className="underline">Retry</button></p>}
        {loading ? <p className={card}><LocalizedText text="Loading advocates..." /></p> : view === 'list' ? (
          filtered.length ? <div className="grid gap-5 md:grid-cols-2">{filtered.map(person => <article key={person.id} className={card}>
            <div className="flex items-start gap-3"><Avatar name={person.full_name} photo={person.profile_photo_url} online={person.is_online} /><div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-semibold">{person.full_name}</h2><span className="inline-flex items-center gap-1 text-sm text-gray-600"><Star size={15} className="fill-yellow-500 text-yellow-500" />{Number(person.rating || 0).toFixed(1)} · {person.total_consultations || 0} consultations</span></div>
                <div className="text-right"><b className="text-green-700">₹{Number(person.consultation_fee) || 0}</b><p className="text-xs text-gray-500">per consultation</p></div></div>
              <p className="mt-2 flex items-center gap-1 text-sm text-gray-600"><MapPin size={15} />{[person.city, person.state].filter(Boolean).join(', ')}</p>
              <div className="my-2 flex flex-wrap gap-1">{person.specializations?.map(x => <span key={x} className="rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-700">{x}</span>)}</div>
              <p className="line-clamp-2 text-sm text-gray-600">{person.bio}</p><p className="mt-2 text-xs text-gray-600">{person.languages?.join(' · ')}</p>
            </div></div>
            <div className="mt-4 flex flex-wrap justify-end gap-2"><button onClick={() => openProfile(person)} className={outline}><LocalizedText text="View Profile" /></button>
              <button onClick={() => begin(person)} disabled={!person.is_online || starting} className={primary}><MessageCircle size={16} /><LocalizedText text="Chat Now" /></button></div>
          </article>)}</div> : !error && <div className={card + ' text-center'}><h2 className="font-semibold"><LocalizedText text="No advocates found" /></h2><p className="mt-1 text-sm text-gray-600"><LocalizedText text={term || specialty || language || onlineOnly ? 'Try adjusting your search criteria or filters' : 'Advocates who register here appear in this list. Open the advocate portal to come online.'} /></p></div>
        ) : <section className="space-y-3"><h2 className="text-xl font-semibold"><LocalizedText text="Your Chat History" /></h2>
          {!history.length && !error && <div className={card}><LocalizedText text="Start a conversation with an advocate to see your chat history here" /></div>}
          {history.map(item => <article className={card + ' flex flex-wrap items-center gap-4'} key={item.consultation_id}>
            <Avatar name={item.advocate_name} photo={item.advocate_photo_url} online={item.advocate_is_online} />
            <div className="min-w-[10rem] flex-1"><h3 className="font-semibold">{item.advocate_name}</h3><p className="text-sm text-gray-600">{item.message_count} messages · {item.consultation_status}</p><p className="line-clamp-1 text-sm">{item.last_message}</p></div>
            <button onClick={() => setRoom({ id: String(item.consultation_id), advocateId: String(item.advocate_id), online: item.advocate_is_online, name: item.advocate_name, status: item.consultation_status })} className={primary}><LocalizedText text="View Chat" /></button>
            <button type="button" aria-label={'Delete chat history with ' + item.advocate_name} onClick={() => removeHistory(item.consultation_id)} className="p-2 text-red-700"><Trash2 size={17} /></button>
          </article>)}
        </section>}
        <div className="flex flex-wrap justify-center gap-3"><button className={outline} onClick={() => onNavigate('advocate-registration')}><LocalizedText text="Register as an advocate" /></button><button className={outline} onClick={() => onNavigate('advocate-portal')}><LocalizedText text="Advocate Portal" /></button></div>
      </>}
      {profile && <Profile advocate={profile} busy={starting} close={() => setProfile(null)} start={() => begin(profile)} />}
    </div>
  </div>;
}
