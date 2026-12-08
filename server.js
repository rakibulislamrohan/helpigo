require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('Set JWT_SECRET (16+ characters) in your .env file.');
  process.exit(1);
}

require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const frontendDir = path.resolve(process.env.FRONTEND_DIR || path.join(__dirname, 'public'));

app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'"],
      styleSrc:   ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc:    ["'self'", 'https://fonts.gstatic.com'],
      imgSrc:     ["'self'", 'data:', 'blob:'],
      upgradeInsecureRequests: null
    }
  }
}));

if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map(s => s.trim()) }));
}
app.use(express.json({ limit: '100kb' }));

/* ---------- API ---------- */
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' } });
const apiLimiter  = rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false });

app.use('/api', apiLimiter);
app.use('/api/auth',     authLimiter, require('./routes/auth'));
app.use('/api/customer', require('./routes/customer'));
app.use('/api/tasks',    require('./routes/tasks'));
app.use('/api/helper',   require('./routes/helper'));
app.use('/api/files',    require('./routes/files'));
app.use('/api/admin',    require('./routes/admin'));
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

/* ---------- Frontend (your html/css/js files) ---------- */
app.use(express.static(frontendDir));
app.get('/', (req, res) => res.sendFile(path.join(frontendDir, 'homePage.html')));

/* ---------- Errors ---------- */
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Image must be smaller than 5 MB' });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });

  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
});

/* ---------- HTTP + Socket.io ---------- */
const server = http.createServer(app);
require('./lib/realtime').attach(server);

if (require.main === module) {
  server.listen(PORT, () => console.log(`HelpiGo running on http://localhost:${PORT}`));
}

module.exports = { app, server };
