'use strict';
require('dotenv').config();
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

for (const k of ['ADMIN_EMAIL','ADMIN_PASSWORD','JWT_SECRET','TRC20_ADDRESS']) {
  if (!process.env[k]) { console.error('[boot] missing required env: ' + k); process.exit(1); }
}
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL).toLowerCase().trim();
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD);
const TRC20_ADDRESS = String(process.env.TRC20_ADDRESS).trim();
const USDT_CONTRACT = process.env.USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const USDT_DECIMALS = 6;
const JWT_SECRET = String(process.env.JWT_SECRET);
const DATA_DIR = process.env.DATA_DIR || '/tmp';
const UPLOAD_DIR = path.join(DATA_DIR, 'alif_uploads');
const DB_PATH = path.join(DATA_DIR, 'alif_live.db');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch (e) {}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  if (NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || NODE_ENV !== 'production' || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('CORS blocked: ' + origin));
  },
  credentials: true
}));

const jsonSmall = express.json({ limit: '2mb' });
const jsonBig = express.json({ limit: '120mb' });
app.use((req, res, next) => req.path === '/api/upload' ? jsonBig(req, res, next) : jsonSmall(req, res, next));

const db = new sqlite3.Database(DB_PATH);
db.configure('busyTimeout', 5000);
const run = (s, p = []) => new Promise((ok, no) => db.run(s, p, function (e) { e ? no(e) : ok(this); }));
const get = (s, p = []) => new Promise((ok, no) => db.get(s, p, (e, r) => e ? no(e) : ok(r)));
const all = (s, p = []) => new Promise((ok, no) => db.all(s, p, (e, r) => e ? no(e) : ok(r)));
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

const rl = new Map();
setInterval(() => { const cut = Date.now() - 120000; for (const [k, v] of rl) if (v.t < cut) rl.delete(k); }, 60000).unref();
app.use((req, res, next) => {
  const k = req.ip || '0'; const now = Date.now();
  const d = rl.get(k) || { c: 0, t: now };
  if (now - d.t > 60000) { d.c = 0; d.t = now; }
  d.c++; rl.set(k, d);
  if (d.c > 600) {
    run(`INSERT INTO activity_logs (action,meta,ip) VALUES (?,?,?)`, ['rate_limit', JSON.stringify({ path: req.path }), String(req.ip || '')]).catch(() => {});
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
});

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const cssDir = fs.existsSync(path.join(PUB, 'css')) ? path.join(PUB, 'css') : PUB;
const jsDir = fs.existsSync(path.join(PUB, 'js')) ? path.join(PUB, 'js') : PUB;

const noCache = (res) => res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
app.use('/css', express.static(cssDir, { maxAge: 0, setHeaders: noCache }));
app.use('/js', express.static(jsDir, { maxAge: 0, setHeaders: noCache }));
app.use('/assets', express.static(path.join(PUB, 'assets'), { maxAge: '30d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.static(PUB, { maxAge: 0, setHeaders: noCache }));

module.exports = {
  express, sqlite3, bcrypt, jwt, crypto, path, fs, cors,
  app, db, run, get, all, wrap, sha256, tx,
  PORT, NODE_ENV, ADMIN_EMAIL, ADMIN_PASSWORD, TRC20_ADDRESS, USDT_CONTRACT, USDT_DECIMALS, JWT_SECRET,
  DATA_DIR, UPLOAD_DIR, DB_PATH, ROOT, PUB
};
