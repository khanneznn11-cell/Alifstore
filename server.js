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

const DATA_DIR = process.env.DATA_DIR || '/tmp';
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch(e) {}
const UPLOAD_DIR = path.join(DATA_DIR, 'alif_uploads');
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch(e) {}

app.use(cors());
app.use(express.json({ limit: '120mb' }));

// ---- simple in-memory rate limiter ----
const rl = new Map();
app.use((req, res, next) => {
  const k = req.ip || '0'; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 600) return res.status(429).json({ error: 'Too many requests' });
  next();
});

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

app.use('/css', express.static(fs.existsSync(path.join(PUB,'css')) ? path.join(PUB,'css') : path.join(PUB_PUB,'css')));
app.use('/js', express.static(fs.existsSync(path.join(PUB,'js')) ? path.join(PUB,'js') : path.join(PUB_PUB,'js')));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(PUB));

const PAGES = [
  'index','login','profile','cart','updates','help','admin',
  'games','game','product-details',
  'about','how-it-works','contact','privacy','terms','refund','404'
];
PAGES.forEach(p => {
  app.get('/' + p + '.html', (req, res) => {
    const files = [
      path.join(PUB, p + '.html'),
      path.join(PUB_PUB, p + '.html'),
      path.join(ROOT, p + '.html')
    ];
    for (let i = 0; i < files.length; i++) {
      if (fs.existsSync(files[i])) return res.sendFile(files[i]);
    }
    res.status(404).send('Page not found');
  });
});
app.get('/', (req, res) => {
  const f = path.join(PUB, 'index.html');
  res.sendFile(fs.existsSync(f) ? f : path.join(ROOT, 'index.html'));
});

