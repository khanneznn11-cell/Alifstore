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

const ADMIN_EMAIL = 'ahmadkhan7676@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Areeb@76767676';
const TRC20_ADDRESS = 'TEGK3Q1Wk9gaaynCaBVVnuj9vTwXpkWLPQ';
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS = 6;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---- rate limit ----
const rl = new Map();
app.use((req, res, next) => {
  const k = req.ip; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 250) return res.status(429).json({ error: 'Too many requests' });
  next();
});

// ---- STATIC ROUTING ----
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

app.use('/css', express.static(path.join(PUB_PUB, 'css')));
app.use('/js', express.static(path.join(PUB_PUB, 'js')));

app.get('/', (req, res) => res.sendFile(path.join(PUB, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(PUB, 'index.html')));
app.get('/login.html', (req, res) => res.sendFile(path.join(PUB, 'login.html')));
app.get('/profile.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'profile.html')));
app.get('/cart.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'cart.html')));
app.get('/admin.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'admin.html')));

app.use(express.static(PUB));
app.get(/\.(webp|jpg|jpeg|png|gif|ico|svg|mp4)$/i, (req, res) => {
  const base = path.basename(req.path);
  res.sendFile(path.join(ROOT, base), err => { if (err) res.status(404).end(); });
});

// ---- DATABASE ----
const db = new sqlite3.Database('/tmp/alif_store.db');
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function (e) { e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));

async function ensureColumn(table, column, def) {
  const cols = await all(`PRAGMA table_info(${table})`);
  if (!cols.some(c => c.name === column)) await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'user', status TEXT DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT, name TEXT, description TEXT, img TEXT, video TEXT, status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, trending INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, name TEXT, price REAL, discount_price REAL)`);
  await run(`CREATE TABLE IF NOT EXISTS keys (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER, key_string TEXT, status TEXT DEFAULT 'available', order_id INTEGER)`);
  await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, total_amount REAL, txid TEXT, status TEXT DEFAULT 'Pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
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

  // ---- migration for existing DB ----
  await ensureColumn('users', 'username', 'TEXT');
  await ensureColumn('users', 'full_name', 'TEXT');
  await ensureColumn('users', 'avatar', 'TEXT');
  await ensureColumn('users', 'email_verified', 'INTEGER DEFAULT 0');
  await ensureColumn('users', 'token_version', 'INTEGER DEFAULT 0');

  const admin = await get(`SELECT id FROM users WHERE email = ?`, [ADMIN_EMAIL]);
  if (!admin) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT INTO users (email, password, role, username) VALUES (?,?,?,?)`, [ADMIN_EMAIL, h, 'admin', 'Admin']);
    await run(`INSERT INTO settings (key, value) VALUES ('maintenance','false'), ('announcement','Welcome to ALIF STORE — Use ALIF10 for 10% off')`);
  }

  const pc = await get(`SELECT COUNT(*) as c FROM products`);
  if (pc.c === 0) {
    await run(`INSERT INTO products (category, name, description, img, trending) VALUES ('Oxide: Survival Island','ULTIMA IOS OXIDE','Premium iOS Cheat','/ultima.webp',1)`);
    const p1 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?),(?,?,?)`, [p1.id,'Day',2.0,p1.id,'Week',6.0,p1.id,'Month',10.0]);
    await run(`INSERT INTO products (category, name, description, img, trending) VALUES ('8 Ball Pool','WIZARD IOS 8BALL','8 Ball Pool iOS','/wizard.webp',1)`);
    const p2 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?),(?,?,?)`, [p2.id,'Day',5.0,p2.id,'Week',15.0]);
    await run(`INSERT INTO keys (plan_id, key_string) VALUES (1,'ALIF-KEY-0001'),(1,'ALIF-KEY-0002'),(1,'ALIF-KEY-0003'),(2,'ALIF-KEY-0004'),(3,'ALIF-KEY-0005'),(4,'ALIF-KEY-0006')`);
    await run(`INSERT INTO coupons (code, type, value, min_order, max_uses) VALUES ('ALIF10','percent',10,5,100)`);
  }
}

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

