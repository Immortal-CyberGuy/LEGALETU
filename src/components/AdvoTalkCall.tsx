import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import LocalizedText from './LocalizedText';
import { callAvailability, openCallControls, type CallView } from '../services/advoTalkCall';

type Props = {
  socket: Socket | null;
  consultationId: string;
  active: boolean;
  onBusyChange: (busy: boolean) => void;
};

const idle: CallView = { phase: 'idle', muted: false, notice: '' };
const progress = {
  incoming: 'Incoming voice call.',
  microphone: 'Waiting for microphone access…',
  ringing: 'Ringing…',
  connecting: 'Connecting audio…',
  connected: 'Voice call connected.'
};
const action = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';

export default function AdvoTalkCall({ socket, consultationId, active, onBusyChange }: Props) {
  const [view, setView] = useState<CallView>(idle);
  const [online, setOnline] = useState(Boolean(socket?.connected));
  const [needsPlay, setNeedsPlay] = useState(false);
  const speaker = useRef<HTMLAudioElement>(null);
  const controls = useRef<ReturnType<typeof openCallControls>>();
  const busyChange = useRef(onBusyChange);
  busyChange.current = onBusyChange;
  const unavailable = callAvailability();

  useEffect(() => {
    setView(idle);
    setOnline(Boolean(socket?.connected));
    setNeedsPlay(false);
    if (!socket || !active) return;
    let mounted = true;
    const playback = (stream: MediaStream | null) => {
      const output = speaker.current;
      if (!output) return;
      output.srcObject = stream;
      if (mounted) setNeedsPlay(false);
      if (stream) void output.play().catch(() => {
        if (mounted && output.srcObject === stream) setNeedsPlay(true);
      });
    };
    const call = openCallControls(socket, consultationId, next => {
      if (mounted) {
        setView(next);
        busyChange.current(next.phase !== 'idle');
      }
    }, playback);
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    socket.on('connect', connected).on('disconnect', disconnected);
    controls.current = call;
    return () => {
      mounted = false;
      socket.off('connect', connected).off('disconnect', disconnected);
      controls.current = undefined;
      call.dispose();
      busyChange.current(false);
    };
  }, [active, consultationId, socket]);

  if (!active) return null;
  const { phase, muted } = view;
  const status = phase === 'idle' ? view.notice || unavailable || (!online ? 'Connect to the consultation to start a call.' : '') : progress[phase];
  return <section aria-label="Voice call" className="flex flex-wrap items-center gap-2 border-b bg-slate-50 px-4 py-2">
    <audio ref={speaker} autoPlay />
    {phase === 'idle' && <button type="button" className={action + ' border border-blue-200 bg-white text-blue-800'} disabled={!online || !!unavailable} onClick={() => void controls.current?.start()}>
      <Phone size={16} aria-hidden="true" /><LocalizedText text="Start voice call" />
    </button>}
    <span role="status" aria-live={phase === 'incoming' ? 'assertive' : 'polite'} className="text-sm text-slate-700">
      {status && <LocalizedText text={status} />}
    </span>
    {phase === 'incoming' && <>
      <button type="button" className={action + ' bg-green-700 text-white'} disabled={!!unavailable} onClick={() => void controls.current?.answer()}>
        <Phone size={16} aria-hidden="true" /><LocalizedText text="Answer call" />
      </button>
      <button type="button" className={action + ' border border-red-200 bg-white text-red-700'} onClick={() => controls.current?.hangup()}>
        <PhoneOff size={16} aria-hidden="true" /><LocalizedText text="Decline" />
      </button>
      {unavailable && <span className="text-sm text-slate-700"><LocalizedText text={unavailable} /></span>}
    </>}
    {(phase === 'connecting' || phase === 'connected') && <button type="button" aria-pressed={muted} className={action + ' border bg-white text-slate-800'} onClick={() => controls.current?.mute()}>
      {muted ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
      <LocalizedText text={muted ? 'Unmute microphone' : 'Mute microphone'} />
    </button>}
    {phase !== 'idle' && phase !== 'incoming' && <button type="button" className={action + ' bg-red-700 text-white'} onClick={() => controls.current?.hangup()}>
      <PhoneOff size={16} aria-hidden="true" /><LocalizedText text="End call" />
    </button>}
    {needsPlay && <button type="button" className={action + ' border bg-white text-slate-800'} onClick={() => void speaker.current?.play().then(() => setNeedsPlay(false)).catch(() => setNeedsPlay(true))}>
      <Volume2 size={16} aria-hidden="true" /><LocalizedText text="Enable call audio" />
    </button>}
  </section>;
}