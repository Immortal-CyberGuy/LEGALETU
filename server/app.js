require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { requireConfig } = require('./src/middleware/requireConfig');
const { isDatabaseConfigured } = require('./src/config/database');
const analyzeRoutes = require('./analyze');
const translationRoutes = require('./index');
const formsRoutes = require('./src/routes/forms');
const ttsRoute = require('./src/routes/tts');
const lawyerRoutes = require('./src/routes/lawyerRoutes');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

const uploadDirs = ['uploads', 'uploads/users', 'uploads/forms', 'uploads/filled', 'uploads/audio'];
for (const dir of uploadDirs) fs.mkdirSync(dir, { recursive: true });

app.use('/uploads/audio', express.static(path.resolve('uploads/audio')));
app.post('/api/tts', requireConfig('GOOGLE_API_KEY'));
app.use(ttsRoute);
app.use('/api', analyzeRoutes);
app.use('/api', translationRoutes);
app.use('/api/forms', formsRoutes);
app.use('/api/lawyers', requireConfig('LAWYER_API_KEY'), lawyerRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      database: isDatabaseConfigured() ? 'configured' : 'not configured',
      s3: process.env.AWS_S3_BUCKET_NAME && process.env.AWS_REGION ? 'configured' : 'not configured',
      gemini: process.env.GEMINI_API_KEY ? 'configured' : 'not configured'
    }
  });
});

const dist = path.join(__dirname, 'dist');
const index = path.join(dist, 'index.html');
if (fs.existsSync(index)) {
  app.use(express.static(dist));
  app.get(/.*/, (req, res, next) => {
    if (/(?:\/|%2f)(?:\.|%2e)/i.test(req.path)) return res.sendStatus(404);
    if (/^\/(?:api|uploads|health)(?:\/|$)/.test(req.path) || path.extname(req.path) || !req.accepts('html')) {
      return next();
    }
    res.sendFile(index);
  });
} else {
  app.get('/', (req, res) => res.send('LegalSetu backend is running!'));
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Request failed:', error.code || error.name);
  if (error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ success: false, error: 'File too large. Maximum size is 10MB.' });
  }
  if (error.message.includes('CORS')) {
    return res.status(403).json({ success: false, error: 'CORS policy violation' });
  }
  res.status(500).json({ success: false, error: 'Internal server error' });
});

if (require.main === module) {
  const port = process.env.PORT || 4000;
  app.listen(port, '0.0.0.0', () => console.log(`LegalSetu listening on port ${port}`));
}

module.exports = app;
