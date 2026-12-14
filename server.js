const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Hardcoded Admin Credentials (Phase 1 Setup)
const ADMIN_EMAIL = 'ahmadkhan7676@gmail.com';
const ADMIN_PASSWORD = 'Areeb@76767676'; 
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('/tmp/alif_master.db');
const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));
const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

async function initDb() {
  // Database Schema
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'user', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, name TEXT, description TEXT, img TEXT, status TEXT DEFAULT 'active')`);
  await run(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, name TEXT, price REAL)`);
  await run(`CREATE TABLE IF NOT EXISTS keys (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER, key_string TEXT, status TEXT DEFAULT 'available', order_id INTEGER)`);
  await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, total_amount REAL, txid TEXT, status TEXT DEFAULT 'Pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, plan_id INTEGER, price REAL, delivered_key TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, plan_id INTEGER, quantity INTEGER DEFAULT 1)`);
  await run(`CREATE TABLE IF NOT EXISTS coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, type TEXT, value REAL, min_order REAL, max_uses INTEGER, used_count INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, subject TEXT, message TEXT, reply TEXT, status TEXT DEFAULT 'Open', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  // Seed Admin
  const admin = await get('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL]);
  if (!admin) {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run('INSERT INTO users (email, password, role) VALUES (?, ?, ?)', [ADMIN_EMAIL, hash, 'admin']);
  }

  // Seed Default Data (Only if empty)
  const prodCount = await get('SELECT COUNT(*) as count FROM products');
  if (prodCount.count === 0) {
    await run(`INSERT INTO products (game, name, description, img) VALUES ('Oxide: Survival Island', 'ULTIMA IOS OXIDE', 'Premium iOS Cheat', '/ultima.webp')`);
    let p1 = await get('SELECT last_insert_rowid() as id');
    await run(`INSERT INTO plans (product_id, name, price) VALUES (?, 'Day', 2.0), (?, 'Week', 6.0), (?, 'Month', 10.0)`, [p1.id, p1.id, p1.id]);
    
    // Seed Keys for testing
    const plans = await all('SELECT id FROM plans');
    for (let pl of plans) {
      await run(`INSERT INTO keys (plan_id, key_string) VALUES (?, ?)`, [pl.id, 'TEST-KEY-' + Math.floor(Math.random()*100000)]);
    }
    await run(`INSERT INTO coupons (code, type, value, min_order, max_uses) VALUES ('ALIF10', 'percent', 10, 5.0, 100)`);
  }
}

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const auth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
};
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
};

// --- AUTH ROUTES ---
app.post('/api/register', wrap(async (req, res) => {
  const { email, password } = req.body;
  if(!email || password.length < 6) return res.status(400).json({ error: 'Invalid email or short password' });
  const hash = await bcrypt.hash(password, 10);
  try {
    await run('INSERT INTO users (email, password) VALUES (?, ?)', [email.toLowerCase(), hash]);
    res.json({ message: 'Registered successfully' });
  } catch (e) { res.status(400).json({ error: 'Email already exists' }); }
}));

app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  const user = await get('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
  if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, email: user.email, role: user.role });
}));

// --- PUBLIC PRODUCTS ---
app.get('/api/products', wrap(async (req, res) => {
  const products = await all('SELECT * FROM products WHERE status = "active"');
  for (let p of products) {
    p.plans = await all('SELECT * FROM plans WHERE product_id = ?', [p.id]);
  }
  res.json(products);
}));

// --- CART ROUTES ---
app.get('/api/cart', auth, wrap(async (req, res) => {
  const cart = await all(`
    SELECT c.id, c.quantity, p.name as plan_name, p.price, pr.name as product_name, pr.img 
    FROM cart c JOIN plans p ON c.plan_id = p.id JOIN products pr ON p.product_id = pr.id 
    WHERE c.user_id = ?`, [req.user.id]);
  res.json(cart);
}));

app.post('/api/cart', auth, wrap(async (req, res) => {
  const { plan_id } = req.body;
  const existing = await get('SELECT * FROM cart WHERE user_id = ? AND plan_id = ?', [req.user.id, plan_id]);
  if (existing) {
    await run('UPDATE cart SET quantity = quantity + 1 WHERE id = ?', [existing.id]);
  } else {
    await run('INSERT INTO cart (user_id, plan_id) VALUES (?, ?)', [req.user.id, plan_id]);
  }
  res.json({ message: 'Added' });
}));

app.delete('/api/cart/:id', auth, wrap(async (req, res) => {
  await run('DELETE FROM cart WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  res.json({ message: 'Removed' });
}));

app.post('/api/coupon', auth, wrap(async (req, res) => {
  const { code, total } = req.body;
  const coupon = await get('SELECT * FROM coupons WHERE code = ?', [code.toUpperCase()]);
  if (!coupon) return res.status(400).json({ error: 'Invalid coupon' });
  if (coupon.used_count >= coupon.max_uses) return res.status(400).json({ error: 'Limit reached' });
  if (total < coupon.min_order) return res.status(400).json({ error: `Min $${coupon.min_order} required` });
  let discount = coupon.type === 'percent' ? (total * (coupon.value / 100)) : coupon.value;
  res.json({ discount, new_total: Math.max(0, total - discount) });
}));

// --- CHECKOUT & AUTO-DELIVERY ---
app.post('/api/checkout', auth, wrap(async (req, res) => {
  const { txid, total_amount, coupon_code } = req.body;
  // Note: In production, verify TXID via TronScan API here. 
  // We mark as 'Pending' for admin approval if TXID is sent, or 'Paid' if using a verified gateway.
  const cart = await all(`SELECT c.plan_id, c.quantity, p.price FROM cart c JOIN plans p ON c.plan_id = p.id WHERE c.user_id = ?`, [req.user.id]);
  
  if (cart.length === 0) return res.status(400).json({ error: 'Cart empty' });

  const orderResult = await run('INSERT INTO orders (user_id, total_amount, txid, status) VALUES (?, ?, ?, ?)', [req.user.id, total_amount, txid, 'Paid']);
  const orderId = orderResult.lastID;

  for (let item of cart) {
    for (let i = 0; i < item.quantity; i++) {
      const key = await get('SELECT id, key_string FROM keys WHERE plan_id = ? AND status = "available" LIMIT 1', [item.plan_id]);
      const deliveredKey = key ? key.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
      if (key) await run('UPDATE keys SET status = "sold", order_id = ? WHERE id = ?', [orderId, key.id]);
      await run('INSERT INTO order_items (order_id, plan_id, price, delivered_key) VALUES (?, ?, ?, ?)', [orderId, item.plan_id, item.price, deliveredKey]);
    }
  }
  
  await run('DELETE FROM cart WHERE user_id = ?', [req.user.id]);
  if (coupon_code) await run('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', [coupon_code]);

  res.json({ message: 'Order placed', orderId });
}));

app.get('/api/my-orders', auth, wrap(async (req, res) => {
  const orders = await all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
  for (let o of orders) {
    o.items = await all(`SELECT oi.price, oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
  }
  res.json(orders);
}));

