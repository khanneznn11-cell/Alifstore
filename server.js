'use strict';
// ============================================================
//  ALIF STORE — server.js v2
//  Part A: config, security, DB, auth
//  Sub-chunks: A1 foundation · A2/A3 schema · A4 auth
// ============================================================

require('dotenv').config();

const express   = require('express');
const sqlite3   = require('sqlite3').verbose();
const bcrypt    = require('bcryptjs');
const jwt       = require('jsonwebtoken');
const crypto    = require('crypto');
const path      = require('path');
const fs        = require('fs');
const cors      = require('cors');

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));

// ============ ENV (required) ============
const REQUIRED_ENV = ['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'JWT_SECRET', 'TRC20_ADDRESS'];
for (const k of REQUIRED_ENV) {
  if (!process.env[k]) {
    console.error('[boot] missing required env: ' + k);
    process.exit(1);
  }
}

const PORT           = Number(process.env.PORT || 3000);
const NODE_ENV       = process.env.NODE_ENV || 'development';
const ADMIN_EMAIL    = String(process.env.ADMIN_EMAIL).toLowerCase().trim();
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD);
const TRC20_ADDRESS  = String(process.env.TRC20_ADDRESS).trim();
const USDT_CONTRACT  = process.env.USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS  = 6;
const JWT_SECRET     = String(process.env.JWT_SECRET);

const DATA_DIR   = process.env.DATA_DIR || '/tmp';
const UPLOAD_DIR = path.join(DATA_DIR, 'alif_uploads');
const DB_PATH    = path.join(DATA_DIR, 'alif_live.db');

try { fs.mkdirSync(DATA_DIR,   { recursive: true }); } catch (e) {}
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (e) {}

// ============ APP ============
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ============ SECURITY HEADERS ============
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  if (NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// ============ CORS ============
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (NODE_ENV !== 'production') return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('CORS blocked: ' + origin));
  },
  credentials: true
}));

// ============ BODY PARSERS (2mb default / 120mb upload) ============
const jsonSmall = express.json({ limit: '2mb' });
const jsonBig   = express.json({ limit: '120mb' });
app.use((req, res, next) => {
  if (req.path === '/api/upload') return jsonBig(req, res, next);
  return jsonSmall(req, res, next);
});

// ============ RATE LIMITER ============
const rl = new Map();
setInterval(() => {
  const cut = Date.now() - 120000;
  for (const [k, v] of rl) if (v.t < cut) rl.delete(k);
}, 60000).unref();

app.use((req, res, next) => {
  const k = req.ip || '0';
  const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 600) {
    try {
      run(`INSERT INTO activity_logs (action,meta,ip) VALUES (?,?,?)`,
        ['rate_limit', JSON.stringify({ path: req.path }), String(req.ip || '')]).catch(() => {});
    } catch (e) {}
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
});

// ============ STATIC ============
const ROOT = __dirname;
const PUB  = path.join(ROOT, 'public');
const cssDir = fs.existsSync(path.join(PUB, 'css')) ? path.join(PUB, 'css') : path.join(PUB, 'public', 'css');
const jsDir  = fs.existsSync(path.join(PUB, 'js'))  ? path.join(PUB, 'js')  : path.join(PUB, 'public', 'js');

app.use('/css',     express.static(cssDir, { maxAge: '7d' }));
app.use('/js',      express.static(jsDir,  { maxAge: '7d' }));
app.use('/assets',  express.static(path.join(PUB, 'assets'), { maxAge: '30d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.static(PUB, {
  maxAge: '1d',
  setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); }
}));

// ============ DB HELPERS ============
const db = new sqlite3.Database(DB_PATH);
db.configure('busyTimeout', 5000);

const run  = (s, p = []) => new Promise((ok, no) => db.run(s, p, function (e) { e ? no(e) : ok(this); }));
const get  = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all  = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

let txBusy = Promise.resolve();
const tx = (fn) => {
  const next = txBusy.then(async () => {
    await run('BEGIN IMMEDIATE');
    try { const r = await fn(); await run('COMMIT'); return r; }
    catch (e) { try { await run('ROLLBACK'); } catch (_) {} throw e; }
  });
  txBusy = next.catch(() => {});
  return next;
};

