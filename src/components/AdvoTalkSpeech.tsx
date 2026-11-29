import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Mic, Send, Square, Volume2 } from 'lucide-react';
import { useTranslation } from '../contexts/TranslationContext';
import { languages } from '../services/languages';
import { speechInputError, speechLocale } from '../services/speech';
import LocalizedText from './LocalizedText';
import { useSpeechPlayback } from './VoicePlayer';

type Message = { id: string; sender_type: string; message: string; language?: string };
type RecognitionResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Microphone = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionResult) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void; stop(): void;
};

function useRoomSpeech(messages: Message[], ready: boolean, self: string, callBusy: boolean, active: boolean) {
  const { language: appLanguage } = useTranslation();
  const [chosenLanguage, chooseLanguage] = useState<string>();
  const language = chosenLanguage || appLanguage;
  const { play, stop, playing, supported, ttsEnabled, notice: playbackNotice } = useSpeechPlayback();
  const [readingId, setReadingId] = useState('');
  const [automatic, setAutomatic] = useState(false);
  const [queue, setQueue] = useState<Message[]>([]);
  const previous = useRef<Set<string>>();
  const mic = useRef<Microphone | null>(null);
  const [listening, setListening] = useState(false);
  const [micNotice, setMicNotice] = useState('');
  const browser = window as Window & {
    SpeechRecognition?: new () => Microphone; webkitSpeechRecognition?: new () => Microphone;
  };
  const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  const canRead = ttsEnabled && supported && !callBusy && !listening;
  const stopReading = useCallback(() => {
    stop();
    setQueue([]);
  }, [stop]);
  const abortMic = useCallback(() => {
    const recognition = mic.current;
    if (!recognition) return;
    mic.current = null;
    recognition.onresult = recognition.onerror = recognition.onend = null;
    recognition.abort();
    setListening(false);
  }, []);

  useLayoutEffect(() => {
    if (callBusy || !active) abortMic();
    if (callBusy || !ttsEnabled) stopReading();
  }, [callBusy, active, ttsEnabled, abortMic, stopReading]);
  useLayoutEffect(() => {
    setMicNotice('');
    return () => { abortMic(); stopReading(); };
  }, [language, abortMic, stopReading]);

  useEffect(() => {
    if (!ready) return;
    const seen = previous.current;
    const incoming = messages.filter(message => message.sender_type !== self);
    previous.current = new Set(incoming.map(message => message.id));
    if (!seen || !automatic || !canRead) return;
    const additions = incoming.filter(message => !seen.has(message.id));
    if (additions.length) setQueue(existing => [...existing, ...additions]);
  }, [messages, ready, self, automatic, canRead]);

  useEffect(() => {
    if (!canRead || !automatic || playing || !queue.length) return;
    const next = queue[0];
    setQueue(pending => pending.slice(1));
    setReadingId(next.id);
    play(next.message, next.language || language);
  }, [queue, canRead, automatic, playing, play, language]);

  function toggleAutomatic(enabled: boolean) {
    setAutomatic(enabled);
    if (!enabled) stopReading();
  }

  function read(message: Message) {
    if (!canRead) return;
    const wasPlaying = playing && readingId === message.id;
    stopReading();
    if (wasPlaying) return;
    setReadingId(message.id);
    play(message.message, message.language || language);
  }

  function dictate(draft: string, update: (value: string) => void) {
    if (mic.current) { mic.current.stop(); return; }
    if (!Recognition || callBusy || !active) return;
    stopReading();
    setMicNotice('');
    const recognition: Microphone = new Recognition();
    mic.current = recognition;
    recognition.lang = speechLocale(language);
    recognition.continuous = false;
    recognition.interimResults = false;
    let received = false;
    recognition.onresult = event => {
      if (mic.current !== recognition) return;
      const words = Array.from(event.results, result => result[0]?.transcript?.trim()).filter(Boolean).join(' ');
      if (!words) return;
      received = true;
      const combined = [draft.trimEnd(), words].filter(Boolean).join(' ');
      update(combined.slice(0, 4000));
      setMicNotice(combined.length > 4000 ? 'Message limit reached. Review the draft before sending.' : 'Review your words, then send the message.');
    };
    recognition.onerror = event => {
      if (mic.current !== recognition) return;
      received = true;
      if (event.error !== 'aborted') setMicNotice(speechInputError(event.error));
    };
    recognition.onend = () => {
      if (mic.current !== recognition) return;
      mic.current = null;
      setListening(false);
      if (!received) setMicNotice(speechInputError('no-speech'));
    };
    try { recognition.start(); if (mic.current === recognition) setListening(true); }
    catch { abortMic(); setMicNotice('The microphone could not start. You can type your message.'); }
  }

  return { language, chooseLanguage, listening, dictate, micSupported: Boolean(Recognition),
    read, readingId: playing ? readingId : '', automatic, toggleAutomatic, canRead, callBusy,
    ttsEnabled, supported, micNotice, playbackNotice };
}

