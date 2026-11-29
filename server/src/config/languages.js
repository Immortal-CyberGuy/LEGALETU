const languages = Object.freeze({
  en: 'English', hi: 'Hindi', bn: 'Bengali', te: 'Telugu', ta: 'Tamil',
  mr: 'Marathi', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', or: 'Odia',
  pa: 'Punjabi', as: 'Assamese', ur: 'Urdu'
});

function languageCode(value) {
  const code = typeof value === 'string' ? value.toLowerCase().split('-')[0] : '';
  return Object.hasOwn(languages, code) ? code : null;
}

module.exports = { languages, languageCode };