// ---- DB ----
const db = new sqlite3.Database(path.join(DATA_DIR, 'alif_live.db'));
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function(e){ e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---- Binance personal account deposit verify ----
async function verifyBinanceDeposit(txid, amt) {
  try {
    const k = process.env.BINANCE_API_KEY, s = process.env.BINANCE_SECRET_KEY;
    if (!k || !s) return null;
    const ts = Date.now();
    const q = 'coin=USDT&startTime=' + (ts - 86400000) + '&timestamp=' + ts;
    const sig = crypto.createHmac('sha256', s).update(q).digest('hex');
    const r = await fetch('https://api.binance.com/sapi/v1/capital/deposit/hisrec?' + q + '&signature=' + sig, {
      headers: { 'X-MBX-APIKEY': k },
      signal: AbortSignal.timeout(12000)
    });
    const d = await r.json();
    if (!Array.isArray(d)) return null;
    const t = String(txid || '').toLowerCase();
    return d.find(x => String(x.txId || '').toLowerCase() === t && Number(x.status) === 1 && Number(x.amount) >= Number(amt)) || null;
  } catch(e) { return null; }
}

// ---- TronScan fallback (external TRC20 wallet) ----
async function verifyTronScan(txid, amt) {
  try {
    const r = await fetch('https://apilist.tronscanapi.com/api/transaction-info?hash=' + txid, { signal: AbortSignal.timeout(10000) });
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
  } catch(e) { return null; }
}

async function verifyUsdt(txid, amt) {
  if (!/^[0-9a-f]{64}$/i.test(String(txid || ''))) return false;
  if (await verifyBinanceDeposit(txid, amt)) return true;
  if (await verifyTronScan(txid, amt)) return true;
  return false;
}

async function ensureCol(t, c, def) {
  try {
    const cols = await all('PRAGMA table_info(' + t + ')');
    if (cols.length && !cols.some(x => x.name === c)) await run('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + def);
  } catch(e) {}
}
async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT, username TEXT, avatar TEXT, email_verified INTEGER DEFAULT 0, role TEXT DEFAULT 'user', status TEXT DEFAULT 'active', balance REAL DEFAULT 0, auth_provider TEXT DEFAULT 'local', token_version INTEGER DEFAULT 0, last_login TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, icon TEXT, original INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, category TEXT, name TEXT, description TEXT, img TEXT, video TEXT, status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, trending INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, name TEXT, price REAL)`);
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
  await run(`CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, type TEXT DEFAULT 'update', title TEXT, note TEXT, img TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS payment_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, icon TEXT, type TEXT DEFAULT 'manual', address TEXT, instructions TEXT, enabled INTEGER DEFAULT 1, sort INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS wallet_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount REAL, method TEXT, reference TEXT, status TEXT DEFAULT 'Pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT, day TEXT, UNIQUE(ip,day))`);
  await run(`CREATE TABLE IF NOT EXISTS faqs (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT, answer TEXT, sort_order INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS videos (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, product_id INTEGER, title TEXT, subtitle TEXT, video_url TEXT, sort_order INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  // backward-compat column migrations
  await ensureCol('users','username','TEXT');
  await ensureCol('users','avatar','TEXT');
  await ensureCol('users','email_verified','INTEGER DEFAULT 0');
  await ensureCol('users','balance','REAL DEFAULT 0');
  await ensureCol('users','auth_provider',"TEXT DEFAULT 'local'");
  await ensureCol('users','token_version','INTEGER DEFAULT 0');
  await ensureCol('users','last_login','TEXT');
  await ensureCol('products','game_id','INTEGER');
  await ensureCol('products','video','TEXT');
  await ensureCol('products','status',"TEXT DEFAULT 'active'");
  await ensureCol('updates','type',"TEXT DEFAULT 'update'");
  await ensureCol('updates','title','TEXT');
  await ensureCol('updates','img','TEXT');

  // admin user
  const adm = await get(`SELECT id FROM users WHERE email=?`, [ADMIN_EMAIL]);
  if (!adm) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT INTO users (email,password,username,role,email_verified) VALUES (?,?,?,?,1)`, [ADMIN_EMAIL, h, 'Admin', 'admin']);
  }

  // settings defaults
  const defaultSettings = {
    maintenance: 'false',
    announcement: 'Instant Delivery · 100% Undetected · Use ALIF10 for 10% OFF',
    logo_url: '',
    hero_title: 'Undetected Cheats For Pro Players',
    hero_subtitle: 'Instant delivery · Auto key system · 24/7 support',
    hero_image: '',
    telegram_link: 'https://t.me/alifstore',
    theme_default: 'dark',
    snow_enabled: 'true',
    contact_email: 'sayhxn.x@gmail.com'
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    const row = await get(`SELECT key FROM settings WHERE key=?`, [k]);
    if (!row) await run(`INSERT INTO settings (key,value) VALUES (?,?)`, [k, v]);
  }

  // games seed
  const gc = await get(`SELECT COUNT(*) as c FROM games`);
  if (gc.c === 0) {
    await run(`INSERT INTO games (name,icon,original) VALUES ('Oxide: Survival Island','/ultima.webp',1)`);
    await run(`INSERT INTO games (name,icon,original) VALUES ('8 Ball Pool','/wizard.webp',1)`);
    await run(`INSERT INTO games (name,icon,original) VALUES ('Last Day Rules: Survival','/PUBG.jpg',1)`);
  }

  // products + plans + keys + coupon seed
  const pc = await get(`SELECT COUNT(*) as c FROM products`);
  if (pc.c === 0) {
    const g1 = await get(`SELECT id FROM games WHERE name='Oxide: Survival Island'`);
    const g2 = await get(`SELECT id FROM games WHERE name='8 Ball Pool'`);
    await run(`INSERT INTO products (game_id,category,name,description,img,trending) VALUES (?,?,?,?,?,1)`, [g1.id, 'Oxide: Survival Island', 'ULTIMA IOS OXIDE', 'Premium iOS Cheat with full ESP & Aimbot', '/ultima.webp']);
    const p1 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [p1.id, 'Day', 2.0]);
    await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [p1.id, 'Week', 6.0]);
    await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [p1.id, 'Month', 10.0]);
    await run(`INSERT INTO products (game_id,category,name,description,img,video,trending) VALUES (?,?,?,?,?,?,1)`, [g2.id, '8 Ball Pool', 'WIZARD IOS 8BALL', 'Advanced 8 Ball Pool iOS assist', '/wizard.webp', '/ultima.mp4']);
    const p2 = await get(`SELECT last_insert_rowid() as id`);
    await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [p2.id, 'Day', 5.0]);
    await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [p2.id, 'Week', 15.0]);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (1,'ALIF-KEY-0001')`);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (1,'ALIF-KEY-0002')`);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (2,'ALIF-KEY-0003')`);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (3,'ALIF-KEY-0004')`);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (4,'ALIF-KEY-0005')`);
    await run(`INSERT INTO keys (plan_id,key_string) VALUES (5,'ALIF-KEY-0006')`);
    await run(`INSERT INTO coupons (code,type,value,min_order,max_uses) VALUES ('ALIF10','percent',10,5,100)`);
  }

  // updates seed
  const uc = await get(`SELECT COUNT(*) as c FROM updates`);
  if (uc.c === 0) {
    await run(`INSERT INTO updates (game,type,title,note,img) VALUES ('Oxide: Survival Island','update','ULTIMA & TRACEX Patched','Latest 4.8 update - undetected','/ultima.webp')`);
    await run(`INSERT INTO updates (game,type,title,note,img) VALUES ('8 Ball Pool','new_product','WIZARD IOS 8BALL','New iOS bypass - working on latest version','/wizard.webp')`);
    await run(`INSERT INTO updates (game,type,title,note,img) VALUES ('Oxide: Survival Island','promo','Limited time offer','Use ALIF10 for 10% OFF on all cheats','/ultima.webp')`);
  }

  // payment methods seed
  const pmc = await get(`SELECT COUNT(*) as c FROM payment_methods`);
  if (pmc.c === 0) {
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,1)`,
      ['usdt_trc20','USDT (TRC20)','https://cryptologos.cc/logos/tether-usdt-logo.svg','auto',TRC20_ADDRESS,'Send exact USDT TRC20 to this address, then paste the 64-character TXID. Auto-verified via Binance deposit history or TronScan.']);
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,2)`,
      ['binance_pay','Binance Pay','https://cryptologos.cc/logos/bnb-bnb-logo.svg','manual','1287203227','Open Binance → Pay → Send. Pay ID: 1287203227. Send exact USDT and paste your Binance Pay order ID / reference.']);
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,3)`,
      ['upi','UPI','https://upload.wikimedia.org/wikipedia/commons/e/e1/UPI-Logo.png','manual','4reebkhan-2@okhdfcbank','Pay exact INR via UPI to 4reebkhan-2@okhdfcbank, then enter 12-digit UTR.']);
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,4)`,
      ['binance_gift_card','Binance Gift Card','https://cryptologos.cc/logos/bnb-bnb-logo.svg','manual','','Buy Binance Gift Card (USDT) from G2A/Binance, then paste codes (one per line, max 8). Enter total card value. Admin verifies & credits your wallet.']);
  }

  // faqs seed
  const fc = await get(`SELECT COUNT(*) as c FROM faqs`);
  if (fc.c === 0) {
    await run(`INSERT INTO faqs (question,answer,sort_order) VALUES ('Where is my key?','After successful payment, your license key appears in Profile → Orders. Auto-verified payments deliver instantly. Manual methods (UPI, Binance Pay, Gift Card) are approved by admin within 5-30 min. You also get a notification.',1)`);
    await run(`INSERT INTO faqs (question,answer,sort_order) VALUES ('I paid but the order is not confirmed','For USDT (TRC20) the TXID must be confirmed on TronScan or Binance deposit history — usually 30-60 seconds. For UPI/Binance Pay/Gift Card, admin approves manually. If it takes longer than 30 min, message support.',2)`);
    await run(`INSERT INTO faqs (question,answer,sort_order) VALUES ('Use my key on a new phone','Keys are device-bound. Message support with your old device ID and new device ID. Replacement is free once per order within 24 hours.',3)`);
    await run(`INSERT INTO faqs (question,answer,sort_order) VALUES ('Where do I download the app?','Check your Order confirmation or Profile → Orders. Setup guide and download link are shown next to your key.',4)`);
  }
}
const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  let p;
  try { p = jwt.verify(t, JWT_SECRET); } catch(e) { return res.status(401).json({ error: 'Invalid token' }); }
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
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
};

async function issueSession(u, req) {
  const jti = crypto.randomUUID();
  await run(`INSERT INTO sessions (id,user_id,user_agent,ip) VALUES (?,?,?,?)`, [jti, u.id, String(req.headers['user-agent'] || '').slice(0,240), req.ip || '']);
  try { await run(`UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?`, [u.id]); } catch(e) {}
  const token = jwt.sign({ id: u.id, email: u.email, role: u.role, tv: u.token_version || 0, jti }, JWT_SECRET, { expiresIn: '7d' });
  return { token: token, email: u.email, role: u.role };
}

app.get('/api/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' }));

app.get('/api/site-info', wrap(async (req, res) => {
  try {
    const day = new Date(Date.now() + 330*60000).toISOString().slice(0,10);
    const ip = String(req.ip || '0').slice(0,80);
    await run(`INSERT OR IGNORE INTO visits (ip,day) VALUES (?,?)`, [ip, day]);
  } catch(e) {}
  const s = {};
  try { const rows = await all(`SELECT key,value FROM settings`); rows.forEach(r => s[r.key] = r.value); } catch(e) {}
  res.json({
    logo: s.logo_url || '',
    announcement: s.announcement || '',
    maintenance: s.maintenance === 'true',
    hero_title: s.hero_title || 'Undetected Cheats For Pro Players',
    hero_subtitle: s.hero_subtitle || 'Instant delivery - Auto key system - 24/7 support',
    hero_image: s.hero_image || '',
    telegram: s.telegram_link || 'https://t.me/alifstore',
    theme_default: s.theme_default || 'dark',
    snow_enabled: s.snow_enabled === 'true',
    contact_email: s.contact_email || 'sayhxn.x@gmail.com'
  });
}));

app.post('/api/register', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password min 6 chars' });
  if (await get(`SELECT id FROM users WHERE email=?`, [email])) return res.status(400).json({ error: 'Email already registered' });
  const h = await bcrypt.hash(password, 10);
  const un = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g,'').slice(0,30) || 'user';
  await run(`INSERT INTO users (email,password,username) VALUES (?,?,?)`, [email, h, un]);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  const password = String((req.body || {}).password || '');
  const u = await get(`SELECT * FROM users WHERE email=?`, [email]);
  if (!u || !u.password || !(await bcrypt.compare(password, u.password))) return res.status(401).json({ error: 'Invalid credentials' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  res.json(await issueSession(u, req));
}));

app.post('/api/auth/google', wrap(async (req, res) => {
  const cred = String((req.body || {}).credential || '');
  if (!cred) return res.status(400).json({ error: 'Missing Google credential' });
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(401).json({ error: 'Google token invalid' });
    const info = await r.json();
    if (String(info.email_verified) !== 'true') return res.status(401).json({ error: 'Google email not verified' });
    if (process.env.GOOGLE_CLIENT_ID && info.aud !== process.env.GOOGLE_CLIENT_ID) return res.status(401).json({ error: 'Google audience mismatch' });
    const email = String(info.email || '').toLowerCase();
    let u = await get(`SELECT * FROM users WHERE email=?`, [email]);
    if (!u) {
      const un = (info.name || email.split('@')[0]).replace(/[^a-zA-Z0-9_. -]/g,'').slice(0,30) || 'user';
      await run(`INSERT INTO users (email,username,email_verified,auth_provider) VALUES (?,?,1,'google')`, [email, un]);
      u = await get(`SELECT * FROM users WHERE email=?`, [email]);
      await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [u.id, 'Welcome to ALIF STORE - Google login successful']);
    }
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    res.json(await issueSession(u, req));
  } catch(e) { res.status(502).json({ error: 'Google verification failed' }); }
}));

app.post('/api/logout', auth, wrap(async (req, res) => {
  if (req.user.jti) await run(`DELETE FROM sessions WHERE id=? AND user_id=?`, [req.user.jti, req.user.id]);
  res.json({ message: 'Logged out' });
}));

app.post('/api/logout-all', auth, wrap(async (req, res) => {
  await run(`DELETE FROM sessions WHERE user_id=?`, [req.user.id]);
  await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [req.user.id]);
  res.json({ message: 'Logged out all' });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(`SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,last_login,created_at FROM users WHERE id=?`, [req.user.id]);
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json(u);
}));

app.patch('/api/profile', auth, wrap(async (req, res) => {
  const { username, avatar } = req.body || {};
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
  res.json(await get(`SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,last_login,created_at FROM users WHERE id=?`, [req.user.id]));
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password min 6' });
  const u = await get(`SELECT password FROM users WHERE id=?`, [req.user.id]);
  if (!(await bcrypt.compare(String(oldPass || ''), u.password || ''))) return res.status(400).json({ error: 'Wrong current password' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=? WHERE id=?`, [h, req.user.id]);
  res.json({ message: 'Password updated' });
}));

