const { GoogleGenerativeAI } = require('@google/generative-ai');
const { geminiModel, getAnswerText } = require('../config/gemini');

async function detectWithVision(buffer, language) {
  const model = new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel({
    model: geminiModel, generationConfig: { responseMimeType: 'application/json' }
  }, { timeout: 12000 });
  const prompt = 'Find the blank answer spaces in this form. Return a JSON array of objects with label (a short question in language ' +
    language + ') and box (top, left, bottom, right as four numbers normalized to 0..1000 from the top left). ' +
    'Mark the writable answer areas, excluding the printed labels. Use an empty array if there are none.';
  const response = await model.generateContent([prompt, { inlineData: { mimeType: 'image/png', data: buffer.toString('base64') } }]);
  const rows = JSON.parse(getAnswerText(response.response));
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => typeof row?.label === 'string' && row.label.trim() && Array.isArray(row.box) && row.box.length === 4 && row.box.every(Number.isFinite))
    .map(row => {
      const [top, left, bottom, right] = row.box.map(n => Math.min(1, Math.max(0, n / 1000)));
      return { label: row.label.slice(0, 160), rect: [left, top, right, bottom] };
    }).filter(row => row.rect[2] > row.rect[0] && row.rect[3] > row.rect[1]);
}

module.exports = { detectWithVision };
