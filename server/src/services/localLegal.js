const fs = require('node:fs');
const path = require('node:path');

let articles;
function getArticles() {
  if (!articles) {
    const root = path.resolve(__dirname, '../..');
    const file = [path.join(root, 'dist'), path.join(root, '../public')]
      .map(dir => path.join(dir, 'constitution_of_india.json')).find(file => fs.existsSync(file));
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    articles = data.articles || data;
  }
  return articles;
}

const stopWords = new Set(('a an and are am as at be by can do does for from how i in is it me my of on or the ' +
  'there these this to under what when where which who why will with would about document indian india constitution ' +
  'है हैं के की का क्या में से कब किस मुझे मेरा मेरे और इस पर').split(' '));
const topics = [
  [/deposit|जमा|डिपॉजिट|जमानत|amanat|ডিপোজিট|வைப்பு|డిపాజిట్/iu, ['deposit', 'जमा', 'security deposit']],
  [/notice|नोटिस|அறிவிப்பு|নোটিশ|నోటీసు/iu, ['notice', 'नोटिस']],
  [/rent|किराय|भाड़ा|வாடகை|ভাড়া|అద్దె/iu, ['rent', 'किराया']],
  [/due|payment|payable|भुगतान|देय|चुकान/iu, ['payment', 'payable', 'due', 'भुगतान']],
  [/terminat|end the|समाप्त|रद्द/iu, ['termination', 'terminate', 'समाप्त']],
  [/equal|समानता|बराबरी|சமத்துவம்|সমতা|సమానత్వం/iu, ['equality']],
  [/educat|शिक्षा|पढ़ाई|கல்வி|শিক্ষা|విద్య/iu, ['right to education', 'education']],
  [/arrest|गिरफ्तार|हिरासत|கைது|গ্রেপ্তার|అరెస్టు/iu, ['arrest']],
  [/speech|अभिव्यक्ति|बोलने|பேச்சு|বাক্/iu, ['freedom of speech']],
  [/religio|धर्म|மதம்|ধর্ম/iu, ['freedom of religion']],
  [/discrimina|भेदभाव|பாகுபாடு|বৈষম্য/iu, ['discrimination']]
];

const localLabels = {
  en: ['Local source search', 'Local document review', 'Matching passages', 'Review these terms in context', 'Read the original wording and surrounding clauses.', 'No matching passage. Try a clause number or a word from the document.', 'Try “Article 14”, “equality” or “right to education”. General legal advice needs the online assistant.'],
  hi: ['स्थानीय संविधान खोज', 'स्थानीय दस्तावेज़ समीक्षा', 'संबंधित अंश', 'इन शर्तों को पूरे संदर्भ में पढ़ें', 'मूल शब्द और आस-पास की धाराएँ पढ़ें।', 'संबंधित अंश नहीं मिला। धारा की संख्या या दस्तावेज़ का कोई शब्द आज़माएँ।', '“अनुच्छेद 14”, “समानता” या “शिक्षा” खोजें। सामान्य कानूनी सवालों के लिए ऑनलाइन सहायक चाहिए।']
};

function termsOf(query) {
  const words = (query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
    .filter(word => word.length > 1 && !stopWords.has(word));
  for (const [pattern, terms] of topics) if (pattern.test(query)) words.push(...terms);
  return [...new Set(words)];
}

function score(text, terms) {
  const tokens = new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []);
  return terms.reduce((sum, term) => sum + (term.includes(' ') ? (text.toLowerCase().includes(term) ? 3 : 0) : Number(tokens.has(term))), 0);
}

function sections(text) {
  return text.split(/\n+|(?<=[.!?।])\s+(?=[\p{L}\p{N}])/u).map(line => line.trim()).filter(Boolean);
}

function labels(language) { return localLabels[language] || localLabels.en; }

function sourceReply(query, language) {
  const [heading, , , , , , help] = labels(language);
  const localDigits = query.replace(/[०-९]/g, n => String(n.charCodeAt(0) - 0x966));
  const explicit = localDigits.match(/(?:article|अनुच्छेद|अनु०|ধারা|অনুচ্ছেদ|கட்டுரை|அனுச்சேதம்|ఆర్టికల్|કલમ|ਆਰਟੀਕਲ|آرٹیکل)\s*[-:]?\s*(\d+[A-Za-z]*)/iu)
    || localDigits.match(/^\s*(\d+[a-z]?)\s*$/i);
  const terms = termsOf(query);
  const matches = explicit
    ? getArticles().filter(a => String(a.article).toLowerCase() === explicit[1].toLowerCase())
    : getArticles().map(a => ({ a, weight: score(a.title, terms) * 3 }))
      .filter(item => item.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 2).map(item => item.a);
  return heading + '\n' + (matches.length ? matches.map(a => {
    const body = a.description.replace(/\s+/g, ' ').trim();
    return 'Article ' + a.article + ' — ' + a.title + '\n' + (body.length > 620 ? body.slice(0, 620) + '…' : body);
  }).join('\n\n') : help);
}

function localAnalysis(text, language, pageTexts, pageCount) {
  const [, heading, excerpts, review, suggestion] = labels(language);
  const lines = sections(text);
  const riskTerms = /penalt|forfeit|evict|terminat|deposit|notice|non.refund|fine\b|जुर्माना|जमा|नोटिस|समाप्त/iu;
  const pageMetadata = Object.fromEntries(pageTexts.map((page, i) => [i + 1, sections(page).slice(0, 2).join(' ').slice(0, 500)]));
  return {
    summary: heading + ' · ' + excerpts + '\n' + lines.slice(0, 3).join(' ').slice(0, 850),
    clauses: lines.slice(0, 10), risks: lines.filter(line => riskTerms.test(line)).slice(0, 6).map(line => review + ' — ' + line),
    suggestions: [suggestion], pageMetadata, fullText: text,
    _meta: { mode: 'local', language, pages: pageCount, pageMetadata }
  };
}

function localDocumentReply(query, text, language) {
  const [, heading, excerpts, , , missing] = labels(language);
  const terms = termsOf(query);
  const clause = query.match(/(?:clause|section|धारा|खंड)\s*(\d+[a-z]?)/iu);
  const matches = sections(text).map(passage => {
    const flag = clause && new RegExp('^(?:(?:clause|section|धारा|खंड)\\s*)?' + clause[1] + '(?:[.):\\s]|$)', 'iu').test(passage);
    return { passage, weight: flag ? 100 : score(passage, terms) };
  }).filter(s => s.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 3);
  return heading + '\n' + (matches.length ? excerpts + '\n' + matches.map(s => '“' + s.passage + '”').join('\n') : missing);
}

module.exports = { sourceReply, localAnalysis, localDocumentReply };
