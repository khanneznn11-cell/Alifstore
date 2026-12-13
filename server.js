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
const MAX_TX_AGE_HOURS = 24; 
const TRONSCAN_API_KEY = process.env.TRONSCAN_API_KEY || '';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('/tmp/alif_v2.db'); // Naya DB name
const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));
const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, isAdmin INTEGER NOT NULL DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, productName TEXT NOT NULL, price REAL NOT NULL, txid TEXT, status TEXT NOT NULL DEFAULT 'Pending', keyText TEXT, date TEXT)`);
  
  // Naya Schema: plans JSON string mein save honge
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, game TEXT NOT NULL, base_price REAL NOT NULL, img TEXT, plans TEXT)`);
  
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_txid ON orders (lower(txid))');

  const adminEmail = ADMIN_EMAIL.toLowerCase();
  const admin = await get('SELECT id FROM users WHERE lower(email) = ?', [adminEmail]);
  if (!admin) {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run('INSERT INTO users (email, password, isAdmin) VALUES (?, ?, 1)', [adminEmail, hash]);
  }

  // Seed Products (Tumhari poori list)
  const prodCount = await get('SELECT COUNT(*) as count FROM products');
  if (prodCount.count === 0) {
    const seedData = [
      // Last Day Rules
      { name: "Ryzo Core", game: "Last Day Rules", base: 3.0, img: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400", plans: [{n:"1 Day",usd:3.00,inr:255},{n:"10 Days",usd:10.00,inr:850},{n:"30 Days",usd:25.00,inr:2125}] },
      // Oxide: Survival Island
      { name: "TRACEX (OXIDE)", game: "Oxide: Survival Island", base: 5.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "SAPPHIRE (OXIDE)", game: "Oxide: Survival Island", base: 5.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "JARVIS OXIDE IOS", game: "Oxide: Survival Island", base: 2.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"Month",usd:10.00,inr:850}] },
      { name: "ULTIMA IOS OXIDE", game: "Oxide: Survival Island", base: 2.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"Month",usd:10.00,inr:850}] },
      { name: "JARVIS OXIDE ANDROID", game: "Oxide: Survival Island", base: 2.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"2 Weeks",usd:10.00,inr:850}] },
      { name: "VIETO OXIDE ANDROID", game: "Oxide: Survival Island", base: 3.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:3.00,inr:255},{n:"Week",usd:9.00,inr:765}] },
      { name: "AQ OXIDE IOS (LIOS ESP)", game: "Oxide: Survival Island", base: 1.5, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:1.50,inr:128},{n:"Week",usd:4.50,inr:383},{n:"Month",usd:8.00,inr:680}] },
      { name: "LEBROCHEAT (OXIDE)", game: "Oxide: Survival Island", base: 1.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:1.00,inr:85},{n:"Week",usd:3.00,inr:255},{n:"Month",usd:5.00,inr:425}] },
      { name: "CRY4ME OXIDE ANDROID", game: "Oxide: Survival Island", base: 2.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"Month",usd:10.00,inr:850}] },
      { name: "OXIDE MAGIC", game: "Oxide: Survival Island", base: 3.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:3.00,inr:255},{n:"Week",usd:9.00,inr:765},{n:"2 Weeks",usd:15.00,inr:1275}] },
      // COD Mobile
      { name: "CLOUD COD MOBILE", game: "Call of Duty: Mobile", base: 5.0, img: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "GBD CALL OF DUTY ANDROID", game: "Call of Duty: Mobile", base: 7.0, img: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400", plans: [{n:"Day",usd:7.00,inr:595},{n:"Week",usd:16.00,inr:1360},{n:"Month",usd:30.00,inr:2550}] },
      { name: "TRACEX (IOS COD)", game: "Call of Duty: Mobile", base: 5.0, img: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      // MLBB
      { name: "THE BEST MLBB", game: "Mobile Legends", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "THE BEST MLBB ROOT", game: "Mobile Legends", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      // 8 Ball Pool
      { name: "AIM-X 8BALL POOL", game: "8 Ball Pool", base: 5.0, img: "https://images.unsplash.com/photo-1605901309584-818e25960b8f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "WIZARD IOS 8BALL POOL", game: "8 Ball Pool", base: 5.0, img: "https://images.unsplash.com/photo-1605901309584-818e25960b8f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      // Arena Breakout
      { name: "TRACEX (ARENA BREAKOUT)", game: "Arena Breakout", base: 5.0, img: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:25.00,inr:2125}] },
      // CS2
      { name: "SAPPHIRE (COUNTERFLAME CS2)", game: "Counter-Strike 2", base: 5.0, img: "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      // Free Fire
      { name: "Drip Client Free Fire ModApk", game: "Free Fire", base: 5.0, img: "https://images.unsplash.com/photo-1605901309584-818e25960b8f?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "Drip Client Free Fire Wire", game: "Free Fire", base: 1.0, img: "https://images.unsplash.com/photo-1605901309584-818e25960b8f?w=400", plans: [{n:"Day",usd:1.00,inr:85},{n:"Week",usd:3.00,inr:255}] },
      // Wild Rift
      { name: "TRYN LOL WILDRIFT", game: "League of Legends: Wild Rift", base: 3.0, img: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400", plans: [{n:"Day",usd:3.00,inr:255},{n:"Week",usd:9.00,inr:765},{n:"Month",usd:15.00,inr:1275}] },
      { name: "TRYN LOL WILDRIFT IOS", game: "League of Legends: Wild Rift", base: 3.0, img: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=400", plans: [{n:"Day",usd:3.00,inr:255},{n:"Week",usd:9.00,inr:765},{n:"Month",usd:15.00,inr:1275}] },
      // Other / Unspecified
      { name: "KERNEL CHEAT PRO", game: "Other / Unspecified", base: 10.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:10.00,inr:850},{n:"Week",usd:20.00,inr:1700},{n:"Month",usd:40.00,inr:3400}] },
      { name: "KERNEL CHEAT", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "H-KERNEL", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "ZOLOCHEATS", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "SHIELD ZERO TRACE", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "CONTRAHAX IOS", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "CONTRAHAX ANDROID", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "KINGMOD ANDROID", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "OASIS IOS", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "VNHAX IOS", game: "Other / Unspecified", base: 5.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:5.00,inr:425},{n:"Week",usd:15.00,inr:1275},{n:"Month",usd:30.00,inr:2550}] },
      { name: "ETACHEAT", game: "Other / Unspecified", base: 2.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"Month",usd:10.00,inr:850}] },
      { name: "DOLPHIN IOS", game: "Other / Unspecified", base: 1.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:1.00,inr:85},{n:"Week",usd:3.00,inr:255},{n:"Month",usd:5.00,inr:425}] },
      { name: "KING IOS", game: "Other / Unspecified", base: 2.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:2.00,inr:170},{n:"Week",usd:6.00,inr:510},{n:"Month",usd:10.00,inr:850}] },
      { name: "STAR IOS", game: "Other / Unspecified", base: 1.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:1.00,inr:85},{n:"Week",usd:3.00,inr:255},{n:"Month",usd:5.00,inr:425}] },
      { name: "OBSIDIAN BYPASS", game: "Other / Unspecified", base: 1.5, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:1.50,inr:128},{n:"Week",usd:4.50,inr:383},{n:"Month",usd:8.00,inr:680}] },
      { name: "ROYALCHEATS", game: "Other / Unspecified", base: 1.0, img: "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400", plans: [{n:"Day",usd:1.00,inr:85},{n:"Week",usd:3.00,inr:255},{n:"Month",usd:5.00,inr:425}] },
      // Certificates & Accounts
      { name: "GBOX/ESIGN CERTIFICATE", game: "Certificates & Accounts", base: 3.0, img: "https://images.unsplash.com/photo-1605901309584-818e25960b8f?w=400", plans: [{n:"One-time",usd:3.00,inr:255}] },
      { name: "PUBG RANDOM ACCOUNT +30", game: "Certificates & Accounts", base: 1.0, img: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400", plans: [{n:"One-time",usd:1.00,inr:85}] },
      { name: "PUBG RANDOM ACCOUNT +40", game: "Certificates & Accounts", base: 2.0, img: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400", plans: [{n:"One-time",usd:2.00,inr:170}] }
    ];

    for (const p of seedData) {
      await run(`INSERT INTO products (name, game, base_price, img, plans) VALUES (?, ?, ?, ?, ?)`, 
        [p.name, p.game, p.base, p.img, JSON.stringify(p.plans)]);
    }
  }
}

