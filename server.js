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

app.use(cors());
app.use(express.json({ limit: '70mb' }));

// Rate limit
const rl = new Map();
app.use((req, res, next) => {
  const k = req.ip || '0'; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 400) return res.status(429).json({ error: 'Too many requests' });
  next();
});

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

app.use('/css', express.static(fs.existsSync(path.join(PUB,'css')) ? path.join(PUB,'css') : path.join(PUB_PUB,'css')));
app.use('/js', express.static(fs.existsSync(path.join(PUB,'js')) ? path.join(PUB,'js') : path.join(PUB_PUB,'js')));
app.use(express.static(PUB));

const PAGES = ['index','login','product-details','cart','profile','orders','support','admin','forgot-password','reset-password','about','faq','contact','privacy','terms','refund'];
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

// Fresh DB – avoids old schema errors
const db = new sqlite3.Database('/tmp/alif_live.db');
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function(e){ e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---- Binance deposit history (personal account, read-only key) ----
async function binanceDepositHistory(coin = 'USDT', startTime) {
  const apiKey = process.env.BINANCE_API_KEY;
  const secret = process.env.BINANCE_SECRET_KEY;
  if (!apiKey || !secret) throw new Error('Binance API keys not configured');
  const ts = Date.now();
  const q = `coin=${coin}&startTime=${startTime || (ts - 86400000)}&timestamp=${ts}`;
  const sig = crypto.createHmac('sha256', secret).update(q).digest('hex');
  const r = await fetch(`https://api.binance.com/sapi/v1/capital/deposit/hisrec?${q}&signature=${sig}`, {
    headers: { 'X-MBX-APIKEY': apiKey },
    signal: AbortSignal.timeout(12000)
  });
  const d = await r.json();
  if (!Array.isArray(d)) throw new Error(d.msg || 'Binance history error');
  return d;
}

async function verifyBinanceDeposit(txid, amount) {
  try {
    const list = await binanceDepositHistory('USDT', Date.now() - 86400000);
    const t = String(txid || '').toLowerCase();
    return list.find(d =>
      String(d.txId || '').toLowerCase() === t &&
      Number(d.status) === 1 &&
      Number(d.amount) >= Number(amount)
    ) || null;
  } catch (e) { console.error('Binance verify:', e.message); return null; }
}

// ---- TronScan fallback (external wallet TRC20) ----
async function verifyTronScan(txid, amount) {
  try {
    const r = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${txid}`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data || !data.hash) return null;
    if (data.contractRet !== 'SUCCESS' || data.revert === true || data.confirmed !== true) return null;
    if (!data.timestamp || Date.now() - Number(data.timestamp) > 86400000) return null;
    const pays = (data.trc20TransferInfo || []).filter(t =>
      t.contract_address === USDT_CONTRACT &&
      t.to_address === TRC20_ADDRESS &&
      /^\d+$/.test(String(t.amount_str))
    );
    if (!pays.length) return null;
    const received = pays.reduce((s, t) => s + BigInt(t.amount_str), 0n);
    const required = BigInt(Math.round(Number(amount) * 10 ** USDT_DECIMALS));
    return received >= required ? { ok: true } : null;
  } catch (e) { return null; }
}

async function ensureCol(table, col, def) {
  try {
    const cols = await all(`PRAGMA table_info(${table})`);
    if (cols.length && !cols.some(c => c.name === col)) {
      await run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  } catch (e) {}
}

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT, username TEXT, full_name TEXT, avatar TEXT, banner TEXT, status_text TEXT, profile_views INTEGER DEFAULT 0, email_verified INTEGER DEFAULT 0, role TEXT DEFAULT 'user', status TEXT DEFAULT 'active', token_version INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT, name TEXT, description TEXT, img TEXT, video TEXT, status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, trending INTEGER DEFAULT 0)`);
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

  for (const [c, d] of [['username','TEXT'],['full_name','TEXT'],['avatar','TEXT'],['banner','TEXT'],['status_text','TEXT'],['profile_views','INTEGER DEFAULT 0'],['email_verified','INTEGER DEFAULT 0'],['token_version','INTEGER DEFAULT 0']]) await ensureCol('users', c, d);
  for (const [c, d] of [['video','TEXT'],['status',"TEXT DEFAULT 'active'"],['featured','INTEGER DEFAULT 0'],['trending','INTEGER DEFAULT 0']]) await ensureCol('products', c, d);
  await ensureCol('orders', 'payment_method', "TEXT DEFAULT 'usdt_trc20'");

  const adm = await get(`SELECT id FROM users WHERE email = ?`, [ADMIN_EMAIL]);
  if (!adm) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT INTO users (email, password, username, role, email_verified) VALUES (?,?,?,?,1)`, [ADMIN_EMAIL, h, 'Admin', 'admin']);
    await run(`INSERT INTO settings (key, value) VALUES ('maintenance','false'), ('announcement','Welcome to ALIF STORE — Use ALIF10 for 10% off')`);
  }

  const pc = await get(`SELECT COUNT(*) as c FROM products`);
  if (pc.c === 0) {
    await run(`INSERT INTO products (category, name, description, img, trending) VALUES ('Oxide: Survival Island','ULTIMA IOS OXIDE','Premium iOS Cheat with full ESP & Aimbot','/ultima.webp',1)`);
    const p1 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?),(?,?,?)`, [p1.id,'Day',2.0,p1.id,'Week',6.0,p1.id,'Month',10.0]);
    await run(`INSERT INTO products (category, name, description, img, video, trending) VALUES ('8 Ball Pool','WIZARD IOS 8BALL','Advanced 8 Ball Pool iOS assist','/wizard.webp','/ultima.mp4',1)`);
    const p2 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?)`, [p2.id,'Day',5.0,p2.id,'Week',15.0]);
    await run(`INSERT INTO keys (plan_id, key_string) VALUES (1,'ALIF-KEY-0001'),(1,'ALIF-KEY-0002'),(2,'ALIF-KEY-0003'),(3,'ALIF-KEY-0004'),(4,'ALIF-KEY-0005'),(5,'ALIF-KEY-0006')`);
    await run(`INSERT INTO coupons (code, type, value, min_order, max_uses) VALUES ('ALIF10','percent',10,5,100)`);
  }

  const uc = await get(`SELECT COUNT(*) as c FROM updates`);
  if (uc.c === 0) {
    await run(`INSERT INTO updates (game, status, note) VALUES ('Oxide: Survival Island','Updated','ULTIMA & TRACEX patched for latest 4.8 update')`);
    await run(`INSERT INTO updates (game, status, note) VALUES ('8 Ball Pool','Patched','Wizard iOS 8Ball bypass updated — undetected')`);
    await run(`INSERT INTO updates (game, status, note) VALUES ('Last Day Rules','Maintenance','Ryzo Core updating for new season')`);
  }

  const pmc = await get(`SELECT COUNT(*) as c FROM payment_methods`);
  if (pmc.c === 0) {
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,1)`,
      ['binance_pay', 'Binance Pay', 'fa-solid fa-coins', 'manual', '1287203227',
       'Open Binance → Pay → Send. Pay ID: 1287203227. Send exact USDT amount and paste your Binance Pay order ID / reference below. Admin verifies and delivers keys.']);
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,2)`,
      ['usdt_trc20', 'USDT (TRC20)', 'fa-brands fa-bitcoin', 'auto', TRC20_ADDRESS,
       'Send exact USDT TRC20 to this address, then paste the 64-character TXID. Auto-verified via Binance deposit history or TronScan.']);
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,1,3)`,
      ['upi', 'UPI', 'fa-solid fa-indian-rupee-sign', 'manual', '4reebkhan-2@okhdfcbank',
       'Pay exact INR amount via any UPI app to 4reebkhan-2@okhdfcbank, then enter the 12-digit UTR number below.']);
  }
}const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  let p;
  try { p = jwt.verify(t, JWT_SECRET); } catch (e) { return res.status(401).json({ error: 'Invalid token' }); }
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

