import React from 'react';
import { BookOpen, ChevronRight, FileText, MessagesSquare, MessageSquare, PenLine } from 'lucide-react';
import LocalizedText from './LocalizedText';

const features = [
  { section: 'advocate-chat', title: 'AdvoTalk - Live Consultations', icon: MessagesSquare, description: 'Chat with an advocate about your legal question in a live consultation.' },
  { section: 'chat', title: 'AI Legal Chat', icon: MessageSquare, description: 'Ask Neeti about a legal issue by voice or text and listen to the reply.' },
  { section: 'documents', title: 'Document Analysis', icon: FileText, description: 'Upload a document to read its summary, review clauses and ask follow-up questions.' },
  { section: 'cases', title: 'Constitution Explorer', icon: BookOpen, description: 'Search by topic or article number and read or listen to the text.' },
  { section: 'forms', title: 'Form Assistant', icon: PenLine, description: 'Upload a form, answer its questions and download a completed copy.' },
];

export default function Features({ setActiveSection }: { setActiveSection: (section: string) => void }) {
  return (
    <section id="legal-tools" className="scroll-mt-16 bg-white py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-3xl font-bold text-gray-900 mb-8"><LocalizedText text="Legal tools" /></h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map(({ section, title, icon: Icon, description }) => (
            <button type="button" key={section} onClick={() => setActiveSection(section)}
              className="rounded-2xl border border-blue-100 bg-blue-50/50 text-left p-6 transition hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600">
              <Icon aria-hidden="true" className="h-7 w-7 text-blue-700 mb-5" />
              <span className="flex items-center justify-between gap-2 text-lg font-semibold text-gray-900">
                <LocalizedText text={title} /><ChevronRight aria-hidden="true" className="w-4 h-4" />
              </span>
              <span className="block mt-2 text-gray-600"><LocalizedText text={description} /></span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
