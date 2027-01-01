'use strict';
module.exports = function registerShopRoutes(app, ctx) {
  const { run, get, all, wrap } = ctx;

  app.get('/api/migrate/games-status', wrap(async (req, res) => {
    let added = false;
    try { await run(`ALTER TABLE games ADD COLUMN status TEXT DEFAULT 'active'`); added = true; } catch (e) {}
    try { await run(`ALTER TABLE products ADD COLUMN telegram_link TEXT DEFAULT ''`); } catch (e) {}
    try { await run(`ALTER TABLE orders ADD COLUMN total_inr REAL`); } catch (e) {}
    res.json({ ok: true, added });
  }));

  app.get('/api/currency', wrap(async (req, res) => {
    try {
      const r = await get(`SELECT value FROM settings WHERE key='usd_to_inr'`);
      const rate = parseFloat(r && r.value) || 84;
      res.json({ usd_to_inr: rate });
    } catch (e) { res.json({ usd_to_inr: 84 }); }
  }));

  app.get('/api/games', wrap(async (req, res) => {
    const base = `SELECT g.*,
        COALESCE(NULLIF(g.slug,''), lower(replace(g.name,' ','-'))) as slug_resolved,
        (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count,
        COALESCE(NULLIF(g.cover,''), NULLIF(g.icon,''),
          (SELECT p.img FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name)) AND p.img!='' LIMIT 1)) as cover_resolved
      FROM games g`;
    let rows;
    try { rows = await all(base + ` WHERE COALESCE(g.status,'active')='active' ORDER BY g.featured DESC, g.id ASC`); }
    catch (e) { rows = await all(base + ` ORDER BY g.featured DESC, g.id ASC`); }
    res.json(rows);
  }));

  app.get('/api/game/:slug', wrap(async (req, res) => {
    const key = decodeURIComponent(String(req.params.slug || '').trim());
    const keySpaced = key.replace(/-/g, ' ');
    let g;
    try {
      g = await get(
        `SELECT * FROM games WHERE (slug=? OR lower(name)=lower(?) OR lower(replace(name,' ','-'))=lower(?))
         AND COALESCE(status,'active')='active'`,
        [key, keySpaced, key]
      );
    } catch (e) {
      g = await get(
        `SELECT * FROM games WHERE slug=? OR lower(name)=lower(?) OR lower(replace(name,' ','-'))=lower(?)`,
        [key, keySpaced, key]
      );
    }
    if (!g) return res.status(404).json({ error: 'Game not found' });
    const products = await all(`SELECT * FROM products WHERE status='active' AND (game_id=? OR lower(trim(category))=lower(?)) ORDER BY featured DESC, id DESC`, [g.id, g.name]);
    for (const p of products) {
      p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
      const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id=? AND status='approved'`, [p.id]);
      p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
    }
    g.products = products;
    res.json(g);
  }));

  app.get('/api/products', wrap(async (req, res) => {
    const m = await get(`SELECT value FROM settings WHERE key='maintenance'`);
    if (m && m.value === 'true') return res.status(503).json({ error: 'Maintenance mode' });
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10)));
    const offset = Math.max(0, parseInt(req.query.offset || '0', 10));
    const sort = String(req.query.sort || 'newest');
    const q = String(req.query.q || '').trim();
    const platform = String(req.query.platform || '').trim();
    let where = `WHERE status='active'`; const params = [];
    if (q) { where += ` AND (lower(name) LIKE ? OR lower(category) LIKE ? OR lower(description) LIKE ?)`; params.push('%' + q.toLowerCase() + '%', '%' + q.toLowerCase() + '%', '%' + q.toLowerCase() + '%'); }
    if (platform) { where += ` AND lower(platforms) LIKE ?`; params.push('%' + platform.toLowerCase() + '%'); }
    let orderBy = 'id DESC';
    if (sort === 'popular') orderBy = 'trending DESC, id DESC';
    else if (sort === 'featured') orderBy = 'featured DESC, id DESC';
    const total = await get(`SELECT COUNT(*) as c FROM products ${where}`, params);
    const rows = await all(`SELECT * FROM products ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [...params, limit, offset]);
    for (const p of rows) {
      p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
      const r = await get(`SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE product_id=? AND status='approved'`, [p.id]);
      p.rating = { avg: r.avg || 0, count: r.cnt || 0 };
    }
    res.json({ products: rows, total: total.c, limit, offset });
  }));

  app.get('/api/product/:id', wrap(async (req, res) => {
    const key = String(req.params.id || '');
    const p = /^\d+$/.test(key) ? await get(`SELECT * FROM products WHERE id=?`, [key]) : await get(`SELECT * FROM products WHERE slug=?`, [key]);
    if (!p) return res.status(404).json({ error: 'Not found' });
    p.plans = await all(`SELECT * FROM plans WHERE product_id=? ORDER BY sort ASC, id ASC`, [p.id]);
    p.reviews = await all(`
      SELECT r.*, COALESCE(u.username, 'User') as username, COALESCE(u.email,'') as email
      FROM reviews r LEFT JOIN users u ON r.user_id=u.id
      WHERE r.product_id=? AND r.status='approved' ORDER BY r.id DESC LIMIT 50`, [p.id]);
    p.related = await all(`SELECT * FROM products WHERE status='active' AND id!=? AND (game_id=? OR category=?) ORDER BY trending DESC, id DESC LIMIT 6`, [p.id, p.game_id, p.category]);
    for (const r of p.related) r.plans = await all(`SELECT * FROM plans WHERE product_id=?`, [r.id]);
    res.json(p);
  }));

  app.get('/api/categories', wrap(async (req, res) => {
    res.json(await all(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.status='active' AND lower(trim(p.category))=lower(c.name)) as product_count FROM categories c ORDER BY c.sort ASC, c.name ASC`));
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
    const g = decodeURIComponent(String(req.params.game || ''));
    res.json(await all(`SELECT v.* FROM videos v JOIN games g ON v.game_id=g.id WHERE lower(g.name)=lower(?) ORDER BY v.sort_order ASC, v.id ASC`, [g]));
  }));
  app.get('/api/faqs', wrap(async (req, res) => {
    res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`));
  }));
};