app.post('/api/auth/forgot', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').toLowerCase().trim();
  if (!email) return res.status(400).json({ error: 'Email required' });
  const u = await get(`SELECT id FROM users WHERE email=?`, [email]);
  const token = crypto.randomBytes(32).toString('hex');
  if (u) await run(`INSERT INTO email_tokens (user_id,token_hash,type,expires_at) VALUES (?,?,?,?)`, [u.id, sha256(token), 'reset', Date.now() + 3600000]);
  const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
  res.json({ message: 'If account exists, reset link generated.', resetUrl: u ? (base + '/login.html?reset=' + token) : null, devToken: u ? token : null });
}));

app.post('/api/auth/reset', wrap(async (req, res) => {
  const { token, newPass } = req.body || {};
  if (!token || !newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Invalid token or password' });
  const row = await get(`SELECT * FROM email_tokens WHERE token_hash=? AND type='reset' AND used=0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
  if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'Invalid or expired reset link' });
  const nh = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=?,token_version=COALESCE(token_version,0)+1 WHERE id=?`, [nh, row.user_id]);
  await run(`UPDATE email_tokens SET used=1 WHERE id=?`, [row.id]);
  await run(`DELETE FROM sessions WHERE user_id=?`, [row.user_id]);
  res.json({ message: 'Password reset' });
}));
app.post('/api/upload', auth, wrap(async (req, res) => {
  const { filename, type, data } = req.body || {};
  if (!data) return res.status(400).json({ error: 'No file data' });
  const mime = String(type || '');
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  if (!isImage && !isVideo) return res.status(400).json({ error: 'Only image/video allowed' });
  const maxBytes = isVideo ? 70*1024*1024 : (req.user.role === 'admin' ? 15*1024*1024 : 6*1024*1024);
  const buf = Buffer.from(String(data).replace(/^data:.*;base64,/,''), 'base64');
  if (buf.length > maxBytes) return res.status(400).json({ error: 'File too large' });

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const preset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (cloudName && preset) {
    try {
      const safe = String(filename || ('f_' + Date.now())).replace(/[^a-zA-Z0-9._-]/g,'_');
      const fd = new FormData();
      fd.append('file', new Blob([buf], { type: mime }), safe);
      fd.append('upload_preset', isVideo ? (process.env.CLOUDINARY_VIDEO_PRESET || preset) : preset);
      const r = await fetch('https://api.cloudinary.com/v1_1/' + cloudName + '/auto/upload', { method:'POST', body: fd, signal: AbortSignal.timeout(120000) });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.secure_url) return res.json({ url: j.secure_url });
    } catch(e) {}
  }

  let ext = '.jpg';
  if (mime.includes('png')) ext = '.png';
  else if (mime.includes('webp')) ext = '.webp';
  else if (mime.includes('gif')) ext = '.gif';
  else if (mime.includes('mp4')) ext = '.mp4';
  else if (mime.includes('webm')) ext = '.webm';
  const name = 'u_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + ext;
  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return res.json({ url: '/uploads/' + name });
  } catch(e) {
    return res.status(500).json({ error: 'Upload save failed' });
  }
}));