// ============================================================
//  END A1 — A2 appends directly below
// ============================================================
// ============ SCHEMA HELPERS ============
async function ensureCol(t, c, def) {
  try {
    const cols = await all('PRAGMA table_info(' + t + ')');
    if (cols.length && !cols.some(x => x.name === c)) {
      await run('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + def);
    }
  } catch (e) {}
}

async function initDb() {
  await run('PRAGMA journal_mode=WAL');
  await run('PRAGMA foreign_keys=ON');

  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT,
    username TEXT,
    avatar TEXT,
    email_verified INTEGER DEFAULT 0,
    role TEXT DEFAULT 'user',
    status TEXT DEFAULT 'active',
    balance REAL DEFAULT 0,
    auth_provider TEXT DEFAULT 'local',
    token_version INTEGER DEFAULT 0,
    notify_orders INTEGER DEFAULT 1,
    notify_updates INTEGER DEFAULT 1,
    notify_support INTEGER DEFAULT 1,
    last_login TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_users_role  ON users(role)`);

  await run(`CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE,
    icon TEXT DEFAULT '',
    cover TEXT DEFAULT '',
    description TEXT DEFAULT '',
    platforms TEXT DEFAULT '["pc"]',
    featured INTEGER DEFAULT 0,
    original INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE,
    icon TEXT DEFAULT '',
    sort INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS brands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE,
    logo TEXT DEFAULT '',
    description TEXT DEFAULT '',
    featured INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER,
    brand_id INTEGER,
    category TEXT,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    description TEXT DEFAULT '',
    img TEXT DEFAULT '',
    gallery TEXT DEFAULT '[]',
    video TEXT,
    platforms TEXT DEFAULT '["pc"]',
    tags TEXT DEFAULT '[]',
    version TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    featured INTEGER DEFAULT 0,
    trending INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_products_game   ON products(game_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_products_status ON products(status)`);

  await run(`CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    original_price REAL,
    sort INTEGER DEFAULT 0
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_plans_product ON plans(product_id)`);

  await run(`CREATE TABLE IF NOT EXISTS keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    key_string TEXT NOT NULL,
    status TEXT DEFAULT 'available',
    order_id INTEGER,
    delivered_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_keys_plan_status ON keys(plan_id, status)`);

  await run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    total_amount REAL NOT NULL,
    subtotal REAL,
    discount REAL DEFAULT 0,
    coupon_code TEXT,
    txid TEXT,
    status TEXT DEFAULT 'Pending',
    payment_method TEXT DEFAULT 'usdt_trc20',
    delivered_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_user   ON orders(user_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_txid   ON orders(txid)`);

  await run(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    plan_id INTEGER NOT NULL,
    price REAL NOT NULL,
    delivered_key TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id)`);

  await run(`CREATE TABLE IF NOT EXISTS cart (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_id INTEGER NOT NULL,
    quantity INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, plan_id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS wishlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, product_id)
  )`);

// ============================================================
//  END A2 — A3 appends directly below
// ============================================================
    await run(`CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    product_id INTEGER,
    order_id INTEGER,
    rating INTEGER,
    comment TEXT,
    status TEXT DEFAULT 'approved',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS review_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id INTEGER,
    reporter_id INTEGER,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT DEFAULT 'general',
    message TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read)`);

  await run(`CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    subject TEXT,
    category TEXT DEFAULT 'general',
    priority TEXT DEFAULT 'normal',
    status TEXT DEFAULT 'Open',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS ticket_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL,
    user_id INTEGER,
    is_admin INTEGER DEFAULT 0,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    type TEXT DEFAULT 'percent',
    value REAL NOT NULL,
    min_order REAL DEFAULT 0,
    max_uses INTEGER DEFAULT 100,
    used_count INTEGER DEFAULT 0,
    enabled INTEGER DEFAULT 1,
    expires_at INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS settings      (key TEXT PRIMARY KEY, value TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS banners       (id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT NOT NULL, image_url TEXT, title TEXT, subtitle TEXT, link TEXT, active INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS updates       (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, type TEXT DEFAULT 'update', title TEXT, note TEXT, img TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS faqs          (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, answer TEXT NOT NULL, sort_order INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS videos        (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, product_id INTEGER, title TEXT, subtitle TEXT, video_url TEXT, sort_order INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  await run(`CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`);

  await run(`CREATE TABLE IF NOT EXISTS email_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    token_hash TEXT,
    type TEXT,
    expires_at INTEGER,
    used INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_email_tokens_hash ON email_tokens(token_hash)`);

  await run(`CREATE TABLE IF NOT EXISTS payment_methods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    name TEXT,
    icon TEXT DEFAULT '',
    type TEXT DEFAULT 'manual',
    address TEXT DEFAULT '',
    instructions TEXT DEFAULT '',
    enabled INTEGER DEFAULT 1,
    sort INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    amount REAL,
    method TEXT,
    reference TEXT,
    status TEXT DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_wallet_tx_ref  ON wallet_transactions(reference)`);

  await run(`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT, day TEXT, UNIQUE(ip, day))`);

  await run(`CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    target TEXT,
    meta TEXT,
    ip TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE INDEX IF NOT EXISTS idx_logs_user ON activity_logs(user_id)`);

  await run(`CREATE TABLE IF NOT EXISTS backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT,
    size INTEGER,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

// ============================================================
//  END A3 — A4 appends directly below
// ============================================================
    // ============ MIGRATIONS (backward-compat) ============
  await ensureCol('users','notify_orders','INTEGER DEFAULT 1');
  await ensureCol('users','notify_updates','INTEGER DEFAULT 1');
  await ensureCol('users','notify_support','INTEGER DEFAULT 1');
  await ensureCol('products','brand_id','INTEGER');
  await ensureCol('products','slug','TEXT');
  await ensureCol('products','gallery',"TEXT DEFAULT '[]'");
  await ensureCol('products','platforms',"TEXT DEFAULT '[\"pc\"]'");
  await ensureCol('products','tags',"TEXT DEFAULT '[]'");
  await ensureCol('products','version',"TEXT DEFAULT ''");
  await ensureCol('products','featured','INTEGER DEFAULT 0');
  await ensureCol('orders','subtotal','REAL');
  await ensureCol('orders','discount','REAL DEFAULT 0');
  await ensureCol('orders','coupon_code','TEXT');
  await ensureCol('orders','delivered_at','DATETIME');
  await ensureCol('plans','original_price','REAL');
  await ensureCol('plans','sort','INTEGER DEFAULT 0');
  await ensureCol('keys','delivered_at','DATETIME');
  await ensureCol('games','slug','TEXT');
  await ensureCol('games','cover',"TEXT DEFAULT ''");
  await ensureCol('games','description',"TEXT DEFAULT ''");
  await ensureCol('games','platforms',"TEXT DEFAULT '[\"pc\"]'");
  await ensureCol('games','featured','INTEGER DEFAULT 0');

  // ============ ADMIN SEED ============
  const adm = await get(`SELECT id, role FROM users WHERE email=?`, [ADMIN_EMAIL]);
if (!adm) {
  const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
  await run(`INSERT OR IGNORE INTO users (email,password,username,role,email_verified) VALUES (?,?,?,?,1)`,
    [ADMIN_EMAIL, h, 'Admin', 'admin']);
} else if (adm.role !== 'admin') {
  await run(`UPDATE users SET role='admin' WHERE email=?`, [ADMIN_EMAIL]);
}
  // ============ SETTINGS DEFAULTS ============
  const defaults = {
    maintenance:    'false',
    announcement:   'Instant Delivery · 100% Undetected · Use ALIF10 for 10% OFF',
    logo_url:       '',
    hero_title:     'Undetected Cheats For Pro Players',
    hero_subtitle:  'Instant delivery · Auto key system · 24/7 support',
    hero_image:     '',
    telegram_link:  'https://t.me/alifstore',
    theme_default:  'dark',
    snow_enabled:   'true',
    sound_enabled:  'true',
    contact_email:  'sayhxn.x@gmail.com'
  };
  for (const [k, v] of Object.entries(defaults)) {
    const row = await get(`SELECT key FROM settings WHERE key=?`, [k]);
    if (!row) await run(`INSERT INTO settings (key,value) VALUES (?,?)`, [k, v]);
  }

  // ============ ANNOUNCEMENTS SEED ============
  const annc = await get(`SELECT COUNT(*) as c FROM announcements`);
if (annc.c === 0) {
  await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,1)`,
    ['Instant Auto-Delivery — USDT / UPI / Binance Pay']);
  await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,2)`,
    ['Use ALIF10 for 10% OFF on all products']);
  await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,3)`,
    ['24/7 support · Telegram: @alifstore']);
}
  // end initDb
// ============ AUTH MIDDLEWARE ============
const auth = wrap(async (req, res, next) => {
  const hdr = req.headers.authorization || '';
  const t   = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
  if (!t) return res.status(401).json({ error: 'Unauthorized' });

  let p;
  try { p = jwt.verify(t, JWT_SECRET); }
  catch (e) { return res.status(401).json({ error: 'Invalid token' }); }

  const u = await get(`SELECT * FROM users WHERE id=?`, [p.id]);
  if (!u) return res.status(401).json({ error: 'Unauthorized' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  if ((p.tv || 0) !== (u.token_version || 0)) return res.status(401).json({ error: 'Session expired' });

  if (p.jti) {
    const s = await get(`SELECT id FROM sessions WHERE id=? AND user_id=?`, [p.jti, u.id]);
    if (!s) return res.status(401).json({ error: 'Session expired' });
    await run(`UPDATE sessions SET last_seen=CURRENT_TIMESTAMP WHERE id=?`, [p.jti]);
  }

  req.user = { id: u.id, email: u.email, role: u.role, jti: p.jti };
  next();
});

const isAdmin = wrap(async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const u = await get(`SELECT id,role,staff_role,permissions,status FROM users WHERE id=?`, [req.user.id]);
  if (!u) return res.status(401).json({ error: 'Unauthorized' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  if (u.role === 'admin') return next();
  if (u.role !== 'staff') return res.status(403).json({ error: 'Admin only' });
  const G = global.__alifAdmin;
  if (!G) return res.status(403).json({ error: 'Admin extension not loaded' });
  const perms = await G.permsOf(u);
  const map = [
    [/^\/api\/admin\/products|\/plans|\/keys/, 'products.manage'],
    [/^\/api\/admin\/games/, 'games.manage'],
    [/^\/api\/admin\/categories|\/brands/, 'products.manage'],
    [/^\/api\/admin\/orders|\/approve-order|\/reject-order/, 'orders.manage'],
    [/^\/api\/admin\/topups|\/topup-action/, 'payments.view'],
    [/^\/api\/admin\/users|\/user-status|\/reset-password|\/user-balance|\/user-role/, 'users.manage'],
    [/^\/api\/admin\/coupons/, 'coupons.manage'],
    [/^\/api\/admin\/reviews/, 'reviews.manage'],
    [/^\/api\/admin\/tickets|\/reply-ticket/, 'tickets.manage'],
    [/^\/api\/admin\/settings/, 'settings.manage'],
    [/^\/api\/admin\/updates|\/faqs|\/banners|\/announcements|\/videos/, 'content.manage'],
    [/^\/api\/admin\/payment-methods/, 'settings.manage'],
    [/^\/api\/admin\/staff/, 'staff.manage'],
    [/^\/api\/admin\/backup/, 'staff.manage'],
    [/^\/api\/admin\/activity-logs/, 'dashboard.view'],
    [/^\/api\/admin\/dashboard|\/stats/, 'dashboard.view']
  ];
  for (const [re, p] of map) {
    if (re.test(req.path) && !perms.includes(p)) {
      return res.status(403).json({ error: 'Missing permission: ' + p });
    }
  }
  next();
});

const isSuperAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Super admin only' });
  next();
};

const logActivity = async (userId, action, target, meta, ip) => {
  try {
    await run(`INSERT INTO activity_logs (user_id,action,target,meta,ip) VALUES (?,?,?,?,?)`,
      [userId || null, action, target || null, meta ? JSON.stringify(meta) : null, ip || null]);
  } catch (e) {}
};

async function issueSession(u, req) {
  const jti = crypto.randomUUID();
  await run(`INSERT INTO sessions (id,user_id,user_agent,ip) VALUES (?,?,?,?)`,
    [jti, u.id, String(req.headers['user-agent'] || '').slice(0, 240), req.ip || '']);
  await run(`UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?`, [u.id]);
  const token = jwt.sign(
    { id: u.id, email: u.email, role: u.role, tv: u.token_version || 0, jti },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  await logActivity(u.id, 'login', null, null, req.ip);
  return {
    token,
    email: u.email,
    role: u.role,
    user: { id: u.id, email: u.email, username: u.username }
  };
}

// ============================================================
//  END Part A — Part B (public reads, auth routes, cart,
//  checkout, wallet) appends directly below
// ============================================================
// ============================================================
//  ALIF STORE — server.js v2 — Part B
//  payment verify + auth (register/login) + site-info
// ============================================================

// ============ PAYMENT VERIFY ============
async function verifyBinanceDeposit(txid, amt) {
  try {
    const k = process.env.BINANCE_API_KEY;
    const s = process.env.BINANCE_SECRET_KEY;
    if (!k || !s) return null;
    const ts = Date.now();
    const q = 'coin=USDT&startTime=' + (ts - 86400000) + '&timestamp=' + ts;
    const sig = crypto.createHmac('sha256', s).update(q).digest('hex');
    const r = await fetch(
      'https://api.binance.com/sapi/v1/capital/deposit/hisrec?' + q + '&signature=' + sig,
      { headers: { 'X-MBX-APIKEY': k }, signal: AbortSignal.timeout(12000) }
    );
    const d = await r.json();
    if (!Array.isArray(d)) return null;
    const t = String(txid || '').toLowerCase();
    return d.find(x =>
      String(x.txId || '').toLowerCase() === t &&
      Number(x.status) === 1 &&
      Number(x.amount) >= Number(amt)
    ) || null;
  } catch (e) { return null; }
}

async function verifyTronScan(txid, amt) {
  try {
    const r = await fetch(
      'https://apilist.tronscanapi.com/api/transaction-info?hash=' + txid,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!r.ok) return null;
    const d = await r.json();
    if (!d || !d.hash || d.contractRet !== 'SUCCESS' || d.revert === true || d.confirmed !== true) return null;
    if (!d.timestamp || Date.now() - Number(d.timestamp) > 86400000) return null;
    const pays = (d.trc20TransferInfo || []).filter(t =>
      t.contract_address === USDT_CONTRACT &&
      t.to_address === TRC20_ADDRESS &&
      /^\d+$/.test(String(t.amount_str))
    );
    if (!pays.length) return null;
    const rec = pays.reduce((s, t) => s + BigInt(t.amount_str), 0n);
    const req = BigInt(Math.round(Number(amt) * 10 ** USDT_DECIMALS));
    return rec >= req ? { ok: true } : null;
  } catch (e) { return null; }
}

async function verifyUsdt(txid, amt) {
  if (!/^[0-9a-f]{64}$/i.test(String(txid || ''))) return false;
  if (await verifyBinanceDeposit(txid, amt)) return true;
  if (await verifyTronScan(txid, amt)) return true;
  return false;
}

// ============ SITE INFO ============
app.get('/api/config', (req, res) =>
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' })
);

app.get('/api/site-info', wrap(async (req, res) => {
  try {
    const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const ip = String(req.ip || '0').slice(0, 80);
    await run(`INSERT OR IGNORE INTO visits (ip,day) VALUES (?,?)`, [ip, day]);
  } catch (e) {}

  const s = {};
  const rows = await all(`SELECT key,value FROM settings`);
  rows.forEach(r => { s[r.key] = r.value; });

  const ann = await all(`SELECT message FROM announcements WHERE active=1 ORDER BY sort ASC, id ASC`);

  res.json({
    logo:           s.logo_url || '',
    announcement:   s.announcement || '',
    announcements:  ann.map(a => a.message),
    maintenance:    s.maintenance === 'true',
    hero_title:     s.hero_title || 'Undetected Cheats For Pro Players',
    hero_subtitle:  s.hero_subtitle || 'Instant delivery · Auto key system · 24/7 support',
    hero_image:     s.hero_image || '',
    telegram:       s.telegram_link || '',
    theme_default:  s.theme_default || 'dark',
    snow_enabled:   s.snow_enabled === 'true',
    sound_enabled:  s.sound_enabled !== 'false',
    contact_email:  s.contact_email || ''
  });
}));

// ============ AUTH: register + login ============
app.post('/api/register', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password min 6 chars' });
  if (await get(`SELECT id FROM users WHERE email=?`, [email])) return res.status(400).json({ error: 'Email already registered' });

  const h = await bcrypt.hash(password, 10);
  const un = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30) || 'user';

  await run(`INSERT INTO users (email,password,username) VALUES (?,?,?)`, [email, h, un]);
  await logActivity(null, 'register', email, null, req.ip);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');
  const u = await get(`SELECT * FROM users WHERE email=?`, [email]);

  if (!u || !u.password || !(await bcrypt.compare(password, u.password))) {
    await logActivity(u ? u.id : null, 'login_fail', email, null, req.ip);
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });

  res.json(await issueSession(u, req));
}));

// ============================================================
//  END B1 — B2 appends directly below
// ============================================================
// ============ AUTH: google + logout + me ============
app.post('/api/auth/google', wrap(async (req, res) => {
  const cred = String((req.body || {}).credential || '');
  if (!cred) return res.status(400).json({ error: 'Missing Google credential' });

  try {
    const r = await fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred),
      { signal: AbortSignal.timeout(8000) }
    );
    if (!r.ok) return res.status(401).json({ error: 'Google token invalid' });
    const info = await r.json();
    if (String(info.email_verified) !== 'true') return res.status(401).json({ error: 'Google email not verified' });
    if (process.env.GOOGLE_CLIENT_ID && info.aud !== process.env.GOOGLE_CLIENT_ID) {
      return res.status(401).json({ error: 'Google audience mismatch' });
    }

    const email = String(info.email || '').toLowerCase();
    let u = await get(`SELECT * FROM users WHERE email=?`, [email]);
    if (!u) {
      const un = (info.name || email.split('@')[0]).replace(/[^a-zA-Z0-9_. -]/g, '').slice(0, 30) || 'user';
      await run(`INSERT INTO users (email,username,email_verified,auth_provider) VALUES (?,?,1,'google')`, [email, un]);
      u = await get(`SELECT * FROM users WHERE email=?`, [email]);
      await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
        [u.id, 'welcome', 'Welcome to ALIF STORE — Google login successful']);
    }
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });

    res.json(await issueSession(u, req));
  } catch (e) {
    res.status(502).json({ error: 'Google verification failed' });
  }
}));

app.post('/api/logout', auth, wrap(async (req, res) => {
  if (req.user.jti) await run(`DELETE FROM sessions WHERE id=? AND user_id=?`, [req.user.jti, req.user.id]);
  await logActivity(req.user.id, 'logout', null, null, req.ip);
  res.json({ message: 'Logged out' });
}));

