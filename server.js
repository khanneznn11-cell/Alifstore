const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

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
  if (d.c > 200) return res.status(429).json({ error: 'Too many requests' });
  next();
});

// ---- STATIC FILE ROUTING (fixed for current GitHub layout) ----
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PUB_PUB = path.join(PUB, 'public');

// CSS & JS
app.use('/css', express.static(path.join(PUB_PUB, 'css')));
app.use('/js', express.static(path.join(PUB_PUB, 'js')));

// HTML pages that live inside public/public
app.get('/admin.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'admin.html')));
app.get('/cart.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'cart.html')));
app.get('/profile.html', (req, res) => res.sendFile(path.join(PUB_PUB, 'profile.html')));

// HTML pages that live in root
app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/login.html', (req, res) => res.sendFile(path.join(ROOT, 'login.html')));

// Images & videos in root (safe extensions only)
app.get(/\.(webp|jpg|jpeg|png|gif|ico|svg|mp4)$/i, (req, res) => {
  const base = path.basename(req.path);
  const file = path.join(ROOT, base);
  res.sendFile(file, err => { if (err) res.status(404).end(); });
});

// ---- DATABASE ----
const db = new sqlite3.Database('/tmp/alif_store.db');
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function (e) { e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));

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

  const admin = await get(`SELECT id FROM users WHERE email = ?`, [ADMIN_EMAIL]);
  if (!admin) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT INTO users (email, password, role) VALUES (?,?,?)`, [ADMIN_EMAIL, h, 'admin']);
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
const auth = (req, res, next) => {
  const t = (req.headers.authorization || '').split(' ')[1];
  if (!t) return res.status(401).json({ error: 'Unauthorized' });
  jwt.verify(t, JWT_SECRET, (e, u) => { if (e) return res.status(403).json({ error: 'Invalid token' }); req.user = u; next(); });
};
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
};

// ---- AUTH ----
app.post('/api/register', wrap(async (req, res) => {
  const email = (req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!email || password.length < 6) return res.status(400).json({ error: 'Invalid email or password (min 6 chars)' });
  const exists = await get(`SELECT id FROM users WHERE email = ?`, [email]);
  if (exists) return res.status(400).json({ error: 'Email already registered' });
  const h = await bcrypt.hash(password, 10);
  await run(`INSERT INTO users (email, password) VALUES (?,?)`, [email, h]);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = (req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  const u = await get(`SELECT * FROM users WHERE email = ?`, [email]);
  if (!u || !(await bcrypt.compare(password, u.password))) return res.status(401).json({ error: 'Invalid credentials' });
  if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
  const token = jwt.sign({ id: u.id, email: u.email, role: u.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, email: u.email, role: u.role });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const u = await get(`SELECT id, email, role, status, created_at FROM users WHERE id = ?`, [req.user.id]);
  res.json(u);
}));

app.post('/api/change-password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body;
  if (!newPass || newPass.length < 6) return res.status(400).json({ error: 'New password too short' });
  const u = await get(`SELECT password FROM users WHERE id = ?`, [req.user.id]);
  if (!(await bcrypt.compare(oldPass || '', u.password))) return res.status(400).json({ error: 'Wrong current password' });
  const h = await bcrypt.hash(newPass, 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, req.user.id]);
  res.json({ message: 'Password updated' });
}));

// ---- PRODUCTS ----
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

// ---- CART & COUPON ----
app.get('/api/cart', auth, wrap(async (req, res) => {
  const rows = await all(`SELECT c.id, c.quantity, p.id as plan_id, p.name as plan_name, p.price, pr.name as product_name, pr.img FROM cart c JOIN plans p ON c.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE c.user_id = ?`, [req.user.id]);
  res.json(rows);
}));

app.post('/api/cart', auth, wrap(async (req, res) => {
  const plan_id = req.body.plan_id;
  const ex = await get(`SELECT * FROM cart WHERE user_id = ? AND plan_id = ?`, [req.user.id, plan_id]);
  if (ex) await run(`UPDATE cart SET quantity = quantity + 1 WHERE id = ?`, [ex.id]);
  else await run(`INSERT INTO cart (user_id, plan_id) VALUES (?,?)`, [req.user.id, plan_id]);
  res.json({ message: 'Added to cart' });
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
  if (c.used_count >= c.max_uses) return res.status(400).json({ error: 'Coupon limit reached' });
  if (total < c.min_order) return res.status(400).json({ error: `Min order $${c.min_order}` });
  const disc = c.type === 'percent' ? total * (c.value / 100) : c.value;
  res.json({ discount: disc, new_total: Math.max(0, total - disc) });
}));
// ---- CHECKOUT + TRONSCAN + AUTO DELIVERY ----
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
  } catch (e) {
    return res.status(502).json({ error: 'Blockchain check failed. Try in a minute.' });
  }
  if (!data || !data.hash) return res.status(400).json({ error: 'Transaction not found' });
  if (data.contractRet !== 'SUCCESS' || data.revert === true) return res.status(400).json({ error: 'Invalid/failed transaction' });
  if (data.confirmed !== true) return res.status(400).json({ error: 'Not confirmed yet — wait a minute' });

  const ageMs = Date.now() - Number(data.timestamp || 0);
  if (!data.timestamp || ageMs > 24 * 3600 * 1000) return res.status(400).json({ error: 'Transaction older than 24h' });

  const pays = (data.trc20TransferInfo || []).filter(t =>
    t.contract_address === USDT_CONTRACT &&
    t.to_address === TRC20_ADDRESS &&
    /^\d+$/.test(String(t.amount_str))
  );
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

// ---- MY ORDERS / WISHLIST / REVIEWS / NOTIFICATIONS / SUPPORT ----
app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.user.id]);
  for (const o of orders) {
    o.items = await all(`SELECT oi.price, oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
  }
  res.json(orders);
}));

