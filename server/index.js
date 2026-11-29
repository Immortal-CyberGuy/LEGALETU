const express = require('express');
const crypto = require('crypto');
const axios = require('axios');
const { ensureDatabase, getPool, isDatabaseConfigured } = require('./src/config/database');
const { missingConfig } = require('./src/middleware/requireConfig');

const router = express.Router();

async function prepareDatabase(res) {
  try {
    await ensureDatabase();
    return true;
  } catch {
    res.status(503).json({ error: 'The configured database is unavailable.' });
    return false;
  }
}

router.use('/chat-header', async (req, res, next) => {
  if (missingConfig(res, 'DB_HOST', 'DB_USER', 'DB_NAME')) return;
  if (await prepareDatabase(res)) next();
});

router.get('/chat-header/:lang', async (req, res) => {
  const pool = getPool();
  const { lang } = req.params;
  const headerKeys = [
    crypto.createHash('sha256').update('chat_header_title').digest('hex'),
    crypto.createHash('sha256').update('chat_header_subtitle').digest('hex')
  ];

  try {
    const [rows] = await pool.execute(
      `SELECT translated_text FROM translations 
       WHERE source_text_hash IN (?, ?) 
       AND target_lang = ?`,
      [headerKeys[0], headerKeys[1], lang]
    );

    const result = {
      title: 'Legal Assistant',
      subtitle: 'Online • Ready to help'
    };

    if (rows.length > 0) {
      result.title = rows[0].translated_text;
      if (rows.length > 1) result.subtitle = rows[1].translated_text;
    }

    res.json(result);
  } catch (err) {
    console.error('Chat header fetch error:', err.code || err.name);
    res.status(500).json({ 
      error: 'Failed to fetch chat header'
    });
  }
});

router.post('/chat-header', async (req, res) => {
  const pool = getPool();
  const { lang, title, subtitle } = req.body;
  
  if (!lang || !title || !subtitle) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const titleHash = crypto.createHash('sha256').update('chat_header_title').digest('hex');
  const subtitleHash = crypto.createHash('sha256').update('chat_header_subtitle').digest('hex');

  try {
    await pool.query(
      `REPLACE INTO translations 
       (source_text_hash, source_lang, target_lang, translated_text) 
       VALUES (?, 'en', ?, ?), (?, 'en', ?, ?)`,
      [titleHash, lang, title, subtitleHash, lang, subtitle]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Chat header save error:', err.code || err.name);
    res.status(500).json({ 
      error: 'Failed to save chat header'
    });
  }
});

// Merged Translation Endpoint (both versions' features)
router.post('/translate', async (req, res) => {
  const { text, targetLang, sourceLang = 'en' } = req.body;

  if (!text || !targetLang) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');

  try {
    // Keep caching available with MySQL, and allow key-only translation without a database.
    let pool;
    if (isDatabaseConfigured()) {
      if (!await prepareDatabase(res)) return;
      pool = getPool();
      const [cached] = await pool.execute(
        `SELECT translated_text FROM translations
         WHERE source_text_hash = ? AND source_lang = ? AND target_lang = ? LIMIT 1`,
        [hash, sourceLang, targetLang]
      );
      if (cached.length) {
        await pool.execute(
          `UPDATE translations SET last_used = CURRENT_TIMESTAMP
           WHERE source_text_hash = ? AND source_lang = ? AND target_lang = ?`,
          [hash, sourceLang, targetLang]
        );
        return res.json({ translation: cached[0].translated_text, cached: true });
      }
    }

    if (missingConfig(res, 'GOOGLE_API_KEY')) return;
    // Google Translate API call with timeout
    const response = await axios.post(
      `https://translation.googleapis.com/language/translate/v2`,
      {
        q: text,
        source: sourceLang,
        target: targetLang,
        format: "text"
      },
      {
        params: { key: process.env.GOOGLE_API_KEY },
        timeout: 5000
      }
    );

    if (!response.data?.data?.translations?.[0]?.translatedText) {
      throw new Error('Invalid API response structure');
    }

    const translated = response.data.data.translations[0].translatedText;

    if (!pool) return res.json({ translation: translated, cached: false });

    // Combined insert logic with retry and duplicate handling
    let retries = 3;
    while (retries > 0) {
      try {
        await pool.execute(
          `INSERT INTO translations
           (source_text_hash, source_lang, target_lang, translated_text)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           translated_text = VALUES(translated_text),
           last_used = CURRENT_TIMESTAMP`,
          [hash, sourceLang, targetLang, translated]
        );
        break;
      } catch (err) {
        retries--;
        if (err.code === 'ER_DUP_ENTRY' || retries === 0) {
          const [existing] = await pool.execute(
            `SELECT translated_text FROM translations
             WHERE source_text_hash = ? AND source_lang = ? AND target_lang = ?`,
            [hash, sourceLang, targetLang]
          );
          return res.json({
            translation: existing[0]?.translated_text || translated,
            cached: true
          });
        }
        console.log(`Retrying insert (${retries} attempts remaining)...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    res.json({
      translation: translated,
      cached: false
    });
  } catch (err) {
    console.error('Translation error:', err.code || err.name);
    res.status(500).json({ error: 'Translation failed' });
  }
});

module.exports = router;