// ... (Baaki routes same rahenge, koi change nahi hai pichle server.js se)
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

app.get('/api/products', wrap(async (req, res) => {
  const rows = await all('SELECT * FROM products ORDER BY game ASC, base_price ASC');
  res.json(rows);
}));

app.post('/api/verify-txid', authenticateToken, wrap(async (req, res) => {
  const txid = String(req.body.txid || '').trim().toLowerCase();
  const { productName, price } = req.body;

  if (!/^[0-9a-f]{64}$/.test(txid)) return res.status(400).json({ error: 'Invalid TXID. (64 chars required)' });
  const used = await get('SELECT id FROM orders WHERE lower(txid) = ?', [txid]);
  if (used) return res.status(400).json({ error: 'This TXID has already been used!' });

  let data;
  try {
    const headers = TRONSCAN_API_KEY ? { 'TRON-PRO-API-KEY': TRONSCAN_API_KEY } : {};
    const response = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${txid}`, { headers, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`TronScan HTTP ${response.status}`);
    data = await response.json();
  } catch (err) { return res.status(502).json({ error: 'Blockchain check failed. Try again.' }); }

  if (!data || !data.hash) return res.status(400).json({ error: 'Transaction not found' });
  if (data.contractRet !== 'SUCCESS' || data.revert === true) return res.status(400).json({ error: 'Invalid transaction' });
  if (data.confirmed !== true) return res.status(400).json({ error: 'Transaction not confirmed yet' });

  const ageMs = Date.now() - Number(data.timestamp);
  if (!data.timestamp || ageMs > MAX_TX_AGE_HOURS * 60 * 60 * 1000) return res.status(400).json({ error: `Transaction is older than ${MAX_TX_AGE_HOURS} hours` });

  const payments = (data.trc20TransferInfo || []).filter(t => t.contract_address === USDT_CONTRACT && t.to_address === TRC20_ADDRESS && /^\d+$/.test(String(t.amount_str)));
  if (payments.length === 0) return res.status(400).json({ error: 'No USDT (TRC20) payment found to our address' });

  const received = payments.reduce((sum, t) => sum + BigInt(t.amount_str), 0n);
  const required = BigInt(Math.round(price * 10 ** USDT_DECIMALS));
  
  if (received < required) {
    const sent = Number(received) / 10 ** USDT_DECIMALS;
    return res.status(400).json({ error: `Insufficient amount. Sent: $${sent}, required: $${price}` });
  }

  const dateNow = new Date().toLocaleDateString('en-GB');
  try {
    await run(`INSERT INTO orders (email, productName, price, txid, status, date) VALUES (?, ?, ?, ?, 'Paid', ?)`, [req.user.email, productName, price, txid, dateNow]);
    res.json({ message: 'Payment Auto-Verified!' });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT') return res.status(400).json({ error: 'This TXID has already been used!' });
    throw err;
  }
}));

app.get('/api/my-orders', authenticateToken, wrap(async (req, res) => {
  const rows = await all('SELECT * FROM orders WHERE email = ? ORDER BY id DESC', [req.user.email]);
  res.json(rows);
}));

app.get('/api/admin/orders', authenticateToken, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM orders WHERE status = 'Paid' ORDER BY id DESC`);
  res.json(rows);
}));

app.post('/api/admin/deliver', authenticateToken, isAdmin, wrap(async (req, res) => {
  const { orderId, keyText } = req.body;
  const result = await run(`UPDATE orders SET status = 'Delivered', keyText = ? WHERE id = ? AND status = 'Paid'`, [keyText, orderId]);
  if (result.changes === 0) return res.status(404).json({ error: 'Order not found or already delivered' });
  res.json({ message: 'Key Delivered!' });
}));

app.get('/api/admin/stats', authenticateToken, isAdmin, wrap(async (req, res) => {
  const users = await get('SELECT COUNT(*) as count FROM users');
  const sales = await get('SELECT SUM(price) as total FROM orders WHERE status != "Pending"');
  res.json({ users: users.count, sales: sales.total || 0, visits: 1245, online: Math.floor(Math.random()*10)+2 });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`)));
