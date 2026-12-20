try { require('dotenv').config(); } catch(e) {}
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'ahmadkhan7676@gmail.com').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Areeb@76767676';
const TRC20_ADDRESS = process.env.TRC20_ADDRESS || 'TEGK3Q1Wk9gaaynCaBVVnuj9vTwXpkWLPQ';
const USDT_CONTRACT = process.env.USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS = 6;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');
const UPLOAD_DIR = '/tmp/alif_uploads';
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch(e) {}

app.use(cors());
app.use(express.json({ limit: '120mb' }));

const rl = new Map();
app.use((req, res, next) => {
  const k = req.ip || '0'; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 500) return res.status(429).json({ error: 'Too many requests' });
  next();
});

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

app.use('/css', express.static(fs.existsSync(path.join(PUB,'css')) ? path.join(PUB,'css') : path.join(PUB_PUB,'css')));
app.use('/js', express.static(fs.existsSync(path.join(PUB,'js')) ? path.join(PUB,'js') : path.join(PUB_PUB,'js')));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(PUB));

const PAGES = ['index','login','profile','cart','orders','support','admin','updates','product-details','forgot-password','reset-password','about','faq','contact','privacy','terms','refund'];
PAGES.forEach(p => {
  app.get(`/${p}.html`, (req, res) => {
    const f1 = path.join(PUB, `${p}.html`);
    const f2 = path.join(PUB_PUB, `${p}.html`);
    const f3 = path.join(ROOT, `${p}.html`);
    if (fs.existsSync(f1)) return res.sendFile(f1);
    if (fs.existsSync(f2)) return res.sendFile(f2);
    if (fs.existsSync(f3)) return res.sendFile(f3);
    return res.status(404).send('Page not found');
  });
});
app.get('/', (req, res) => {
  const f1 = path.join(PUB, 'index.html');
  const f2 = path.join(ROOT, 'index.html');
  res.sendFile(fs.existsSync(f1) ? f1 : f2);
});

