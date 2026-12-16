require('dotenv').config();
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'ahmadkhan7676@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Areeb@76767676';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');
const TRC20_ADDRESS = process.env.TRC20_ADDRESS || 'TEGK3Q1Wk9gaaynCaBVVnuj9vTwXpkWLPQ';
const USDT_CONTRACT = process.env.USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Rate limiting
const rl = new Map();
app.use((req, res, next) => {
  const k = req.ip; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 250) return res.status(429).json({ error: 'Too many requests' });
  next();
});

// Static files
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

app.use('/css', express.static(path.join(PUB_PUB, 'css')));
app.use('/js', express.static(path.join(PUB_PUB, 'js')));
app.use(express.static(PUB));

// HTML routes
const htmlPages = ['index', 'login', 'register', 'forgot-password', 'reset-password', 'product-details', 'orders', 'support', 'contact', 'about', 'faq', 'privacy-policy', 'terms', 'refund-policy'];
htmlPages.forEach(p => {
  app.get(`/${p}.html`, (req, res) => {
    const file = fs.existsSync(path.join(PUB, `${p}.html`)) ? path.join(PUB, `${p}.html`) : path.join(PUB_PUB, `${p}.html`);
    res.sendFile(file);
  });
});
app.get('/profile.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'profile.html')));
app.get('/cart.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'cart.html')));
app.get('/admin.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'admin.html')));

// Database
const dbPath = process.env.DATABASE_URL || '/tmp/alif_store.db';
const db = new sqlite3.Database(dbPath);
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function (e) { e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));

// ... (baaki DB init code same rahega, bas users table mein username, email_verified, avatar columns add karne hain)
// ... (migration logic jo pichle response mein tha, wo use karo)

// Auth routes
const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  let p;
  try { p = jwt.verify(t, JWT_SECRET); } catch (e) { return res.status(401).json({ error: 'Invalid token' }); }
  const u = await get(`SELECT id, email, role, status, token_version FROM users WHERE id = ?`, [p.id]);
  if (!u) return res.status(401).json({ error: 'Unauthorized' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  if ((p.tv || 0) !== (u.token_version || 0)) return res.status(401).json({ error: 'Session expired' });
  req.user = { id: u.id, email: u.email, role: u.role };
  next();
});

// ... (saare routes jo pichle response mein diye the wo yahan aayenge: /api/register, /api/login, /api/profile, /api/my-orders, /api/support, etc.)
// ... (fallback route `app.use` use karo `app.get('*')` ke bajaye)

app.use((req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg)$/i.test(req.path)) return res.status(404).end();
  res.sendFile(path.join(PUB, 'index.html'));
});

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`ALIF STORE on :${PORT}`)));
