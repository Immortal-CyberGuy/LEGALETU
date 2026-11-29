export function speechLocale(language: string) {
  return language.includes('-') ? language : (language || 'en') + '-IN';
}

export function speechInputError(error?: string) {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'Allow microphone access in your browser, then try again. You can also type.';
  if (error === 'no-speech') return 'No speech heard. Try speaking again or type your question.';
  if (error === 'language-not-supported') return 'This browser cannot transcribe the selected language. You can type your question.';
  if (error === 'network') return 'The browser’s speech service is unavailable. You can type your question.';
  return 'Voice input is unavailable. You can type your question.';
}
