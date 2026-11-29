import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Mic, MicOff, Search } from 'lucide-react';
import { useTranslation } from '../contexts/TranslationContext';
import ChatHeader from './ChatHeader';
import LocalizedText from './LocalizedText';
import VoicePlayer from './VoicePlayer';

interface Article {
  article: number | string;
  title: string;
  description: string;
}

// Recognise everyday topic names in addition to searching the English reference text.
const topics = [
  { ids: ['14'], words: ['equality', 'equal before', 'समानता', 'बराबरी', 'samanta', 'barabari', 'সমতা', 'சமத்துவம்', 'సమానత్వ', 'સમાનતા', 'ಸಮಾನತೆ', 'സമത്വം', 'ਸਮਾਨਤਾ', 'مساوات', 'ସମାନତା'] },
  { ids: ['15'], words: ['discrimination', 'भेदभाव', 'bhedbhav', 'महिलाओं के अधिकार', 'महिलांसाठी', 'বৈষম্য', 'பாகுபாடு', 'వివక్ష', 'ભેદભાવ', 'ತಾರತಮ್ಯ', 'വിവേചനം', 'ਭੇਦਭਾਵ', 'امتیاز', 'ଭେଦଭାବ'] },
  { ids: ['19'], words: ['freedom of speech', 'बोलने की', 'अभिव्यक्ति', 'बोलण्याचे', 'বাকস্বাধীনতা', 'பேச்சு சுதந்திரம்', 'వాక్ స్వాతంత్ర్యం', 'અભિવ્યક્તિ', 'ಅಭಿವ್ಯಕ್ತಿ', 'അഭിപ്രായ സ്വാതന്ത്ര്യം', 'اظہار رائے'] },
  { ids: ['21'], words: ['right to life', 'personal liberty', 'जीवन का अधिकार', 'व्यक्तिगत स्वतंत्रता'] },
  { ids: ['21A'], words: ['education', 'schooling', 'शिक्षा', 'पढ़ाई', 'पढ़ाई', 'शिक्षण', 'shiksha', 'শিক্ষা', 'கல்வி', 'విద్య', 'शाळा', 'શિક્ષણ', 'ಶಿಕ್ಷಣ', 'വിദ്യാഭ്യാസം', 'ਸਿੱਖਿਆ', 'تعلیم', 'ଶିକ୍ଷା'] },
  { ids: ['22'], words: ['arrest', 'गिरफ्तारी', 'गिरफ़्तारी', 'গ্রেপ্তার', 'கைது', 'అరెస్టు', 'અટકાયત', 'ಬಂಧನ', 'അറസ്റ്റ്', 'ਗ੍ਰਿਫ਼ਤਾਰੀ', 'گرفتاری'] },
  { ids: ['39A'], words: ['legal aid', 'free lawyer', 'मुफ्त वकील', 'मुफ़्त वकील', 'कानूनी सहायता', 'विधिक सहायता', 'muft vakil', 'বিনামূল্যে আইনি সহায়তা', 'சட்ட உதவி', 'న్యాయ సహాయం', 'कायदेशीर मदत', 'કાનૂની સહાય', 'ಕಾನೂನು ನೆರವು', 'നിയമ സഹായം', 'ਕਾਨੂੰਨੀ ਸਹਾਇਤਾ', 'قانونی امداد', 'ଆଇନ ସହାୟତା'] },
  { ids: ['51A'], words: ['fundamental duties', 'मौलिक कर्तव्य', 'मूल कर्तव्य'] },
  { ids: ['300A'], words: ['property rights', 'right to property', 'संपत्ति का अधिकार'] },
];

