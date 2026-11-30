const express = require('express');
const router = express.Router();
const ttsService = require('../services/ttsService');

const { sendPrivate } = require('../services/privateFiles');

router.get('/uploads/audio/:name', async (req, res) => {
  const name = req.params.name;
  if (!/^tts_(?:[0-9]{13}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.mp3$/.test(name)) return res.sendStatus(404);
  try { await sendPrivate(res, 'audio/' + name, 'audio/mpeg'); }
  catch (err) { if (err.code === 'ENOENT') return res.sendStatus(404); throw err; }
});

// POST /api/tts
router.post('/api/tts', async (req, res) => {
  const { text, language } = req.body;

  if (!text || !language) {
    return res.status(400).json({ error: 'Text and language are required.' });
  }

  try {
    const { audioUrl } = await ttsService.textToSpeech(text, language);
    return res.json({ audioUrl });
  } catch (error) {
    return res.status(500).json({ error: error.message || 'TTS failed.' });
  }
});

module.exports = router;