async function sendEmail(to, subject, html) {
  if (!process.env.RESEND_API_KEY) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || 'ALIF STORE <onboarding@resend.dev>', to: [to], subject, html })
    });
    return r.ok;
  } catch (e) { return false; }
}

// ---- AUTH MIDDLEWARE (token version + live session check) ----
const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  let p;
  try { p = jwt.verify(t, JWT_SECRET); } catch (e) { return res.status(401).json({ error: 'Invalid token' }); }
  const u = await get(`SELECT id, email, role, status, token_version FROM users WHERE id = ?`, [p.id]);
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

// ---- AUTH ----
app.post('/api/register', wrap(async (req, res) => {
  const email = (req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const exists = await get(`SELECT id FROM users WHERE email = ?`, [email]);
  if (exists) return res.status(400).json({ error: 'Email already registered' });
  const h = await bcrypt.hash(password, 10);
  const username = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30) || 'user';
  await run(`INSERT INTO users (email, password, username) VALUES (?,?,?)`, [email, h, username]);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = (req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  const u = await get(`SELECT * FROM users WHERE email = ?`, [email]);
  if (!u || !(await bcrypt.compare(password, u.password))) return res.status(401).json({ error: 'Invalid credentials' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  const jti = crypto.randomUUID();
  const ua = String(req.headers['user-agent'] || '').slice(0, 240);
  await run(`INSERT INTO sessions (id, user_id, user_agent, ip) VALUES (?,?,?,?)`, [jti, u.id, ua, req.ip || '']);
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
  res.json({ message: 'Logged out from all devices' });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(`SELECT id, email, role, status, username, full_name, avatar, email_verified, created_at FROM users WHERE id = ?`, [req.user.id]);
  u.current_session = req.user.jti || null;
  res.json(u);
}));

app.patch('/api/profile', auth, wrap(async (req, res) => {
  const { username, full_name, avatar } = req.body || {};
  const updates = [];
  if (username !== undefined) {
    const un = String(username).trim();
    if (!/^[a-zA-Z0-9_. -]{2,30}$/.test(un)) return res.status(400).json({ error: 'Username: 2-30 chars (letters, numbers, _ . -)' });
    updates.push(['username', un]);
  }
  if (full_name !== undefined) {
    updates.push(['full_name', String(full_name).trim().slice(0, 80)]);
  }
  if (avatar !== undefined) {
    const av = String(avatar);
    const okUrl = /^https?:\/\//.test(av);
    const okData = av.startsWith('data:image/') && av.length < 600000;
    if (av && !okUrl && !okData) return res.status(400).json({ error: 'Invalid avatar (use an image file under ~400KB)' });
    updates.push(['avatar', av]);
  }
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  for (const [k, v] of updates) await run(`UPDATE users SET ${k} = ? WHERE id = ?`, [v, req.user.id]);
  const u = await get(`SELECT id, email, role, status, username, full_name, avatar, email_verified, created_at FROM users WHERE id = ?`, [req.user.id]);
  res.json(u);
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password too short (min 6)' });
  const u = await get(`SELECT password FROM users WHERE id = ?`, [req.user.id]);
  if (!(await bcrypt.compare(String(oldPass || ''), u.password))) return res.status(400).json({ error: 'Wrong current password' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, req.user.id]);
  // log out other devices, keep current session
  await run(`DELETE FROM sessions WHERE user_id = ? AND id != ?`, [req.user.id, req.user.jti || '']);
  res.json({ message: 'Password updated' });
}));

// ---- SESSIONS ----
app.get('/api/sessions', auth, wrap(async (req, res) => {
  const rows = await all(`SELECT id, user_agent, ip, created_at, last_seen FROM sessions WHERE user_id = ? ORDER BY last_seen DESC`, [req.user.id]);
  res.json(rows.map(r => ({ ...r, current: r.id === req.user.jti })));
}));

app.delete('/api/sessions/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  res.json({ message: 'Session revoked' });
}));

// ---- EMAIL VERIFICATION ----
app.post('/api/auth/send-verification', auth, wrap(async (req, res) => {
  const u = await get(`SELECT email, email_verified FROM users WHERE id = ?`, [req.user.id]);
  if (u.email_verified) return res.json({ message: 'Email already verified', email_configured: true });
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 30 * 60 * 1000;
  await run(`INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES (?,?,?,?)`, [req.user.id, sha256(token), 'verify', expires]);
  const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
  const link = `${base}/profile.html?verify=${token}`;
  const sent = await sendEmail(u.email, 'Verify your ALIF STORE email', `<p>Confirm your email: <a href="${link}">${link}</a></p><p>Link expires in 30 minutes.</p>`);
  if (!sent) return res.json({ message: 'Email service not configured', email_configured: false, devToken: token });
  res.json({ message: 'Verification email sent', email_configured: true });
}));

app.post('/api/auth/verify-email', auth, wrap(async (req, res) => {
  const token = String((req.body || {}).token || '').trim();
  if (!token) return res.status(400).json({ error: 'Token required' });
  const row = await get(`SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'verify' AND used = 0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
  if (!row || row.user_id !== req.user.id || row.expires_at < Date.now()) return res.status(400).json({ error: 'Verification link invalid or expired' });
  await run(`UPDATE email_tokens SET used = 1 WHERE id = ?`, [row.id]);
  await run(`UPDATE users SET email_verified = 1 WHERE id = ?`, [req.user.id]);
  res.json({ message: 'Email verified' });
}));

// ---- FORGOT / RESET PASSWORD ----
app.post('/api/auth/forgot', wrap(async (req, res) => {
  const email = (req.body.email || '').toLowerCase().trim();
  const generic = 'If an account exists for that email, a reset link has been sent.';
  if (!email) return res.status(400).json({ error: 'Email required' });
  const u = await get(`SELECT id, email FROM users WHERE email = ?`, [email]);
  if (!u) return res.json({ message: generic, email_configured: !!process.env.RESEND_API_KEY });
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 60 * 60 * 1000;
  await run(`INSERT INTO email_tokens (user_id, token_hash, type, expires_at) VALUES (?,?,?,?)`, [u.id, sha256(token), 'reset', expires]);
  const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
  const link = `${base}/login.html?reset=${token}`;
  const sent = await sendEmail(u.email, 'Reset your ALIF STORE password', `<p>Reset your password: <a href="${link}">${link}</a></p><p>Link expires in 1 hour.</p>`);
  if (!sent) return res.json({ message: generic, email_configured: false, devToken: token, resetUrl: link });
  res.json({ message: generic, email_configured: true });
}));

app.post('/api/auth/reset', wrap(async (req, res) => {
  const { token, newPass } = req.body || {};
  if (!token || !newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Invalid token or password too short' });
  const row = await get(`SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'reset' AND used = 0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
  if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'Reset link invalid or expired' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, row.user_id]);
  await run(`UPDATE email_tokens SET used = 1 WHERE id = ?`, [row.id]);
  await run(`DELETE FROM sessions WHERE user_id = ?`, [row.user_id]);
  await run(`UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = ?`, [row.user_id]);
  res.json({ message: 'Password reset successful. Please login.' });
}));