const db = new sqlite3.Database('/tmp/alif_live.db');
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function(e){ e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---- Binance / TronScan verify ----
async function binanceDepositHistory(coin = 'USDT', startTime) {
  const apiKey = process.env.BINANCE_API_KEY, secret = process.env.BINANCE_SECRET_KEY;
  if (!apiKey || !secret) throw new Error('Binance API keys not configured');
  const ts = Date.now();
  const q = `coin=${coin}&startTime=${startTime || (ts - 86400000)}&timestamp=${ts}`;
  const sig = crypto.createHmac('sha256', secret).update(q).digest('hex');
  const r = await fetch(`https://api.binance.com/sapi/v1/capital/deposit/hisrec?${q}&signature=${sig}`, {
    headers: { 'X-MBX-APIKEY': apiKey }, signal: AbortSignal.timeout(12000)
  });
  const d = await r.json();
  if (!Array.isArray(d)) throw new Error(d.msg || 'Binance history error');
  return d;
}
async function verifyBinanceDeposit(txid, amount) {
  try {
    const list = await binanceDepositHistory('USDT', Date.now() - 86400000);
    const t = String(txid || '').toLowerCase();
    return list.find(d => String(d.txId || '').toLowerCase() === t && Number(d.status) === 1 && Number(d.amount) >= Number(amount)) || null;
  } catch(e) { return null; }
}
async function verifyTronScan(txid, amount) {
  try {
    const r = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${txid}`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data || !data.hash || data.contractRet !== 'SUCCESS' || data.revert === true || data.confirmed !== true) return null;
    if (!data.timestamp || Date.now() - Number(data.timestamp) > 86400000) return null;
    const pays = (data.trc20TransferInfo || []).filter(t => t.contract_address === USDT_CONTRACT && t.to_address === TRC20_ADDRESS && /^\d+$/.test(String(t.amount_str)));
    if (!pays.length) return null;
    const rec = pays.reduce((s,t) => s + BigInt(t.amount_str), 0n);
    const reqd = BigInt(Math.round(Number(amount) * 10 ** USDT_DECIMALS));
    return rec >= reqd ? { ok: true } : null;
  } catch(e) { return null; }
}
async function verifyUsdt(txid, amount) {
  if (!/^[0-9a-f]{64}$/i.test(String(txid || ''))) return false;
  if (await verifyBinanceDeposit(txid, amount)) return true;
  if (await verifyTronScan(txid, amount)) return true;
  return false;
}

async function ensureCol(table, col, def) {
  try {
    const cols = await all(`PRAGMA table_info(${table})`);
    if (cols.length && !cols.some(c => c.name === col)) await run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  } catch(e) {}
}

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT, username TEXT, full_name TEXT, avatar TEXT, email_verified INTEGER DEFAULT 0, role TEXT DEFAULT 'user', status TEXT DEFAULT 'active', balance REAL DEFAULT 0, auth_provider TEXT DEFAULT 'local', token_version INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, icon TEXT, original INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, category TEXT, name TEXT, description TEXT, img TEXT, video TEXT, status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, trending INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, name TEXT, price REAL, discount_price REAL)`);
  await run(`CREATE TABLE IF NOT EXISTS keys (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER, key_string TEXT, status TEXT DEFAULT 'available', order_id INTEGER)`);
  await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, total_amount REAL, txid TEXT, status TEXT DEFAULT 'Paid', payment_method TEXT DEFAULT 'usdt_trc20', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, plan_id INTEGER, price REAL, delivered_key TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, plan_id INTEGER, quantity INTEGER DEFAULT 1)`);
  await run(`CREATE TABLE IF NOT EXISTS wishlist (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER)`);
  await run(`CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, rating INTEGER, comment TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, message TEXT, is_read INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, type TEXT, value REAL, min_order REAL, max_uses INTEGER, used_count INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, subject TEXT, message TEXT, reply TEXT, status TEXT DEFAULT 'Open', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER, user_agent TEXT, ip TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, last_seen DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS email_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, token_hash TEXT, type TEXT, expires_at INTEGER, used INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, status TEXT DEFAULT 'Updated', note TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS payment_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, icon TEXT, type TEXT DEFAULT 'manual', address TEXT, instructions TEXT, enabled INTEGER DEFAULT 1, sort INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS wallet_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount REAL, method TEXT, reference TEXT, status TEXT DEFAULT 'Pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  for (const [c,d] of [['username','TEXT'],['full_name','TEXT'],['avatar','TEXT'],['email_verified','INTEGER DEFAULT 0'],['balance','REAL DEFAULT 0'],['auth_provider',"TEXT DEFAULT 'local'"],['token_version','INTEGER DEFAULT 0']]) await ensureCol('users', c, d);
  for (const [c,d] of [['game_id','INTEGER'],['video','TEXT'],['status',"TEXT DEFAULT 'active'"],['featured','INTEGER DEFAULT 0'],['trending','INTEGER DEFAULT 0']]) await ensureCol('products', c, d);
  await ensureCol('orders', 'payment_method', "TEXT DEFAULT 'usdt_trc20'");

  const adm = await get(`SELECT id FROM users WHERE email = ?`, [ADMIN_EMAIL]);
  if (!adm) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT INTO users (email, password, username, role, email_verified) VALUES (?,?,?,?,1)`, [ADMIN_EMAIL, h, 'Admin', 'admin']);
    await run(`INSERT INTO settings (key, value) VALUES ('maintenance','false'), ('announcement','Welcome to ALIF STORE — Use ALIF10 for 10% off')`);
  }

  const gc = await get(`SELECT COUNT(*) as c FROM games`);
  if (gc.c === 0) {
    await run(`INSERT INTO games (name, icon, original) VALUES ('Oxide: Survival Island','/ultima.webp',1),('8 Ball Pool','/wizard.webp',1),('Last Day Rules: Survival','/PUBG.jpg',1)`);
  }

  const pc = await get(`SELECT COUNT(*) as c FROM products`);
  if (pc.c === 0) {
    const g1 = await get(`SELECT id FROM games WHERE name='Oxide: Survival Island'`);
    const g2 = await get(`SELECT id FROM games WHERE name='8 Ball Pool'`);
    await run(`INSERT INTO products (game_id, category, name, description, img, trending) VALUES (?,?,?,?,?,1)`, [g1.id, 'Oxide: Survival Island', 'ULTIMA IOS OXIDE', 'Premium iOS Cheat with full ESP & Aimbot', '/ultima.webp']);
    const p1 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?),(?,?,?)`, [p1.id,'Day',2.0,p1.id,'Week',6.0,p1.id,'Month',10.0]);
    await run(`INSERT INTO products (game_id, category, name, description, img, video, trending) VALUES (?,?,?,?,?,?,1)`, [g2.id, '8 Ball Pool', 'WIZARD IOS 8BALL', 'Advanced 8 Ball Pool iOS assist', '/wizard.webp', '/ultima.mp4']);
    const p2 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?)`, [p2.id,'Day',5.0,p2.id,'Week',15.0]);
    await run(`INSERT INTO keys (plan_id, key_string) VALUES (1,'ALIF-KEY-0001'),(1,'ALIF-KEY-0002'),(2,'ALIF-KEY-0003'),(3,'ALIF-KEY-0004'),(4,'ALIF-KEY-0005'),(5,'ALIF-KEY-0006')`);
    await run(`INSERT INTO coupons (code, type, value, min_order, max_uses) VALUES ('ALIF10','percent',10,5,100)`);
  }

  const uc = await get(`SELECT COUNT(*) as c FROM updates`);
  if (uc.c === 0) {
    await run(`INSERT INTO updates (game, status, note) VALUES ('Oxide: Survival Island','Updated','ULTIMA & TRACEX patched for latest 4.8 update')`);
    await run(`INSERT INTO updates (game, status, note) VALUES ('8 Ball Pool','Patched','Wizard iOS 8Ball bypass updated — undetected')`);
    await run(`INSERT INTO updates (game, status, note) VALUES ('Last Day Rules: Survival','Maintenance','Ryzo Core updating for new season')`);
  }

  const pmc = await get(`SELECT COUNT(*) as c FROM payment_methods`);
  if (pmc.c === 0) {
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,1)`,
      ['binance_pay', 'Binance Pay', 'fa-solid fa-coins', 'manual', '1287203227', 'Open Binance → Pay → Send. Pay ID: 1287203227. Send exact USDT amount and paste your Binance Pay order ID / reference below.']);
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,2)`,
      ['usdt_trc20', 'USDT (TRC20)', 'fa-brands fa-bitcoin', 'auto', TRC20_ADDRESS, 'Send exact USDT TRC20 to this address, then paste the 64-character TXID. Auto-verified via Binance deposit history or TronScan.']);
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,3)`,
      ['upi', 'UPI', 'fa-solid fa-indian-rupee-sign', 'manual', '4reebkhan-2@okhdfcbank', 'Pay exact INR amount via any UPI app to 4reebkhan-2@okhdfcbank, then enter the 12-digit UTR number below.']);
  }
}
const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  let p;
  try { p = jwt.verify(t, JWT_SECRET); } catch(e) { return res.status(401).json({ error: 'Invalid token' }); }
  const u = await get(`SELECT * FROM users WHERE id = ?`, [p.id]);
  if (!u) return res.status(401).json({ error: 'Unauthorized' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  if ((p.tv || 0) !== (u.token_version || 0)) return res.status(401).json({ error: 'Session expired' });
  if (p.jti) {
    const s = await get(`SELECT id FROM sessions WHERE id = ? AND user_id = ?`, [p.jti, u.id]);
    if (!s) return res.status(401).json({ error: 'Session expired' });
    await run(`UPDATE sessions SET last_seen = CURRENT_TIMESTAMP WHERE id = ?`, [p.jti]);
  }
  req.user = { id: u.id, email: u.email, role: u.role, jti: p.jti };
  next();
});
const isAdmin = (req, res, next) => { if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' }); next(); };

async function issueSession(u, req) {
  const jti = crypto.randomUUID();
  await run(`INSERT INTO sessions (id, user_id, user_agent, ip) VALUES (?,?,?,?)`, [jti, u.id, String(req.headers['user-agent'] || '').slice(0, 240), req.ip || '']);
  const token = jwt.sign({ id: u.id, email: u.email, role: u.role, tv: u.token_version || 0, jti }, JWT_SECRET, { expiresIn: '7d' });
  return { token, email: u.email, role: u.role };
}

app.get('/api/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
});

