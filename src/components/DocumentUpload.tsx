import { uploadRequest } from '../services/directUploads';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { API_BASE_URL } from '../services/api';
import { useTranslation } from '../contexts/TranslationContext';
import FileUploader from './Document/FileUploader';
import DocumentList from './Document/DocumentList';
import AnalysisModal from './Document/AnalysisModal';
import ChatHeader from './ChatHeader';
import LocalizedText from './LocalizedText';

interface AnalysisResult {
  summary: string;
  clauses: string[];
  risks: string[];
  suggestions: string[];
  fullText: string;
  _meta?: { pages: number; pageMetadata: Record<string, any> };
}

interface UploadedDocument {
  id: string;
  analysisId?: string;
  analysisLanguage?: string;
  name: string;
  type: string;
  size: string;
  uploadDate: Date;
  status: 'analyzing' | 'completed' | 'error';
  analysis?: AnalysisResult;
  error?: string;
}

const documentLabels = ['Document Analysis', 'Upload a document or try the sample rental agreement.', 'Upload Document', 'Choose File', 'PDF, JPG, PNG, TXT, DOCX (max 10 MB)', 'Uploaded Documents', 'No documents uploaded'];

function restoreDocuments(storageKey: string): UploadedDocument[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
    return Array.isArray(saved) ? saved.filter(doc => doc?.id && doc.status === 'completed' && doc.analysis) : [];
  } catch {
    return [];
  }
}

export default function DocumentUpload({ owner = 'guest' }: { owner?: string }) {
  const storageKey = 'legalsetu:documents:' + owner;
  const [documents, setDocuments] = useState<UploadedDocument[]>(() => restoreDocuments(storageKey));
  const [dragActive, setDragActive] = useState(false);
  const [analysisView, setAnalysisView] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleError, setSampleError] = useState('');
  const { language, t } = useTranslation();
  const [labels, setLabels] = useState(documentLabels);

  useEffect(() => {
    let active = true;
    Promise.all(documentLabels.map(text => t(text)))
      .then(result => { if (active) setLabels(result); });
    return () => { active = false; };
  }, [t]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(documents.filter(doc => doc.status === 'completed')));
    } catch {
      // Large documents can still be used in this tab when browser storage is full.
    }
  }, [documents, storageKey]);

  const selected = analysisView ? documents.find(doc => doc.id === analysisView) : undefined;
  const selectedId = selected?.id;
  const analysisId = selected?.analysisId;
  const savedLanguage = selected?.analysisLanguage;
  useEffect(() => {
    if (!selectedId || !analysisId || savedLanguage === language) return;
    const controller = new AbortController();
    async function refreshLanguage() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/analysis/${analysisId}?lang=${encodeURIComponent(language)}`, { signal: controller.signal });
        if (!response.ok) return;
        const analysis = await response.json();
        if (!controller.signal.aborted && analysis.fullText) {
          setDocuments(docs => docs.map(doc => doc.id === selectedId ? { ...doc, analysis, analysisLanguage: language } : doc));
        }
      } catch {
        // The analysis already in this tab remains readable after a server restart.
      }
    }
    refreshLanguage();
    return () => controller.abort();
  }, [analysisId, selectedId, savedLanguage, language]);

  async function analyzeFile(file: File, openWhenReady = false) {
    const id = window.crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    setDocuments(docs => [...docs, { id, name: file.name, type: file.type, size: String(file.size), uploadDate: new Date(), status: 'analyzing' }]);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a file smaller than 10 MB.');
      const body = new FormData();
      body.append('file', file);
      body.append('language', language);
      const response = await fetch(`${API_BASE_URL}/api/analyze`, await uploadRequest('document', body));
      const result = await response.json();
      if (!response.ok || !result.analysis?.fullText || !result.analysisId) {
        throw new Error(result.error || 'Could not read this document. Try a PDF with selectable text.');
      }
      setDocuments(docs => docs.map(doc => doc.id === id ? { ...doc, analysisId: result.analysisId, analysisLanguage: language, analysis: result.analysis, status: 'completed' } : doc));
      if (openWhenReady) setAnalysisView(id);
    } catch (error) {
      setDocuments(docs => docs.map(doc => doc.id === id ? { ...doc, status: 'error', error: error instanceof Error ? error.message : 'Upload failed. Try again.' } : doc));
    }
  }

  async function trySample() {
    setSampleBusy(true);
    setSampleError('');
    try {
      const response = await fetch('/sample-rental-agreement.pdf');
      if (!response.ok) throw new Error();
      const file = new File([await response.blob()], 'Sample rental agreement.pdf', { type: 'application/pdf' });
      await analyzeFile(file, true);
    } catch {
      setSampleError('Could not open the sample PDF. Please try again.');
    } finally {
      setSampleBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#e0f2ff] via-white to-[#f3e8ff] py-12 px-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8">
        <ChatHeader title={labels[0]} subtitle={labels[1]} />
        <FileUploader onFiles={async files => { for (const file of files) await analyzeFile(file); }} dragActive={dragActive} setDragActive={setDragActive} uploadLabel={labels[2]} chooseFileLabel={labels[3]} fileTypesLabel={labels[4]} />
        <div className="my-4 flex flex-wrap items-center justify-center gap-4">
          <button type="button" disabled={sampleBusy} onClick={trySample} className="rounded-lg border border-blue-700 px-4 py-2 font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-60">
            <LocalizedText text={sampleBusy ? 'Reading sample…' : 'Try sample agreement'} />
          </button>
          <a href="/sample-rental-agreement.pdf" target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline"><LocalizedText text="Read original PDF" /></a>
        </div>
        {sampleError && <p role="alert" className="mb-3 text-center text-red-700">{sampleError}</p>}
        <DocumentList documents={documents} onDelete={id => setDocuments(docs => docs.filter(doc => doc.id !== id))} onViewAnalysis={id => setAnalysisView(id)} uploadedDocsLabel={labels[5]} noDocsLabel={labels[6]} />
        {selected?.analysis && <AnalysisModal key={selected.id} owner={owner} analysisId={selected.analysisId} analysis={selected.analysis} onClose={() => setAnalysisView(null)} />}
      </motion.div>
    </div>
  );
}