const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
};

// AUTH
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
  if (!u || !(await bcrypt.compare(password, u.password))) return res.status(401).json({ error: 'Invalid credentials' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  const jti = crypto.randomUUID();
  await run(`INSERT INTO sessions (id, user_id, user_agent, ip) VALUES (?,?,?,?)`, [jti, u.id, String(req.headers['user-agent'] || '').slice(0, 240), req.ip || '']);
  const token = jwt.sign({ id: u.id, email: u.email, role: u.role, tv: u.token_version || 0, jti }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, email: u.email, role: u.role });
}));

app.post('/api/logout', auth, wrap(async (req, res) => {
  if (req.user.jti) await run(`DELETE FROM sessions WHERE id = ? AND user_id = ?`, [req.user.jti, req.user.id]);
  res.json({ message: 'Logged out' });
}));

app.post('/api/logout-all', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE user_id = ?`, [req.user.id]);
  await run(`UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = ?`, [req.user.id]);
  res.json({ message: 'Logged out all' });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(`SELECT * FROM users WHERE id = ?`, [req.user.id]);
  if (!u) return res.status(404).json({ error: 'User not found' });
  await run(`UPDATE users SET profile_views = COALESCE(profile_views, 0) + 1 WHERE id = ?`, [req.user.id]);
  res.json({
    id: u.id, email: u.email, role: u.role, status: u.status,
    username: u.username || u.email.split('@')[0],
    full_name: u.full_name || '', avatar: u.avatar || '', banner: u.banner || '',
    status_text: u.status_text || '', profile_views: (u.profile_views || 0) + 1,
    email_verified: u.email_verified || 0, created_at: u.created_at || '',
    current_session: req.user.jti || null
  });
}));

app.patch('/api/profile', auth, wrap(async (req, res) => {
  const { username, full_name, avatar, banner, status_text } = req.body || {};
  if (username !== undefined) {
    const un = String(username).trim();
    if (!/^[a-zA-Z0-9_. -]{2,30}$/.test(un)) return res.status(400).json({ error: 'Username 2-30 chars' });
    await run(`UPDATE users SET username = ? WHERE id = ?`, [un, req.user.id]);
  }
  if (full_name !== undefined) await run(`UPDATE users SET full_name = ? WHERE id = ?`, [String(full_name).slice(0, 80), req.user.id]);
  if (avatar !== undefined) {
    const av = String(avatar);
    if (av && !/^https?:\/\//.test(av) && !(av.startsWith('data:image/') && av.length < 800000)) return res.status(400).json({ error: 'Invalid avatar URL' });
    await run(`UPDATE users SET avatar = ? WHERE id = ?`, [av, req.user.id]);
  }
  if (banner !== undefined) {
    const bn = String(banner);
    if (bn && !/^https?:\/\//.test(bn)) return res.status(400).json({ error: 'Invalid banner URL' });
    await run(`UPDATE users SET banner = ? WHERE id = ?`, [bn, req.user.id]);
  }
  if (status_text !== undefined) await run(`UPDATE users SET status_text = ? WHERE id = ?`, [String(status_text).slice(0, 120), req.user.id]);
  const u = await get(`SELECT * FROM users WHERE id = ?`, [req.user.id]);
  res.json({
    id: u.id, email: u.email, role: u.role, status: u.status,
    username: u.username || u.email.split('@')[0], full_name: u.full_name || '',
    avatar: u.avatar || '', banner: u.banner || '', status_text: u.status_text || '',
    profile_views: u.profile_views || 0, email_verified: u.email_verified || 0, created_at: u.created_at
  });
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password min 6' });
  const u = await get(`SELECT password FROM users WHERE id = ?`, [req.user.id]);
  if (!(await bcrypt.compare(String(oldPass || ''), u.password))) return res.status(400).json({ error: 'Wrong current password' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, req.user.id]);
  await run(`DELETE FROM sessions WHERE user_id = ? AND id != ?`, [req.user.id, req.user.jti || '']);
  res.json({ message: 'Password updated' });
}));

app.get('/api/sessions', auth, wrap(async (req, res) => {
  const rows = await all(`SELECT id, user_agent, ip, created_at, last_seen FROM sessions WHERE user_id = ? ORDER BY last_seen DESC`, [req.user.id]);
  res.json(rows.map(r => ({ ...r, current: r.id === req.user.jti })));
}));

app.delete('/api/sessions/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  res.json({ message: 'Revoked' });
}));

app.post('/api/auth/send-verification', auth, wrap(async (req, res) => {
  const u = await get(`SELECT email, email_verified FROM users WHERE id = ?`, [req.user.id]);
  if (u.email_verified) return res.json({ message: 'Already verified' });
  const token = crypto.randomBytes(32).toString('hex');
  await run(`INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES (?,?,?,?)`, [req.user.id, sha256(token), 'verify', Date.now() + 1800000]);
  res.json({ message: 'Verification token generated', devToken: token });
}));

app.post('/api/auth/verify-email', auth, wrap(async (req, res) => {
  const token = String((req.body || {}).token || '').trim();
  const row = await get(`SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'verify' AND used = 0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
  if (!row || row.user_id !== req.user.id || row.expires_at < Date.now()) return res.status(400).json({ error: 'Invalid or expired token' });
  await run(`UPDATE email_tokens SET used = 1 WHERE id = ?`, [row.id]);
  await run(`UPDATE users SET email_verified = 1 WHERE id = ?`, [req.user.id]);
  res.json({ message: 'Email verified' });
}));

