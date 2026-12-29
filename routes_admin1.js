'use strict';
module.exports = function registerAdminRoutes(app, ctx) {
  const { run, get, all, wrap, auth, isAdmin, isSuperAdmin, logActivity, bcrypt, fs, path, DATA_DIR, DB_PATH } = ctx;

  app.get('/api/admin/dashboard', auth, isAdmin, wrap(async (req, res) => {
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const g1 = async (sql, p) => ((await get(sql, p || [])) || { s: 0, c: 0 });
    const todaySales = await g1(`SELECT COALESCE(SUM(total_amount),0) s FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes')=?`, [today]);
    const todayOrders = await g1(`SELECT COUNT(*) c FROM orders WHERE date(created_at,'+330 minutes')=?`, [today]);
    const totalRevenue = await g1(`SELECT COALESCE(SUM(total_amount),0) s FROM orders WHERE status='Paid'`);
    const totalOrders = await g1(`SELECT COUNT(*) c FROM orders`);
    const totalUsers = await g1(`SELECT COUNT(*) c FROM users WHERE role='user'`);
    const pendingOrders = await g1(`SELECT COUNT(*) c FROM orders WHERE status='Pending'`);
    const pendingTopups = await g1(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Pending'`);
    const todayVisits = await g1(`SELECT COUNT(*) c FROM visits WHERE day=?`, [today]);
    const totalVisits = await g1(`SELECT COUNT(*) c FROM visits`);
    const pay = await all(`SELECT COALESCE(payment_method,'unknown') as m, COUNT(*) as c, COALESCE(SUM(total_amount),0) as s FROM orders GROUP BY payment_method ORDER BY s DESC`);
    const statuses = await all(`SELECT status, COUNT(*) as c FROM orders GROUP BY status`);
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(new Date(Date.now() + 330 * 60000 - i * 86400000).toISOString().slice(0, 10));
    const salesRows = await all(`SELECT date(created_at,'+330 minutes') as d, COALESCE(SUM(total_amount),0) as s FROM orders WHERE status='Paid' AND created_at>=datetime('now','-8 days') GROUP BY d`);
    const sm = {}; for (const r of salesRows) sm[r.d] = Number(r.s || 0);
    const salesByDay = days.map(d => ({ day: d, label: d.slice(8) + '/' + d.slice(5, 7), amount: sm[d] || 0 }));
    const recentOrders = await all(`SELECT o.id,o.total_amount,o.status,o.payment_method,o.created_at,COALESCE(u.email,'deleted') as email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC LIMIT 5`);
    const recentUsers = await all(`SELECT id,email,username,balance,status,last_login,created_at FROM users WHERE role='user' ORDER BY id DESC LIMIT 5`);
    const topProducts = await all(`SELECT COALESCE(pr.name,'Deleted') as name, COUNT(*) as c, COALESCE(SUM(oi.price),0) as s FROM order_items oi LEFT JOIN plans p ON oi.plan_id=p.id LEFT JOIN products pr ON p.product_id=pr.id GROUP BY pr.id ORDER BY c DESC LIMIT 5`);
    res.json({ today, todaySales: Number(todaySales.s || 0), todayOrders: todayOrders.c, totalRevenue: Number(totalRevenue.s || 0), totalOrders: totalOrders.c, totalUsers: totalUsers.c, pendingOrders: pendingOrders.c, pendingTopups: pendingTopups.c, todayVisits: todayVisits.c, totalVisits: totalVisits.c, paymentBreakdown: pay, orderStatuses: statuses, salesByDay, recentOrders, recentUsers, topProducts });
  }));

  app.get('/api/admin/stats', auth, isAdmin, wrap(async (req, res) => {
    const c = async (sql) => ((await get(sql)) || { c: 0 }).c;
    const rev = ((await get(`SELECT COALESCE(SUM(total_amount),0) c FROM orders WHERE status='Paid'`)) || { c: 0 }).c;
    res.json({ users: await c(`SELECT COUNT(*) c FROM users WHERE role='user'`), orders: await c(`SELECT COUNT(*) c FROM orders`), revenue: rev, tickets: await c(`SELECT COUNT(*) c FROM tickets WHERE status='Open'`), pendingTopups: await c(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Pending'`) });
  }));

  app.get('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
    res.json(await all(`SELECT g.*, (SELECT COUNT(*) FROM products p WHERE p.status='active' AND (p.game_id=g.id OR lower(trim(p.category))=lower(g.name))) as cheat_count FROM games g ORDER BY g.id ASC`));
  }));

  app.post('/api/admin/games', auth, isAdmin, wrap(async (req, res) => {
    const { name, icon, cover, description, platforms, featured, original } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Game name required' });
    const nm = String(name).trim();
    const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    try {
      await run(`INSERT INTO games (name,slug,icon,cover,description,platforms,featured,original) VALUES (?,?,?,?,?,?,?,?)`,
        [nm, slug, icon || '', cover || '', description || '', JSON.stringify(platforms || ['pc']), featured ? 1 : 0, original === undefined ? 1 : (original ? 1 : 0)]);
      await logActivity(req.user.id, 'game_create', nm, null, req.ip);
      res.json({ message: 'Game added' });
    } catch (e) { res.status(400).json({ error: 'Game already exists' }); }
  }));

  app.patch('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
    const { name, icon, cover, description, platforms, featured, original, status } = req.body || {};
    await run(`UPDATE games SET name=COALESCE(?,name), icon=COALESCE(?,icon), cover=COALESCE(?,cover), description=COALESCE(?,description), platforms=COALESCE(?,platforms), featured=COALESCE(?,featured), original=COALESCE(?,original), status=COALESCE(?,status) WHERE id=?`,
      [name ?? null, icon === undefined ? null : String(icon || ''), cover === undefined ? null : String(cover || ''), description === undefined ? null : String(description || ''), platforms === undefined ? null : JSON.stringify(platforms || ['pc']), featured === undefined ? null : (featured ? 1 : 0), original === undefined ? null : (original ? 1 : 0), status ?? null, req.params.id]);
    if (name) await run(`UPDATE products SET category=? WHERE game_id=?`, [String(name).trim(), req.params.id]);
    res.json({ message: 'Game updated' });
  }));

  app.delete('/api/admin/games/:id', auth, isAdmin, wrap(async (req, res) => {
    await run(`DELETE FROM games WHERE id=?`, [req.params.id]);
    await logActivity(req.user.id, 'game_delete', req.params.id, null, req.ip);
    res.json({ message: 'Game deleted' });
  }));
  // ============ CATEGORIES ============
app.get('/api/admin/categories', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.status='active' AND lower(trim(p.category))=lower(c.name)) as product_count FROM categories c ORDER BY c.sort ASC, c.name ASC`));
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
  await run(`UPDATE categories SET name=COALESCE(?,name), icon=COALESCE(?,icon), sort=COALESCE(?,sort) WHERE id=?`,
    [name ?? null, icon === undefined ? null : String(icon || ''), sort === undefined ? null : Number(sort), req.params.id]);
  res.json({ message: 'Category updated' });
}));

app.delete('/api/admin/categories/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM categories WHERE id=?`, [req.params.id]);
  res.json({ message: 'Category deleted' });
}));