// FIX: game icon always preferred; product image is fallback only
app.get('/api/games', wrap(async (req, res) => {
  const rows = await all(`
    SELECT g.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count,
      COALESCE(NULLIF(g.icon,''), (SELECT p.img FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name)) AND p.img!='' LIMIT 1)) as cover
    FROM games g ORDER BY g.id ASC
  `);
  res.json(rows);
}));

app.get('/api/products', wrap(async (req, res) => {
  const m = await get(`SELECT value FROM settings WHERE key='maintenance'`);
  if (m && m.value === 'true') return res.status(503).json({ error: 'Maintenance mode' });
  const rows = await all(`SELECT * FROM products WHERE status='active' ORDER BY id DESC`);
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i];
    p.plans = await all(`SELECT * FROM plans WHERE product_id=?`, [p.id]);
    const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id=?`, [p.id]);
    p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
  }
  res.json(rows);
}));

app.get('/api/product/:id', wrap(async (req, res) => {
  const p = await get(`SELECT * FROM products WHERE id=?`, [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Not found' });
  p.plans = await all(`SELECT * FROM plans WHERE product_id=?`, [p.id]);
  p.reviews = await all(`SELECT r.*,u.email FROM reviews r JOIN users u ON r.user_id=u.id WHERE r.product_id=? ORDER BY r.id DESC`, [p.id]);
  res.json(p);
}));

app.get('/api/payment-methods', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods WHERE enabled=1 ORDER BY sort ASC,id ASC`));
}));

app.get('/api/updates', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC LIMIT 100`));
}));

app.get('/api/videos/:game', wrap(async (req, res) => {
  const g = String(req.params.game || '');
  res.json(await all(`
    SELECT v.* FROM videos v
    JOIN games g ON v.game_id=g.id
    WHERE lower(g.name)=lower(?)
    ORDER BY v.sort_order ASC, v.id ASC
  `, [g]));
}));

app.get('/api/faqs', wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`));
}));
app.get('/api/cart', auth, wrap(async (req, res) => {
  res.json(await all(`
    SELECT c.id,c.quantity,p.id as plan_id,p.name as plan_name,p.price,pr.name as product_name,pr.img
    FROM cart c JOIN plans p ON c.plan_id=p.id JOIN products pr ON p.product_id=pr.id
    WHERE c.user_id=?
  `, [req.user.id]));
}));

app.post('/api/cart', auth, wrap(async (req, res) => {
  const plan_id = req.body.plan_id;
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const ex = await get(`SELECT * FROM cart WHERE user_id=? AND plan_id=?`, [req.user.id, plan_id]);
  if (ex) await run(`UPDATE cart SET quantity=quantity+1 WHERE id=?`, [ex.id]);
  else await run(`INSERT INTO cart (user_id,plan_id) VALUES (?,?)`, [req.user.id, plan_id]);
  res.json({ message: 'Added' });
}));

app.patch('/api/cart/:id', auth, wrap(async (req, res) => {
  const q = Math.max(1, Math.min(99, parseInt(req.body.quantity || 1, 10)));
  await run(`UPDATE cart SET quantity=? WHERE id=? AND user_id=?`, [q, req.params.id, req.user.id]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/cart/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM cart WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

app.post('/api/coupon', auth, wrap(async (req, res) => {
  const code = String(req.body.code || '').toUpperCase().trim();
  const total = Number(req.body.total || 0);
  const c = await get(`SELECT * FROM coupons WHERE code=?`, [code]);
  if (!c) return res.status(400).json({ error: 'Invalid coupon' });
  if (c.used_count >= c.max_uses) return res.status(400).json({ error: 'Limit reached' });
  if (total < c.min_order) return res.status(400).json({ error: 'Min $' + c.min_order });
  const disc = c.type === 'percent' ? total * (c.value / 100) : c.value;
  res.json({ discount: disc, new_total: Math.max(0, total - disc) });
}));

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
  if (await get(`SELECT id FROM wallet_transactions WHERE lower(reference)=?`, [reference.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });
  const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [method]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });

  if (method === 'binance_gift_card') {
    const codes = reference.split(/\s+/).map(x => x.trim()).filter(Boolean);
    if (codes.length > 8) return res.status(400).json({ error: 'Max 8 codes per request' });
    for (let i = 0; i < codes.length; i++) {
      if (!/^[A-Z0-9-]{10,30}$/i.test(codes[i])) return res.status(400).json({ error: 'Invalid gift card code format' });
    }
  }

  let auto = false;
  if (pm.type === 'auto' && method === 'usdt_trc20') {
    auto = await verifyUsdt(reference, amount);
    if (!auto) return res.status(400).json({ error: 'TXID not verified' });
  }

  const status = auto ? 'Completed' : 'Pending';
  await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [req.user.id, amount, method, reference, status]);

  if (auto) {
    await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [amount, req.user.id]);
    await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [req.user.id, 'Wallet credited +$' + amount.toFixed(2)]);
    return res.json({ message: 'Wallet credited +$' + amount.toFixed(2), status: 'Completed' });
  }
  await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [req.user.id, 'Top-up $' + amount.toFixed(2) + ' (' + pm.name + ') submitted - awaiting approval']);
  res.json({ message: 'Top-up submitted - pending ' + pm.name + ' approval', status: 'Pending' });
}));

