const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const { RequestStore } = require('./lib/store');
const views = require('./lib/views');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.txt']);

function createApp({
  dataDir = process.env.DATA_DIR || path.join(__dirname, 'storage'),
  adminPassword = process.env.ADMIN_PASSWORD,
} = {}) {
  const store = new RequestStore(dataDir);
  const products = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'products.json'), 'utf8'));
  const app = express();

  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  // ---------- Shop and customer requests ----------
  app.get('/', (req, res) => res.send(views.shop(products)));

  app.get('/request', (req, res) => res.send(views.requestForm({ item: req.query.item || '' })));

  app.post('/request', (req, res) => {
    const f = Object.fromEntries(
      ['name', 'email', 'phone', 'type', 'item', 'size', 'message'].map((k) => [k, String(req.body[k] || '').trim()])
    );
    const errors = [];
    if (!f.name) errors.push('Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errors.push('Please enter a valid email.');
    if (!f.message) errors.push('Please describe your request.');
    if (!views.REQUEST_TYPES.includes(f.type)) f.type = 'Other';
    if (errors.length) return res.status(400).send(views.requestForm({ errors, values: f }));
    const r = store.create(f);
    res.redirect(303, `/requests/${encodeURIComponent(r.id)}?token=${r.token}`);
  });

  // Customer's private link to their request and our response.
  app.get('/requests/:id', (req, res) => {
    const r = store.get(req.params.id);
    if (!r || !safeEqual(String(req.query.token || ''), r.token)) return res.status(404).send(views.notFound());
    if (req.query.download) return sendResponseFile(res, store, r);
    res.send(views.customerRequest(r));
  });

  // ---------- Admin ----------
  const admin = express.Router();
  admin.use(requireAdmin(adminPassword));

  admin.get('/', (req, res) => res.redirect('/admin/requests'));

  admin.get('/requests', (req, res) => {
    const filter = views.STATUSES[req.query.status] ? req.query.status : 'all';
    const list = store.all().filter((r) => filter === 'all' || r.status === filter);
    res.send(views.adminList(list, filter));
  });

  admin.get('/requests/:id', (req, res) => {
    const r = store.get(req.params.id);
    if (!r) return res.status(404).send(views.notFound());
    res.send(views.adminRequest(r, { saved: req.query.saved === '1' }));
  });

  admin.get('/requests/:id/print', (req, res) => {
    const r = store.get(req.params.id);
    if (!r) return res.status(404).send(views.notFound());
    res.send(views.printSheet(r));
  });

  admin.get('/requests/:id/response-file', (req, res) => {
    const r = store.get(req.params.id);
    if (!r) return res.status(404).send(views.notFound());
    sendResponseFile(res, store, r);
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: store.uploadDir,
      filename: (req, file, cb) =>
        cb(null, `${crypto.randomBytes(12).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
      if (ALLOWED_EXT.has(path.extname(file.originalname).toLowerCase())) return cb(null, true);
      cb(new Error('That file type is not allowed. Use PDF, an image, Word, Excel or a text file.'));
    },
  }).single('file');

  admin.post('/requests/:id/response', (req, res) => {
    const r = store.get(req.params.id);
    if (!r) return res.status(404).send(views.notFound());
    upload(req, res, (err) => {
      if (err) {
        const msg = err.code === 'LIMIT_FILE_SIZE' ? 'That file is larger than 10 MB.' : err.message;
        return res.status(400).send(views.adminRequest(r, { error: msg }));
      }
      const note = String(req.body.note || '').trim().slice(0, 5000);
      const status = views.STATUSES[req.body.status] ? req.body.status : r.status;
      if (!note && !req.file && !r.response) {
        return res.status(400).send(views.adminRequest(r, { error: 'Add a message or a file to respond.' }));
      }
      let file = r.response?.file || null;
      if (req.file) {
        if (file) fs.rm(path.join(store.uploadDir, file.storedName), { force: true }, () => {});
        file = {
          storedName: req.file.filename,
          originalName: path.basename(req.file.originalname),
          size: req.file.size,
          mimeType: req.file.mimetype,
        };
      }
      store.update(r.id, { status, response: { note, file, respondedAt: new Date().toISOString() } });
      res.redirect(303, `/admin/requests/${encodeURIComponent(r.id)}?saved=1`);
    });
  });

  app.use('/admin', admin);
  app.use((req, res) => res.status(404).send(views.notFound()));
  return app;
}

function sendResponseFile(res, store, r) {
  const file = r.response?.file;
  if (!file) return res.status(404).send(views.notFound());
  res.download(path.join(store.uploadDir, file.storedName), file.originalName);
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// HTTP basic auth: any username, password from ADMIN_PASSWORD.
function requireAdmin(password) {
  return (req, res, next) => {
    if (!password) return res.status(503).send('Set ADMIN_PASSWORD to use the admin pages.');
    const [scheme, encoded] = (req.headers.authorization || '').split(' ');
    const given = scheme === 'Basic' && encoded ? Buffer.from(encoded, 'base64').toString().split(':').slice(1).join(':') : '';
    if (safeEqual(given, password)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Roseluxe admin"').status(401).send('Login required.');
  };
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`Roseluxe running at http://localhost:${port}`));
}

module.exports = { createApp };
