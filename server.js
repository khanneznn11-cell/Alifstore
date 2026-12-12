const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// ==========================================
// ADMIN DETAILS
const ADMIN_EMAIL = 'ahmadkhan7676@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Areeb@76767676'; 
// ==========================================

// ==========================================
// PAYMENT CONFIG (Tumhara Purana System)
const TRC20_ADDRESS = 'TEGK3Q1Wk9gaaynCaBVVnuj9vTwXpkWLPQ';
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS = 6;
const MAX_TX_AGE_HOURS = 24; 
const TRONSCAN_API_KEY = process.env.TRONSCAN_API_KEY || '';
// ==========================================

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ================= DATABASE =================
const db = new sqlite3.Database('/tmp/alif.db');

const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));
const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    isAdmin INTEGER NOT NULL DEFAULT 0
  )`);

  // Orders table mein txid column wapas add kiya
  await run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    productName TEXT NOT NULL,
    price REAL NOT NULL,
    txid TEXT,
    status TEXT NOT NULL DEFAULT 'Pending',
    keyText TEXT,
    date TEXT
  )`);

  // Ensure one TXID can only be used once
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_txid ON orders (lower(txid))');

  // Default Admin Setup
  const adminEmail = ADMIN_EMAIL.toLowerCase();
  const admin = await get('SELECT id FROM users WHERE lower(email) = ?', [adminEmail]);
  if (!admin) {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run('INSERT INTO users (email, password, isAdmin) VALUES (?, ?, 1)', [adminEmail, hash]);
    console.log('Admin account created');
  } else {
    await run('UPDATE users SET isAdmin = 1 WHERE id = ?', [admin.id]);
  }
}

// ================= HELPERS =================
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
}

function isAdmin(req, res, next) {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' });
  next();
}

// ================= AUTH ROUTES =================
app.post('/api/register', wrap(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const password = String(req.body.password || '');
  if (!email || password.length < 6) return res.status(400).json({ error: 'Invalid email or password too short' });

  const existing = await get('SELECT id FROM users WHERE lower(email) = ?', [email]);
  if (existing) return res.status(400).json({ error: 'Email already exists' });

  const hash = await bcrypt.hash(password, 10);
  await run('INSERT INTO users (email, password) VALUES (?, ?)', [email, hash]);
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const password = String(req.body.password || '');

  const user = await get('SELECT * FROM users WHERE lower(email) = ?', [email]);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = jwt.sign({ email: user.email, isAdmin: user.isAdmin === 1 }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, email: user.email, isAdmin: user.isAdmin === 1 });
}));

// ================= PAYMENT SYSTEM (TXID VERIFICATION) =================
app.post('/api/verify-txid', authenticateToken, wrap(async (req, res) => {
  const txid = String(req.body.txid || '').trim().toLowerCase();
  const { productName, price } = req.body;

  if (!/^[0-9a-f]{64}$/.test(txid)) {
    return res.status(400).json({ error: 'Invalid TXID. It should be 64 characters (0-9, a-f).' });
  }

  const used = await get('SELECT id FROM orders WHERE lower(txid) = ?', [txid]);
  if (used) return res.status(400).json({ error: 'This TXID has already been used!' });

  let data;
  try {
    const headers = TRONSCAN_API_KEY ? { 'TRON-PRO-API-KEY': TRONSCAN_API_KEY } : {};
    const response = await fetch(
      `https://apilist.tronscanapi.com/api/transaction-info?hash=${txid}`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!response.ok) throw new Error(`TronScan HTTP ${response.status}`);
    data = await response.json();
  } catch (err) {
    console.error('TronScan error:', err.message);
    return res.status(502).json({ error: 'Blockchain check failed. Please try again in a minute.' });
  }

  if (!data || !data.hash) return res.status(400).json({ error: 'Transaction not found' });

  if (data.contractRet !== 'SUCCESS' || data.revert === true) {
    return res.status(400).json({ error: 'Invalid or failed transaction' });
  }
  if (data.confirmed !== true) {
    return res.status(400).json({ error: 'Transaction not confirmed yet. Try again in a minute.' });
  }

  const ageMs = Date.now() - Number(data.timestamp);
  if (!data.timestamp || ageMs > MAX_TX_AGE_HOURS * 60 * 60 * 1000) {
    return res.status(400).json({ error: `Transaction is older than ${MAX_TX_AGE_HOURS} hours` });
  }

  const payments = (data.trc20TransferInfo || []).filter(
    (t) =>
      t.contract_address === USDT_CONTRACT &&
      t.to_address === TRC20_ADDRESS &&
      (t.type === undefined || t.type === 'Transfer') &&
      (t.status === undefined || t.status === 0) &&
      /^\d+$/.test(String(t.amount_str))
  );
  
  if (payments.length === 0) {
    return res.status(400).json({ error: 'No USDT (TRC20) payment to our address found in this transaction' });
  }

  // Check amount (Compare in smallest unit)
  const received = payments.reduce((sum, t) => sum + BigInt(t.amount_str), 0n);
  const required = BigInt(Math.round(price * 10 ** USDT_DECIMALS)); // User's frontend price
  
  if (received < required) {
    const sent = Number(received) / 10 ** USDT_DECIMALS;
    return res.status(400).json({ error: `Insufficient amount. Sent: $${sent}, required: $${price}` });
  }

  const dateNow = new Date().toLocaleDateString('en-GB');
  try {
    await run(
      `INSERT INTO orders (email, productName, price, txid, status, date) VALUES (?, ?, ?, ?, 'Paid', ?)`,
      [req.user.email, productName, price, txid, dateNow]
    );
    res.json({ message: 'Payment Auto-Verified!' });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT') {
      return res.status(400).json({ error: 'This TXID has already been used!' });
    }
    throw err;
  }
}));

// ================= USER ORDERS =================
app.get('/api/my-orders', authenticateToken, wrap(async (req, res) => {
  const rows = await all('SELECT * FROM orders WHERE email = ? ORDER BY id DESC', [req.user.email]);
  res.json(rows);
}));

// ================= ADMIN ROUTES =================
app.get('/api/admin/orders', authenticateToken, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM orders WHERE status = 'Paid' ORDER BY id DESC`);
  res.json(rows);
}));

app.post('/api/admin/deliver', authenticateToken, isAdmin, wrap(async (req, res) => {
  const { orderId, keyText } = req.body;
  if (!orderId || !keyText) return res.status(400).json({ error: 'orderId and keyText required' });

  const result = await run(`UPDATE orders SET status = 'Delivered', keyText = ? WHERE id = ? AND status = 'Paid'`, [keyText, orderId]);
  if (result.changes === 0) return res.status(404).json({ error: 'Order not found or already delivered' });
  res.json({ message: 'Key Delivered!' });
}));

// ================= ERRORS & STARTUP =================
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

initDb()
  .then(() => app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  }))
  .catch(err => {
    console.error("Database init failed:", err);
    process.exit(1);
  });