app.post('/api/logout-all', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE user_id=?`, [req.user.id]);
  await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [req.user.id]);
  await logActivity(req.user.id, 'logout_all', null, null, req.ip);
  res.json({ message: 'Logged out all devices' });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(
    `SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,
            notify_orders,notify_updates,notify_support,last_login,created_at
     FROM users WHERE id=?`, [req.user.id]
  );
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json(u);
}));

app.patch('/api/profile', auth, wrap(async (req, res) => {
  const { username, avatar, notify_orders, notify_updates, notify_support } = req.body || {};

  if (username !== undefined) {
    const un = String(username).trim();
    if (!/^[a-zA-Z0-9_. -]{2,30}$/.test(un)) return res.status(400).json({ error: 'Username 2-30 chars' });
    await run(`UPDATE users SET username=? WHERE id=?`, [un, req.user.id]);
  }
  if (avatar !== undefined) {
    const av = String(avatar);
    if (av && !/^https?:\/\//.test(av) && !av.startsWith('/uploads/')) return res.status(400).json({ error: 'Invalid avatar' });
    await run(`UPDATE users SET avatar=? WHERE id=?`, [av, req.user.id]);
  }
  if (notify_orders  !== undefined) await run(`UPDATE users SET notify_orders=?  WHERE id=?`, [notify_orders  ? 1 : 0, req.user.id]);
  if (notify_updates !== undefined) await run(`UPDATE users SET notify_updates=? WHERE id=?`, [notify_updates ? 1 : 0, req.user.id]);
  if (notify_support !== undefined) await run(`UPDATE users SET notify_support=? WHERE id=?`, [notify_support ? 1 : 0, req.user.id]);

  res.json(await get(
    `SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,
            notify_orders,notify_updates,notify_support,last_login,created_at
     FROM users WHERE id=?`, [req.user.id]
  ));
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password min 6' });
  const u = await get(`SELECT password FROM users WHERE id=?`, [req.user.id]);
  if (!(await bcrypt.compare(String(oldPass || ''), u.password || ''))) {
    return res.status(400).json({ error: 'Wrong current password' });
  }
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=? WHERE id=?`, [h, req.user.id]);
  await logActivity(req.user.id, 'password_change', null, null, req.ip);
  res.json({ message: 'Password updated' });
}));

// ============================================================
//  END B2 — B3 appends directly below
// ============================================================
// ============ AUTH: forgot + reset (no devToken leak) ============
app.post('/api/auth/forgot', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  if (!email) return res.status(400).json({ error: 'Email required' });

  const u = await get(`SELECT id FROM users WHERE email=?`, [email]);
  if (u) {
    const token = crypto.randomBytes(32).toString('hex');
    await run(`INSERT INTO email_tokens (user_id,token_hash,type,expires_at) VALUES (?,?,?,?)`,
      [u.id, sha256(token), 'reset', Date.now() + 3600000]);
    const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
    const link = base + '/login.html?reset=' + token;

    try {
      if (process.env.SMTP_HOST && process.env.SMTP_USER) {
        const nodemailer = require('nodemailer');
        const t = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: Number(process.env.SMTP_PORT) === 465,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        });
        await t.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: email,
          subject: 'ALIF STORE — password reset',
          text: 'Reset link (valid 1 hour): ' + link
        });
      } else {
        console.log('[forgot] ' + email + ' -> ' + link);
      }
    } catch (e) { console.error('[forgot] mail fail', e.message); }
  }
  res.json({ message: 'If an account exists, a reset link has been sent.' });
}));

app.post('/api/auth/reset', wrap(async (req, res) => {
  const { token, newPass } = req.body || {};
  if (!token || !newPass || String(newPass).length < 6) {
    return res.status(400).json({ error: 'Invalid token or password' });
  }
  const row = await get(
    `SELECT * FROM email_tokens WHERE token_hash=? AND type='reset' AND used=0 ORDER BY id DESC LIMIT 1`,
    [sha256(token)]
  );
  if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'Invalid or expired reset link' });

  const nh = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=?,token_version=COALESCE(token_version,0)+1 WHERE id=?`, [nh, row.user_id]);
  await run(`UPDATE email_tokens SET used=1 WHERE id=?`, [row.id]);
  await run(`DELETE FROM sessions WHERE user_id=?`, [row.user_id]);
  await logActivity(row.user_id, 'password_reset', null, null, req.ip);
  res.json({ message: 'Password reset — please login' });
}));

// ============ UPLOAD ============
app.post('/api/upload', auth, wrap(async (req, res) => {
  const { filename, type, data } = req.body || {};
  if (!data) return res.status(400).json({ error: 'No file data' });

  const mime = String(type || '');
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  if (!isImage && !isVideo) return res.status(400).json({ error: 'Only image/video allowed' });

  const maxBytes = isVideo ? 70 * 1024 * 1024
    : (req.user.role === 'admin' ? 15 * 1024 * 1024 : 6 * 1024 * 1024);

  const buf = Buffer.from(String(data).replace(/^data:.*;base64,/, ''), 'base64');
  if (buf.length > maxBytes) return res.status(400).json({ error: 'File too large' });

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const preset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (cloudName && preset) {
    try {
      const safe = String(filename || ('f_' + Date.now())).replace(/[^a-zA-Z0-9._-]/g, '_');
      const fd = new FormData();
      fd.append('file', new Blob([buf], { type: mime }), safe);
      fd.append('upload_preset', isVideo ? (process.env.CLOUDINARY_VIDEO_PRESET || preset) : preset);
      const r = await fetch('https://api.cloudinary.com/v1_1/' + cloudName + '/auto/upload', {
        method: 'POST', body: fd, signal: AbortSignal.timeout(120000)
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.secure_url) return res.json({ url: j.secure_url });
    } catch (e) {}
  }

  let ext = '.jpg';
  if (mime.includes('png')) ext = '.png';
  else if (mime.includes('webp')) ext = '.webp';
  else if (mime.includes('gif'))  ext = '.gif';
  else if (mime.includes('mp4'))  ext = '.mp4';
  else if (mime.includes('webm')) ext = '.webm';

  const name = 'u_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + ext;
  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return res.json({ url: '/uploads/' + name });
  } catch (e) {
    return res.status(500).json({ error: 'Upload save failed' });
  }
}));

// ============================================================
//  END B3 — B4 appends directly below
// ============================================================
// ============ PUBLIC READS: games ============
app.get('/api/games', wrap(async (req, res) => {
  const rows = await all(`
    SELECT g.*,
      (SELECT COUNT(*) FROM products p
       WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count,
      COALESCE(NULLIF(g.cover,''), NULLIF(g.icon,''),
        (SELECT p.img FROM products p
         WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name)) AND p.img!=''
         LIMIT 1)) as cover_resolved
    FROM games g
    WHERE COALESCE(g.status,'active')='active'
    ORDER BY g.featured DESC, g.id ASC
  `);
  res.json(rows);
}));

app.get('/api/game/:slug', wrap(async (req, res) => {
  const key = String(req.params.slug || '').trim();
  const g = await get(`SELECT * FROM games WHERE (slug=? OR lower(name)=lower(?)) AND COALESCE(status,'active')='active'`, [key, key]);
  if (!g) return res.status(404).json({ error: 'Game not found' });
  const products = await all(`
    SELECT * FROM products
    WHERE status='active' AND (game_id=? OR lower(trim(category))=lower(?))
    ORDER BY featured DESC, id DESC
  `, [g.id, g.name]);
  for (const p of products) {
    p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
    const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id=? AND status='approved'`, [p.id]);
    p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
  }
  g.products = products;
  res.json(g);
}));

// ============ PUBLIC READS: products ============
app.get('/api/products', wrap(async (req, res) => {
  const m = await get(`SELECT value FROM settings WHERE key='maintenance'`);
  if (m && m.value === 'true') return res.status(503).json({ error: 'Maintenance mode' });

  const limit    = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10)));
  const offset   = Math.max(0, parseInt(req.query.offset || '0', 10));
  const sort     = String(req.query.sort || 'newest');
  const q        = String(req.query.q || '').trim();
  const platform = String(req.query.platform || '').trim();

  let where = `WHERE status='active'`;
  const params = [];
  if (q) {
    where += ` AND (lower(name) LIKE ? OR lower(category) LIKE ? OR lower(description) LIKE ?)`;
    params.push('%' + q.toLowerCase() + '%', '%' + q.toLowerCase() + '%', '%' + q.toLowerCase() + '%');
  }
  if (platform) {
    where += ` AND lower(platforms) LIKE ?`;
    params.push('%' + platform.toLowerCase() + '%');
  }

  let orderBy = 'id DESC';
  if (sort === 'popular') orderBy = 'trending DESC, id DESC';
  else if (sort === 'featured') orderBy = 'featured DESC, id DESC';

  const total = await get(`SELECT COUNT(*) as c FROM products ${where}`, params);
  const rows = await all(`SELECT * FROM products ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, limit, offset]);

  for (const p of rows) {
    p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
    const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id=? AND status='approved'`, [p.id]);
    p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
  }

  res.json({ products: rows, total: total.c, limit, offset });
}));

app.get('/api/product/:id', wrap(async (req, res) => {
  const key = String(req.params.id || '');
  const p = /^\d+$/.test(key)
    ? await get(`SELECT * FROM products WHERE id=?`, [key])
    : await get(`SELECT * FROM products WHERE slug=?`, [key]);
  if (!p) return res.status(404).json({ error: 'Not found' });

  p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
  p.reviews = await all(`
    SELECT r.*, COALESCE(u.username, 'User') as username
    FROM reviews r LEFT JOIN users u ON r.user_id=u.id
    WHERE r.product_id=? AND r.status='approved' ORDER BY r.id DESC LIMIT 50`, [p.id]);

  p.related = await all(`
    SELECT * FROM products WHERE status='active' AND id!=? AND (game_id=? OR category=?)
    ORDER BY trending DESC, id DESC LIMIT 6`, [p.id, p.game_id, p.category]);
  for (const r of p.related) {
    r.plans = await all(`SELECT * FROM plans WHERE product_id=?`, [r.id]);
  }
  res.json(p);
}));

// ============================================================
//  END B4 — B5 appends directly below
// ============================================================
// ============ PUBLIC READS: misc ============
app.get('/api/categories', wrap(async (req, res) => {
  const rows = await all(`
    SELECT c.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND lower(trim(p.category))=lower(c.name)) as product_count
    FROM categories c ORDER BY c.sort ASC, c.name ASC`);
  res.json(rows);
}));

app.get('/api/brands', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM brands ORDER BY featured DESC, name ASC`));
}));

app.get('/api/payment-methods', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods WHERE enabled=1 ORDER BY sort ASC, id ASC`));
}));

app.get('/api/updates', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC LIMIT 100`));
}));

app.get('/api/videos/:game', wrap(async (req, res) => {
  const g = String(req.params.game || '');
  res.json(await all(`
    SELECT v.* FROM videos v JOIN games g ON v.game_id=g.id
    WHERE lower(g.name)=lower(?) ORDER BY v.sort_order ASC, v.id ASC`, [g]));
}));

app.get('/api/faqs', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`));
}));

// ============ CART ============
app.get('/api/cart', auth, wrap(async (req, res) => {
  const rows = await all(`
    SELECT c.id, c.quantity, p.id as plan_id, p.name as plan_name, p.price,
           pr.id as product_id, pr.name as product_name, pr.img
    FROM cart c
    JOIN plans p ON c.plan_id=p.id
    JOIN products pr ON p.product_id=pr.id
    WHERE c.user_id=?`, [req.user.id]);
  const subtotal = rows.reduce((s, r) => s + Number(r.price) * Number(r.quantity), 0);
  res.json({ items: rows, subtotal: Math.round(subtotal * 100) / 100 });
}));