app.post('/api/auth/forgot', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  if (!email) return res.status(400).json({ error: 'Email required' });
  const u = await get(`SELECT id FROM users WHERE email = ?`, [email]);
  const token = crypto.randomBytes(32).toString('hex');
  if (u) await run(`INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES (?,?,?,?)`, [u.id, sha256(token), 'reset', Date.now() + 3600000]);
  const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
  res.json({ message: 'If account exists, reset link generated.', resetUrl: u ? `${base}/reset-password.html?token=${token}` : null, devToken: u ? token : null });
}));

app.post('/api/auth/reset', wrap(async (req, res) => {
  const { token, newPass } = req.body || {};
  if (!token || !newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Invalid token or password' });
  const row = await get(`SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'reset' AND used = 0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
  if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'Invalid or expired reset link' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ?, token_version = COALESCE(token_version, 0) + 1 WHERE id = ?`, [h, row.user_id]);
  await run(`UPDATE email_tokens SET used = 1 WHERE id = ?`, [row.id]);
  await run(`DELETE FROM sessions WHERE user_id = ?`, [row.user_id]);
  res.json({ message: 'Password reset. Login now.' });
}));

app.delete('/api/account', auth, wrap(async (req, res) => {
  const { password, confirm } = req.body || {};
  const u = await get(`SELECT id, email, password FROM users WHERE id = ?`, [req.user.id]);
  if (!password || !(await bcrypt.compare(String(password), u.password))) return res.status(400).json({ error: 'Wrong password' });
  if (!['delete', u.email.toLowerCase()].includes(String(confirm || '').trim().toLowerCase())) return res.status(400).json({ error: 'Type DELETE to confirm' });
  await run(`UPDATE orders SET user_id = NULL WHERE user_id = ?`, [u.id]);
  for (const tbl of ['sessions', 'cart', 'wishlist', 'notifications', 'tickets', 'reviews', 'email_tokens']) {
    await run(`DELETE FROM ${tbl} WHERE user_id = ?`, [u.id]);
  }
  await run(`DELETE FROM users WHERE id = ?`, [u.id]);
  res.json({ message: 'Account deleted' });
}));

// UPLOAD (Catbox CDN)
app.post('/api/upload', auth, wrap(async (req, res) => {
  const { filename, type, data } = req.body || {};
  if (!data) return res.status(400).json({ error: 'No file data' });
  const buf = Buffer.from(String(data).replace(/^data:.*;base64,/, ''), 'base64');
  if (buf.length > 60 * 1024 * 1024) return res.status(400).json({ error: 'File max 60MB' });
  const safeName = String(filename || 'file_' + Date.now()).replace(/[^a-zA-Z0-9._-]/g, '_');
  const fd = new FormData();
  fd.append('reqtype', 'fileupload');
  fd.append('fileToUpload', new Blob([buf], { type: type || 'application/octet-stream' }), safeName);
  const r = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) });
  const url = (await r.text()).trim();
  if (!r.ok || !/^https?:\/\//.test(url)) return res.status(502).json({ error: 'Upload failed: ' + url.slice(0, 80) });
  res.json({ url });
}));