app.post('/api/register', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password min 6 chars' });
  if (await get(`SELECT id FROM users WHERE email = ?`, [email])) return res.status(400).json({ error: 'Email already registered' });
  const h = await bcrypt.hash(password, 10);
  const un = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30) || 'user';
  await run(`INSERT INTO users (email, password, username) VALUES (?,?,?)`, [email, h, un]);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');
  const u = await get(`SELECT * FROM users WHERE email = ?`, [email]);
  if (!u || !u.password || !(await bcrypt.compare(password, u.password))) return res.status(401).json({ error: 'Invalid credentials' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  res.json(await issueSession(u, req));
}));

// ---- Google login (GOOGLE_CLIENT_ID env chahiye) ----
app.post('/api/auth/google', wrap(async (req, res) => {
  const credential = String((req.body || {}).credential || '');
  if (!credential) return res.status(400).json({ error: 'Missing Google credential' });
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(401).json({ error: 'Google token invalid' });
    const info = await r.json();
    if (String(info.email_verified) !== 'true') return res.status(401).json({ error: 'Google email not verified' });
    if (process.env.GOOGLE_CLIENT_ID && info.aud !== process.env.GOOGLE_CLIENT_ID) return res.status(401).json({ error: 'Google audience mismatch' });
    const email = String(info.email || '').toLowerCase();
    let u = await get(`SELECT * FROM users WHERE email = ?`, [email]);
    if (!u) {
      const un = (info.name || email.split('@')[0]).replace(/[^a-zA-Z0-9_. -]/g, '').slice(0, 30) || 'user';
      await run(`INSERT INTO users (email, username, email_verified, auth_provider) VALUES (?,?,1,'google')`, [email, un]);
      u = await get(`SELECT * FROM users WHERE email = ?`, [email]);
      await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [u.id, 'Welcome to ALIF STORE — Google login successful']);
    }
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    res.json(await issueSession(u, req));
  } catch(e) { res.status(502).json({ error: 'Google verification failed' }); }
}));