// ============ BRANDS ============
app.get('/api/admin/brands', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM brands ORDER BY featured DESC, name ASC`));
}));

app.post('/api/admin/brands', auth, isAdmin, wrap(async (req, res) => {
  const { name, logo, description, featured } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name required' });
  const nm = String(name).trim();
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    await run(`INSERT INTO brands (name,slug,logo,description,featured) VALUES (?,?,?,?,?)`, [nm, slug, logo || '', description || '', featured ? 1 : 0]);
    res.json({ message: 'Brand added' });
  } catch (e) { res.status(400).json({ error: 'Brand exists' }); }
}));

app.patch('/api/admin/brands/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, logo, description, featured } = req.body || {};
  await run(`UPDATE brands SET name=COALESCE(?,name), logo=COALESCE(?,logo), description=COALESCE(?,description), featured=COALESCE(?,featured) WHERE id=?`,
    [name ?? null, logo === undefined ? null : String(logo || ''), description === undefined ? null : String(description || ''), featured === undefined ? null : (featured ? 1 : 0), req.params.id]);
  res.json({ message: 'Brand updated' });
}));

app.delete('/api/admin/brands/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM brands WHERE id=?`, [req.params.id]);
  res.json({ message: 'Brand deleted' });
}));

// ============ PRODUCTS ============
app.get('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const rows = await all(`SELECT * FROM products ORDER BY id DESC`);
  for (const p of rows) {
    p.plans = await all(`SELECT pl.*, (SELECT COUNT(*) FROM keys k WHERE k.plan_id=pl.id AND k.status='available') as stock FROM plans pl WHERE product_id=? ORDER BY pl.sort ASC, pl.id ASC`, [p.id]);
  }
  res.json(rows);
}));

