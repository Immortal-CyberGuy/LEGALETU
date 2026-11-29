const axios = require('axios');

const geminiModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-3.1-flash-lite';
let retryAfter = 0;

function getAnswerText(response) {
  const parts = response?.candidates?.[0]?.content?.parts || [];
  return parts.filter(part => !part.thought && typeof part.text === 'string')
    .map(part => part.text).join('').trim();
}

async function generateText(payload) {
  if (Date.now() < retryAfter) throw new Error('Gemini is temporarily unavailable');
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(geminiModel) + ':generateContent';
  try {
    const response = await axios.post(endpoint, payload, {
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY }, timeout: 30000
    });
    return getAnswerText(response.data);
  } catch (error) {
    const status = error.response?.status;
    const retrySeconds = Number(error.response?.headers?.['retry-after']);
    if (status === 429) retryAfter = Date.now() + 1000 * Math.min(180, Math.max(30, retrySeconds || 0));
    else if ([401, 403, 404].includes(status)) retryAfter = Date.now() + 60000;
    else if (!status || status >= 500) retryAfter = Date.now() + 10000;
    console.warn('Gemini request failed:', status || error.code || 'network');
    throw error;
  }
}

module.exports = { geminiModel, getAnswerText, generateText };