app.post('/api/logout', auth, wrap(async (req, res) => {
  if (req.user.jti) await run(`DELETE FROM sessions WHERE id = ? AND user_id = ?`, [req.user.jti, req.user.id]);
  res.json({ message: 'Logged out' });
}));
app.post('/api/logout-all', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE user_id = ?`, [req.user.id]);
  await run(`UPDATE users SET token_version = COALESCE(token_version,0)+1 WHERE id = ?`, [req.user.id]);
  res.json({ message: 'Logged out all' });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(`SELECT id, email, role, status, username, full_name, avatar, email_verified, balance, auth_provider, created_at FROM users WHERE id = ?`, [req.user.id]);
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json(u);
}));

app.patch('/api/profile', auth, wrap(async (req, res) => {
  const { username, avatar } = req.body || {};
  if (username !== undefined) {
    const un = String(username).trim();
    if (!/^[a-zA-Z0-9_. -]{2,30}$/.test(un)) return res.status(400).json({ error: 'Username 2-30 chars' });
    await run(`UPDATE users SET username = ? WHERE id = ?`, [un, req.user.id]);
  }
  if (avatar !== undefined) {
    const av = String(avatar);
    if (av && !/^https?:\/\//.test(av) && !av.startsWith('/uploads/')) return res.status(400).json({ error: 'Invalid avatar' });
    await run(`UPDATE users SET avatar = ? WHERE id = ?`, [av, req.user.id]);
  }
  const u = await get(`SELECT id, email, role, status, username, full_name, avatar, email_verified, balance, auth_provider, created_at FROM users WHERE id = ?`, [req.user.id]);
  res.json(u);
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password min 6' });
  const u = await get(`SELECT password FROM users WHERE id = ?`, [req.user.id]);
  if (!(await bcrypt.compare(String(oldPass || ''), u.password || ''))) return res.status(400).json({ error: 'Wrong current password' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, req.user.id]);
  res.json({ message: 'Password updated' });
}));

// ---- UPLOAD (Cloudinary if set, else local /tmp storage) ----
app.post('/api/upload', auth, wrap(async (req, res) => {
  const { filename, type, data } = req.body || {};
  if (!data) return res.status(400).json({ error: 'No file data' });
  const mime = String(type || '');
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  if (!isImage && !isVideo) return res.status(400).json({ error: 'Only image/video allowed' });
  const maxBytes = isVideo ? 70 * 1024 * 1024 : (req.user.role === 'admin' ? 15 * 1024 * 1024 : 6 * 1024 * 1024);
  const buf = Buffer.from(String(data).replace(/^data:.*;base64,/, ''), 'base64');
  if (buf.length > maxBytes) return res.status(400).json({ error: 'File too large' });

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME, preset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (cloudName && preset) {
    try {
      const safe = String(filename || ('f_' + Date.now())).replace(/[^a-zA-Z0-9._-]/g, '_');
      const fd = new FormData();
      fd.append('file', new Blob([buf], { type: mime }), safe);
      fd.append('upload_preset', isVideo ? (process.env.CLOUDINARY_VIDEO_PRESET || preset) : preset);
      const r = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, { method: 'POST', body: fd, signal: AbortSignal.timeout(120000) });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.secure_url) return res.json({ url: j.secure_url });
    } catch(e) {}
  }

  // fallback: local storage
  const ext = mime.includes('png') ? '.png' : mime.includes('webp') ? '.webp' : mime.includes('gif') ? '.gif' : mime.includes('mp4') ? '.mp4' : mime.includes('webm') ? '.webm' : '.jpg';
  const name = 'u_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + ext;
  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return res.json({ url: '/uploads/' + name });
  } catch(e) { return res.status(500).json({ error: 'Upload save failed' }); }
}));

// ---- GAMES + PRODUCTS ----
app.get('/api/games', wrap(async (req, res) => {
  const rows = await all(`
    SELECT g.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(p.category)=lower(g.name))) as cheat_count,
      (SELECT p.img FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(p.category)=lower(g.name)) AND p.img != '' LIMIT 1) as cover
    FROM games g ORDER BY g.id ASC
  `);
  res.json(rows);
}));

app.get('/api/products', wrap(async (req, res) => {
  const m = await get(`SELECT value FROM settings WHERE key = 'maintenance'`);
  if (m && m.value === 'true') return res.status(503).json({ error: 'Maintenance mode' });
  const rows = await all(`SELECT * FROM products WHERE status = 'active' ORDER BY id DESC`);
  for (const p of rows) {
    p.plans = await all(`SELECT * FROM plans WHERE product_id = ?`, [p.id]);
    const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id = ?`, [p.id]);
    p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
  }
  res.json(rows);
}));