app.post('/api/checkout', auth, wrap(async (req, res) => {
  const methodCode = String((req.body || {}).method || 'usdt_trc20').toLowerCase();
  const total = Number((req.body || {}).total_amount || 0);
  const coupon_code = (req.body || {}).coupon_code || null;
  const ref = String((req.body || {}).reference || (req.body || {}).txid || '').trim();
  const cart = await all(`SELECT c.plan_id,c.quantity,p.price FROM cart c JOIN plans p ON c.plan_id=p.id WHERE c.user_id=?`, [req.user.id]);
  if (!cart.length) return res.status(400).json({ error: 'Cart empty' });

  if (methodCode === 'wallet') {
    if (!(total > 0)) return res.status(400).json({ error: 'Invalid total' });
    const deduct = await run(`UPDATE users SET balance=balance-? WHERE id=? AND balance>=?`, [total, req.user.id, total]);
    if (!deduct.changes) return res.status(400).json({ error: 'Insufficient wallet balance' });
    const o = await run(`INSERT INTO orders (user_id,total_amount,txid,status,payment_method) VALUES (?,?,?,?,?)`, [req.user.id, total, 'WALLET-' + Date.now(), 'Paid', 'wallet']);
    const orderId = o.lastID;
    for (let i = 0; i < cart.length; i++) {
      const item = cart[i];
      for (let j = 0; j < item.quantity; j++) {
        const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [item.plan_id]);
        const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
        if (k) await run(`UPDATE keys SET status='sold',order_id=? WHERE id=?`, [orderId, k.id]);
        await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, dv]);
      }
    }
    await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
    if (coupon_code) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [coupon_code]);
    await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [req.user.id, -total, 'wallet', 'ORDER-' + orderId, 'Completed']);
    await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [req.user.id, 'Order #' + orderId + ' paid from wallet - keys delivered']);
    return res.json({ message: 'Paid with wallet - keys delivered!', orderId: orderId, status: 'Paid' });
  }

  const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [methodCode]);
  if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
  if (!ref) return res.status(400).json({ error: 'Payment reference required' });
  if (await get(`SELECT id FROM orders WHERE lower(txid)=?`, [ref.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });

  let auto = false;
  if (pm.type === 'auto') {
    if (methodCode !== 'usdt_trc20') return res.status(400).json({ error: 'Auto verify not configured' });
    auto = await verifyUsdt(ref, total);
    if (!auto) return res.status(400).json({ error: 'Payment not verified - TXID not found, not credited, or insufficient' });
  } else if (ref.length < 6 || ref.length > 200) {
    return res.status(400).json({ error: 'Reference 6-200 chars' });
  }

  const status = auto ? 'Paid' : 'Pending';
  const o = await run(`INSERT INTO orders (user_id,total_amount,txid,status,payment_method) VALUES (?,?,?,?,?)`, [req.user.id, total, ref, status, methodCode]);
  const orderId = o.lastID;
  for (let i = 0; i < cart.length; i++) {
    const item = cart[i];
    for (let j = 0; j < item.quantity; j++) {
      if (auto) {
        const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [item.plan_id]);
        const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
        if (k) await run(`UPDATE keys SET status='sold',order_id=? WHERE id=?`, [orderId, k.id]);
        await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`, [orderId, item.plan_id, item.price, dv]);
      } else {
        await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,NULL)`, [orderId, item.plan_id, item.price]);
      }
    }
  }
  await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
  if (coupon_code) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [coupon_code]);
  await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [req.user.id, auto ? ('Order #' + orderId + ' paid - keys delivered') : ('Order #' + orderId + ' submitted - awaiting ' + pm.name + ' approval')]);
  res.json({ message: auto ? 'Verified & delivered' : ('Order submitted - pending ' + pm.name + ' approval'), orderId: orderId, status: status });
}));
app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`, [req.user.id]);
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    o.items = await all(`
      SELECT oi.price, COALESCE(oi.delivered_key,'PENDING-APPROVAL') as delivered_key, p.name as plan_name, pr.name as product_name
      FROM order_items oi JOIN plans p ON oi.plan_id=p.id JOIN products pr ON p.product_id=pr.id
      WHERE oi.order_id=?
    `, [o.id]);
    o.payment_status = o.status;
    let hasOut = false;
    for (let j = 0; j < (o.items || []).length; j++) {
      if (o.items[j].delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN') hasOut = true;
    }
    if (o.status === 'Paid') o.delivery_status = hasOut ? 'Processing' : 'Delivered';
    else if (o.status === 'Cancelled') o.delivery_status = 'Cancelled';
    else o.delivery_status = 'Pending';
  }
  res.json(orders);
}));

app.get('/api/wishlist', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT w.id as wishlist_id, p.* FROM wishlist w JOIN products p ON w.product_id=p.id WHERE w.user_id=?`, [req.user.id]));
}));