app.post('/api/cart', auth, wrap(async (req, res) => {
  const plan_id = Number((req.body || {}).plan_id);
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const plan = await get(`SELECT * FROM plans WHERE id=?`, [plan_id]);
  if (!plan) return res.status(404).json({ error: 'Plan not found' });
  const ex = await get(`SELECT * FROM cart WHERE user_id=? AND plan_id=?`, [req.user.id, plan_id]);
  if (ex) await run(`UPDATE cart SET quantity=quantity+1 WHERE id=?`, [ex.id]);
  else    await run(`INSERT INTO cart (user_id,plan_id) VALUES (?,?)`, [req.user.id, plan_id]);
  res.json({ message: 'Added' });
}));

app.patch('/api/cart/:id', auth, wrap(async (req, res) => {
  const q = Math.max(1, Math.min(99, parseInt((req.body || {}).quantity || 1, 10)));
  await run(`UPDATE cart SET quantity=? WHERE id=? AND user_id=?`, [q, req.params.id, req.user.id]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/cart/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM cart WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

// ============ COUPON (server-side subtotal) ============
app.post('/api/coupon', auth, wrap(async (req, res) => {
  const code = String((req.body || {}).code || '').toUpperCase().trim();
  const c = await get(`SELECT * FROM coupons WHERE code=? AND enabled=1`, [code]);
  if (!c) return res.status(400).json({ error: 'Invalid coupon' });
  if (Number(c.used_count) >= Number(c.max_uses)) return res.status(400).json({ error: 'Limit reached' });
  if (c.expires_at && c.expires_at < Date.now()) return res.status(400).json({ error: 'Coupon expired' });
  if (c.starts_at && c.starts_at > Date.now()) return res.status(400).json({ error: 'Coupon not started' });
  if (typeof global.couponUsable === 'function' && !(await global.couponUsable(c, req.user.id))) {
    return res.status(400).json({ error: 'Coupon not applicable to your cart' });
  }

  const cart = await all(`
    SELECT c.quantity, p.price FROM cart c JOIN plans p ON c.plan_id=p.id WHERE c.user_id=?`, [req.user.id]);
  const subtotal = cart.reduce((s, it) => s + Number(it.price) * Number(it.quantity), 0);
  if (subtotal < Number(c.min_order)) return res.status(400).json({ error: 'Min $' + c.min_order });

  const disc = c.type === 'percent' ? subtotal * (Number(c.value) / 100) : Number(c.value);
  res.json({
    discount:  Math.round(disc * 100) / 100,
    new_total: Math.round(Math.max(0, subtotal - disc) * 100) / 100
  });
}));

// ============================================================
//  END B5 — B6a appends directly below
// ============================================================
// ============ WALLET ============
app.get('/api/wallet', auth, wrap(async (req, res) => {
  const u = await get(`SELECT balance FROM users WHERE id=?`, [req.user.id]);
  const tx = await all(`SELECT * FROM wallet_transactions WHERE user_id=? ORDER BY id DESC LIMIT 50`, [req.user.id]);
  res.json({ balance: u.balance || 0, transactions: tx });
}));

app.post('/api/wallet/topup', auth, wrap(async (req, res) => {
  const amount = Number((req.body || {}).amount || 0);
  const method = String((req.body || {}).method || '').toLowerCase();
  const reference = String((req.body || {}).reference || '').trim();

  if (!(amount >= 1 && amount <= 10000)) return res.status(400).json({ error: 'Amount $1 - $10000' });
  if (!reference || reference.length < 4) return res.status(400).json({ error: 'Reference required' });
  if (await get(`SELECT id FROM wallet_transactions WHERE lower(reference)=?`, [reference.toLowerCase()])) {
    return res.status(400).json({ error: 'Reference already used' });
  }
  const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [method]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });

  if (method === 'binance_gift_card') {
    const codes = reference.split(/\s+/).map(x => x.trim()).filter(Boolean);
    if (codes.length > 8) return res.status(400).json({ error: 'Max 8 codes per request' });
    for (const c of codes) {
      if (!/^[A-Z0-9-]{10,30}$/i.test(c)) return res.status(400).json({ error: 'Invalid gift card code format' });
    }
  }

  let auto = false;
  if (pm.type === 'auto' && method === 'usdt_trc20') {
    auto = await verifyUsdt(reference, amount);
    if (!auto) return res.status(400).json({ error: 'TXID not verified' });
  }

  const status = auto ? 'Completed' : 'Pending';
  await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`,
    [req.user.id, amount, method, reference, status]);

  if (auto) {
    await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [amount, req.user.id]);
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
      [req.user.id, 'wallet', 'Wallet credited +$' + amount.toFixed(2)]);
    return res.json({ message: 'Wallet credited +$' + amount.toFixed(2), status: 'Completed' });
  }
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
    [req.user.id, 'wallet', 'Top-up $' + amount.toFixed(2) + ' (' + pm.name + ') submitted — awaiting approval']);
  res.json({ message: 'Top-up submitted — pending ' + pm.name + ' approval', status: 'Pending' });
}));

// ============ CHECKOUT (part 1 — setup + wallet branch) ============
app.post('/api/checkout', auth, wrap(async (req, res) => {
  const methodCode  = String((req.body || {}).method || 'usdt_trc20').toLowerCase();
  const couponInput = String((req.body || {}).coupon_code || '').toUpperCase().trim();
  const ref         = String((req.body || {}).reference || (req.body || {}).txid || '').trim();

  const cart = await all(`
    SELECT c.plan_id, c.quantity, p.price
    FROM cart c JOIN plans p ON c.plan_id=p.id
    WHERE c.user_id=?`, [req.user.id]);
  if (!cart.length) return res.status(400).json({ error: 'Cart empty' });

  // server-side total — ignore any client-supplied price
  let subtotal = cart.reduce((s, it) => s + Number(it.price) * Number(it.quantity), 0);
  let total = subtotal;
  let appliedCoupon = null;
  let discount = 0;

 if (couponInput) {
  const c = await get(`SELECT * FROM coupons WHERE code=? AND enabled=1`, [couponInput]);
  if (c && Number(c.used_count) < Number(c.max_uses) &&
      (!c.starts_at || c.starts_at < Date.now()) &&
      (!c.expires_at || c.expires_at > Date.now()) &&
      total >= Number(c.min_order) &&
      (typeof global.couponUsable !== 'function' || await global.couponUsable(c, req.user.id))) {
    discount = c.type === 'percent' ? total * (Number(c.value) / 100) : Number(c.value);
    total = Math.max(0, total - discount);
    appliedCoupon = c.code;
  }
 }
  total    = Math.round(total    * 100) / 100;
  subtotal = Math.round(subtotal * 100) / 100;
  discount = Math.round(discount * 100) / 100;
  if (!(total > 0)) return res.status(400).json({ error: 'Invalid order total' });

  // ---- wallet path ----
  if (methodCode === 'wallet') {
    try {
      const orderId = await tx(async () => {
        const deduct = await run(
          `UPDATE users SET balance=balance-? WHERE id=? AND balance>=?`,
          [total, req.user.id, total]
        );
        if (!deduct.changes) throw new Error('INSUFFICIENT');

        const o = await run(
          `INSERT INTO orders (user_id,total_amount,subtotal,discount,coupon_code,txid,status,payment_method)
           VALUES (?,?,?,?,?,?,?,?)`,
          [req.user.id, total, subtotal, discount, appliedCoupon,
           'WALLET-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'), 'Paid', 'wallet']
        );
        const id = o.lastID;

        for (const it of cart) {
          for (let q = 0; q < it.quantity; q++) {
            const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
            const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
            if (k) {
              await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id, k.id]);
            }
            await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`,
              [id, it.plan_id, it.price, dv]);
          }
        }
        if (appliedCoupon) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [appliedCoupon]);
        await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
        await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`,
          [req.user.id, -total, 'wallet', 'ORDER-' + id, 'Completed']);
        await run(`UPDATE orders SET delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id]);
        return id;
      });

      await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
        [req.user.id, 'order', 'Order #' + orderId + ' paid from wallet — keys delivered']);
      return res.json({ message: 'Paid with wallet — keys delivered!', orderId, status: 'Paid', total });
    } catch (e) {
      if (e.message === 'INSUFFICIENT') return res.status(400).json({ error: 'Insufficient wallet balance' });
      throw e;
    }
  }

// ============================================================
//  END B6a — B6b (checkout external branch) IMMEDIATELY below
// ============================================================
    // ---- external payment path ----
  const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [methodCode]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
  if (!ref) return res.status(400).json({ error: 'Payment reference required' });
  if (await get(`SELECT id FROM orders WHERE lower(txid)=?`, [ref.toLowerCase()])) {
    return res.status(400).json({ error: 'Reference already used' });
  }

  let auto = false;
  if (pm.type === 'auto') {
    if (methodCode !== 'usdt_trc20') return res.status(400).json({ error: 'Auto verify not configured' });
    auto = await verifyUsdt(ref, total);
    if (!auto) return res.status(400).json({ error: 'Payment not verified — TXID not found, not credited, or insufficient' });
  } else if (ref.length < 6 || ref.length > 200) {
    return res.status(400).json({ error: 'Reference 6-200 chars' });
  }

  const orderId = await tx(async () => {
    const o = await run(
      `INSERT INTO orders (user_id,total_amount,subtotal,discount,coupon_code,txid,status,payment_method,delivered_at)
       VALUES (?,?,?,?,?,?,?,?,${auto ? 'CURRENT_TIMESTAMP' : 'NULL'})`,
      [req.user.id, total, subtotal, discount, appliedCoupon, ref, auto ? 'Paid' : 'Pending', methodCode]
    );
    const id = o.lastID;

    for (const it of cart) {
      for (let q = 0; q < it.quantity; q++) {
        if (auto) {
          const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
          const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
          if (k) {
            await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id, k.id]);
          }
          await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`,
            [id, it.plan_id, it.price, dv]);
        } else {
          await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,NULL)`,
            [id, it.plan_id, it.price]);
        }
      }
    }
    if (appliedCoupon) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [appliedCoupon]);
    await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
    return id;
  });

  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
    [req.user.id, 'order',
      auto
        ? ('Order #' + orderId + ' paid — keys delivered')
        : ('Order #' + orderId + ' submitted — awaiting ' + pm.name + ' approval')]);
  await logActivity(req.user.id, 'checkout', 'order:' + orderId, { total, method: methodCode }, req.ip);

  res.json({
    message: auto ? 'Verified & delivered' : ('Order submitted — pending ' + pm.name + ' approval'),
    orderId,
    status: auto ? 'Paid' : 'Pending',
    total
  });
}));

