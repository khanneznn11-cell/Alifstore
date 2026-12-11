const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ==========================================
// YAHAN APNA ADMIN EMAIL AUR PASSWORD SET KARO
const ADMIN_EMAIL = 'ahmadkhan7676@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Areeb@76767676';
const TRC20_ADDRESS = 'TEGK3Q1Wk9gaaynCaBVVnuj9vTwXpkWLPQ';
// ==========================================

// Official Tether USDT (TRC20) contract. Only transfers of THIS token count as payment,
// otherwise anyone could create a fake "USDT" token and send it to your wallet.
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS = 6;
const MAX_TX_AGE_HOURS = 24; // reject old transactions found on your wallet's history

// Set JWT_SECRET in your hosting environment. Without it a random secret is used,
// so everyone gets logged out when the server restarts.
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');
if (!process.env.JWT_SECRET) {
  console.warn('WARNING: JWT_SECRET not set, using a temporary secret (logins reset on restart)');
}
const TRONSCAN_API_KEY = process.env.TRONSCAN_API_KEY || '';

// Prices are always taken from this list, never from the browser
const PRODUCTS = [
  { id: 1, name: 'Elden Ring', price: 59.99 },
  { id: 2, name: 'Cyberpunk 2077', price: 39.99 },
  { id: 3, name: 'Red Dead Redemption 2', price: 29.99 },
  { id: 4, name: 'EA Sports FC 25', price: 49.99 },
  { id: 5, name: 'Minecraft Java Edition', price: 26.95 },
];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ================= DATABASE =================
const db = new sqlite3.Database(path.join(__dirname, 'alif.db'));

const run = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));
const get = (sql, params = []) =>
  new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const all = (sql, params = []) =>
  new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    isAdmin INTEGER NOT NULL DEFAULT 0
  )`);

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

  // Older alif.db files may be missing these columns
  const cols = (await all('PRAGMA table_info(orders)')).map((c) => c.name);
  if (!cols.includes('txid')) await run('ALTER TABLE orders ADD COLUMN txid TEXT');
  if (!cols.includes('date')) await run('ALTER TABLE orders ADD COLUMN date TEXT');

  // One order per transaction, case-insensitive (blocks reusing a TXID in UPPERCASE)
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_txid ON orders (lower(txid))');

  // Default admin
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
// Sends async errors to the error handler instead of crashing the server
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function findProduct({ productId, productName }) {
  return PRODUCTS.find(
    (p) => (productId !== undefined && p.id === Number(productId)) ||
           (productName && p.name === String(productName).trim())
  );
}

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

// ================= AUTH =================
app.post('/api/register', wrap(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');

  if (!isValidEmail(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const existing = await get('SELECT id FROM users WHERE lower(email) = ?', [email]);
  if (existing) return res.status(400).json({ error: 'Email already exists' });

  const hash = await bcrypt.hash(password, 10);
  try {
    await run('INSERT INTO users (email, password) VALUES (?, ?)', [email, hash]);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT') return res.status(400).json({ error: 'Email already exists' });
    throw err;
  }
  res.json({ message: 'Registered successfully' });
}));

app.post('/api/login', wrap(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const user = await get('SELECT * FROM users WHERE lower(email) = ?', [email]);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const admin = user.isAdmin === 1;
  const token = jwt.sign({ email: user.email, isAdmin: admin }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, email: user.email, isAdmin: admin });
}));

// ================= PRODUCTS =================
app.get('/api/products', (req, res) => res.json(PRODUCTS));

// ================= TXID VERIFICATION =================
app.post('/api/verify-txid', authenticateToken, wrap(async (req, res) => {
  const txid = String(req.body.txid || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(txid)) {
    return res.status(400).json({ error: 'Invalid TXID. It should be 64 characters (0-9, a-f).' });
  }

  const product = findProduct(req.body);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const used = await get('SELECT id FROM orders WHERE lower(txid) = ?', [txid]);
  if (used) return res.status(400).json({ error: 'This TXID has already been used!' });

  // TronScan API call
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

  // Unknown hashes come back as an empty object
  if (!data || !data.hash) return res.status(400).json({ error: 'Transaction not found' });

  // A failed transaction can still list the transfer it tried to make, so check all of these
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

  // Only real USDT sent to our wallet counts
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

  // Compare in the token's smallest unit to avoid decimal rounding problems
  const received = payments.reduce((sum, t) => sum + BigInt(t.amount_str), 0n);
  const required = BigInt(Math.round(product.price * 10 ** USDT_DECIMALS));
  if (received < required) {
    const sent = Number(received) / 10 ** USDT_DECIMALS;
    return res.status(400).json({ error: `Insufficient amount. Sent: $${sent}, required: $${product.price}` });
  }

  // Save to DB (Paid)
  const dateNow = new Date().toLocaleDateString('en-GB');
  try {
    const result = await run(
      `INSERT INTO orders (email, productName, price, txid, status, date) VALUES (?, ?, ?, ?, 'Paid', ?)`,
      [req.user.email, product.name, product.price, txid, dateNow]
    );
    res.json({ message: 'Payment Auto-Verified!', orderId: result.lastID });
  } catch (err) {
    // Two requests with the same TXID at the same moment: the unique index stops the second one
    if (err.code === 'SQLITE_CONSTRAINT') {
      return res.status(400).json({ error: 'This TXID has already been used!' });
    }
    throw err;
  }
}));

app.get('/api/my-orders', authenticateToken, wrap(async (req, res) => {
  const rows = await all('SELECT * FROM orders WHERE email = ? ORDER BY id DESC', [req.user.email]);
  res.json(rows);
}));

// ================= ADMIN =================
app.get('/api/admin/orders', authenticateToken, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM orders WHERE status = 'Paid' ORDER BY id DESC`);
  res.json(rows);
}));

app.post('/api/admin/deliver', authenticateToken, isAdmin, wrap(async (req, res) => {
  const { orderId } = req.body;
  const keyText = String(req.body.keyText || '').trim();
  if (!orderId || !keyText) return res.status(400).json({ error: 'orderId and keyText are required' });

  const result = await run(
    `UPDATE orders SET status = 'Delivered', keyText = ? WHERE id = ? AND status = 'Paid'`,
    [keyText, orderId]
  );
  if (result.changes === 0) return res.status(404).json({ error: 'Paid order not found' });
  res.json({ message: 'Key Delivered!' });
}));

// ================= ERRORS & STARTUP =================
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

initDb()
  .then(() => app.listen(PORT, () => console.log(`Server running on port ${PORT}`)))
  .catch((err) => {
    console.error('Database setup failed:', err);
    process.exit(1);
  });