app.post('/api/wishlist', auth, wrap(async (req, res) => {
  const pid = req.body.product_id;
  const ex = await get(`SELECT id FROM wishlist WHERE user_id=? AND product_id=?`, [req.user.id, pid]);
  if (ex) await run(`DELETE FROM wishlist WHERE id=?`, [ex.id]);
  else await run(`INSERT INTO wishlist (user_id,product_id) VALUES (?,?)`, [req.user.id, pid]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/wishlist/:id', auth, wrap(async (req, res) => {
  await run(`DELETE FROM wishlist WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

app.post('/api/review', auth, wrap(async (req, res) => {
  const { product_id, rating, comment } = req.body || {};
  if (!product_id) return res.status(400).json({ error: 'product_id required' });
  const r = Math.min(5, Math.max(1, Number(rating) || 5));
  await run(`INSERT INTO reviews (user_id,product_id,rating,comment) VALUES (?,?,?,?)`, [req.user.id, product_id, r, String(comment || '').slice(0,500)]);
  res.json({ message: 'Review added' });
}));

app.get('/api/notifications', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30`, [req.user.id]));
}));

app.post('/api/notifications/read', auth, wrap(async (req, res) => {
  await run(`UPDATE notifications SET is_read=1 WHERE user_id=?`, [req.user.id]);
  res.json({ message: 'Read' });
}));

app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
  await run(`INSERT INTO tickets (user_id,subject,message) VALUES (?,?,?)`, [req.user.id, String(subject).slice(0,120), String(message).slice(0,2000)]);
  res.json({ message: 'Ticket created' });
}));

app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC`, [req.user.id]));
}));

// ---- ADMIN ----
app.get('/api/admin/dashboard', auth, isAdmin, wrap(async (req, res) => {
  const today = new Date(Date.now() + 330*60000).toISOString().slice(0,10);
  const todaySales = await get(`SELECT COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes')=?`, [today]);
  const todayOrders = await get(`SELECT COUNT(*) as c FROM orders WHERE date(created_at,'+330 minutes')=?`, [today]);
  const totalRevenue = await get(`SELECT COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid'`);
  const totalOrders = await get(`SELECT COUNT(*) as c FROM orders`);
  const totalUsers = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const pendingOrders = await get(`SELECT COUNT(*) as c FROM orders WHERE status='Pending'`);
  const pendingTopups = await get(`SELECT COUNT(*) as c FROM wallet_transactions WHERE status='Pending'`);
  const todayVisits = await get(`SELECT COUNT(*) as c FROM visits WHERE day=?`, [today]);
  const totalVisits = await get(`SELECT COUNT(*) as c FROM visits`);
  const pay = await all(`SELECT COALESCE(payment_method,'unknown') as m, COUNT(*) as c, COALESCE(SUM(total_amount),0) as s FROM orders GROUP BY payment_method ORDER BY s DESC`);
  const statuses = await all(`SELECT status, COUNT(*) as c FROM orders GROUP BY status`);

  const days = [];
  for (let i = 6; i >= 0; i--) days.push(new Date(Date.now() + 330*60000 - i*86400000).toISOString().slice(0,10));
  const salesRows = await all(`SELECT date(created_at,'+330 minutes') as d, COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid' AND created_at>=datetime('now','-8 days') GROUP BY d`);
  const sm = {};
  for (let i = 0; i < salesRows.length; i++) sm[salesRows[i].d] = Number(salesRows[i].s || 0);
  const salesByDay = [];
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    salesByDay.push({ day: d, label: d.slice(8) + '/' + d.slice(5,7), amount: sm[d] || 0 });
  }

  const recentOrders = await all(`SELECT o.id,o.total_amount,o.status,o.payment_method,o.created_at,COALESCE(u.email,'deleted') as email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC LIMIT 5`);
  const recentUsers = await all(`SELECT id,email,username,balance,status,last_login,created_at FROM users WHERE role='user' ORDER BY id DESC LIMIT 5`);
  const topProducts = await all(`SELECT COALESCE(pr.name,'Deleted') as name, COUNT(*) as c, COALESCE(SUM(oi.price),0) as s FROM order_items oi LEFT JOIN plans p ON oi.plan_id=p.id LEFT JOIN products pr ON p.product_id=pr.id GROUP BY pr.id ORDER BY c DESC LIMIT 5`);

  res.json({
    today: today,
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
    salesByDay: salesByDay,
    recentOrders: recentOrders,
    recentUsers: recentUsers,
    topProducts: topProducts
  });
}));

app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const u = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const o = await get(`SELECT COUNT(*) as c FROM orders`);
  const r = await get(`SELECT SUM(total_amount) as c FROM orders WHERE status='Paid'`);
  const t = await get(`SELECT COUNT(*) as c FROM tickets WHERE status='Open'`);
  const p = await get(`SELECT COUNT(*) as c FROM wallet_transactions WHERE status='Pending'`);
  res.json({ users: u.c, orders: o.c, revenue: r.c || 0, tickets: t.c, pendingTopups: p.c });
}));
app.get('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT g.*,
      (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count
    FROM games g ORDER BY g.id ASC
  `));
}));

app.post('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, original } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Game name required' });
  const nm = String(name).trim();
  try {
    await run(`INSERT INTO games (name,icon,original) VALUES (?,?,?)`, [nm, icon || '', original ? 1 : 0]);
    res.json({ message: 'Game added' });
  } catch(e) { res.status(400).json({ error: 'Game already exists' }); }
}));

app.patch('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, original } = req.body || {};
  await run(`UPDATE games SET name=COALESCE(?,name), icon=COALESCE(?,icon), original=COALESCE(?,original) WHERE id=?`, [
    name ?? null,
    icon === undefined ? null : String(icon || ''),
    original === undefined ? null : (original ? 1 : 0),
    req.params.id
  ]);
  if (name) await run(`UPDATE products SET category=? WHERE game_id=?`, [String(name).trim(), req.params.id]);
  res.json({ message: 'Game updated' });
}));

app.delete('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM games WHERE id=?`, [req.params.id]);
  res.json({ message: 'Game deleted' });
}));

