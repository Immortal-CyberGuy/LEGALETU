import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Mic, Upload } from 'lucide-react';
import { useTranslation } from '../../contexts/TranslationContext';
import { API_BASE_URL } from '../../services/api';
import ChatHeader from '../ChatHeader';
import LocalizedText from '../LocalizedText';
import VoicePlayer from '../VoicePlayer';

type Answer = string | string[];
interface Field {
  id: string;
  label: string;
  type: 'text' | 'checkbox' | 'select';
  required?: boolean;
  page?: number;
  rect?: [number, number, number, number];
  options?: string[];
  multiple?: boolean;
  multiline?: boolean;
  maxLength?: number;
  value?: Answer;
}
interface Job {
  formId: string;
  pageCount: number;
  originalName: string;
  native: boolean;
}

const api = API_BASE_URL + '/api/forms';
const primary = 'rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-50';
const secondary = 'rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-800 hover:bg-blue-50 disabled:opacity-50';
const inputStyle = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:ring-2 focus:ring-blue-500';

async function readResult(response: Response) {
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'The request failed. Please try again.');
  return data;
}

const FormFilling: React.FC = () => {
  const { language, t } = useTranslation();
  const [job, setJob] = useState<Job | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [page, setPage] = useState(0);
  const seen = useRef(new Set<number>());
  const [showPage, setShowPage] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [download, setDownload] = useState('');
  const [showResult, setShowResult] = useState(false);
  const [spokenLabels, setSpokenLabels] = useState<Record<string, string>>({});
  const [listening, setListening] = useState('');
  const mic = useRef<any>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const manualCounter = useRef(0);

  useEffect(() => () => mic.current?.abort(), []);
  useEffect(() => {
    let current = true;
    Promise.all(fields.map(async f => [f.id, await t(f.label)])).then(pairs => {
      if (current) setSpokenLabels(Object.fromEntries(pairs));
    });
    return () => { current = false; };
  }, [fields, t]);

  function clearResult() { setDownload(''); setShowResult(false); }
  function setAnswer(id: string, value: Answer) {
    clearResult();
    setAnswers(previous => ({ ...previous, [id]: value }));
  }

  async function openForm(file?: File) {
    setBusy('upload'); setError('');
    try {
      if (!file) {
        const sample = await fetch(api + '/sample');
        if (!sample.ok) throw new Error('The sample could not be opened.');
        file = new File([await sample.blob()], 'LegalSetu practice form.pdf', { type: 'application/pdf' });
      }
      const body = new FormData();
      body.append('language', language); body.append('form', file);
      const data = await readResult(await fetch(api + '/upload', { method: 'POST', body }));
      setJob(data); setFields(data.formFields);
      setAnswers(Object.fromEntries(data.formFields.map((f: Field) => [f.id, f.value || ''])));
      setPage(0); seen.current = new Set([0]); setShowPage(!data.native);
      clearResult();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); if (fileInput.current) fileInput.current.value = ''; }
  }

  async function changePage(next: number) {
    if (!job) return;
    setError('');
    if (!job.native && !seen.current.has(next)) {
      setBusy('page');
      try {
        const data = await readResult(await fetch(api + '/' + job.formId + '/page/' + next + '?fields=1'));
        setFields(old => [...old, ...data.formFields]);
        seen.current.add(next);
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(''); }
    }
    setPage(next);
  }

  function placeAnswer(event: React.MouseEvent<HTMLImageElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(.98, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(.966, (event.clientY - bounds.top) / bounds.height - .013));
    const number = ++manualCounter.current;
    clearResult();
    setFields(old => [...old, { id: 'manual-' + number, page, type: 'text', label: 'Answer ' + number,
      rect: [x, y, Math.min(.996, x + .30), y + .030] }]);
  }

  function listen(field: Field) {
    const browser = window as any;
    const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognition) { setError('Voice input is unavailable in this browser. Type your answer or open the form in Chrome.'); return; }
    setError('');
    const recognition = new Recognition();
    mic.current = recognition;
    recognition.lang = language.includes('-') ? language : language + '-IN';
    recognition.onresult = (event: any) => setAnswer(field.id, event.results[0][0].transcript);
    recognition.onerror = (event: any) => {
      if (event.error !== 'aborted') setError(event.error === 'not-allowed' ? 'Allow microphone access to dictate, or type your answer.' : 'The microphone could not hear your answer. Try again or type it.');
    };
    recognition.onend = () => { mic.current = null; setListening(''); };
    try { window.speechSynthesis?.cancel(); recognition.start(); setListening(field.id); }
    catch { setListening(''); setError('The microphone could not start. You can type your answer.'); }
  }

  async function complete(event: React.FormEvent) {
    event.preventDefault();
    if (!job) return;
    setBusy('fill'); setError('');
    try {
      const data = await readResult(await fetch(api + '/fill', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formId: job.formId, formData: answers, formFields: fields.filter(f => f.rect) })
      }));
      setDownload(API_BASE_URL + data.downloadUrl);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <ChatHeader title="Form Assistant" subtitle="Fill a form by voice or text, then download the completed PDF." />
        <section className="rounded-2xl bg-white p-5 shadow-xl sm:p-8">
          {error && <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950">{error}</p>}
          {busy && <p role="status" className="mb-4 text-blue-800"><LocalizedText text={busy === 'fill' ? 'Creating your PDF…' : 'Reading form fields…'} /></p>}
          {!job ? (
            <div className="space-y-4 text-center">
              <button className="w-full rounded-xl border-2 border-dashed border-blue-300 px-5 py-10 hover:bg-blue-50" disabled={!!busy}
                onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy && e.dataTransfer.files[0]) openForm(e.dataTransfer.files[0]); }}
                onClick={() => fileInput.current?.click()}>
                <Upload className="mx-auto mb-3 text-blue-700" aria-hidden="true" />
                <strong className="block"><LocalizedText text="Upload form" /></strong>
                <span className="text-sm text-gray-600">PDF, JPG, PNG · 10 MB</span>
              </button>
              <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" aria-label="Choose form file"
                onChange={e => { const file = e.currentTarget.files?.[0]; if (file) openForm(file); }} />
              <button className={secondary} disabled={!!busy} onClick={() => openForm()}><LocalizedText text="Try a sample form" /></button>
            </div>
          ) : (
            <form onSubmit={complete} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold"><FileText size={19} />{job.originalName}</h2>
                <button type="button" className={secondary} disabled={!!busy} onClick={() => { mic.current?.abort(); setJob(null); setFields([]); setError(''); clearResult(); }}><LocalizedText text="Upload new form" /></button>
              </div>
              {job.native && <button type="button" className={secondary} onClick={() => setShowPage(!showPage)}><LocalizedText text={showPage ? 'Hide original page' : 'View original or place another answer'} /></button>}
              {showPage && (
                <div className="space-y-2">
                  <p className="text-sm text-gray-700"><LocalizedText text="Tap the start of an answer space to add a field. Enter or dictate your answer below." /></p>
                  {job.pageCount > 1 && <div className="flex items-center justify-between">
                    <button type="button" className={secondary} disabled={page === 0 || !!busy} onClick={() => changePage(page - 1)}><LocalizedText text="Previous page" /></button>
                    <span>{page + 1} / {job.pageCount}</span>
                    <button type="button" className={secondary} disabled={page + 1 >= job.pageCount || !!busy} onClick={() => changePage(page + 1)}><LocalizedText text="Next page" /></button>
                  </div>}
                  <div className="relative border">
                    <img src={api + '/' + job.formId + '/page/' + page} onClick={placeAnswer} alt={'Original form page ' + (page + 1)} className="block w-full cursor-crosshair"
                      onError={() => setError('The page preview could not be opened. A PDF with built-in fields can still be completed.')} />
                    {fields.filter(f => f.rect && f.page === page).map(f => {
                      const [x, y, right, bottom] = f.rect!;
                      return <span key={f.id} className="pointer-events-none absolute overflow-hidden border border-blue-600 bg-blue-100/60 text-xs text-blue-900"
                        style={{ left: x * 100 + '%', top: y * 100 + '%', width: (right-x) * 100 + '%', height: (bottom-y) * 100 + '%' }}>{answers[f.id] || f.label}</span>;
                    })}
                  </div>
                </div>
              )}
              {fields.map(f => (
                <div key={f.id} className="space-y-2 rounded-xl bg-gray-50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><VoicePlayer text={spokenLabels[f.id] || f.label} language={language} />
                      <label htmlFor={f.id} className="font-semibold">{spokenLabels[f.id] || f.label}{f.required && ' *'}</label>
                    </div>
                    {f.rect && <button type="button" className="text-sm text-blue-700" onClick={() => { setFields(old => old.filter(item => item.id !== f.id)); clearResult(); }}><LocalizedText text="Remove" /></button>}
                  </div>
                  {f.type === 'checkbox' ? <input id={f.id} type="checkbox" checked={answers[f.id] === 'yes'} required={f.required} onChange={e => setAnswer(f.id, e.target.checked ? 'yes' : '')} /> :
                    f.type === 'select' ? <select id={f.id} className={inputStyle} multiple={f.multiple} required={f.required} value={answers[f.id] || (f.multiple ? [] : '')}
                      onChange={e => setAnswer(f.id, f.multiple ? Array.from(e.target.selectedOptions, o => o.value) : e.target.value)}>
                      {!f.multiple && <option value="">—</option>}{f.options?.map(option => <option key={option}>{option}</option>)}
                    </select> : <div className="flex items-center gap-2">
                      {f.multiline ? <textarea id={f.id} className={inputStyle} required={f.required} maxLength={f.maxLength} value={answers[f.id] || ''} onChange={e => setAnswer(f.id, e.target.value)} /> :
                        <input id={f.id} className={inputStyle} required={f.required} maxLength={f.maxLength} value={answers[f.id] || ''} onChange={e => setAnswer(f.id, e.target.value)} />}
                      <button type="button" className={secondary} disabled={!!listening} onClick={() => listen(f)} aria-label={'Dictate ' + f.label}>
                        {listening === f.id ? <LocalizedText text="Listening…" /> : <Mic size={18} />}
                      </button>
                    </div>}
                </div>
              ))}
              {download ? <div className="flex flex-wrap gap-3">
                <a href={download} download className={primary + ' inline-flex items-center gap-2'}><Download size={17} /><LocalizedText text="Download filled form" /></a>
                <button type="button" className={secondary} onClick={() => setShowResult(!showResult)}><LocalizedText text={showResult ? 'Hide preview' : 'Preview filled PDF'} /></button>
              </div> : <button className={primary} type="submit" disabled={!!busy || !fields.length}><LocalizedText text="Complete form" /></button>}
              {showResult && download && <iframe title="Filled PDF preview" src={download + '?preview=1'} className="h-96 w-full rounded-lg border" />}
            </form>
          )}
        </section>
      </div>
    </main>
  );
};

export default FormFilling;
