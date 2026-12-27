'use strict';
const ctx = require('./core');
const { app, db, get, wrap, PORT, NODE_ENV, DB_PATH } = ctx;

const authMod = require('./auth')(ctx);
Object.assign(ctx, authMod);

function load(p) {
  try { require(p)(app, ctx); }
  catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND') return;
    console.error('[load]', p, e.message);
  }
}

load('./routes_auth');
load('./routes_shop');
load('./routes_order');
load('./routes_admin1');
load('./routes_admin2');
load('./routes_admin3');
load('./admin_api');
load('./admin_api2');
load('./admin_api3');

app.get('/healthz', wrap(async (req, res) => {
  try { await get(`SELECT 1 as ok`); res.json({ ok: true, db: 'up', ts: new Date().toISOString() }); }
  catch (e) { res.status(503).json({ ok: false, db: 'down', error: e.message }); }
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((req, res) => {
  if (/\.(css|js|png|jpg|jpeg|webp|mp4|ico|svg|woff2?)$/i.test(req.path)) return res.status(404).end();
  if (/\.html$/i.test(req.path)) return res.status(404).send('Page not found');
  res.status(404).send('Not found');
});

app.use((err, req, res, next) => {
  console.error('[error]', req.method, req.path, '—', err.message);
  if (res.headersSent) return next(err);
  if (err.message && err.message.startsWith('CORS blocked')) return res.status(403).json({ error: 'Origin not allowed' });
  res.status(500).json({ error: 'Server error' });
});

process.on('SIGTERM', () => { try { db.close(); } catch (e) {} process.exit(0); });
process.on('SIGINT',  () => { try { db.close(); } catch (e) {} process.exit(0); });

require('./schema')(ctx)
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log('ALIF STORE — server running on :' + PORT + ' [' + NODE_ENV + '] DB=' + DB_PATH);
    });
  })
  .catch(err => { console.error('[boot] DB init failed:', err); process.exit(1); });