// PRODUCTS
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

// CART & COUPON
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
// CHECKOUT
app.post('/api/checkout', auth, wrap(async (req, res) => {
  const methodCode = String(req.body.method || 'usdt_trc20').toLowerCase();
  const total = Number(req.body.total_amount || 0);
  const coupon_code = req.body.coupon_code || null;
  const ref = String(req.body.reference || req.body.txid || '').trim();

  const pm = await get(`SELECT * FROM payment_methods WHERE code = ? AND enabled = 1`, [methodCode]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
  if (!ref) return res.status(400).json({ error: 'Payment reference required' });
  if (await get(`SELECT id FROM orders WHERE lower(txid) = ?`, [ref.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });

  const cart = await all(`SELECT c.plan_id, c.quantity, p.price, pr.name as prod FROM cart c JOIN plans p ON c.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE c.user_id = ?`, [req.user.id]);
  if (!cart.length) return res.status(400).json({ error: 'Cart empty' });

  let auto = false;
  if (pm.type === 'auto') {
    if (methodCode !== 'usdt_trc20') return res.status(400).json({ error: 'Auto verify not configured for this method' });
    const tx = ref.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(tx)) return res.status(400).json({ error: 'Invalid TXID (64 hex)' });
    const bn = await verifyBinanceDeposit(tx, total);
    if (bn) auto = true;
    else { const tr = await verifyTronScan(tx, total); if (tr) auto = true; }
    if (!auto) return res.status(400).json({ error: 'Payment not verified — TXID not found, not credited, or insufficient' });
  } else {
    if (ref.length < 6 || ref.length > 120) return res.status(400).json({ error: 'Reference must be 6-120 characters' });
  }

  const status = auto ? 'Paid' : 'Pending';
  const o = await run(`INSERT INTO orders (user_id, total_amount, txid, status, payment_method) VALUES (?,?,?,?,?)`, [req.user.id, total, ref, status, methodCode]);
  const orderId = o.lastID;

  for (const item of cart) {
    for (let i = 0; i < item.quantity; i++) {
      if (auto) {
        const k = await get(`SELECT id, key_string FROM keys WHERE plan_id = ? AND status = 'available' LIMIT 1`, [item.plan_id]);
        const delivered = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
        if (k) await run(`UPDATE keys SET status = 'sold', order_id = ? WHERE id = ?`, [orderId, k.id]);
        await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, delivered]);
      } else {
        await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,NULL)`, [orderId, item.plan_id, item.price]);
      }
    }
  }

  await run(`DELETE FROM cart WHERE user_id = ?`, [req.user.id]);
  if (coupon_code) await run(`UPDATE coupons SET used_count = used_count + 1 WHERE code = ?`, [coupon_code]);
  await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, auto ? `Order #${orderId} paid — keys delivered` : `Order #${orderId} submitted — awaiting ${pm.name} approval`]);

  res.json({
    message: auto ? 'Payment verified & keys delivered!' : `Order submitted — pending ${pm.name} approval`,
    orderId, status
  });
}));

app.get('/api/test-binance-deposits', auth, isAdmin, wrap(async (req, res) => {
  try { const d = await binanceDepositHistory('USDT', Date.now() - 86400000); res.json({ ok: true, count: d.length, deposits: d }); }
  catch (e) { res.status(500).json({ ok: false, error: e.message }); }
}));

// MY ORDERS
app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.user.id]);
  for (const o of orders) {
    o.items = await all(`SELECT oi.price, COALESCE(oi.delivered_key, 'PENDING-APPROVAL') as delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
    const out = (o.items || []).some(i => i.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN');
    o.payment_status = o.status;
    o.delivery_status = o.status === 'Paid' ? (out ? 'Processing' : 'Delivered') : o.status === 'Cancelled' ? 'Cancelled' : 'Pending';
  }
  res.json(orders);
}));

// WISHLIST / REVIEWS / NOTIF / SUPPORT / UPDATES
app.get('/api/wishlist', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT w.id as wishlist_id, p.* FROM wishlist w JOIN products p ON w.product_id = p.id WHERE w.user_id = ?`, [req.user.id]));
}));
app.post('/api/wishlist', auth, wrap(async (req, res) => {
  const pid = req.body.product_id;
  const ex = await get(`SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?`, [req.user.id, pid]);
  if (ex) await run(`DELETE FROM wishlist WHERE id = ?`, [ex.id]);
  else await run(`INSERT INTO wishlist (user_id, product_id) VALUES (?,?)`, [req.user.id, pid]);
  res.json({ message: 'Updated' });
}));
app.delete('/api/wishlist/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM wishlist WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

app.post('/api/review', auth, wrap(async (req, res) => {
  const { product_id, rating, comment } = req.body || {};
  if (!product_id) return res.status(400).json({ error: 'product_id required' });
  await run(`INSERT INTO reviews (user_id, product_id, rating, comment) VALUES (?,?,?,?)`, [req.user.id, product_id, Math.min(5, Math.max(1, Number(rating) || 5)), String(comment || '').slice(0, 500)]);
  res.json({ message: 'Review added' });
}));

app.get('/api/notifications', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30`, [req.user.id]));
}));
app.post('/api/notifications/read', auth, wrap(async (req, res) => {
  await run(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user.id]);
  res.json({ message: 'Read' });
}));

app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
  await run(`INSERT INTO tickets (user_id, subject, message) VALUES (?,?,?)`, [req.user.id, String(subject).slice(0, 120), String(message).slice(0, 2000)]);
  res.json({ message: 'Ticket created' });
}));
app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC`, [req.user.id]));
}));

