import { API_BASE_URL } from '../services/api';
import React, { createContext, useContext, useState, useMemo, useEffect, useCallback } from 'react';

interface TranslationContextType {
  language: string;
  setLanguage: (lang: string) => void;
  t: (text: string) => Promise<string>;
  headerTitle: string;
  headerSubtitle: string;
  updateHeaders: (title: string, subtitle: string) => Promise<void>;
}

const defaults = { title: 'Neeti', subtitle: 'Online • Ready to help' };
const TranslationContext = createContext<TranslationContextType>({
  language: 'en', setLanguage: () => {}, t: async text => text,
  headerTitle: defaults.title, headerSubtitle: defaults.subtitle, updateHeaders: async () => {}
});

type Pending = { text: string; finish: (value: string) => void };
const completed = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
const queues = new Map<string, Pending[]>();

async function translateGroup(language: string, group: Pending[]) {
  const texts = group.map(item => item.text);
  let translations: string[] = texts;
  let fallback: boolean[] = texts.map(() => true);
  try {
    const response = await fetch(API_BASE_URL + '/api/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, targetLang: language })
    });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.translations) && data.translations.length === texts.length) {
        translations = data.translations;
        fallback = data.fallback || [];
      }
    }
  } finally {
    group.forEach(({ text, finish }, i) => {
      const key = language + ':' + text;
      inFlight.delete(key);
      const result = translations[i] || text;
      if (!fallback[i]) {
        if (completed.size >= 1500) completed.delete(completed.keys().next().value!);
        completed.set(key, result);
      }
      finish(result);
    });
  }
}

function flush(language: string) {
  const pending = queues.get(language) || [];
  queues.delete(language);
  let group: Pending[] = [];
  let length = 0;
  for (const item of pending) {
    if (group.length && (group.length >= 60 || length + item.text.length > 40000)) {
      void translateGroup(language, group).catch(() => {});
      group = [];
      length = 0;
    }
    group.push(item);
    length += item.text.length;
  }
  if (group.length) void translateGroup(language, group).catch(() => {});
}

const dictionaries = new Map<string, Promise<Record<string, string>>>();
function getDictionary(language: string) {
  const existing = dictionaries.get(language);
  if (existing) return existing;
  const request = fetch(API_BASE_URL + '/api/interface/' + encodeURIComponent(language))
    .then(async res => res.ok ? res.json() : {})
    .catch(() => { dictionaries.delete(language); return {}; });
  dictionaries.set(language, request);
  return request;
}

async function translate(language: string, text: string): Promise<string> {
  if (language === 'en' || !text.trim() || !/[a-z]/i.test(text) || text.length > 40000) return Promise.resolve(text);
  const dictionary = await getDictionary(language);
  if (Object.prototype.hasOwnProperty.call(dictionary, text)) return dictionary[text];
  const key = language + ':' + text;
  if (completed.has(key)) return Promise.resolve(completed.get(key)!);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = new Promise<string>(finish => {
    const queue = queues.get(language);
    if (queue) queue.push({ text, finish });
    else {
      queues.set(language, [{ text, finish }]);
      setTimeout(() => flush(language), 20);
    }
  });
  inFlight.set(key, promise);
  return promise;
}

export const TranslationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState(() => localStorage.getItem('appLanguage') || 'en');
  const [header, setHeader] = useState(defaults);
  useEffect(() => {
    const controller = new AbortController();
    localStorage.setItem('appLanguage', language);
    setHeader(defaults);
    fetch(API_BASE_URL + '/api/chat-header/' + encodeURIComponent(language), { signal: controller.signal })
      .then(async response => { if (response.ok) { const data = await response.json(); if (!controller.signal.aborted) setHeader(data); } })
      .catch(() => {});
    return () => controller.abort();
  }, [language]);
  const t = useCallback((text: string) => translate(language, text), [language]);
  const updateHeaders = useCallback(async (title: string, subtitle: string) => {
    const response = await fetch(API_BASE_URL + '/api/chat-header', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: language, title, subtitle })
    });
    if (response.ok) setHeader({ title, subtitle });
  }, [language]);
  const value = useMemo(() => ({
    language, setLanguage, t, headerTitle: header.title, headerSubtitle: header.subtitle, updateHeaders
  }), [language, t, header, updateHeaders]);
  return <TranslationContext.Provider value={value}>{children}</TranslationContext.Provider>;
};

export const useTranslation = () => useContext(TranslationContext);