const SpeechContext = createContext<ReturnType<typeof useRoomSpeech> | null>(null);
function useVoice() {
  const value = useContext(SpeechContext);
  if (!value) throw new Error('AdvoTalk voice controls require an open conversation.');
  return value;
}

export function AdvoTalkSpeech({ messages, ready, self, callBusy, active, children }: {
  messages: Message[]; ready: boolean; self: 'user' | 'advocate'; callBusy: boolean; active: boolean; children: ReactNode;
}) {
  const voice = useRoomSpeech(messages, ready, self, callBusy, active);
  return <SpeechContext.Provider value={voice}>{children}</SpeechContext.Provider>;
}

export function ReadMessage({ message }: { message: Message }) {
  const voice = useVoice();
  const playing = voice.readingId === message.id;
  return <button type="button" aria-label={playing ? 'Stop reading' : 'Read message aloud'}
    disabled={!voice.canRead} onClick={() => voice.read(message)}
    className="mt-1 inline-flex items-center gap-1 rounded px-1 text-xs text-blue-800 hover:underline disabled:text-gray-500">
    {playing ? <Square size={14}/> : <Volume2 size={14}/>}<LocalizedText text={playing ? 'Stop reading' : 'Listen'} />
  </button>;
}

export function VoiceComposer({ draft, update, send, sending, ended, label }: {
  draft: string; update: (text: string) => void; send: (event: FormEvent, language: string) => void;
  sending: boolean; ended: boolean; label: string;
}) {
  const voice = useVoice();
  const disabledMic = ended || sending || voice.callBusy || !voice.micSupported;
  return <form onSubmit={e => { if (voice.listening) e.preventDefault(); else send(e, voice.language); }}
    className="space-y-2 border-t border-gray-200 p-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-gray-700">
      <label className="inline-flex items-center gap-2"><LocalizedText text="Speech language" />
        <select aria-label="Speech language" className="max-w-36 rounded-lg border bg-white px-2 py-1"
          value={voice.language} disabled={voice.listening} onChange={e => voice.chooseLanguage(e.target.value)}>
          {languages.map(lang => <option key={lang.code} value={lang.code}>{lang.name}</option>)}
        </select>
      </label>
      <label className="inline-flex items-center gap-2">
        <input type="checkbox" aria-label="Read new replies aloud" checked={voice.automatic}
          disabled={!voice.ttsEnabled || !voice.supported || voice.callBusy}
          onChange={e => voice.toggleAutomatic(e.target.checked)} />
        <LocalizedText text="Read new replies aloud" />
      </label>
    </div>
    {ended ? <p className="text-gray-600"><LocalizedText text="This consultation has ended." /></p> :
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={voice.listening ? 'Stop dictation' : 'Dictate message'}
          aria-pressed={voice.listening} disabled={disabledMic} onClick={() => voice.dictate(draft, update)}
          className="inline-flex items-center gap-1 rounded-lg border border-blue-300 px-2 py-2 font-medium text-blue-800 disabled:opacity-50">
          {voice.listening ? <Square size={17}/> : <Mic size={17}/>}<LocalizedText text={voice.listening ? 'Stop' : 'Dictate'} />
        </button>
        <input aria-label={label} dir="auto" lang={voice.language} value={draft} onChange={e => update(e.target.value)} disabled={sending}
          readOnly={voice.listening} maxLength={4000} placeholder="Type your message..."
          className="min-w-20 flex-1 rounded-xl border border-gray-300 px-3 py-2 focus:ring-2 focus:ring-blue-500" />
        <button type="submit" aria-label="Send message" disabled={sending || voice.listening || !draft.trim()}
          className="rounded-xl bg-blue-700 p-2 text-white hover:bg-blue-800 disabled:opacity-50"><Send size={20}/></button>
      </div>}
    <div role="status" className="space-y-1 text-xs text-gray-700">
      {voice.callBusy ? <p><LocalizedText text="Voice chat controls are paused during the call. You can still type." /></p> :
        <>{!ended && !voice.micSupported && <p><LocalizedText text="Dictation is unavailable in this browser. You can type your message." /></p>}
          {voice.listening ? <p><LocalizedText text="Listening. Speak your message." /></p> :
            voice.micNotice && <p><LocalizedText text={voice.micNotice} /></p>}
          {!voice.supported ? <p><LocalizedText text="Voice playback is unavailable in this browser." /></p> :
            !voice.ttsEnabled ? <p><LocalizedText text="Turn on speech output to hear messages." /></p> :
            voice.playbackNotice && <p><LocalizedText text={voice.playbackNotice} /></p>}
        </>}
    </div>
  </form>;
}