app.get('/api/updates', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC LIMIT 20`));
}));

// ADMIN
app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const users = await get(`SELECT COUNT(*) as c FROM users WHERE role = 'user'`);
  const orders = await get(`SELECT COUNT(*) as c FROM orders`);
  const revenue = await get(`SELECT SUM(total_amount) as c FROM orders WHERE status = 'Paid'`);
  const tickets = await get(`SELECT COUNT(*) as c FROM tickets WHERE status = 'Open'`);
  const pending = await get(`SELECT COUNT(*) as c FROM orders WHERE status = 'Pending'`);
  res.json({ users: users.c, orders: orders.c, revenue: revenue.c || 0, tickets: tickets.c, pending: pending.c });
}));

app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id = u.id ORDER BY o.id DESC`);
  for (const o of orders) o.items = await all(`SELECT oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
  res.json(orders);
}));

app.post('/api/admin/approve-order', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT * FROM orders WHERE id = ?`, [req.body.orderId]);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (o.status !== 'Pending') return res.status(400).json({ error: 'Order already processed' });
  const items = await all(`SELECT * FROM order_items WHERE order_id = ?`, [o.id]);
  for (const it of items) {
    if (it.delivered_key) continue;
    const k = await get(`SELECT id, key_string FROM keys WHERE plan_id = ? AND status = 'available' LIMIT 1`, [it.plan_id]);
    const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
    if (k) await run(`UPDATE keys SET status = 'sold', order_id = ? WHERE id = ?`, [o.id, k.id]);
    await run(`UPDATE order_items SET delivered_key = ? WHERE id = ?`, [dv, it.id]);
  }
  await run(`UPDATE orders SET status = 'Paid' WHERE id = ?`, [o.id]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [o.user_id, `Order #${o.id} approved — keys delivered`]);
  res.json({ message: 'Approved & keys delivered' });
}));