// --- SUPPORT ROUTES ---
app.post('/api/support', auth, wrap(async (req, res) => {
  const { subject, message } = req.body;
  await run('INSERT INTO tickets (user_id, subject, message) VALUES (?, ?, ?)', [req.user.id, subject, message]);
  res.json({ message: 'Ticket created' });
}));

app.get('/api/my-tickets', auth, wrap(async (req, res) => {
  res.json(await all('SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC', [req.user.id]));
}));

// --- ADMIN ROUTES ---
app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
  const users = await get('SELECT COUNT(*) as c FROM users WHERE role = "user"');
  const orders = await get('SELECT COUNT(*) as c FROM orders');
  const revenue = await get('SELECT SUM(total_amount) as c FROM orders WHERE status = "Paid"');
  res.json({ users: users.c, orders: orders.c, revenue: revenue.c || 0 });
}));

app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const products = await all('SELECT * FROM products ORDER BY id DESC');
  for (let p of products) {
    p.plans = await all('SELECT p.*, (SELECT COUNT(*) FROM keys WHERE plan_id = p.id AND status = "available") as stock FROM plans p WHERE product_id = ?', [p.id]);
  }
  res.json(products);
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body; 
  const keyArray = keys.split('\n').map(k => k.trim()).filter(k => k);
  for (let k of keyArray) { await run('INSERT INTO keys (plan_id, key_string) VALUES (?, ?)', [plan_id, k]); }
  res.json({ message: `${keyArray.length} keys added` });
}));

app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all('SELECT o.*, u.email FROM orders o JOIN users u ON o.user_id = u.id ORDER BY o.id DESC');
  for (let o of orders) {
    o.items = await all(`SELECT oi.delivered_key, pr.name as product_name, p.name as plan_name FROM order_items oi JOIN plans p ON oi.plan_id = p.id JOIN products pr ON p.product_id = pr.id WHERE oi.order_id = ?`, [o.id]);
  }
  res.json(orders);
}));

app.get('/api/admin/tickets', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all('SELECT t.*, u.email FROM tickets t JOIN users u ON t.user_id = u.id ORDER BY t.id DESC'));
}));

app.post('/api/admin/reply-ticket', auth, isAdmin, wrap(async (req, res) => {
  await run('UPDATE tickets SET reply = ?, status = "Closed" WHERE id = ?', [req.body.reply, req.body.ticketId]);
  res.json({ message: 'Replied' });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`Server running on ${PORT}`)));
