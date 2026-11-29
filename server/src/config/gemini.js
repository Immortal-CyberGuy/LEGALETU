const axios = require('axios');

const geminiModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-3.1-flash-lite';

function getAnswerText(response) {
  const parts = response?.candidates?.[0]?.content?.parts || [];
  return parts.filter(part => !part.thought && typeof part.text === 'string')
    .map(part => part.text).join('').trim();
}

async function generateText(payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`;
  const response = await axios.post(endpoint, payload, {
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY },
  });
  return getAnswerText(response.data);
}

module.exports = { geminiModel, getAnswerText, generateText };
