import { uploadRequest } from '../../services/directUploads';
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, FileText, Mic, Upload } from 'lucide-react';
import { useTranslation } from '../../contexts/TranslationContext';
import { speechLocale, speechInputError } from '../../services/speech';
import { API_BASE_URL } from '../../services/api';
import ChatHeader from '../ChatHeader';
import LocalizedText from '../LocalizedText';
import VoicePlayer from '../VoicePlayer';

type Answer = string | string[];
interface Field {
  id: string;
  label: string;
  type: 'text' | 'checkbox' | 'select';
  question?: string;
  localizedQuestion?: string;
  promptLanguage?: string;
  inputKind?: 'text' | 'date' | 'email' | 'tel';
  source?: 'vision' | 'ocr';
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
const secondary = 'rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-800 hover:bg-blue-50 disabled:opacity-50';
const inputStyle = 'w-full px-4 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition';

function fieldPrompt(field: Field) {
  return field.question || (field.source === 'vision' ? field.label : 'Enter ' + field.label + '...');
}

async function readResult(response: Response) {
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'The request failed. Please try again.');
  return data;
}

const FormFilling: React.FC = () => {
  const { language, t } = useTranslation();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [hasAI, setHasAI] = useState(false);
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
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  const [listening, setListening] = useState('');
  const mic = useRef<any>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const manualCounter = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(API_BASE_URL + '/health', { signal: controller.signal }).then(r => r.json())
      .then(data => { if (!controller.signal.aborted) setHasAI(data.services?.gemini === 'configured'); })
      .catch(() => {});
    return () => {
      controller.abort();
      mic.current?.abort();
    };
  }, []);
  useEffect(() => {
    let current = true;
    Promise.all(fields.map(async field => {
      if (field.question) {
        const prompt = field.promptLanguage === language && field.localizedQuestion ? field.localizedQuestion : await t(field.question);
        return { id: field.id, label: prompt, prompt };
      }
      const [label, prompt] = await Promise.all([t(field.label), t(fieldPrompt(field))]);
      return { id: field.id, label, prompt };
    })).then(items => {
      if (current) {
        setLabels(Object.fromEntries(items.map(({ id, label }) => [id, label])));
        setPrompts(Object.fromEntries(items.map(({ id, prompt }) => [id, prompt])));
      }
    });
    return () => { current = false; };
  }, [fields, t, language]);

  function clearResult() { setDownload(''); setShowResult(false); }
  function setAnswer(id: string, value: Answer) {
    clearResult();
    setAnswers(previous => ({ ...previous, [id]: value }));
  }

  function selectFile(file: File) {
    setError('');
    if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
      setError('Choose a PDF, JPG or PNG form up to 10 MB.');
      return;
    }
    setSelectedFile(file);
  }

  async function chooseSample() {
    setBusy('sample'); setError('');
    try {
      const sample = await fetch(api + '/sample');
      if (!sample.ok) throw new Error('The sample could not be opened.');
      selectFile(new File([await sample.blob()], 'LegalSetu practice form.pdf', { type: 'application/pdf' }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  async function openForm(file: File) {
    setBusy('upload'); setError('');
    try {
      const body = new FormData();
      body.append('language', language); body.append('form', file);
      const data = await readResult(await fetch(api + '/upload', await uploadRequest('form', body)));
      setJob(data); setFields(data.formFields);
      setAnswers(Object.fromEntries(data.formFields.map((f: Field) => [f.id, f.value || ''])));
      setPage(0); seen.current = new Set([0]); setShowPage(!data.formFields.length || (!data.native && data.pageCount > 1));
      clearResult();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); if (fileInput.current) fileInput.current.value = ''; }
  }

  function resetForm() {
    mic.current?.abort();
    mic.current = null;
    setListening('');
    setSelectedFile(null); setJob(null); setFields([]); setAnswers({});
    setLabels({}); setPrompts({}); setError(''); clearResult();
    manualCounter.current = 0;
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
    recognition.lang = speechLocale(language);
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = async (event: any) => {
      const transcript = String(event.results[0][0].transcript).trim();
      if (!transcript) return;
      if (field.type === 'checkbox') {
        const responses = await Promise.all([t('Yes'), t('No')]);
        const heard = transcript.toLocaleLowerCase();
        const [yes, no] = responses.map(word => word.toLocaleLowerCase());
        if ([yes, 'yes', 'हाँ', 'हां', 'हो'].includes(heard)) setAnswer(field.id, 'yes');
        else if ([no, 'no', 'नहीं', 'नाही'].includes(heard)) setAnswer(field.id, '');
        else setError('Say yes or no, or use the checkbox.');
      } else if (field.type === 'select') {
        const option = field.options?.find(item => item.toLocaleLowerCase() === transcript.toLocaleLowerCase());
        if (option === undefined) { setError('Speak one of the listed choices, or select it from the list.'); return; }
        const previous = answers[field.id];
        setAnswer(field.id, field.multiple ? [...new Set([...(Array.isArray(previous) ? previous : []), option])] : option);
      } else setAnswer(field.id, transcript);
    };
    recognition.onerror = (event: any) => {
      if (event.error !== 'aborted') setError(speechInputError(event.error));
    };
    recognition.onend = () => { if (mic.current === recognition) { mic.current = null; setListening(''); } };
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
    <main className="min-h-screen bg-gradient-to-br from-[#e0f2ff] via-white to-[#f3e8ff] py-12 px-4">
      <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6, ease: 'easeOut' }}
        className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8">
        <ChatHeader title="Form Assistant" subtitle="Upload your form. Easily fill in your regional language, and download it." />
        <motion.section key={job ? 'fields' : 'upload'} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: .3 }} className="bg-white rounded-2xl shadow-2xl p-5 sm:p-8 mb-10">
          {error && <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950"><LocalizedText text={error} /></p>}
          {!job ? (
            <>
              <motion.button type="button" whileHover={{ scale: 1.03 }} transition={{ duration: .3 }} disabled={!!busy}
                onClick={() => fileInput.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={e => { e.preventDefault(); setDragActive(false); if (!busy && e.dataTransfer.files[0]) selectFile(e.dataTransfer.files[0]); }}
                className={`w-full border-2 border-dashed rounded-2xl px-4 py-12 text-center cursor-pointer transition-all duration-300 ${dragActive ? 'border-blue-600 bg-blue-50' : 'hover:border-blue-400 hover:bg-blue-50'}`}>
                <Upload className="h-16 w-16 text-blue-600 mx-auto mb-4" aria-hidden="true" />
                <strong className="block text-xl font-semibold text-gray-800"><LocalizedText text="Upload Form" /></strong>
                <span className="block text-gray-500 text-sm mt-2 mb-4"><LocalizedText text="Click to upload a PDF or image form" /></span>
                <span className="flex justify-center gap-2 text-sm text-gray-600">
                  {['PDF', 'JPG', 'PNG'].map(format => <span key={format} className="px-2.5 py-1 bg-gray-100 rounded-md">{format}</span>)}
                </span>
              </motion.button>
              <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" aria-label="Choose form file"
                onChange={e => { if (e.currentTarget.files?.[0]) selectFile(e.currentTarget.files[0]); e.currentTarget.value = ''; }} />
              {selectedFile ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 flex flex-wrap items-center justify-between gap-3 bg-gray-100 p-4 rounded-lg shadow-sm">
                  <span className="flex min-w-0 items-center break-all text-sm text-gray-800"><FileText className="h-5 w-5 shrink-0 text-blue-600 mr-2" />{selectedFile.name}</span>
                  <button type="button" disabled={!!busy} onClick={() => openForm(selectedFile)}
                    className="px-4 py-1.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm shadow-md disabled:opacity-50">
                    <LocalizedText text={busy === 'upload' ? (hasAI ? 'Processing with AI...' : 'Reading form fields…') : (hasAI ? 'Analyze with AI' : 'Analyze form')} />
                  </button>
                </motion.div>
              ) : (
                <div className="mt-4 text-center">
                  <button type="button" disabled={!!busy} onClick={chooseSample} className="text-sm font-medium text-blue-700 underline hover:text-blue-900">
                    <LocalizedText text="Try a sample form" />
                  </button>
                </div>
              )}
            </>
          ) : (
            <form onSubmit={complete}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h2 className="text-2xl font-bold text-gray-800"><LocalizedText text={fields.some(f => f.question || f.source === 'vision') ? 'AI-Detected Form Fields' : 'Detected Form Fields'} /></h2>
                <button type="button" disabled={!!busy} onClick={resetForm}
                  className="px-4 py-1.5 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50">
                  <LocalizedText text="Upload New Form" />
                </button>
              </div>

              <fieldset disabled={!!busy} className="min-w-0 space-y-6">
                {fields.map(field => {
                  const label = labels[field.id] || field.label;
                  const prompt = prompts[field.id] || fieldPrompt(field);
                  const recording = listening === field.id;
                  const answer = answers[field.id];
                  return (
                    <motion.div key={field.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }}
                      className="border border-gray-200 rounded-xl p-4 bg-gray-50 shadow-sm">
                      <div className="flex items-center justify-between mb-3 gap-2">
                        <div className="flex items-center">
                          <VoicePlayer text={prompt} language={language} />
                          <label htmlFor={field.id} className="font-medium text-gray-900 ml-2">{label}{field.required && <span className="text-red-500 ml-1">*</span>}</label>
                        </div>
                        <div className="flex items-center gap-1">
                          {field.rect && <button type="button" onClick={() => { setFields(old => old.filter(f => f.id !== field.id)); clearResult(); }} className="px-2 text-sm text-gray-500 hover:text-red-700"><LocalizedText text="Remove" /></button>}
                          <button type="button" title="Speak" aria-label={'Dictate ' + label} aria-pressed={recording} disabled={!!listening && !recording}
                            onClick={() => recording ? mic.current?.stop() : listen(field)}
                            className={`p-2 rounded-full ${recording ? 'bg-red-100 text-red-600 animate-pulse' : 'text-gray-500 hover:text-blue-600'}`}>
                            <Mic className="h-5 w-5" />
                          </button>
                        </div>
                      </div>
                      {field.type === 'checkbox' ? (
                        <input id={field.id} type="checkbox" required={field.required} checked={answer === 'yes'}
                          onChange={e => setAnswer(field.id, e.target.checked ? 'yes' : '')} />
                      ) : field.type === 'select' ? (
                        <select id={field.id} className={inputStyle} required={field.required} multiple={field.multiple} value={answer || (field.multiple ? [] : '')}
                          onChange={e => setAnswer(field.id, field.multiple ? Array.from(e.target.selectedOptions, o => o.value) : e.target.value)}>
                          {!field.multiple && <option value="">—</option>}
                          {field.options?.map(option => <option key={option}>{option}</option>)}
                        </select>
                      ) : field.multiline ? (
                        <textarea id={field.id} className={inputStyle} value={answer || ''} required={field.required} maxLength={field.maxLength}
                          placeholder={prompt} onChange={e => setAnswer(field.id, e.target.value)} />
                      ) : (
                        <input id={field.id} type={field.inputKind === 'date' && answer && !/^\d{4}-\d{2}-\d{2}$/.test(String(answer)) ? 'text' : field.inputKind || 'text'}
                          value={answer || ''} required={field.required} maxLength={field.maxLength} className={inputStyle}
                          placeholder={prompt} onChange={e => setAnswer(field.id, e.target.value)} />
                      )}
                    </motion.div>
                  );
                })}
              </fieldset>

              <div className="mt-6">
                <button type="button" className={secondary} disabled={!!busy} aria-expanded={showPage} onClick={() => setShowPage(!showPage)}>
                  <LocalizedText text={showPage ? 'Hide original page' : 'View original or place another answer'} />
                </button>
                {showPage && (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-gray-700"><LocalizedText text="Tap an answer space to add a field. Enter or dictate the answer in its field card." /></p>
                    {job.pageCount > 1 && <div className="flex items-center justify-between">
                      <button type="button" className={secondary} disabled={page === 0 || !!busy} onClick={() => changePage(page - 1)}><LocalizedText text="Previous page" /></button>
                      <span>{page + 1} / {job.pageCount}</span>
                      <button type="button" className={secondary} disabled={page + 1 >= job.pageCount || !!busy} onClick={() => changePage(page + 1)}><LocalizedText text="Next page" /></button>
                    </div>}
                    <div className="relative border">
                      <img src={api + '/' + job.formId + '/page/' + page} onClick={e => { if (!busy) placeAnswer(e); }} alt={'Original form page ' + (page + 1)}
                        className="block w-full cursor-crosshair" onError={() => setError('The original page could not be opened. You can still use the fields shown.')} />
                      {fields.filter(f => f.rect && f.page === page).map(f => {
                        const [x, y, right, bottom] = f.rect!;
                        return <span key={f.id} className="pointer-events-none absolute overflow-hidden border border-blue-600 bg-blue-100/60 text-xs text-blue-900"
                          style={{ left: x * 100 + '%', top: y * 100 + '%', width: (right-x) * 100 + '%', height: (bottom-y) * 100 + '%' }}>{answers[f.id] || f.label}</span>;
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-8 flex flex-wrap justify-end gap-3">
                {download ? <>
                  <button type="button" className={secondary} onClick={() => setShowResult(!showResult)}><LocalizedText text={showResult ? 'Hide preview' : 'Preview filled PDF'} /></button>
                  <a href={download} download className="px-6 py-2.5 bg-green-600 text-white rounded-md hover:bg-green-700 flex items-center text-sm shadow-md">
                    <Download className="h-5 w-5 mr-2" /><LocalizedText text="Download Filled Form" />
                  </a>
                </> : <button type="submit" disabled={!!busy || !!listening || !fields.length}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center text-sm shadow-md disabled:opacity-50">
                  <Check className="h-5 w-5 mr-2" /><LocalizedText text={busy === 'fill' ? 'Processing...' : 'Complete Form'} />
                </button>}
              </div>
              {showResult && download && <iframe title="Filled PDF preview" src={download + '?preview=1'} className="mt-4 h-96 w-full rounded-lg border" />}
            </form>
          )}
        </motion.section>
      </motion.div>
    </main>
  );
};

export default FormFilling;