function searchArticles(articles: Article[], query: string) {
  const term = query.normalize('NFKC').toLowerCase().trim()
    .replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯۰-۹]/g, digit => {
      const zeroes = [0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0x6f0];
      const code = digit.charCodeAt(0);
      return String(code - zeroes.find(zero => code >= zero && code < zero + 10)!);
    })
    .replace(/(\d+)\s*(?:ए(?=\s|$|[?!।])|\ba\b)/gu, '$1a');
  if (!term) return [];
  const id = term.match(/(?:\barticle|अनुच्छेद|आर्टिकल|कलम|অনুচ্ছেদ|பிரிவு|అధికరణ|કલમ|ವಿಧಿ|അനുച്ഛേദം|ਧਾਰਾ|دفعہ|ଅନୁଚ୍ଛେଦ)\s*[-.]?\s*(\d+[a-z]*)/i)
    || term.match(/^(\d+[a-z]*)[.?!।]?$/i);
  if (id) return articles.filter(item => String(item.article).toLowerCase() === id[1]);
  const preferred = new Set(topics.filter(topic => topic.words.some(word => term.includes(word.normalize('NFKC')))).flatMap(topic => topic.ids));
  const preferredResults = articles.filter(item => preferred.has(String(item.article)));
  const otherArticles = articles.filter(item => !preferred.has(String(item.article)));
  const titleMatches = otherArticles.filter(item => item.title.toLowerCase().includes(term));
  const textMatches = otherArticles.filter(item => !item.title.toLowerCase().includes(term) && item.description.toLowerCase().includes(term));
  return [...preferredResults, ...titleMatches, ...textMatches];
}

// Plain-language notes for the three starting examples; always show the article alongside them.
const notes: Record<string, { en: string; hi: string }> = {
  '14': {
    en: 'The State must treat people equally before the law. Everyone in India is entitled to the law’s protection.',
    hi: 'राज्य को कानून के सामने सभी लोगों को बराबर मानना होगा। भारत में हर व्यक्ति को कानून का समान संरक्षण मिलना चाहिए।',
  },
  '21A': {
    en: 'The State must provide free, compulsory education to children aged six to fourteen. The law sets out how it is provided.',
    hi: 'छह से चौदह साल के बच्चों को मुफ्त और अनिवार्य शिक्षा देना राज्य की जिम्मेदारी है। इसका तरीका कानून तय करता है।',
  },
  '39A': {
    en: 'This directs the State to provide free legal aid so that lack of money or other disadvantages do not keep citizens from seeking justice.',
    hi: 'यह राज्य को मुफ्त कानूनी सहायता देने का निर्देश देता है, ताकि पैसों की कमी या दूसरी कठिनाइयाँ किसी नागरिक को न्याय पाने से न रोकें।',
  },
};

function ArticleDetails({ item }: { item: Article }) {
  const { t, language } = useTranslation();
  const [translated, setTranslated] = useState<{ title: string; text: string }>();
  useEffect(() => {
    let mounted = true;
    Promise.all([t(item.title), t(item.description)]).then(([title, text]) => {
      if (mounted) setTranslated({ title, text });
    });
    return () => { mounted = false; };
  }, [item, t]);
  const text = translated?.text || item.description;
  const note = notes[item.article];
  const plainText = note && (language === 'hi' ? note.hi : note.en);
  return (
    <div className="mt-4 border-t pt-4">
      {
        plainText && <div className="mb-4 rounded-lg bg-blue-50 p-3">
          <h4 className="font-semibold"><LocalizedText text="In plain language" /></h4>
          <p className="my-2">{language === 'hi' ? plainText : <LocalizedText text={plainText} />}</p>
          {(language === 'en' || language === 'hi') && <VoicePlayer text={plainText} language={language} />}
        </div>
      }
      <p className="whitespace-pre-line text-gray-700 leading-relaxed">{text}</p>
      <div className="mt-4">
        <VoicePlayer text={(translated?.title || item.title) + '. ' + text} language={text === item.description ? 'en' : language} />
      </div>
    </div>
  );
}