app.post('/api/admin/reject-order', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT * FROM orders WHERE id = ?`, [req.body.orderId]);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (o.status !== 'Pending') return res.status(400).json({ error: 'Order already processed' });
  await run(`UPDATE orders SET status = 'Cancelled' WHERE id = ?`, [o.id]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [o.user_id, `Order #${o.id} cancelled — payment not confirmed`]);
  res.json({ message: 'Rejected' });
}));

app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM products ORDER BY id DESC`);
  for (const p of rows) p.plans = await all(`SELECT pl.*, (SELECT COUNT(*) FROM keys WHERE plan_id = pl.id AND status = 'available') as stock FROM plans pl WHERE product_id = ?`, [p.id]);
  res.json(rows);
}));

app.post('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const { category, name, description, img, video } = req.body || {};
  if (!category || !name) return res.status(400).json({ error: 'Category & name required' });
  await run(`INSERT INTO products (category, name, description, img, video) VALUES (?,?,?,?,?)`, [String(category).trim(), String(name).trim(), String(description || '').trim(), String(img || '').trim(), video ? String(video).trim() : null]);
  res.json({ message: 'Product created' });
}));

app.patch('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const { category, name, description, img, video } = req.body || {};
  await run(`UPDATE products SET category = COALESCE(?, category), name = COALESCE(?, name), description = COALESCE(?, description), img = COALESCE(?, img), video = COALESCE(?, video) WHERE id = ?`,
    [category ?? null, name ?? null, description ?? null, img ?? null, video === undefined ? null : (video || null), req.params.id]);
  res.json({ message: 'Product updated' });
}));

app.delete('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const plans = await all(`SELECT id FROM plans WHERE product_id = ?`, [req.params.id]);
  for (const pl of plans) await run(`DELETE FROM keys WHERE plan_id = ?`, [pl.id]);
  await run(`DELETE FROM plans WHERE product_id = ?`, [req.params.id]);
  await run(`DELETE FROM products WHERE id = ?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.post('/api/admin/plans', auth, isAdmin, wrap(async (req, res) => {
  const { product_id, name, price } = req.body || {};
  if (!product_id || !name || isNaN(Number(price))) return res.status(400).json({ error: 'Invalid plan data' });
  await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?)`, [product_id, String(name).trim(), Number(price)]);
  res.json({ message: 'Plan added' });
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body || {};
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const arr = String(keys || '').split('\n').map(k => k.trim()).filter(Boolean);
  for (const k of arr) await run(`INSERT INTO keys (plan_id, key_string) VALUES (?,?)`, [plan_id, k]);
  res.json({ message: `${arr.length} keys added` });
}));

app.get('/api/admin/users', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT id, email, username, role, status, email_verified, created_at FROM users ORDER BY id DESC`));
}));
app.post('/api/admin/user-status', auth, isAdmin, wrap(async (req, res) => {
  await run(`UPDATE users SET status = ? WHERE id = ?`, [req.body.status, req.body.userId]);
  res.json({ message: 'Updated' });
}));
app.post('/api/admin/reset-password', auth, isAdmin, wrap(async (req, res) => {
  const { userId, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Password min 6' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, userId]);
  await run(`DELETE FROM sessions WHERE user_id = ?`, [userId]);
  res.json({ message: 'Password reset' });
}));

app.get('/api/admin/tickets', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT t.*, u.email FROM tickets t JOIN users u ON t.user_id = u.id ORDER BY t.id DESC`));
}));
app.post('/api/admin/reply-ticket', auth, isAdmin, wrap(async (req, res) => {
  await run(`UPDATE tickets SET reply = ?, status = 'Closed' WHERE id = ?`, [req.body.reply, req.body.ticketId]);
  const t = await get(`SELECT user_id FROM tickets WHERE id = ?`, [req.body.ticketId]);
  if (t) await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [t.user_id, 'Support replied to your ticket']);
  res.json({ message: 'Replied' });
}));

app.get('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM settings`));
}));
app.post('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) {
    await run(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [k, String(v)]);
  }
  res.json({ message: 'Saved' });
}));