app.get('/api/wishlist', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT w.id, p.* FROM wishlist w JOIN products p ON w.product_id = p.id WHERE w.user_id = ?`, [req.user.id]));
}));
app.post('/api/wishlist', auth, wrap(async (req, res) => {
  const pid = req.body.product_id;
  const ex = await get(`SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?`, [req.user.id, pid]);
  if (ex) await run(`DELETE FROM wishlist WHERE id = ?`, [ex.id]);
  else await run(`INSERT INTO wishlist (user_id, product_id) VALUES (?,?)`, [req.user.id, pid]);
  res.json({ message: 'Updated' });
}));

app.post('/api/review', auth, wrap(async (req, res) => {
  const { product_id, rating, comment } = req.body;
  await run(`INSERT INTO reviews (user_id, product_id, rating, comment) VALUES (?,?,?,?)`, [req.user.id, product_id, rating || 5, comment || '']);
  res.json({ message: 'Review added' });
}));

app.get('/api/notifications', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 20`, [req.user.id]));
}));
app.post('/api/notifications/read', auth, wrap(async (req, res) => {
  await run(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user.id]);
  res.json({ message: 'Marked read' });
}));

app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message } = req.body;
  if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
  await run(`INSERT INTO tickets (user_id, subject, message) VALUES (?,?,?)`, [req.user.id, subject, message]);
  res.json({ message: 'Ticket created' });
}));
app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC`, [req.user.id]));
}));

// ---- ADMIN ROUTES ----
app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const users = await get(`SELECT COUNT(*) as c FROM users WHERE role='user'`);
  const orders = await get(`SELECT COUNT(*) as c FROM orders`);
  const revenue = await get(`SELECT SUM(total_amount) as c FROM orders WHERE status='Paid'`);
  const tickets = await get(`SELECT COUNT(*) as c FROM tickets WHERE status='Open'`);
  res.json({ users: users.c, orders: orders.c, revenue: revenue.c || 0, tickets: tickets.c });
}));

app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*, u.email FROM orders o JOIN users u ON o.user_id = u.id ORDER BY o.id DESC`);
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
  const { category, name, description, img, video } = req.body;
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
  res.json(await all(`SELECT id, email, role, status, created_at FROM users ORDER BY id DESC`));
}));

app.post('/api/admin/user-status', auth, isAdmin, wrap(async (req, res) => {
  await run(`UPDATE users SET status = ? WHERE id = ?`, [req.body.status, req.body.userId]);
  res.json({ message: 'Updated' });
}));

app.post('/api/admin/reset-password', auth, isAdmin, wrap(async (req, res) => {
  const { userId, newPass } = req.body;
  if (!newPass || newPass.length < 6) return res.status(400).json({ error: 'Password too short' });
  const h = await bcrypt.hash(newPass, 10);
  await run(`UPDATE users SET password = ? WHERE id = ?`, [h, userId]);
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
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`ALIF STORE on :${PORT}`)));