app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM products ORDER BY id DESC`);
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i];
    p.plans = await all(`SELECT pl.*, (SELECT COUNT(*) FROM keys WHERE plan_id=pl.id AND status='available') as stock FROM plans pl WHERE product_id=?`, [p.id]);
  }
  res.json(rows);
}));

// FIX: new game created without product image as icon; game_id + canonical name saved on product
app.post('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const { category, name, description, img, video } = req.body || {};
  if (!category || !name) return res.status(400).json({ error: 'Category & name required' });
  const cat = String(category).trim();
  if (!cat) return res.status(400).json({ error: 'Category required' });
  let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  if (!g) {
    // create game with EMPTY icon so product photo doesn't leak into game tile
    await run(`INSERT INTO games (name,icon,original) VALUES (?,?,1)`, [cat, '']);
    g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  }
  const canonical = (g && g.name) ? g.name : cat;
  await run(`INSERT INTO products (game_id,category,name,description,img,video) VALUES (?,?,?,?,?,?)`, [
    g.id, canonical, String(name).trim(), description || '', img || '', video || null
  ]);
  await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [
    canonical, 'new_product', String(name).trim(), 'New cheat added - now available', img || ''
  ]);
  res.json({ message: 'Product created' });
}));

// FIX: PATCH also updates game_id when category changes
app.patch('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const { category, name, description, img, video } = req.body || {};
  let canonical = null;
  let gid = null;
  if (category !== undefined) {
    const cat = String(category || '').trim();
    if (cat) {
      let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
      if (!g) {
        await run(`INSERT INTO games (name,icon,original) VALUES (?,?,1)`, [cat, '']);
        g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
      }
      canonical = (g && g.name) ? g.name : cat;
      gid = g.id;
    }
  }
  await run(`
    UPDATE products SET
      category=COALESCE(?,category),
      game_id=COALESCE(?,game_id),
      name=COALESCE(?,name),
      description=COALESCE(?,description),
      img=COALESCE(?,img),
      video=COALESCE(?,video)
    WHERE id=?
  `, [
    canonical, gid,
    name ?? null,
    description ?? null,
    img ?? null,
    video === undefined ? null : String(video || ''),
    req.params.id
  ]);
  res.json({ message: 'Product updated' });
}));

app.delete('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const plans = await all(`SELECT id FROM plans WHERE product_id=?`, [req.params.id]);
  for (let i = 0; i < plans.length; i++) await run(`DELETE FROM keys WHERE plan_id=?`, [plans[i].id]);
  await run(`DELETE FROM plans WHERE product_id=?`, [req.params.id]);
  await run(`DELETE FROM products WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.post('/api/admin/plans', auth, isAdmin, wrap(async (req, res) => {
  const { product_id, name, price } = req.body || {};
  if (!product_id || !name || isNaN(Number(price))) return res.status(400).json({ error: 'Invalid plan' });
  await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [product_id, String(name).trim(), Number(price)]);
  res.json({ message: 'Plan added' });
}));

app.delete('/api/admin/plans/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM keys WHERE plan_id=?`, [req.params.id]);
  await run(`DELETE FROM plans WHERE id=?`, [req.params.id]);
  res.json({ message: 'Plan deleted' });
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body || {};
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const arr = String(keys || '').split('\n').map(k => k.trim()).filter(Boolean);
  for (let i = 0; i < arr.length; i++) await run(`INSERT INTO keys (plan_id,key_string) VALUES (?,?)`, [plan_id, arr[i]]);
  res.json({ message: arr.length + ' keys added' });
}));
app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*,u.email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC`);
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    o.items = await all(`
      SELECT oi.delivered_key,p.name as plan_name,pr.name as product_name
      FROM order_items oi JOIN plans p ON oi.plan_id=p.id JOIN products pr ON p.product_id=pr.id
      WHERE oi.order_id=?
    `, [o.id]);
  }
  res.json(orders);
}));

app.post('/api/admin/approve-order', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT * FROM orders WHERE id=?`, [req.body.orderId]);
  if (!o) return res.status(404).json({ error: 'Not found' });
  if (o.status !== 'Pending') return res.status(400).json({ error: 'Already processed' });
  const items = await all(`SELECT * FROM order_items WHERE order_id=?`, [o.id]);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.delivered_key) continue;
    const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
    const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
    if (k) await run(`UPDATE keys SET status='sold',order_id=? WHERE id=?`, [o.id, k.id]);
    await run(`UPDATE order_items SET delivered_key=? WHERE id=?`, [dv, it.id]);
  }
  await run(`UPDATE orders SET status='Paid' WHERE id=?`, [o.id]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [o.user_id, 'Order #' + o.id + ' approved - keys delivered']);
  res.json({ message: 'Approved' });
}));

app.post('/api/admin/reject-order', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT * FROM orders WHERE id=?`, [req.body.orderId]);
  if (!o || o.status !== 'Pending') return res.status(400).json({ error: 'Not pending' });
  await run(`UPDATE orders SET status='Cancelled' WHERE id=?`, [o.id]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [o.user_id, 'Order #' + o.id + ' cancelled']);
  res.json({ message: 'Rejected' });
}));

app.get('/api/admin/topups', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT t.*,u.email FROM wallet_transactions t JOIN users u ON t.user_id=u.id ORDER BY t.id DESC LIMIT 200`));
}));

app.post('/api/admin/topup-action', auth, isAdmin, wrap(async (req, res) => {
  const { id, action } = req.body || {};
  const t = await get(`SELECT * FROM wallet_transactions WHERE id=?`, [id]);
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status !== 'Pending') return res.status(400).json({ error: 'Already processed' });
  if (action === 'approve') {
    await run(`UPDATE wallet_transactions SET status='Completed' WHERE id=?`, [id]);
    await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [t.amount, t.user_id]);
    await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [t.user_id, 'Wallet credited +$' + Number(t.amount).toFixed(2)]);
    return res.json({ message: 'Top-up approved & wallet credited' });
  }
  await run(`UPDATE wallet_transactions SET status='Rejected' WHERE id=?`, [id]);
  await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [t.user_id, 'Top-up $' + Number(t.amount).toFixed(2) + ' rejected']);
  res.json({ message: 'Top-up rejected' });
}));

app.get('/api/admin/users', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT id,email,username,role,status,balance,email_verified,last_login,created_at FROM users ORDER BY id DESC`));
}));

app.get('/api/admin/users-full', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT u.id,u.email,u.username,u.role,u.status,u.balance,u.email_verified,u.last_login,u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) as orders_count,
      (SELECT COALESCE(SUM(total_amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='Paid') as spent
    FROM users u ORDER BY u.id DESC
  `));
}));

