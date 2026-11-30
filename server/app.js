require('dotenv').config();
const hosted = process.env.VERCEL === '1' || process.env.LEGALSETU_VERCEL === '1';
if (hosted) {
  // OCR tools and multipart parsers need scratch files. The container image is read-only.
  const runtime = require('node:path').join(require('node:os').tmpdir(), 'legalsetu-runtime');
  require('node:fs').mkdirSync(runtime, { recursive: true, mode: 0o700 });
  process.chdir(runtime);
}
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { requireConfig } = require('./src/middleware/requireConfig');
const analyzeRoutes = require('./analyze');
const translationRoutes = require('./index');
const formsRoutes = require('./src/routes/forms');
const ttsRoute = require('./src/routes/tts');
const advoAuth = require('./src/routes/advoTalkAuth');
const advoChat = require('./src/routes/advoTalkChat');
const advoSockets = require('./src/services/advoTalkSocket');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

const uploadDirs = ['uploads', 'uploads/forms', 'uploads/filled', 'uploads/audio'];
for (const dir of uploadDirs) fs.mkdirSync(dir, { recursive: true });

if (!hosted) app.use('/uploads/audio', express.static(path.resolve('uploads/audio')));
app.use('/api', require('./src/routes/directUploads'));
app.post('/api/tts', requireConfig('GOOGLE_API_KEY'));
app.use(ttsRoute);
app.use('/api', analyzeRoutes);
app.use('/api', translationRoutes);
app.use('/api/forms', formsRoutes);
for (const [path, router] of [['/api/advocate-auth', advoAuth.router], ['/api/advocate-chat', advoChat.router]]) {
  app.use(path, (req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); }, router, advoChat.errors);
}

// These are the public settings used by the Firebase browser SDK.
app.get('/firebase-config.js', (req, res) => {
  const keys = { apiKey: 'API', authDomain: 'AUTH', projectId: 'ID', storageBucket: 'BUCKET',
    messagingSenderId: 'SENDER', appId: 'APP_ID', measurementId: 'MEASURE' };
  const config = Object.fromEntries(Object.entries(keys).flatMap(([name, suffix]) => {
    const value = process.env['VITE_FIREBASE_' + suffix];
    return value ? [[name, value]] : [];
  }));
  res.type('application/javascript').set('Cache-Control', 'no-store')
    .send('window.__LEGALSETU_FIREBASE__ = ' + JSON.stringify(config).replace(/</g, '\\u003c') + ';');
});

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      storage: hosted ? 'private-blob' : 'local',
      directUploads: hosted,
      gemini: process.env.GEMINI_API_KEY ? 'configured' : 'not configured'
    }
  });
});

const dist = [path.join(__dirname, 'dist'), path.join(__dirname, '../dist')]
  .find(dir => fs.existsSync(path.join(dir, 'index.html'))) || path.join(__dirname, 'dist');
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

// Attach the same real-time transport for native, Docker and embedded test listeners.
const listen = app.listen.bind(app);
app.listen = (...args) => {
  const server = listen(...args);
  advoSockets.attach(server);
  return server;
};

if (require.main === module) {
  const port = process.env.PORT || 4000;
  app.listen(port, '0.0.0.0', () => console.log(`LegalSetu listening on port ${port}`));
}

module.exports = app;
