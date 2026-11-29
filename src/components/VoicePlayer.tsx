import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTTS } from '../contexts/ttsContext';
import { speechLocale } from '../services/speech';

interface VoicePlayerProps { text: string; language?: string; index?: number; }
let stopActive: (() => void) | undefined;

// Speech synthesis is shared across the page. Each player only stops audio it owns.
export function useSpeechPlayback() {
  const { ttsEnabled } = useTTS();
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState('');
  const stopRef = useRef<() => void>();
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const supported = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
  const stop = useCallback(() => stopRef.current?.(), []);

  useEffect(() => {
    window.speechSynthesis?.getVoices();
    return stop;
  }, [ttsEnabled, stop]);

  const play = useCallback((text: string, language: string) => {
    stopActive?.();
    setNotice('');
    if (!ttsEnabled || !text.trim()) return;
    if (!supported) {
      setNotice('Voice playback is unavailable in this browser.');
      return;
    }
    const synth = window.speechSynthesis;
    const locale = speechLocale(language);
    const base = locale.split('-')[0].toLowerCase();
    const voices = synth.getVoices();
    const selected = voices.find(v => v.lang.replace(/_/g, '-').toLowerCase() === locale.toLowerCase()) ||
      voices.find(v => v.lang.split(/[-_]/)[0].toLowerCase() === base);
    if (voices.length && !selected) {
      setNotice('Add a ' + locale + ' speech voice on this device to listen.');
      return;
    }
    const chunks = text.match(/.{1,160}(?:[.!?।]\s*|\s+|$)|.{1,160}/gs) || [text];
    let active = true;
    const finish = () => {
      if (!active) return;
      active = false;
      stopRef.current = undefined;
      stopActive = undefined;
      utteranceRef.current = null;
      synth.cancel();
      setPlaying(false);
    };
    const failed = () => {
      if (!active) return;
      finish();
      setNotice('Voice playback could not start. Check the speech voices installed for ' + locale + '.');
    };
    stopRef.current = finish;
    stopActive = finish;
    setPlaying(true);
    function speak(index: number) {
      if (!active) return;
      if (index === chunks.length) { finish(); return; }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utteranceRef.current = utterance;
      utterance.lang = locale;
      if (selected) utterance.voice = selected;
      utterance.onend = () => speak(index + 1);
      utterance.onerror = failed;
      try { synth.speak(utterance); } catch { failed(); }
    }
    speak(0);
  }, [supported, ttsEnabled]);
  return { play, stop, playing, notice, supported, ttsEnabled };
}

const VoicePlayer: React.FC<VoicePlayerProps> = ({ text, language = 'en' }) => {
  const playback = useSpeechPlayback();
  useEffect(() => playback.stop, [language, playback.stop]);
  return <span className="inline-flex flex-wrap items-center gap-1">
    <button type="button" disabled={!playback.ttsEnabled || !text.trim()} aria-label={playback.playing ? 'Stop voice playback' : 'Play voice'}
      title={playback.playing ? 'Stop voice playback' : 'Play voice'} className="rounded-full p-1 text-gray-600 hover:text-blue-700"
      onClick={playback.playing ? playback.stop : () => playback.play(text, language)}>{playback.playing ? '⏹' : '🔊'}</button>
    {playback.notice && <span role="status" className="rounded bg-white px-1 text-xs text-gray-700">{playback.notice}</span>}
  </span>;
};

export default VoicePlayer;