// ============================================================
//  END B6b — B7 appends directly below
// ============================================================
// ============ USER ORDERS ============
app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`, [req.user.id]);
  for (const o of orders) {
    o.items = await all(`
      SELECT oi.price, COALESCE(oi.delivered_key,'PENDING-APPROVAL') as delivered_key,
             p.name as plan_name, pr.name as product_name, pr.img
      FROM order_items oi
      JOIN plans p ON oi.plan_id=p.id
      JOIN products pr ON p.product_id=pr.id
      WHERE oi.order_id=?`, [o.id]);
    o.payment_status = o.status;
    const hasOut = o.items.some(it => it.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN');
    if (o.status === 'Paid')           o.delivery_status = hasOut ? 'Processing' : 'Delivered';
    else if (o.status === 'Cancelled') o.delivery_status = 'Cancelled';
    else                               o.delivery_status = 'Pending';
  }
  res.json(orders);
}));

// ============ WISHLIST ============
app.get('/api/wishlist', auth, wrap(async (req, res) => {
  res.json(await all(`
    SELECT w.id as wishlist_id, p.* FROM wishlist w
    JOIN products p ON w.product_id=p.id WHERE w.user_id=?`, [req.user.id]));
}));

app.post('/api/wishlist', auth, wrap(async (req, res) => {
  const pid = Number((req.body || {}).product_id);
  if (!pid) return res.status(400).json({ error: 'product_id required' });
  const ex = await get(`SELECT id FROM wishlist WHERE user_id=? AND product_id=?`, [req.user.id, pid]);
  if (ex) await run(`DELETE FROM wishlist WHERE id=?`, [ex.id]);
  else    await run(`INSERT INTO wishlist (user_id,product_id) VALUES (?,?)`, [req.user.id, pid]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/wishlist/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM wishlist WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

// ============ REVIEWS ============
app.post('/api/review', auth, wrap(async (req, res) => {
  const { product_id, rating, comment } = req.body || {};
  if (!product_id) return res.status(400).json({ error: 'product_id required' });

  const r = Math.min(5, Math.max(1, Number(rating) || 5));

  const bought = await get(`
    SELECT o.id FROM orders o
    JOIN order_items oi ON oi.order_id=o.id
    JOIN plans p ON oi.plan_id=p.id
    WHERE o.user_id=? AND o.status='Paid' AND p.product_id=? LIMIT 1`,
    [req.user.id, product_id]);

  await run(`INSERT INTO reviews (user_id,product_id,order_id,rating,comment,status) VALUES (?,?,?,?,?,?)`,
    [req.user.id, product_id, bought ? bought.id : null, r, String(comment || '').slice(0, 500), bought ? 'approved' : 'pending']);
  res.json({
    message: bought ? 'Review posted' : 'Review submitted — pending moderation',
    verified_purchase: !!bought
  });
}));

app.post('/api/review/:id/report', auth, wrap(async (req, res) => {
  const review = await get(`SELECT id FROM reviews WHERE id=?`, [req.params.id]);
  if (!review) return res.status(404).json({ error: 'Not found' });
  await run(`INSERT INTO review_reports (review_id,reporter_id,reason) VALUES (?,?,?)`,
    [review.id, req.user.id, String((req.body || {}).reason || '').slice(0, 300)]);
  res.json({ message: 'Reported' });
}));

// ============ NOTIFICATIONS ============
app.get('/api/notifications', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50`, [req.user.id]));
}));

app.post('/api/notifications/read', auth, wrap(async (req, res) => {
  await run(`UPDATE notifications SET is_read=1 WHERE user_id=?`, [req.user.id]);
  res.json({ message: 'Read' });
}));

// ============ SUPPORT TICKETS ============
app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message, category, priority } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
  const t = await run(
    `INSERT INTO tickets (user_id,subject,category,priority) VALUES (?,?,?,?)`,
    [req.user.id, String(subject).slice(0, 120), String(category || 'general').slice(0, 40), String(priority || 'normal').slice(0, 20)]
  );
  await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,0,?)`,
    [t.lastID, req.user.id, String(message).slice(0, 4000)]);
  res.json({ message: 'Ticket created', ticketId: t.lastID });
}));

app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  const tickets = await all(`SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC`, [req.user.id]);
  for (const t of tickets) {
    t.messages = await all(`SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id ASC`, [t.id]);
  }
  res.json(tickets);
}));

app.post('/api/ticket/:id/reply', auth, wrap(async (req, res) => {
  const tid = Number(req.params.id);
  const t = await get(`SELECT * FROM tickets WHERE id=? AND user_id=?`, [tid, req.user.id]);
  if (!t) return res.status(404).json({ error: 'Ticket not found' });
  const msg = String((req.body || {}).message || '').trim();
  if (!msg) return res.status(400).json({ error: 'Message required' });
  await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,0,?)`,
    [tid, req.user.id, msg.slice(0, 4000)]);
  if (t.status === 'Closed') await run(`UPDATE tickets SET status='Open' WHERE id=?`, [tid]);
  res.json({ message: 'Reply sent' });
}));

// ============================================================
//  END Part B — Part C (admin CRUD) appends directly below
// ============================================================
// ============================================================
//  ALIF STORE — server.js v2 — Part C
//  Part C1: admin dashboard + stats + games CRUD
// ============================================================

// ============ ADMIN: dashboard ============
app.get('/api/admin/dashboard', auth, isAdmin, wrap(async (req, res) => {
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const todaySales    = await get(`SELECT COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes')=?`, [today]);
  const todayOrders   = await get(`SELECT COUNT(*) as c FROM orders WHERE date(created_at,'+330 minutes')=?`, [today]);
  const totalRevenue  = await get(`SELECT COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid'`);
  const totalOrders   = await get(`SELECT COUNT(*) as c FROM orders`);
  const totalUsers    = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const pendingOrders = await get(`SELECT COUNT(*) as c FROM orders WHERE status='Pending'`);
  const pendingTopups = await get(`SELECT COUNT(*) as c FROM wallet_transactions WHERE status='Pending'`);
  const todayVisits   = await get(`SELECT COUNT(*) as c FROM visits WHERE day=?`, [today]);
  const totalVisits   = await get(`SELECT COUNT(*) as c FROM visits`);
  const pay      = await all(`SELECT COALESCE(payment_method,'unknown') as m, COUNT(*) as c, COALESCE(SUM(total_amount),0) as s FROM orders GROUP BY payment_method ORDER BY s DESC`);
  const statuses = await all(`SELECT status, COUNT(*) as c FROM orders GROUP BY status`);

  const days = [];
  for (let i = 6; i >= 0; i--) {
    days.push(new Date(Date.now() + 330 * 60000 - i * 86400000).toISOString().slice(0, 10));
  }
  const salesRows = await all(`SELECT date(created_at,'+330 minutes') as d, COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid' AND created_at>=datetime('now','-8 days') GROUP BY d`);
  const sm = {};
  for (const r of salesRows) sm[r.d] = Number(r.s || 0);
  const salesByDay = days.map(d => ({
    day: d,
    label: d.slice(8) + '/' + d.slice(5, 7),
    amount: sm[d] || 0
  }));

  const recentOrders = await all(`SELECT o.id,o.total_amount,o.status,o.payment_method,o.created_at,COALESCE(u.email,'deleted') as email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC LIMIT 5`);
  const recentUsers  = await all(`SELECT id,email,username,balance,status,last_login,created_at FROM users WHERE role='user' ORDER BY id DESC LIMIT 5`);
  const topProducts  = await all(`SELECT COALESCE(pr.name,'Deleted') as name, COUNT(*) as c, COALESCE(SUM(oi.price),0) as s FROM order_items oi LEFT JOIN plans p ON oi.plan_id=p.id LEFT JOIN products pr ON p.product_id=pr.id GROUP BY pr.id ORDER BY c DESC LIMIT 5`);

  res.json({
    today,
    todaySales: Number(todaySales.s || 0),
    todayOrders: todayOrders.c,
    totalRevenue: Number(totalRevenue.s || 0),
    totalOrders: totalOrders.c,
    totalUsers: totalUsers.c,
    pendingOrders: pendingOrders.c,
    pendingTopups: pendingTopups.c,
    todayVisits: todayVisits.c,
    totalVisits: totalVisits.c,
    paymentBreakdown: pay,
    orderStatuses: statuses,
    salesByDay,
    recentOrders,
    recentUsers,
    topProducts
  });
}));

app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const u = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const o = await get(`SELECT COUNT(*) as c FROM orders`);
  const r = await get(`SELECT COALESCE(SUM(total_amount),0) as c FROM orders WHERE status='Paid'`);
  const t = await get(`SELECT COUNT(*) as c FROM tickets WHERE status='Open'`);
  const p = await get(`SELECT COUNT(*) as c FROM wallet_transactions WHERE status='Pending'`);
  res.json({ users: u.c, orders: o.c, revenue: r.c || 0, tickets: t.c, pendingTopups: p.c });
}));

// ============ ADMIN: games CRUD ============
app.get('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT g.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count
    FROM games g ORDER BY g.id ASC
  `));
}));

app.post('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, cover, description, platforms, featured, original } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Game name required' });
  const nm = String(name).trim();
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    await run(`INSERT INTO games (name,slug,icon,cover,description,platforms,featured,original) VALUES (?,?,?,?,?,?,?,?)`, [
      nm, slug,
      icon || '',
      cover || '',
      description || '',
      JSON.stringify(platforms || ['pc']),
      featured ? 1 : 0,
      original === undefined ? 1 : (original ? 1 : 0)
    ]);
    await logActivity(req.user.id, 'game_create', nm, null, req.ip);
    res.json({ message: 'Game added' });
  } catch (e) { res.status(400).json({ error: 'Game already exists' }); }
}));

app.patch('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, cover, description, platforms, featured, original } = req.body || {};
  await run(`UPDATE games SET
    name        = COALESCE(?, name),
    icon        = COALESCE(?, icon),
    cover       = COALESCE(?, cover),
    description = COALESCE(?, description),
    platforms   = COALESCE(?, platforms),
    featured    = COALESCE(?, featured),
    original    = COALESCE(?, original)
    WHERE id=?`, [
    name ?? null,
    icon === undefined ? null : String(icon || ''),
    cover === undefined ? null : String(cover || ''),
    description === undefined ? null : String(description || ''),
    platforms === undefined ? null : JSON.stringify(platforms || ['pc']),
    featured === undefined ? null : (featured ? 1 : 0),
    original === undefined ? null : (original ? 1 : 0),
    req.params.id
  ]);
  if (name) await run(`UPDATE products SET category=? WHERE game_id=?`, [String(name).trim(), req.params.id]);
  res.json({ message: 'Game updated' });
}));

app.delete('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM games WHERE id=?`, [req.params.id]);
  await logActivity(req.user.id, 'game_delete', req.params.id, null, req.ip);
  res.json({ message: 'Game deleted' });
}));

// ============================================================
//  END C1 — C2 appends directly below
// ============================================================
// ============ ADMIN: categories CRUD ============
app.get('/api/admin/categories', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT c.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND lower(trim(p.category))=lower(c.name)) as product_count
    FROM categories c ORDER BY c.sort ASC, c.name ASC`));
}));

app.post('/api/admin/categories', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, sort } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name required' });
  const nm = String(name).trim();
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    await run(`INSERT INTO categories (name,slug,icon,sort) VALUES (?,?,?,?)`, [nm, slug, icon || '', Number(sort) || 0]);
    res.json({ message: 'Category added' });
  } catch (e) { res.status(400).json({ error: 'Category exists' }); }
}));

app.patch('/api/admin/categories/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, sort } = req.body || {};
  await run(`UPDATE categories SET
    name = COALESCE(?, name),
    icon = COALESCE(?, icon),
    sort = COALESCE(?, sort)
    WHERE id=?`, [
    name ?? null,
    icon === undefined ? null : String(icon || ''),
    sort === undefined ? null : Number(sort),
    req.params.id
  ]);
  res.json({ message: 'Category updated' });
}));

app.delete('/api/admin/categories/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM categories WHERE id=?`, [req.params.id]);
  res.json({ message: 'Category deleted' });
}));

// ============ ADMIN: brands CRUD ============
app.get('/api/admin/brands', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM brands ORDER BY featured DESC, name ASC`));
}));

app.post('/api/admin/brands', auth, isAdmin, wrap(async (req, res) => {
  const { name, logo, description, featured } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name required' });
  const nm = String(name).trim();
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    await run(`INSERT INTO brands (name,slug,logo,description,featured) VALUES (?,?,?,?,?)`, [
      nm, slug, logo || '', description || '', featured ? 1 : 0
    ]);
    res.json({ message: 'Brand added' });
  } catch (e) { res.status(400).json({ error: 'Brand exists' }); }
}));

app.patch('/api/admin/brands/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, logo, description, featured } = req.body || {};
  await run(`UPDATE brands SET
    name        = COALESCE(?, name),
    logo        = COALESCE(?, logo),
    description = COALESCE(?, description),
    featured    = COALESCE(?, featured)
    WHERE id=?`, [
    name ?? null,
    logo === undefined ? null : String(logo || ''),
    description === undefined ? null : String(description || ''),
    featured === undefined ? null : (featured ? 1 : 0),
    req.params.id
  ]);
  res.json({ message: 'Brand updated' });
}));

app.delete('/api/admin/brands/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM brands WHERE id=?`, [req.params.id]);
  res.json({ message: 'Brand deleted' });
}));