app.post('/api/admin/user-status', auth, isAdmin, wrap(async (req, res) => {
  await run(`UPDATE users SET status=? WHERE id=?`, [req.body.status, req.body.userId]);
  res.json({ message: 'Updated' });
}));

app.post('/api/admin/reset-password', auth, isAdmin, wrap(async (req, res) => {
  const { userId, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Password min 6' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=? WHERE id=?`, [h, userId]);
  await run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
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
  await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [userId, newBal - prev, 'admin_adjust', 'ADMIN-' + Date.now(), 'Completed']);
  await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [userId, 'Balance updated by admin: $' + newBal.toFixed(2)]);
  res.json({ message: 'Balance updated', balance: newBal });
}));
app.get('/api/admin/tickets', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT t.*,u.email FROM tickets t JOIN users u ON t.user_id=u.id ORDER BY t.id DESC`));
}));

app.post('/api/admin/reply-ticket', auth, isAdmin, wrap(async (req, res) => {
  await run(`UPDATE tickets SET reply=?,status='Closed' WHERE id=?`, [req.body.reply, req.body.ticketId]);
  const t = await get(`SELECT user_id FROM tickets WHERE id=?`, [req.body.ticketId]);
  if (t) await run(`INSERT INTO notifications (user_id,message) VALUES (?,?)`, [t.user_id, 'Support replied to your ticket']);
  res.json({ message: 'Replied' });
}));

app.get('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM settings`));
}));

app.post('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  const entries = Object.entries(req.body || {});
  for (let i = 0; i < entries.length; i++) {
    const k = entries[i][0], v = entries[i][1];
    await run(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [k, String(v)]);
  }
  res.json({ message: 'Saved' });
}));

app.get('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM updates ORDER BY id DESC`));
}));

app.post('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
  const { game, type, title, note, img } = req.body || {};
  if (!title || !note) return res.status(400).json({ error: 'Title & note required' });
  await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [game || '', type || 'update', String(title).trim(), String(note).trim(), img || '']);
  res.json({ message: 'Posted' });
}));

app.patch('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
  const { game, type, title, note, img } = req.body || {};
  await run(`UPDATE updates SET game=COALESCE(?,game), type=COALESCE(?,type), title=COALESCE(?,title), note=COALESCE(?,note), img=COALESCE(?,img) WHERE id=?`, [
    game ?? null, type ?? null, title ?? null, note ?? null, img ?? null, req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM updates WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.get('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM payment_methods ORDER BY sort ASC, id ASC`));
}));

app.post('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
  const { code, name, icon, type, address, instructions, enabled, sort } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code & name required' });
  const cleanCode = String(code).toLowerCase().replace(/[^a-z0-9_]/g,'_');
  try {
    await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,?,?)`, [
      cleanCode, name, icon || 'fa-solid fa-coins', type || 'manual', address || '', instructions || '', enabled ? 1 : 0, Number(sort) || 0
    ]);
    res.json({ message: 'Added' });
  } catch(e) { res.status(400).json({ error: 'Code exists' }); }
}));

app.patch('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, icon, type, address, instructions, enabled, sort } = req.body || {};
  await run(`UPDATE payment_methods SET name=COALESCE(?,name), icon=COALESCE(?,icon), type=COALESCE(?,type), address=COALESCE(?,address), instructions=COALESCE(?,instructions), enabled=COALESCE(?,enabled), sort=COALESCE(?,sort) WHERE id=?`, [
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

app.get('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`));
}));

app.post('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => {
  const { question, answer, sort_order } = req.body || {};
  if (!question || !answer) return res.status(400).json({ error: 'Question & answer required' });
  await run(`INSERT INTO faqs (question,answer,sort_order) VALUES (?,?,?)`, [String(question).trim(), String(answer).trim(), Number(sort_order) || 0]);
  res.json({ message: 'FAQ added' });
}));

app.patch('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => {
  const { question, answer, sort_order } = req.body || {};
  await run(`UPDATE faqs SET question=COALESCE(?,question), answer=COALESCE(?,answer), sort_order=COALESCE(?,sort_order) WHERE id=?`, [
    question ?? null, answer ?? null, sort_order === undefined ? null : Number(sort_order), req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM faqs WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

app.get('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`
    SELECT v.*, g.name as game_name, (SELECT name FROM products WHERE id=v.product_id) as product_name
    FROM videos v LEFT JOIN games g ON v.game_id=g.id
    ORDER BY v.id DESC
  `));
}));

app.post('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
  const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
  if (!game_id || !title || !video_url) return res.status(400).json({ error: 'Game, title & video required' });
  await run(`INSERT INTO videos (game_id,product_id,title,subtitle,video_url,sort_order) VALUES (?,?,?,?,?,?)`, [
    game_id, product_id || null, String(title).trim(), String(subtitle || 'Click to watch gameplay').trim(), String(video_url).trim(), Number(sort_order) || 0
  ]);
  res.json({ message: 'Video added' });
}));

app.patch('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => {
  const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
  await run(`UPDATE videos SET game_id=COALESCE(?,game_id), product_id=COALESCE(?,product_id), title=COALESCE(?,title), subtitle=COALESCE(?,subtitle), video_url=COALESCE(?,video_url), sort_order=COALESCE(?,sort_order) WHERE id=?`, [
    game_id ?? null, product_id ?? null, title ?? null, subtitle ?? null, video_url ?? null,
    sort_order === undefined ? null : Number(sort_order), req.params.id
  ]);
  res.json({ message: 'Updated' });
}));

app.delete('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM videos WHERE id=?`, [req.params.id]);
  res.json({ message: 'Deleted' });
}));

// ---- 404 + fallback ----
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg)$/i.test(req.path)) return res.status(404).end();
  if (/\.html$/i.test(req.path)) {
    const nf = path.join(PUB, '404.html');
    if (fs.existsSync(nf)) return res.status(404).sendFile(nf);
    return res.status(404).send('Page not found');
  }
  res.sendFile(path.join(PUB, 'index.html'));
});
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

// ---- boot ----
initDb().then(() => {
  app.listen(PORT, '0.0.0.0', () => console.log('ALIF STORE on :' + PORT));
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