app.get('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC`));
}));
app.post('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  const { game, status, note } = req.body || {};
  if (!game || !note) return res.status(400).json({ error: 'Game & note required' });
  await run(`INSERT INTO updates (game, status, note) VALUES (?,?,?)`, [game, status || 'Updated', note]);
  res.json({ message: 'Posted' });
}));
app.delete('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM updates WHERE id = ?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.get('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods ORDER BY sort ASC, id ASC`));
}));
app.post('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  const { code, name, icon, type, address, instructions, enabled, sort } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code & name required' });
  const cleanCode = code.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  try {
    await run(`INSERT INTO payment_methods (code, name, icon, type, address, instructions, enabled, sort) VALUES (?,?,?,?,?,?,?,?)`,
      [cleanCode, name, icon || 'fa-solid fa-coins', type || 'manual', address || '', instructions || '', enabled ? 1 : 0, Number(sort) || 0]);
    res.json({ message: 'Payment method added' });
  } catch (e) { res.status(400).json({ error: 'Code already exists' }); }
}));
app.patch('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, type, address, instructions, enabled, sort } = req.body || {};
  await run(`UPDATE payment_methods SET name = COALESCE(?, name), icon = COALESCE(?, icon), type = COALESCE(?, type), address = COALESCE(?, address), instructions = COALESCE(?, instructions), enabled = COALESCE(?, enabled), sort = COALESCE(?, sort) WHERE id = ?`,
    [name ?? null, icon ?? null, type ?? null, address ?? null, instructions ?? null, enabled === undefined ? null : (enabled ? 1 : 0), sort === undefined ? null : Number(sort), req.params.id]);
  res.json({ message: 'Updated' });
}));
app.delete('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM payment_methods WHERE id = ?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg)$/i.test(req.path)) return res.status(404).end();
  res.sendFile(path.join(PUB, 'index.html'));
});
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`ALIF STORE on :${PORT}`)));