// ============ ADMIN: reviews moderation ============
app.get('/api/admin/reviews', auth, isAdmin, wrap(async (req, res) => {
  const status = String(req.query.status || '').trim();
  const where = status ? `WHERE r.status=?` : '';
  const params = status ? [status] : [];
  res.json(await all(`
    SELECT r.*, COALESCE(u.email,'deleted') as email, COALESCE(p.name,'Deleted') as product_name
    FROM reviews r
    LEFT JOIN users u ON r.user_id=u.id
    LEFT JOIN products p ON r.product_id=p.id
    ${where}
    ORDER BY r.id DESC LIMIT 200
  `, params));
}));

app.patch('/api/admin/reviews/:id', auth, isAdmin, wrap(async (req, res) => {
  const status = String((req.body || {}).status || '').trim();
  if (!['approved', 'pending', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'status must be approved/pending/rejected' });
  }
  await run(`UPDATE reviews SET status=? WHERE id=?`, [status, req.params.id]);
  await logActivity(req.user.id, 'review_moderate', req.params.id, { status }, req.ip);
  res.json({ message: 'Review ' + status });
}));

app.delete('/api/admin/reviews/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM reviews WHERE id=?`, [req.params.id]);
  res.json({ message: 'Review deleted' });
}));

// ============================================================
//  END C2 — C3 appends directly below
// ============================================================
// ============ ADMIN: products list + create ============
app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM products ORDER BY id DESC`);
  for (const p of rows) {
    p.plans = await all(`SELECT pl.*, (SELECT COUNT(*) FROM keys k WHERE k.plan_id=pl.id AND k.status='available') as stock FROM plans pl WHERE product_id=? ORDER BY pl.sort ASC, pl.id ASC`, [p.id]);
  }
  res.json(rows);
}));

app.post('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const { category, brand_id, name, description, img, video, platforms, tags, version, featured, trending } = req.body || {};
  if (!category || !name) return res.status(400).json({ error: 'Category & name required' });
  const cat = String(category).trim();
  if (!cat) return res.status(400).json({ error: 'Category required' });

  let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  if (!g) {
    const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    await run(`INSERT INTO games (name,slug,icon,original) VALUES (?,?,?,1)`, [cat, slug, '']);
    g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  }
  const canonical = (g && g.name) ? g.name : cat;
  const nm = String(name).trim();
  const pslug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);

  await run(`INSERT INTO products
    (game_id,brand_id,category,name,slug,description,img,video,platforms,tags,version,featured,trending)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
    g.id,
    brand_id || null,
    canonical,
    nm,
    pslug,
    description || '',
    img || '',
    video || null,
    JSON.stringify(platforms || ['pc']),
    JSON.stringify(tags || []),
    version || '',
    featured ? 1 : 0,
    trending ? 1 : 0
  ]);

  await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [
    canonical, 'new_product', nm, 'New cheat added — now available', img || ''
  ]);
  await logActivity(req.user.id, 'product_create', nm, null, req.ip);
  res.json({ message: 'Product created' });
}));

// ============================================================
//  END C3 — C4 appends directly below
// ============================================================
// ============ ADMIN: products patch + delete ============
app.patch('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const { category, brand_id, name, description, img, video, platforms, tags, version, status, featured, trending } = req.body || {};
  let canonical = null;
  let gid = null;

  if (category !== undefined) {
    const cat = String(category || '').trim();
    if (cat) {
      let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
      if (!g) {
        const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        await run(`INSERT INTO games (name,slug,icon,original) VALUES (?,?,?,1)`, [cat, slug, '']);
        g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
      }
      canonical = (g && g.name) ? g.name : cat;
      gid = g.id;
    }
  }

  await run(`UPDATE products SET
    category    = COALESCE(?, category),
    game_id     = COALESCE(?, game_id),
    brand_id    = COALESCE(?, brand_id),
    name        = COALESCE(?, name),
    description = COALESCE(?, description),
    img         = COALESCE(?, img),
    video       = COALESCE(?, video),
    platforms   = COALESCE(?, platforms),
    tags        = COALESCE(?, tags),
    version     = COALESCE(?, version),
    status      = COALESCE(?, status),
    featured    = COALESCE(?, featured),
    trending    = COALESCE(?, trending)
    WHERE id=?`, [
    canonical, gid,
    brand_id === undefined ? null : brand_id,
    name ?? null,
    description ?? null,
    img ?? null,
    video === undefined ? null : String(video || ''),
    platforms === undefined ? null : JSON.stringify(platforms || ['pc']),
    tags === undefined ? null : JSON.stringify(tags || []),
    version === undefined ? null : String(version || ''),
    status ?? null,
    featured === undefined ? null : (featured ? 1 : 0),
    trending === undefined ? null : (trending ? 1 : 0),
    req.params.id
  ]);
  res.json({ message: 'Product updated' });
}));

app.delete('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const plans = await all(`SELECT id FROM plans WHERE product_id=?`, [req.params.id]);
  for (const pl of plans) await run(`DELETE FROM keys WHERE plan_id=?`, [pl.id]);
  await run(`DELETE FROM plans WHERE product_id=?`, [req.params.id]);
  await run(`DELETE FROM products WHERE id=?`, [req.params.id]);
  await logActivity(req.user.id, 'product_delete', req.params.id, null, req.ip);
  res.json({ message: 'Deleted' });
}));

// ============ ADMIN: plans CRUD ============
app.post('/api/admin/plans', auth, isAdmin, wrap(async (req, res) => {
  const { product_id, name, price, original_price, sort } = req.body || {};
  if (!product_id || !name || isNaN(Number(price))) return res.status(400).json({ error: 'Invalid plan' });
  await run(`INSERT INTO plans (product_id,name,price,original_price,sort) VALUES (?,?,?,?,?)`, [
    product_id, String(name).trim(), Number(price),
    original_price === undefined ? null : Number(original_price),
    Number(sort) || 0
  ]);
  res.json({ message: 'Plan added' });
}));

app.patch('/api/admin/plans/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, price, original_price, sort } = req.body || {};
  await run(`UPDATE plans SET
    name           = COALESCE(?, name),
    price          = COALESCE(?, price),
    original_price = COALESCE(?, original_price),
    sort           = COALESCE(?, sort)
    WHERE id=?`, [
    name ?? null,
    price === undefined ? null : Number(price),
    original_price === undefined ? null : Number(original_price),
    sort === undefined ? null : Number(sort),
    req.params.id
  ]);
  res.json({ message: 'Plan updated' });
}));

app.delete('/api/admin/plans/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM keys WHERE plan_id=?`, [req.params.id]);
  await run(`DELETE FROM plans WHERE id=?`, [req.params.id]);
  res.json({ message: 'Plan deleted' });
}));

// ============================================================
//  END C4 — C5 appends directly below
// ============================================================
// ============ ADMIN: keys / inventory ============
app.get('/api/admin/keys/:plan_id', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM keys WHERE plan_id=? ORDER BY id DESC LIMIT 500`, [req.params.plan_id]));
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body || {};
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const arr = String(keys || '').split('\n').map(k => k.trim()).filter(Boolean);
  if (!arr.length) return res.status(400).json({ error: 'No keys provided' });
  const plan = await get(`SELECT id FROM plans WHERE id=?`, [plan_id]);
  if (!plan) return res.status(404).json({ error: 'Plan not found' });
  for (const k of arr) {
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (?,?)`, [plan_id, k]);
  }
  await logActivity(req.user.id, 'keys_add', 'plan:' + plan_id, { count: arr.length }, req.ip);
  res.json({ message: arr.length + ' keys added' });
}));

app.delete('/api/admin/keys/:id', auth, isAdmin, wrap(async (req, res) => {
  const k = await get(`SELECT status FROM keys WHERE id=?`, [req.params.id]);
  if (!k) return res.status(404).json({ error: 'Key not found' });
  if (k.status === 'sold') return res.status(400).json({ error: 'Cannot delete a sold key' });
  await run(`DELETE FROM keys WHERE id=?`, [req.params.id]);
  res.json({ message: 'Key deleted' });
}));

app.post('/api/admin/keys/bulk-delete', auth, isAdmin, wrap(async (req, res) => {
  const { ids } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids array required' });
  let deleted = 0;
  for (const id of ids) {
    const k = await get(`SELECT status FROM keys WHERE id=?`, [id]);
    if (k && k.status !== 'sold') {
      await run(`DELETE FROM keys WHERE id=?`, [id]);
      deleted++;
    }
  }
  res.json({ message: deleted + ' keys deleted' });
}));

// ============================================================
//  END C5 — C6 appends directly below
// ============================================================
// ============================================================
//  ALIF STORE — server.js v2 — Part C2
//  Part C6: orders + approve/reject (tx safe)
// ============================================================

app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC LIMIT 500`);
  for (const o of orders) {
    o.items = await all(`
      SELECT oi.delivered_key, p.name as plan_name, pr.name as product_name
      FROM order_items oi
      JOIN plans p ON oi.plan_id=p.id
      JOIN products pr ON p.product_id=pr.id
      WHERE oi.order_id=?`, [o.id]);
  }
  res.json(orders);
}));

app.get('/api/admin/order/:id', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.id=?`, [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Not found' });
  o.items = await all(`
    SELECT oi.*, p.name as plan_name, pr.name as product_name
    FROM order_items oi
    JOIN plans p ON oi.plan_id=p.id
    JOIN products pr ON p.product_id=pr.id
    WHERE oi.order_id=?`, [o.id]);
  res.json(o);
}));

// FIXED: race-safe approve
app.post('/api/admin/approve-order', auth, isAdmin, wrap(async (req, res) => {
  const orderId = Number((req.body || {}).orderId);
  if (!orderId) return res.status(400).json({ error: 'orderId required' });

  const r = await tx(async () => {
    const o = await get(`SELECT * FROM orders WHERE id=?`, [orderId]);
    if (!o) return { code: 404, error: 'Not found' };
    if (o.status !== 'Pending') return { code: 400, error: 'Already processed' };

    const items = await all(`SELECT * FROM order_items WHERE order_id=?`, [o.id]);
    for (const it of items) {
      if (it.delivered_key) continue;
      const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
      const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
      if (k) await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [o.id, k.id]);
      await run(`UPDATE order_items SET delivered_key=? WHERE id=?`, [dv, it.id]);
    }
    await run(`UPDATE orders SET status='Paid', delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [o.id]);
    return { ok: true, userId: o.user_id, orderId: o.id };
  });

  if (r.code) return res.status(r.code).json({ error: r.error });
  if (r.userId) {
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
      [r.userId, 'order', 'Order #' + r.orderId + ' approved — keys delivered']);
  }
  await logActivity(req.user.id, 'order_approve', 'order:' + orderId, null, req.ip);
  res.json({ message: 'Approved' });
}));

app.post('/api/admin/reject-order', auth, isAdmin, wrap(async (req, res) => {
  const orderId = Number((req.body || {}).orderId);
  if (!orderId) return res.status(400).json({ error: 'orderId required' });
  const o = await get(`SELECT * FROM orders WHERE id=?`, [orderId]);
  if (!o || o.status !== 'Pending') return res.status(400).json({ error: 'Not pending' });
  const reason = String((req.body || {}).reason || '').slice(0, 300);
  await run(`UPDATE orders SET status='Cancelled' WHERE id=?`, [orderId]);
  if (o.user_id) {
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
      [o.user_id, 'order', 'Order #' + orderId + ' cancelled' + (reason ? ' — ' + reason : '')]);
  }
  await logActivity(req.user.id, 'order_reject', 'order:' + orderId, { reason }, req.ip);
  res.json({ message: 'Rejected' });
}));

// ============================================================
//  END C6 — C7 appends directly below
// ============================================================
// ============ ADMIN: topups ============
app.get('/api/admin/topups', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT t.*, u.email
    FROM wallet_transactions t
    JOIN users u ON t.user_id=u.id
    ORDER BY t.id DESC LIMIT 200`));
}));