// ---- ACCOUNT DELETION ----
app.delete('/api/account', auth, wrap(async (req, res) => {
  const { password, confirm } = req.body || {};
  const u = await get(`SELECT id, email, password FROM users WHERE id = ?`, [req.user.id]);
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (!password || !(await bcrypt.compare(String(password), u.password))) return res.status(400).json({ error: 'Incorrect password' });
  const c = String(confirm || '').trim();
  if (c.toUpperCase() !== 'DELETE' && c.toLowerCase() !== u.email.toLowerCase()) return res.status(400).json({ error: 'Type DELETE or your email to confirm' });

  // keep order/transaction records but detach personal link
  await run(`UPDATE orders SET user_id = NULL WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM sessions WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM cart WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM wishlist WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM notifications WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM tickets WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM reviews WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM email_tokens WHERE user_id = ?`, [u.id]);
  await run(`DELETE FROM users WHERE id = ?`, [u.id]);
  res.json({ message: 'Account deleted permanently' });
}));

// ---- PRODUCTS ----
app.get('/api/products', wrap(async (req, res) => {
  const m = await get(`SELECT value FROM settings WHERE key = 'maintenance'`);
  if (m && m.value === 'true') return res.status(503).json({ error: 'Maintenance mode' });
  const rows = await all(`SELECT * FROM products WHERE status = 'active' ORDER BY id DESC`);
  for (const p of rows) {
    p.plans = await all(`SELECT * FROM plans WHERE product_id = ?`, [p.id]);
    const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id = ?`, [p.id]);
    // ---- CHECKOUT ----
app.post('/api/checkout', auth, wrap(async (req, res) => {
  const txid = String(req.body.txid || '').trim().toLowerCase();
  const total = Number(req.body.total_amount || 0);
  const coupon_code = req.body.coupon_code || null;
  if (!/^[0-9a-f]{64}$/.test(txid)) return res.status(400).json({ error: 'Invalid TXID format (64 hex)' });
  const used = await get(`SELECT id FROM orders WHERE lower(txid) = ?`, [txid]);
  if (used) return res.status(400).json({ error: 'TXID already used' });

  let data;
  try {
    const r = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${txid}`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('TronScan HTTP ' + r.status);
    data = await r.json();
  } catch (e) { return res.status(502).json({ error: 'Blockchain check failed. Try in a minute.' }); }
  if (!data || !data.hash) return res.status(400).json({ error: 'Transaction not found' });
  if (data.contractRet !== 'SUCCESS' || data.revert === true) return res.status(400).json({ error: 'Invalid/failed transaction' });
  if (data.confirmed !== true) return res.status(400).json({ error: 'Not confirmed yet — wait a minute' });
  const ageMs = Date.now() - Number(data.timestamp || 0);
  if (!data.timestamp || ageMs > 24 * 3600 * 1000) return res.status(400).json({ error: 'Transaction older than 24h' });

  const pays = (data.trc20TransferInfo || []).filter(t => t.contract_address === USDT_CONTRACT && t.to_address === TRC20_ADDRESS && /^\d+$/.test(String(t.amount_str)));
  if (pays.length === 0) return res.status(400).json({ error: 'No USDT (TRC20) payment to ALIF address' });
  const received = pays.reduce((s, t) => s + BigInt(t.amount_str), 0n);
  const required = BigInt(Math.round(total * 10 ** USDT_DECIMALS));
  if (received < required) {
    const sent = Number(received) / 10 ** USDT_DECIMALS;
    return res.status(400).json({ error: `Insufficient. Sent $${sent}, required $${total}` });
  }

  const cart = await all(`SELECT c.plan_id, c.quantity, p.price, pr.name as prod FROM cart c JOIN plans p ON c.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE c.user_id = ?`, [req.user.id]);
  if (cart.length === 0) return res.status(400).json({ error: 'Cart empty' });

  const o = await run(`INSERT INTO orders (user_id, total_amount, txid, status) VALUES (?,?,?,?)`, [req.user.id, total, txid, 'Paid']);
  const orderId = o.lastID;

  for (const item of cart) {
    for (let i = 0; i < item.quantity; i++) {
      const k = await get(`SELECT id, key_string FROM keys WHERE plan_id = ? AND status = 'available' LIMIT 1`, [item.plan_id]);
      const delivered = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
      if (k) await run(`UPDATE keys SET status = 'sold', order_id = ? WHERE id = ?`, [orderId, k.id]);
      await run(`INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, delivered]);
    }
  }
  await run(`DELETE FROM cart WHERE user_id = ?`, [req.user.id]);
  if (coupon_code) await run(`UPDATE coupons SET used_count = used_count + 1 WHERE code = ?`, [coupon_code]);
  await run(`INSERT INTO notifications (user_id, message) VALUES (?,?)`, [req.user.id, `Order #${orderId} paid — keys delivered to My Orders`]);

  res.json({ message: 'Payment verified & keys delivered', orderId });
}));

// ---- MY ORDERS (payment + delivery status) ----
app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.user.id]);
  for (const o of orders) {
    o.items = await all(`SELECT oi.price, oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
    const out = (o.items || []).some(i => i.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN');
    o.payment_status = o.status;
    o.delivery_status = o.status === 'Paid' ? (out ? 'Processing' : 'Delivered') : o.status;
  }
  res.json(orders);
}));

// ---- WISHLIST ----
app.get('/api/wishlist', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT w.id as wishlist_id, p.* FROM wishlist w JOIN products p ON w.product_id = p.id WHERE w.user_id = ?`, [req.user.id]));
}));
app.post('/api/wishlist', auth, wrap(async (req, res) => {
  const pid = req.body.product_id;
  if (!pid) return res.status(400).json({ error: 'product_id required' });
  const ex = await get(`SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?`, [req.user.id, pid]);
  if (ex) await run(`DELETE FROM wishlist WHERE id = ?`, [ex.id]);
  else await run(`INSERT INTO wishlist (user_id, product_id) VALUES (?,?)`, [req.user.id, pid]);
  res.json({ message: 'Updated' });
}));
app.delete('/api/wishlist/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM wishlist WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

// ---- REVIEWS ----
app.post('/api/review', auth, wrap(async (req, res) => {
  const { product_id, rating, comment } = req.body;
  if (!product_id) return res.status(400).json({ error: 'product_id required' });
  await run(`INSERT INTO reviews (user_id, product_id, rating, comment) VALUES (?,?,?,?)`, [req.user.id, product_id, Math.min(5, Math.max(1, Number(rating) || 5)), String(comment || '').slice(0, 500)]);
  res.json({ message: 'Review added' });
}));

// ---- NOTIFICATIONS ----
app.get('/api/notifications', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30`, [req.user.id]));
}));
app.post('/api/notifications/read', auth, wrap(async (req, res) => {
  await run(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user.id]);
  res.json({ message: 'Marked read' });
}));

// ---- SUPPORT ----
app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
  await run(`INSERT INTO tickets (user_id, subject, message) VALUES (?,?,?)`, [req.user.id, String(subject).slice(0, 120), String(message).slice(0, 2000)]);
  res.json({ message: 'Ticket created' });
}));
app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC`, [req.user.id]));
}));