export default function CaseLaws() {
  const { language } = useTranslation();
  const [articles, setArticles] = useState<Article[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Article['article'] | null>(null);
  const [limit, setLimit] = useState(12);
  const [listening, setListening] = useState(false);
  const [micMessage, setMicMessage] = useState('');
  const recognitionRef = useRef<any>(null);
  const results = useMemo(() => searchArticles(articles, search), [articles, search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    fetch('/constitution_of_india.json', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Reference download failed');
      const data = await response.json();
      setArticles(data.articles || data);
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => () => { recognitionRef.current?.abort(); }, []);

  function updateSearch(value: string) {
    setSearch(value);
    setExpanded(null);
    setLimit(12);
    setMicMessage('');
  }

  function toggleMic() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) {
      setMicMessage('This browser does not support voice search. Type a topic or choose an example below.');
      return;
    }
    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.lang = language + '-IN';
    recognition.interimResults = false;
    recognition.onstart = () => { setListening(true); setMicMessage('Listening…'); };
    recognition.onresult = (event: any) => updateSearch(event.results[0][0].transcript);
    recognition.onerror = (event: any) => setMicMessage(event.error === 'not-allowed'
      ? 'Microphone access was denied. You can type your search.'
      : 'Could not hear your search. Try again or type it.');
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
      setMicMessage(previous => previous === 'Listening…' ? '' : previous);
    };
    try { recognition.start(); } catch {
      recognitionRef.current = null;
      setMicMessage('Microphone unavailable. You can type your search.');
    }
  }

  return (
    <section className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-violet-50 py-10 px-4">
      <ChatHeader title="Constitution Explorer" subtitle="Find an article by number or topic." />
      <div className="max-w-3xl mx-auto my-6">
        <label htmlFor="article-search" className="block mb-2 font-medium"><LocalizedText text="Search the Constitution" /></label>
        <div className="flex items-center rounded-xl bg-white border border-gray-300 shadow-sm pl-4">
          <Search aria-hidden="true" size={19} className="text-gray-500" />
          <input id="article-search" type="search" value={search} onChange={e => updateSearch(e.target.value)}
            placeholder="Article 14, equality, शिक्षा…" className="min-w-0 flex-1 bg-transparent p-3" />
          <button onClick={toggleMic} aria-label={listening ? 'Stop voice search' : 'Start voice search'} aria-pressed={listening}
            className="rounded-xl p-3 text-blue-700 hover:bg-blue-50">{listening ? <MicOff size={21} /> : <Mic size={21} />}</button>
        </div>
        {micMessage && <p role="status" className="my-2 text-sm"><LocalizedText text={micMessage} /></p>}
        <div className="flex flex-wrap gap-2 mt-3">
          {['Article 14', 'Right to education', 'Free legal aid', 'शिक्षा'].map(example => (
            <button key={example} onClick={() => updateSearch(example)} className="rounded-full border bg-white py-1 px-3 text-sm text-blue-700">{example}</button>
          ))}
        </div>
        <p className="my-4 text-sm text-gray-600">
          <LocalizedText text="Searches the reference edition included with LegalSetu. Check the official text for amendments." />{' '}
          <a href="https://legislative.gov.in/constitution-of-india/" target="_blank" rel="noreferrer" className="text-blue-700 underline">
            <LocalizedText text="Official Constitution editions" />
          </a>
        </p>
        {loadError && <p role="alert"><LocalizedText text="Could not load the articles." />{' '}
          <button className="text-blue-700 underline" onClick={() => setAttempt(attempt + 1)}><LocalizedText text="Try again" /></button></p>}
        {!loadError && articles.length === 0 && <p role="status"><LocalizedText text="Loading articles…" /></p>}
        {!!articles.length && search.trim() && !results.length && <p role="status"><LocalizedText text="No articles found. Try an article number or another keyword." /></p>}
        <div className="space-y-3">
          {results.slice(0, limit).map(item => (
            <article key={item.article} className="bg-white rounded-xl border border-blue-100 p-4 shadow-sm">
              <h3><button className="flex w-full items-center justify-between gap-3 text-left font-semibold text-blue-800"
                aria-expanded={expanded === item.article} onClick={() => setExpanded(expanded === item.article ? null : item.article)}>
                <span>{item.article !== 0 && <><LocalizedText text="Article" /> {item.article} · </>}<LocalizedText text={item.title} /></span>
                <ChevronDown size={17} className={expanded === item.article ? 'rotate-180' : ''} />
              </button></h3>
              {expanded === item.article && <ArticleDetails key={language} item={item} />}
            </article>
          ))}
          {results.length > limit && <button className="rounded-xl border px-4 py-2 text-blue-700 bg-white" onClick={() => setLimit(limit + 12)}>
            <LocalizedText text="Show more articles" />
          </button>}
        </div>
      </div>
    </section>
  );
}
