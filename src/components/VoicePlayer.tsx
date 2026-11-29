import React, { useEffect, useRef, useState } from 'react';
import { useTTS } from '../contexts/ttsContext';

interface VoicePlayerProps { text: string; language?: string; index?: number; }
let stopActive: (() => void) | undefined;

const VoicePlayer: React.FC<VoicePlayerProps> = ({ text, language = 'en' }) => {
  const { ttsEnabled } = useTTS();
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState('');
  const stopRef = useRef<(() => void) | undefined>();
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    window.speechSynthesis?.getVoices(); // Some browsers populate the list after the first request.
    return () => { stopRef.current?.(); };
  }, [language, ttsEnabled]);

  function play() {
    stopActive?.();
    setNotice('');
    if (!ttsEnabled || !text.trim()) return;
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setNotice('Voice playback is unavailable in this browser.');
      return;
    }
    const synth = window.speechSynthesis;
    const locale = language.includes('-') ? language : language + '-IN';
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
    const stop = () => {
      active = false;
      stopRef.current = undefined;
      stopActive = undefined;
      utteranceRef.current = null;
      synth.cancel();
      setPlaying(false);
    };
    stopRef.current = stop;
    stopActive = stop;
    setPlaying(true);
    function speak(index: number) {
      if (!active) return;
      if (index === chunks.length) { stop(); return; }
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utteranceRef.current = utterance;
      utterance.lang = locale;
      if (selected) utterance.voice = selected;
      utterance.onend = () => speak(index + 1);
      utterance.onerror = () => {
        if (!active) return;
        stop();
        setNotice('Voice playback could not start. Check the speech voices installed for ' + locale + '.');
      };
      synth.speak(utterance);
    }
    speak(0);
  }

  return <span className="inline-flex flex-wrap items-center gap-1">
    <button type="button" disabled={!ttsEnabled || !text.trim()} aria-label={playing ? 'Stop voice playback' : 'Play voice'}
      title={playing ? 'Stop voice playback' : 'Play voice'} className="rounded-full p-1 text-gray-600 hover:text-blue-700"
      onClick={playing ? () => stopRef.current?.() : play}>{playing ? '⏹' : '🔊'}</button>
    {notice && <span role="status" className="rounded bg-white px-1 text-xs text-gray-700">{notice}</span>}
  </span>;
};

export default VoicePlayer;