// ---- ADMIN ----
app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const users = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const orders = await get(`SELECT COUNT(*) as c FROM orders`);
  const revenue = await get(`SELECT SUM(total_amount) as c FROM orders WHERE status='Paid'`);
  const tickets = await get(`SELECT COUNT(*) as c FROM tickets WHERE status='Open'`);
  res.json({ users: users.c, orders: orders.c, revenue: revenue.c || 0, tickets: tickets.c });
}));

app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id = u.id ORDER BY o.id DESC`);
  for (const o of orders) {
    o.items = await all(`SELECT oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
  }
  res.json(orders);
}));

app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM products ORDER BY id DESC`);
  for (const p of rows) {
    p.plans = await all(`SELECT pl.*, (SELECT COUNT(*) FROM keys WHERE plan_id = pl.id AND status = 'available') as stock FROM plans pl WHERE product_id = ?`, [p.id]);
  }
  res.json(rows);
}));

app.post('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const { category, name, description, img, video } = req.body || {};
  if (!category || !name) return res.status(400).json({ error: 'Category & name required' });
  await run(`INSERT INTO products (category, name, description, img, video) VALUES (?,?,?,?,?)`, [category, name, description || '', img || '', video || null]);
  res.json({ message: 'Product created' });
}));

app.delete('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM products WHERE id = ?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.post('/api/admin/plans', auth, isAdmin, wrap(async (req, res) => {
  const { product_id, name, price } = req.body;
  await run(`INSERT INTO plans (product_id, name, price) VALUES (?,?,?)`, [product_id, name, Number(price)]);
  res.json({ message: 'Plan added' });
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body;
  const arr = String(keys || '').split('\n').map(k => k.trim()).filter(k => k);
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
  const { userId, newPass } = req.body;
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Password too short' });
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
  for (const [k, v] of Object.entries(req.body)) {
    await run(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [k, String(v)]);
  }
  res.json({ message: 'Saved' });
}));

// ---- API 404 + fallback ----
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.get('*', (req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg)$/i.test(req.path)) return res.status(404).end();
  res.sendFile(path.join(PUB, 'index.html'));
});

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`ALIF STORE on :${PORT}`)));