app.post('/api/admin/topup-action', auth, isAdmin, wrap(async (req, res) => {
  const { id, action } = req.body || {};
  const t = await get(`SELECT * FROM wallet_transactions WHERE id=?`, [id]);
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status !== 'Pending') return res.status(400).json({ error: 'Already processed' });

  if (action === 'approve') {
    await run(`UPDATE wallet_transactions SET status='Completed' WHERE id=?`, [id]);
    await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [t.amount, t.user_id]);
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
      [t.user_id, 'wallet', 'Wallet credited +$' + Number(t.amount).toFixed(2)]);
    await logActivity(req.user.id, 'topup_approve', 'tx:' + id, { amount: t.amount }, req.ip);
    return res.json({ message: 'Top-up approved & wallet credited' });
  }
  await run(`UPDATE wallet_transactions SET status='Rejected' WHERE id=?`, [id]);
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
    [t.user_id, 'wallet', 'Top-up $' + Number(t.amount).toFixed(2) + ' rejected']);
  await logActivity(req.user.id, 'topup_reject', 'tx:' + id, null, req.ip);
  res.json({ message: 'Top-up rejected' });
}));

// ============ ADMIN: users ============
app.get('/api/admin/users', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT id,email,username,role,status,balance,email_verified,last_login,created_at FROM users ORDER BY id DESC LIMIT 500`));
}));

app.get('/api/admin/users-full', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT u.id,u.email,u.username,u.role,u.status,u.balance,u.email_verified,u.last_login,u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) as orders_count,
      (SELECT COALESCE(SUM(total_amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='Paid') as spent
    FROM users u ORDER BY u.id DESC LIMIT 500`));
}));

app.post('/api/admin/user-status', auth, isAdmin, wrap(async (req, res) => {
  const { userId, status } = req.body || {};
  if (!userId || !['active', 'blocked'].includes(status)) {
    return res.status(400).json({ error: 'userId + status(active|blocked) required' });
  }
  await run(`UPDATE users SET status=? WHERE id=?`, [status, userId]);
  if (status === 'blocked') {
    await run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
    await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [userId]);
  }
  await logActivity(req.user.id, 'user_status', 'user:' + userId, { status }, req.ip);
  res.json({ message: 'Updated' });
}));

app.post('/api/admin/reset-password', auth, isAdmin, wrap(async (req, res) => {
  const { userId, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Password min 6' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=? WHERE id=?`, [h, userId]);
  await run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
  await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [userId]);
  await logActivity(req.user.id, 'user_password_reset', 'user:' + userId, null, req.ip);
  res.json({ message: 'Reset' });
}));

app.post('/api/admin/user-balance', auth, isAdmin, wrap(async (req, res) => {
  const { userId, amount, mode } = req.body || {};
  const amt = Number(amount);
  if (!userId || isNaN(amt)) return res.status(400).json({ error: 'userId & amount required' });
  const u = await get(`SELECT id,balance FROM users WHERE id=?`, [userId]);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const prev = Number(u.balance || 0);
  const newBal = mode === 'set' ? amt : prev + amt;
  if (newBal < 0) return res.status(400).json({ error: 'Balance cannot be negative' });
  await run(`UPDATE users SET balance=? WHERE id=?`, [newBal, userId]);
  await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`,
    [userId, newBal - prev, 'admin_adjust', 'ADMIN-' + Date.now(), 'Completed']);
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
    [userId, 'wallet', 'Balance updated by admin: $' + newBal.toFixed(2)]);
  await logActivity(req.user.id, 'user_balance', 'user:' + userId, { prev, newBal }, req.ip);
  res.json({ message: 'Balance updated', balance: newBal });
}));

app.post('/api/admin/user-role', auth, isSuperAdmin, wrap(async (req, res) => {
  const { userId, role } = req.body || {};
  if (!userId || !['user', 'staff', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'userId + role(user|staff|admin) required' });
  }
  await run(`UPDATE users SET role=? WHERE id=?`, [role, userId]);
  await logActivity(req.user.id, 'user_role', 'user:' + userId, { role }, req.ip);
  res.json({ message: 'Role updated' });
}));

// ============================================================
//  END C7 — C8 appends directly below
// ============================================================
// ============ ADMIN: tickets ============
app.get('/api/admin/tickets', auth, isAdmin, wrap(async (req, res) => {
  const tickets = await all(`SELECT t.*, u.email FROM tickets t JOIN users u ON t.user_id=u.id ORDER BY t.id DESC LIMIT 200`);
  for (const t of tickets) {
    t.messages = await all(`SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id ASC`, [t.id]);
  }
  res.json(tickets);
}));

app.post('/api/admin/reply-ticket', auth, isAdmin, wrap(async (req, res) => {
  const { ticketId, message, status } = req.body || {};
  if (!ticketId || !message) return res.status(400).json({ error: 'ticketId & message required' });
  const t = await get(`SELECT * FROM tickets WHERE id=?`, [ticketId]);
  if (!t) return res.status(404).json({ error: 'Ticket not found' });
  await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,1,?)`,
    [ticketId, req.user.id, String(message).slice(0, 4000)]);
  const st = ['Open', 'Pending', 'Closed'].includes(status) ? status : 'Pending';
  await run(`UPDATE tickets SET status=? WHERE id=?`, [st, ticketId]);
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`,
    [t.user_id, 'support', 'Support replied to ticket #' + ticketId]);
  await logActivity(req.user.id, 'ticket_reply', 'ticket:' + ticketId, null, req.ip);
  res.json({ message: 'Replied' });
}));

app.patch('/api/admin/ticket/:id', auth, isAdmin, wrap(async (req, res) => {
  const { status, priority } = req.body || {};
  await run(`UPDATE tickets SET
    status   = COALESCE(?, status),
    priority = COALESCE(?, priority)
    WHERE id=?`, [status ?? null, priority ?? null, req.params.id]);
  res.json({ message: 'Ticket updated' });
}));

// ============ ADMIN: coupons ============
app.get('/api/admin/coupons', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM coupons ORDER BY id DESC`));
}));

app.post('/api/admin/coupons', auth, isAdmin, wrap(async (req, res) => {
  const { code, type, value, min_order, max_uses, expires_at, enabled } = req.body || {};
  if (!code || isNaN(Number(value))) return res.status(400).json({ error: 'code + value required' });
  const cd = String(code).toUpperCase().trim();
  try {
    await run(`INSERT INTO coupons (code,type,value,min_order,max_uses,expires_at,enabled) VALUES (?,?,?,?,?,?,?)`, [
      cd,
      type === 'flat' ? 'flat' : 'percent',
      Number(value),
      Number(min_order) || 0,
      Number(max_uses) || 100,
      expires_at ? Number(expires_at) : null,
      enabled === undefined ? 1 : (enabled ? 1 : 0)
    ]);
    res.json({ message: 'Coupon added' });
  } catch (e) { res.status(400).json({ error: 'Coupon exists' }); }
}));

app.patch('/api/admin/coupons/:id', auth, isAdmin, wrap(async (req, res) => {
  const { type, value, min_order, max_uses, used_count, expires_at, enabled } = req.body || {};
  await run(`UPDATE coupons SET
    type       = COALESCE(?, type),
    value      = COALESCE(?, value),
    min_order  = COALESCE(?, min_order),
    max_uses   = COALESCE(?, max_uses),
    used_count = COALESCE(?, used_count),
    expires_at = COALESCE(?, expires_at),
    enabled    = COALESCE(?, enabled)
    WHERE id=?`, [
    type ?? null,
    value === undefined ? null : Number(value),
    min_order === undefined ? null : Number(min_order),
    max_uses === undefined ? null : Number(max_uses),
    used_count === undefined ? null : Number(used_count),
    expires_at === undefined ? null : (expires_at ? Number(expires_at) : null),
    enabled === undefined ? null : (enabled ? 1 : 0),
    req.params.id
  ]);
  res.json({ message: 'Coupon updated' });
}));

app.delete('/api/admin/coupons/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM coupons WHERE id=?`, [req.params.id]);
  res.json({ message: 'Coupon deleted' });
}));

// ============================================================
//  END C8 — C9 appends directly below
// ============================================================
// ============ ADMIN: settings ============
app.get('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM settings`));
}));

app.post('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  const entries = Object.entries(req.body || {});
  for (const [k, v] of entries) {
    await run(`INSERT INTO settings (key,value) VALUES (?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [k, String(v)]);
  }
  await logActivity(req.user.id, 'settings_update', null, { count: entries.length }, req.ip);
  res.json({ message: 'Saved' });
}));

// ============ ADMIN: announcements ============
app.get('/api/admin/announcements', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM announcements ORDER BY sort ASC, id ASC`));
}));

app.post('/api/admin/announcements', auth, isAdmin, wrap(async (req, res) => {
  const { message, active, sort } = req.body || {};
  if (!message) return res.status(400).json({ error: 'message required' });
  await run(`INSERT INTO announcements (message,active,sort) VALUES (?,?,?)`, [
    String(message).trim(),
    active === undefined ? 1 : (active ? 1 : 0),
    Number(sort) || 0
  ]);
  res.json({ message: 'Announcement added' });
}));

app.patch('/api/admin/announcements/:id', auth, isAdmin, wrap(async (req, res) => {
  const { message, active, sort } = req.body || {};
  await run(`UPDATE announcements SET
    message = COALESCE(?, message),
    active  = COALESCE(?, active),
    sort    = COALESCE(?, sort)
    WHERE id=?`, [
    message ?? null,
    active === undefined ? null : (active ? 1 : 0),
    sort === undefined ? null : Number(sort),
    req.params.id
  ]);
  res.json({ message: 'Announcement updated' });
}));

app.delete('/api/admin/announcements/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM announcements WHERE id=?`, [req.params.id]);
  res.json({ message: 'Announcement deleted' });
}));

// ============ ADMIN: banners ============
app.get('/api/admin/banners', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM banners ORDER BY id DESC`));
}));

app.post('/api/admin/banners', auth, isAdmin, wrap(async (req, res) => {
  const { slot, image_url, title, subtitle, link, active } = req.body || {};
  if (!slot) return res.status(400).json({ error: 'slot required' });
  await run(`INSERT INTO banners (slot,image_url,title,subtitle,link,active) VALUES (?,?,?,?,?,?)`, [
    String(slot).trim(), image_url || '', title || '', subtitle || '', link || '',
    active === undefined ? 1 : (active ? 1 : 0)
  ]);
  res.json({ message: 'Banner added' });
}));

app.patch('/api/admin/banners/:id', auth, isAdmin, wrap(async (req, res) => {
  const { slot, image_url, title, subtitle, link, active } = req.body || {};
  await run(`UPDATE banners SET
    slot      = COALESCE(?, slot),
    image_url = COALESCE(?, image_url),
    title     = COALESCE(?, title),
    subtitle  = COALESCE(?, subtitle),
    link      = COALESCE(?, link),
    active    = COALESCE(?, active)
    WHERE id=?`, [
    slot ?? null,
    image_url ?? null,
    title ?? null,
    subtitle ?? null,
    link ?? null,
    active === undefined ? null : (active ? 1 : 0),
    req.params.id
  ]);
  res.json({ message: 'Banner updated' });
}));

app.delete('/api/admin/banners/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM banners WHERE id=?`, [req.params.id]);
  res.json({ message: 'Banner deleted' });
}));

// ============================================================
//  END C9 — C10 appends directly below
// ============================================================
// ============ ADMIN: updates ============
app.get('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC`));
}));