app.get('/api/product/:id', wrap(async (req, res) => {
  const p = await get(`SELECT * FROM products WHERE id = ?`, [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Not found' });
  p.plans = await all(`SELECT * FROM plans WHERE product_id = ?`, [p.id]);
  p.reviews = await all(`SELECT r.*, u.email FROM reviews r JOIN users u ON r.user_id = u.id WHERE r.product_id = ? ORDER BY r.id DESC`, [p.id]);
  res.json(p);
}));

app.get('/api/payment-methods', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort ASC, id ASC`));
}));

app.get('/api/cart', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT c.id, c.quantity, p.id as plan_id, p.name as plan_name, p.price, pr.name as product_name, pr.img FROM cart c JOIN plans p ON c.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE c.user_id = ?`, [req.user.id]));
}));
app.post('/api/cart', auth, wrap(async (req, res) => {
  const plan_id = req.body.plan_id;
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const ex = await get(`SELECT * FROM cart WHERE user_id = ? AND plan_id = ?`, [req.user.id, plan_id]);
  if (ex) await run(`UPDATE cart SET quantity = quantity + 1 WHERE id = ?`, [ex.id]);
  else await run(`INSERT INTO cart (user_id, plan_id) VALUES (?,?)`, [req.user.id, plan_id]);
  res.json({ message: 'Added' });
}));
app.patch('/api/cart/:id', auth, wrap(async (req, res) => {
  const q = Math.max(1, Math.min(99, parseInt(req.body.quantity || 1, 10)));
  await run(`UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?`, [q, req.params.id, req.user.id]);
  res.json({ message: 'Updated' });
}));
app.delete('/api/cart/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM cart WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));
app.post('/api/coupon', auth, wrap(async (req, res) => {
  const code = String(req.body.code || '').toUpperCase().trim();
  const total = Number(req.body.total || 0);
  const c = await get(`SELECT * FROM coupons WHERE code = ?`, [code]);
  if (!c) return res.status(400).json({ error: 'Invalid coupon' });
  if (c.used_count >= c.max_uses) return res.status(400).json({ error: 'Limit reached' });
  if (total < c.min_order) return res.status(400).json({ error: `Min $${c.min_order}` });
  const disc = c.type === 'percent' ? total * (c.value / 100) : c.value;
  res.json({ discount: disc, new_total: Math.max(0, total - disc) });
}));

// ---- WALLET ----
app.get('/api/wallet', auth, wrap(async (req, res) => {
  const u = await get(`SELECT balance FROM users WHERE id = ?`, [req.user.id]);
  const tx = await all(`SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30`, [req.user.id]);
  res.json({ balance: u.balance || 0, transactions: tx });
}));

app.post('/api/wallet/topup', auth, wrap(async (req, res) => {
  const amount = Number((req.body || {}).amount || 0);
  const method = String((req.body || {}).method || '').toLowerCase();
  const reference = String((req.body || {}).reference || '').trim();
  if (!(amount >= 1 && amount <= 10000)) return res.status(400).json({ error: 'Amount $1 - $10000' });
  if (!reference || reference.length < 4) return res.status(400).json({ error: 'Reference required (min 4 chars)' });
  if (await get(`SELECT id FROM wallet_transactions WHERE lower(reference) = ?`, [reference.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });
  const pm = await get(`SELECT * FROM payment_methods WHERE code = ? AND enabled = 1`, [method]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });

  let auto = false;
  if (pm.type === 'auto' && method === 'usdt_trc20') {
    auto = await verifyUsdt(reference, amount);
    if (!auto) return res.status(400).json({ error: 'TXID not verified (not found/credited/amount short)' });
  }
  const status = auto ? 'Completed' : 'Pending';
  await run(`INSERT INTO wallet_transactions (user_id, amount, method, reference, status) VALUES (?,?,?,?,?)`, [req.user.id, amount, method, reference, status]);
  if (auto) {
    await run(`UPDATE users SET balance = COALESCE(balance,0) + ? WHERE id = ?`, [amount, req.user.id]);
    await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, `Wallet credited +$${amount.toFixed(2)}`]);
    return res.json({ message: `Wallet credited +$${amount.toFixed(2)}`, status: 'Completed' });
  }
  await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, `Top-up $${amount.toFixed(2)} submitted — awaiting approval`]);
  res.json({ message: 'Top-up submitted — pending admin approval', status: 'Pending' });
}));