app.post('/api/admin/products', auth, isAdmin, wrap(async (req, res) => {
  const { category, brand_id, name, description, img, video, telegram_link, platforms, tags, version, featured, trending } = req.body || {};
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
  await run(`INSERT INTO products (game_id,brand_id,category,name,slug,description,img,video,telegram_link,platforms,tags,version,featured,trending) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [g.id, brand_id || null, canonical, nm, pslug, description || '', img || '', video || null, telegram_link || '', JSON.stringify(platforms || ['pc']), JSON.stringify(tags || []), version || '', featured ? 1 : 0, trending ? 1 : 0]);
  await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [canonical, 'new_product', nm, 'New cheat added — now available', img || '']);
  await logActivity(req.user.id, 'product_create', nm, null, req.ip);
  res.json({ message: 'Product created' });
}));

app.patch('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const { category, brand_id, name, description, img, video, telegram_link, platforms, tags, version, status, featured, trending } = req.body || {};
  let canonical = null, gid = null;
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
  await run(`UPDATE products SET category=COALESCE(?,category), game_id=COALESCE(?,game_id), brand_id=COALESCE(?,brand_id), name=COALESCE(?,name), description=COALESCE(?,description), img=COALESCE(?,img), video=COALESCE(?,video), telegram_link=COALESCE(?,telegram_link), platforms=COALESCE(?,platforms), tags=COALESCE(?,tags), version=COALESCE(?,version), status=COALESCE(?,status), featured=COALESCE(?,featured), trending=COALESCE(?,trending) WHERE id=?`,
    [canonical, gid, brand_id === undefined ? null : brand_id, name ?? null, description ?? null, img ?? null, video === undefined ? null : String(video || ''), telegram_link === undefined ? null : String(telegram_link || ''), platforms === undefined ? null : JSON.stringify(platforms || ['pc']), tags === undefined ? null : JSON.stringify(tags || []), version === undefined ? null : String(version || ''), status ?? null, featured === undefined ? null : (featured ? 1 : 0), trending === undefined ? null : (trending ? 1 : 0), req.params.id]);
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

// ============ PLANS ============
app.post('/api/admin/plans', auth, isAdmin, wrap(async (req, res) => {
  const { product_id, name, price, original_price, sort } = req.body || {};
  if (!product_id || !name || isNaN(Number(price))) return res.status(400).json({ error: 'Invalid plan' });
  await run(`INSERT INTO plans (product_id,name,price,original_price,sort) VALUES (?,?,?,?,?)`,
    [product_id, String(name).trim(), Number(price), original_price === undefined ? null : Number(original_price), Number(sort) || 0]);
  res.json({ message: 'Plan added' });
}));

app.patch('/api/admin/plans/:id', auth, isAdmin, wrap(async (req, res) => {
  const { name, price, original_price, sort } = req.body || {};
  await run(`UPDATE plans SET name=COALESCE(?,name), price=COALESCE(?,price), original_price=COALESCE(?,original_price), sort=COALESCE(?,sort) WHERE id=?`,
    [name ?? null, price === undefined ? null : Number(price), original_price === undefined ? null : Number(original_price), sort === undefined ? null : Number(sort), req.params.id]);
  res.json({ message: 'Plan updated' });
}));

app.delete('/api/admin/plans/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM keys WHERE plan_id=?`, [req.params.id]);
  await run(`DELETE FROM plans WHERE id=?`, [req.params.id]);
  res.json({ message: 'Plan deleted' });
}));