app.post('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  const { game, type, title, note, img } = req.body || {};
  if (!title || !note) return res.status(400).json({ error: 'Title & note required' });
  await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [
    game || '', type || 'update', String(title).trim(), String(note).trim(), img || ''
  ]);
  res.json({ message: 'Posted' });
}));

app.patch('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
  const { game, type, title, note, img } = req.body || {};
  await run(`UPDATE updates SET
    game  = COALESCE(?, game),
    type  = COALESCE(?, type),
    title = COALESCE(?, title),
    note  = COALESCE(?, note),
    img   = COALESCE(?, img)
    WHERE id=?`, [
    game ?? null, type ?? null, title ?? null, note ?? null, img ?? null, req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM updates WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// ============ ADMIN: faqs ============
app.get('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`));
}));

app.post('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => {
  const { question, answer, sort_order } = req.body || {};
  if (!question || !answer) return res.status(400).json({ error: 'Question & answer required' });
  await run(`INSERT INTO faqs (question,answer,sort_order) VALUES (?,?,?)`, [
    String(question).trim(), String(answer).trim(), Number(sort_order) || 0
  ]);
  res.json({ message: 'FAQ added' });
}));

app.patch('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => {
  const { question, answer, sort_order } = req.body || {};
  await run(`UPDATE faqs SET
    question   = COALESCE(?, question),
    answer     = COALESCE(?, answer),
    sort_order = COALESCE(?, sort_order)
    WHERE id=?`, [
    question ?? null, answer ?? null,
    sort_order === undefined ? null : Number(sort_order),
    req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM faqs WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// ============ ADMIN: payment methods ============
app.get('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods ORDER BY sort ASC, id ASC`));
}));

app.post('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  const { code, name, icon, type, address, instructions, enabled, sort } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code & name required' });
  const cleanCode = String(code).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  try {
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,?,?)`, [
      cleanCode, name, icon || 'fa-solid fa-coins', type || 'manual',
      address || '', instructions || '',
      enabled === undefined ? 1 : (enabled ? 1 : 0),
      Number(sort) || 0
    ]);
    res.json({ message: 'Added' });
  } catch (e) { res.status(400).json({ error: 'Code exists' }); }
}));

app.patch('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, type, address, instructions, enabled, sort } = req.body || {};
  await run(`UPDATE payment_methods SET
    name         = COALESCE(?, name),
    icon         = COALESCE(?, icon),
    type         = COALESCE(?, type),
    address      = COALESCE(?, address),
    instructions = COALESCE(?, instructions),
    enabled      = COALESCE(?, enabled),
    sort         = COALESCE(?, sort)
    WHERE id=?`, [
    name ?? null, icon ?? null, type ?? null, address ?? null, instructions ?? null,
    enabled === undefined ? null : (enabled ? 1 : 0),
    sort === undefined ? null : Number(sort),
    req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM payment_methods WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// ============ ADMIN: videos ============
app.get('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT v.*, g.name as game_name, (SELECT name FROM products WHERE id=v.product_id) as product_name
    FROM videos v LEFT JOIN games g ON v.game_id=g.id
    ORDER BY v.id DESC`));
}));

app.post('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
  const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
  if (!game_id || !title || !video_url) return res.status(400).json({ error: 'Game, title & video required' });
  await run(`INSERT INTO videos (game_id,product_id,title,subtitle,video_url,sort_order) VALUES (?,?,?,?,?,?)`, [
    game_id, product_id || null, String(title).trim(),
    String(subtitle || 'Click to watch gameplay').trim(),
    String(video_url).trim(), Number(sort_order) || 0
  ]);
  res.json({ message: 'Video added' });
}));

app.patch('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => {
  const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
  await run(`UPDATE videos SET
    game_id    = COALESCE(?, game_id),
    product_id = COALESCE(?, product_id),
    title      = COALESCE(?, title),
    subtitle   = COALESCE(?, subtitle),
    video_url  = COALESCE(?, video_url),
    sort_order = COALESCE(?, sort_order)
    WHERE id=?`, [
    game_id ?? null, product_id ?? null, title ?? null, subtitle ?? null, video_url ?? null,
    sort_order === undefined ? null : Number(sort_order),
    req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM videos WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// ============================================================
//  END C10 — Part D (logs, backups, healthz, boot) appends below
// ============================================================
// ============================================================
//  ALIF STORE — server.js v2 — Part D
//  activity logs · backups · healthz · 404 · error · boot
// ============================================================

// ============ ADMIN: activity logs ============
app.get('/api/admin/activity-logs', auth, isAdmin, wrap(async (req, res) => {
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit || '200', 10)));
  res.json(await all(`
    SELECT l.*, COALESCE(u.email, 'system') as email
    FROM activity_logs l
    LEFT JOIN users u ON l.user_id=u.id
    ORDER BY l.id DESC LIMIT ?`, [limit]));
}));

app.delete('/api/admin/activity-logs', auth, isSuperAdmin, wrap(async (req, res) => {
  const before = Number((req.body || {}).before);
  if (before) {
    await run(`DELETE FROM activity_logs WHERE created_at < datetime(?, 'unixepoch')`, [Math.floor(before / 1000)]);
  } else {
    await run(`DELETE FROM activity_logs`);
  }
  res.json({ message: 'Logs cleared' });
}));

// ============ ADMIN: backups ============
app.get('/api/admin/backups', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM backups ORDER BY id DESC LIMIT 100`));
}));

app.post('/api/admin/backup/create', auth, isSuperAdmin, wrap(async (req, res) => {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = 'alif_backup_' + ts + '.db';
  const dest = path.join(DATA_DIR, filename);

  try {
    // sqlite3 has VACUUM INTO (safe hot copy)
    await run(`VACUUM INTO ?`, [dest]);
  } catch (e) {
    // fallback: copy file (only safe if not writing — ok for low traffic)
    try { fs.copyFileSync(DB_PATH, dest); }
    catch (e2) { return res.status(500).json({ error: 'Backup failed: ' + e2.message }); }
  }

  let size = 0;
  try { size = fs.statSync(dest).size; } catch (e) {}

  const r = await run(`INSERT INTO backups (filename,size,created_by) VALUES (?,?,?)`, [filename, size, req.user.id]);
  await logActivity(req.user.id, 'backup_create', filename, { size }, req.ip);
  res.json({ message: 'Backup created', id: r.lastID, filename, size });
}));

app.get('/api/admin/backup/download/:id', auth, isSuperAdmin, wrap(async (req, res) => {
  const b = await get(`SELECT * FROM backups WHERE id=?`, [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Backup not found' });
  const filePath = path.join(DATA_DIR, b.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Backup file missing on disk' });
  res.download(filePath, b.filename);
}));

app.delete('/api/admin/backup/:id', auth, isSuperAdmin, wrap(async (req, res) => {
  const b = await get(`SELECT * FROM backups WHERE id=?`, [req.params.id]);
  if (!b) return res.status(404).json({ error: 'Not found' });
  try { fs.unlinkSync(path.join(DATA_DIR, b.filename)); } catch (e) {}
  await run(`DELETE FROM backups WHERE id=?`, [req.params.id]);
  res.json({ message: 'Backup deleted' });
}));

// ============ ADMIN: staff management ============
app.get('/api/admin/staff', auth, isSuperAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT id,email,username,role,status,last_login,created_at FROM users WHERE role IN ('admin','staff') ORDER BY id DESC`));
}));

app.post('/api/admin/staff', auth, isSuperAdmin, wrap(async (req, res) => {
  const { email, password, username, role } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email & password required' });
  if (!['staff', 'admin'].includes(role)) return res.status(400).json({ error: 'role must be staff or admin' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password min 6' });
  const em = String(email).toLowerCase().trim();
  if (await get(`SELECT id FROM users WHERE email=?`, [em])) return res.status(400).json({ error: 'Email exists' });
  const h = await bcrypt.hash(String(password), 10);
  const un = username || em.split('@')[0];
  await run(`INSERT INTO users (email,password,username,role,email_verified) VALUES (?,?,?,?,1)`,
    [em, h, un, role]);
  await logActivity(req.user.id, 'staff_create', em, { role }, req.ip);
  res.json({ message: 'Staff created' });
}));
// ============ ADMIN EXTENSION ============
try {
  require('./admin_api')(app, { run, get, all, tx, wrap, auth, logActivity, sha256, bcrypt, crypto });
} catch (e) {
  console.error('[admin_api]', e.message);
}

// ============ HEALTH CHECK ============
app.get('/healthz', wrap(async (req, res) => {
  try {
    await get(`SELECT 1 as ok`);
    res.json({ ok: true, db: 'up', ts: new Date().toISOString() });
  } catch (e) {
    res.status(503).json({ ok: false, db: 'down', error: e.message });
  }
}));

// ============ 404 + ERROR HANDLERS ============
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg|woff2?)$/i.test(req.path)) {
    return res.status(404).end();
  }
  if (/\.html$/i.test(req.path)) {
    const nf = path.join(PUB, '404.html');
    if (fs.existsSync(nf)) return res.status(404).sendFile(nf);
    return res.status(404).send('Page not found');
  }
  const idx = path.join(PUB, 'index.html');
  if (fs.existsSync(idx)) return res.sendFile(idx);
  res.status(404).send('Not found');
});

app.use((err, req, res, next) => {
  console.error('[error]', req.method, req.path, '—', err.message);
  if (NODE_ENV !== 'production') console.error(err.stack);
  if (res.headersSent) return next(err);
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.status(500).json({ error: 'Server error' });
});

// ============ GRACEFUL SHUTDOWN ============
function shutdown(sig) {
  console.log('[' + sig + '] shutting down...');
  try { db.close(); } catch (e) {}
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

// ============ BOOT ============
initDb()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log('=============================================');
      console.log('  ALIF STORE — server running on :' + PORT);
      console.log('  NODE_ENV: ' + NODE_ENV);
      console.log('  DB: ' + DB_PATH);
      console.log('  Health: /healthz');
      console.log('=============================================');
    });
  })
  .catch(err => {
    console.error('[boot] DB init failed:', err);
    process.exit(1);
  });

// ============ HEALTH CHECK ============
app.get('/healthz', wrap(async (req, res) => {
  try {
    await get(`SELECT 1 as ok`);
    res.json({ ok: true, db: 'up', ts: new Date().toISOString() });
  } catch (e) {
    res.status(503).json({ ok: false, db: 'down', error: e.message });
  }
}));

// ============ 404 + ERROR HANDLERS ============
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg|woff2?)$/i.test(req.path)) {
    return res.status(404).end();
  }
  if (/\.html$/i.test(req.path)) {
    const nf = path.join(PUB, '404.html');
    if (fs.existsSync(nf)) return res.status(404).sendFile(nf);
    return res.status(404).send('Page not found');
  }
  const idx = path.join(PUB, 'index.html');
  if (fs.existsSync(idx)) return res.sendFile(idx);
  res.status(404).send('Not found');
});

app.use((err, req, res, next) => {
  console.error('[error]', req.method, req.path, '—', err.message);
  if (NODE_ENV !== 'production') console.error(err.stack);
  if (res.headersSent) return next(err);
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.status(500).json({ error: 'Server error' });
});

// ============ GRACEFUL SHUTDOWN ============
function shutdown(sig) {
  console.log('[' + sig + '] shutting down...');
  try { db.close(); } catch (e) {}
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

// ============ BOOT ============
initDb()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log('=============================================');
      console.log('  ALIF STORE — server running on :' + PORT);
      console.log('  NODE_ENV: ' + NODE_ENV);
      console.log('  DB: ' + DB_PATH);
      console.log('  Health: /healthz');
      console.log('=============================================');
    });
  })
  .catch(err => {
    console.error('[boot] DB init failed:', err);
    process.exit(1);
  });

// ============================================================
//  END of server.js — complete
// ============================================================