// ---- CHECKOUT (wallet ya payment method) ----
app.post('/api/checkout', auth, wrap(async (req, res) => {
  const methodCode = String((req.body || {}).method || 'usdt_trc20').toLowerCase();
  const total = Number((req.body || {}).total_amount || 0);
  const coupon_code = (req.body || {}).coupon_code || null;
  const ref = String((req.body || {}).reference || (req.body || {}).txid || '').trim();

  const cart = await all(`SELECT c.plan_id, c.quantity, p.price FROM cart c JOIN plans p ON c.plan_id = p.id WHERE c.user_id = ?`, [req.user.id]);
  if (!cart.length) return res.status(400).json({ error: 'Cart empty' });

  // WALLET PAY
  if (methodCode === 'wallet') {
    if (!(total > 0)) return res.status(400).json({ error: 'Invalid total' });
    const deduct = await run(`UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`, [total, req.user.id, total]);
    if (!deduct.changes) return res.status(400).json({ error: 'Insufficient wallet balance' });
    const o = await run(`INSERT INTO orders (user_id, total_amount, txid, status, payment_method) VALUES (?,?,?,?,?)`, [req.user.id, total, 'WALLET-' + Date.now(), 'Paid', 'wallet']);
    const orderId = o.lastID;
    for (const item of cart) {
      for (let i = 0; i < item.quantity; i++) {
        const k = await get(`SELECT id, key_string FROM keys WHERE plan_id = ? AND status = 'available' LIMIT 1`, [item.plan_id]);
        const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
        if (k) await run(`UPDATE keys SET status = 'sold', order_id = ? WHERE id = ?`, [orderId, k.id]);
        await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, dv]);
      }
    }
    await run(`DELETE FROM cart WHERE user_id = ?`, [req.user.id]);
    if (coupon_code) await run(`UPDATE coupons SET used_count = used_count + 1 WHERE code = ?`, [coupon_code]);
    await run(`INSERT INTO wallet_transactions (user_id, amount, method, reference, status) VALUES (?,?,?,?,?)`, [req.user.id, -total, 'wallet', 'ORDER-' + orderId, 'Completed']);
    await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, `Order #${orderId} paid from wallet — keys delivered`]);
    return res.json({ message: 'Paid with wallet — keys delivered!', orderId, status: 'Paid' });
  }

  const pm = await get(`SELECT * FROM payment_methods WHERE code = ? AND enabled = 1`, [methodCode]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
  if (!ref) return res.status(400).json({ error: 'Payment reference required' });
  if (await get(`SELECT id FROM orders WHERE lower(txid) = ?`, [ref.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });

  let auto = false;
  if (pm.type === 'auto') {
    if (methodCode !== 'usdt_trc20') return res.status(400).json({ error: 'Auto verify not configured' });
    auto = await verifyUsdt(ref, total);
    if (!auto) return res.status(400).json({ error: 'Payment not verified — TXID not found, not credited, or insufficient' });
  } else if (ref.length < 6 || ref.length > 120) return res.status(400).json({ error: 'Reference 6-120 chars' });

  const status = auto ? 'Paid' : 'Pending';
  const o = await run(`INSERT INTO orders (user_id, total_amount, txid, status, payment_method) VALUES (?,?,?,?,?)`, [req.user.id, total, ref, status, methodCode]);
  const orderId = o.lastID;
  for (const item of cart) {
    for (let i = 0; i < item.quantity; i++) {
      if (auto) {
        const k = await get(`SELECT id, key_string FROM keys WHERE plan_id = ? AND status = 'available' LIMIT 1`, [item.plan_id]);
        const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
        if (k) await run(`UPDATE keys SET status = 'sold', order_id = ? WHERE id = ?`, [orderId, k.id]);
        await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, dv]);
      } else {
        await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,NULL)`, [orderId, item.plan_id, item.price]);
      }
    }
  }
  await run(`DELETE FROM cart WHERE user_id = ?`, [req.user.id]);
  if (coupon_code) await run(`UPDATE coupons SET used_count = used_count + 1 WHERE code = ?`, [coupon_code]);
  await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, auto ? `Order #${orderId} paid — keys delivered` : `Order #${orderId} submitted — awaiting ${pm.name} approval`]);
  res.json({ message: auto ? 'Verified & delivered' : `Order submitted — pending ${pm.name} approval`, orderId, status });
}));

app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.user.id]);
  for (const o of orders) {
    o.items = await all(`SELECT oi.price, COALESCE(oi.delivered_key,'PENDING-APPROVAL') as delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
    o.payment_status = o.status;
    o.delivery_status = o.status === 'Paid' ? ((o.items||[]).some(i => i.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN') ? 'Processing' : 'Delivered') : (
