'use strict';
module.exports = function registerAdminRoutes(app, ctx) {
  const { run, get, all, wrap, auth, isAdmin, isSuperAdmin, logActivity, bcrypt, fs, path, DATA_DIR, DB_PATH } = ctx;

  // ============ DASHBOARD ============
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

  // ============ GAMES ============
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
  // ============ PRODUCTS (with telegram_link safety) ============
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
  try { await run(`ALTER TABLE products ADD COLUMN telegram_link TEXT DEFAULT ''`); } catch (e) {}
  try { await run(`ALTER TABLE products ADD COLUMN video TEXT`); } catch (e) {}
  let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  if (!g) {
    const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    try { await run(`INSERT INTO games (name,slug,icon,original) VALUES (?,?,?,1)`, [cat, slug, '']); } catch (e) {}
    g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
  }
  const canonical = (g && g.name) ? g.name : cat;
  const nm = String(name).trim();
  const pslug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
  try {
    await run(`INSERT INTO products (game_id,brand_id,category,name,slug,description,img,video,telegram_link,platforms,tags,version,featured,trending) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [g.id, brand_id || null, canonical, nm, pslug, description || '', img || '', video || null, telegram_link || '', JSON.stringify(platforms || ['pc']), JSON.stringify(tags || []), version || '', featured ? 1 : 0, trending ? 1 : 0]);
  } catch (err) {
    await run(`INSERT INTO products (game_id,brand_id,category,name,slug,description,img,platforms,tags,version,featured,trending) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [g.id, brand_id || null, canonical, nm, pslug, description || '', img || '', JSON.stringify(platforms || ['pc']), JSON.stringify(tags || []), version || '', featured ? 1 : 0, trending ? 1 : 0]);
  }
  try { await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [canonical, 'new_product', nm, 'New cheat added — now available', img || '']); } catch (e) {}
  try { await logActivity(req.user.id, 'product_create', nm, null, req.ip); } catch (e) {}
  res.json({ message: 'Product created' });
}));

app.patch('/api/admin/products/:id', auth, isAdmin, wrap(async (req, res) => {
  const { category, brand_id, name, description, img, video, telegram_link, platforms, tags, version, status, featured, trending } = req.body || {};
  try { await run(`ALTER TABLE products ADD COLUMN telegram_link TEXT DEFAULT ''`); } catch (e) {}
  try { await run(`ALTER TABLE products ADD COLUMN video TEXT`); } catch (e) {}
  let canonical = null, gid = null;
  if (category !== undefined) {
    const cat = String(category || '').trim();
    if (cat) {
      let g = await get(`SELECT id,name FROM games WHERE lower(name)=lower(?)`, [cat]);
      if (!g) {
        const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        try { await run(`INSERT INTO games (name,slug,icon,original) VALUES (?,?,?,1)`, [cat, slug, '']); } catch (e) {}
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

// ============ KEYS / INVENTORY ============
app.get('/api/admin/keys/:plan_id', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM keys WHERE plan_id=? ORDER BY id DESC LIMIT 500`, [req.params.plan_id]));
}));

app.post('/api/admin/keys', auth, isAdmin, wrap(async (req, res) => {
  const { plan_id, keys } = req.body || {};
  if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
  const arr = String(keys || '').split('\n').map(k => k.trim()).filter(Boolean);
  if (!arr.length) return res.status(400).json({ error: 'No keys provided' });
  const plan = await get(`SELECT id FROM plans WHERE id=?`, [plan_id]);
  if (!plan) return res.status(404).json({ error: 'Plan not found' });
  for (const k of arr) await run(`INSERT INTO keys (plan_id,key_string) VALUES (?,?)`, [plan_id, k]);
  await logActivity(req.user.id, 'keys_add', 'plan:' + plan_id, { count: arr.length }, req.ip);
  res.json({ message: arr.length + ' keys added' });
}));

app.delete('/api/admin/keys/:id', auth, isAdmin, wrap(async (req, res) => {
  const k = await get(`SELECT status FROM keys WHERE id=?`, [req.params.id]);
  if (!k) return res.status(404).json({ error: 'Key not found' });
  if (k.status === 'sold') return res.status(400).json({ error: 'Cannot delete a sold key' });
  await run(`DELETE FROM keys WHERE id=?`, [req.params.id]);
  res.json({ message: 'Key deleted' });
}));

// ============ ORDERS ============
app.get('/api/admin/orders', auth, isAdmin, wrap(async (req, res) => {
  const orders = await all(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id=u.id ORDER BY o.id DESC LIMIT 500`);
  for (const o of orders) {
    o.items = await all(`SELECT oi.delivered_key, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id=p.id JOIN products pr ON p.product_id=pr.id WHERE oi.order_id=?`, [o.id]);
  }
  res.json(orders);
}));

app.get('/api/admin/order/:id', auth, isAdmin, wrap(async (req, res) => {
  const o = await get(`SELECT o.*, u.email FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.id=?`, [req.params.id]);
  if (!o) return res.status(404).json({ error: 'Not found' });
  o.items = await all(`SELECT oi.*, p.name as plan_name, pr.name as product_name FROM order_items oi JOIN plans p ON oi.plan_id=p.id JOIN products pr ON p.product_id=pr.id WHERE oi.order_id=?`, [o.id]);
  res.json(o);
}));

app.post('/api/admin/approve-order', auth, isAdmin, wrap(async (req, res) => {
  const orderId = Number((req.body || {}).orderId);
  if (!orderId) return res.status(400).json({ error: 'orderId required' });
  const manualRaw = String((req.body || {}).keys || '').trim();
  const manualKeys = manualRaw ? manualRaw.split('\n').map(k => k.trim()).filter(Boolean) : [];
  const o = await get(`SELECT * FROM orders WHERE id=?`, [orderId]);
  if (!o) return res.status(404).json({ error: 'Not found' });
  if (o.status !== 'Pending') return res.status(400).json({ error: 'Already processed' });
  const items = await all(`SELECT * FROM order_items WHERE order_id=?`, [o.id]);
  const undelivered = items.filter(it => !it.delivered_key);
  let mi = 0, manualUsed = 0, autoUsed = 0, outOfStock = 0;
  for (const it of undelivered) {
    let dv;
    if (manualKeys[mi]) {
      dv = manualKeys[mi]; mi++; manualUsed++;
    } else {
      const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
      if (k) {
        dv = k.key_string;
        await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [o.id, k.id]);
        autoUsed++;
      } else {
        dv = 'OUT-OF-STOCK-CONTACT-ADMIN';
        outOfStock++;
      }
    }
    await run(`UPDATE order_items SET delivered_key=? WHERE id=?`, [dv, it.id]);
  }
  await run(`UPDATE orders SET status='Paid', delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [o.id]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [o.user_id, 'order', 'Order #' + o.id + ' approved — keys delivered']);
  await logActivity(req.user.id, 'order_approve', 'order:' + orderId, { manualUsed, autoUsed, outOfStock }, req.ip);
  res.json({
    message: 'Approved — ' + manualUsed + ' manual key(s)' + (autoUsed ? ', ' + autoUsed + ' auto' : '') + (outOfStock ? ', ' + outOfStock + ' out-of-stock' : ''),
    manualUsed, autoUsed, outOfStock
  });
}));

app.post('/api/admin/reject-order', auth, isAdmin, wrap(async (req, res) => {
  const orderId = Number((req.body || {}).orderId);
  if (!orderId) return res.status(400).json({ error: 'orderId required' });
  const o = await get(`SELECT * FROM orders WHERE id=?`, [orderId]);
  if (!o || o.status !== 'Pending') return res.status(400).json({ error: 'Not pending' });
  await run(`UPDATE orders SET status='Cancelled' WHERE id=?`, [orderId]);
  if (o.user_id) await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [o.user_id, 'order', 'Order #' + orderId + ' cancelled']);
  await logActivity(req.user.id, 'order_reject', 'order:' + orderId, null, req.ip);
  res.json({ message: 'Rejected' });
}));

// ============ TOPUPS ============
app.get('/api/admin/topups', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT t.*, u.email FROM wallet_transactions t JOIN users u ON t.user_id=u.id ORDER BY t.id DESC LIMIT 200`));
}));

app.post('/api/admin/topup-action', auth, isAdmin, wrap(async (req, res) => {
  const { id, action } = req.body || {};
  const t = await get(`SELECT * FROM wallet_transactions WHERE id=?`, [id]);
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status !== 'Pending') return res.status(400).json({ error: 'Already processed' });
  if (action === 'approve') {
    await run(`UPDATE wallet_transactions SET status='Completed' WHERE id=?`, [id]);
    await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [t.amount, t.user_id]);
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [t.user_id, 'wallet', 'Wallet credited +$' + Number(t.amount).toFixed(2)]);
    await logActivity(req.user.id, 'topup_approve', 'tx:' + id, { amount: t.amount }, req.ip);
    return res.json({ message: 'Top-up approved & wallet credited' });
  }
  await run(`UPDATE wallet_transactions SET status='Rejected' WHERE id=?`, [id]);
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [t.user_id, 'wallet', 'Top-up $' + Number(t.amount).toFixed(2) + ' rejected']);
  await logActivity(req.user.id, 'topup_reject', 'tx:' + id, null, req.ip);
  res.json({ message: 'Top-up rejected' });
}));
  // ============ USERS ============
app.get('/api/admin/users', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT id,email,username,role,status,balance,email_verified,last_login,created_at FROM users ORDER BY id DESC LIMIT 500`));
}));

app.get('/api/admin/users-full', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT u.id,u.email,u.username,u.role,u.status,u.balance,u.email_verified,u.last_login,u.created_at, (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) as orders_count, (SELECT COALESCE(SUM(total_amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='Paid') as spent FROM users u ORDER BY u.id DESC LIMIT 500`));
}));

app.post('/api/admin/user-status', auth, isAdmin, wrap(async (req, res) => {
  const { userId, status } = req.body || {};
  if (!userId || !['active', 'blocked'].includes(status)) return res.status(400).json({ error: 'userId + status(active|blocked) required' });
  await run(`UPDATE users SET status=? WHERE id=?`, [status, userId]);
  if (status === 'blocked') {
    await run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
    await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [userId]);
  }
  await logActivity(req.user.id, 'user_status', 'user:' + userId, { status }, req.ip);
  res.json({ message: 'Updated' });
}));

app.post('/api/admin/reset-password', auth, isAdmin, wrap(async (req, res) => {
  const { userId, newPass } = req.body || {};
  if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Password min 6' });
  const h = await bcrypt.hash(String(newPass), 10);
  await run(`UPDATE users SET password=? WHERE id=?`, [h, userId]);
  await run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
  await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [userId]);
  await logActivity(req.user.id, 'user_password_reset', 'user:' + userId, null, req.ip);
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
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [userId, 'wallet', 'Balance updated by admin: $' + newBal.toFixed(2)]);
  await logActivity(req.user.id, 'user_balance', 'user:' + userId, { prev, newBal }, req.ip);
  res.json({ message: 'Balance updated', balance: newBal });
}));

app.post('/api/admin/user-role', auth, isSuperAdmin, wrap(async (req, res) => {
  const { userId, role } = req.body || {};
  if (!userId || !['user', 'staff', 'admin'].includes(role)) return res.status(400).json({ error: 'userId + role(user|staff|admin) required' });
  await run(`UPDATE users SET role=? WHERE id=?`, [role, userId]);
  await logActivity(req.user.id, 'user_role', 'user:' + userId, { role }, req.ip);
  res.json({ message: 'Role updated' });
}));

// ============ COUPONS ============
app.get('/api/admin/coupons', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM coupons ORDER BY id DESC`));
}));

app.post('/api/admin/coupons', auth, isAdmin, wrap(async (req, res) => {
  const { code, type, value, min_order, max_uses, expires_at, enabled } = req.body || {};
  if (!code || isNaN(Number(value))) return res.status(400).json({ error: 'code + value required' });
  const cd = String(code).toUpperCase().trim();
  try {
    await run(`INSERT INTO coupons (code,type,value,min_order,max_uses,expires_at,enabled) VALUES (?,?,?,?,?,?,?)`,
      [cd, type === 'flat' ? 'flat' : 'percent', Number(value), Number(min_order) || 0, Number(max_uses) || 100, expires_at ? Number(expires_at) : null, enabled === undefined ? 1 : (enabled ? 1 : 0)]);
    res.json({ message: 'Coupon added' });
  } catch (e) { res.status(400).json({ error: 'Coupon exists' }); }
}));

app.patch('/api/admin/coupons/:id', auth, isAdmin, wrap(async (req, res) => {
  const { type, value, min_order, max_uses, used_count, expires_at, enabled } = req.body || {};
  await run(`UPDATE coupons SET type=COALESCE(?,type), value=COALESCE(?,value), min_order=COALESCE(?,min_order), max_uses=COALESCE(?,max_uses), used_count=COALESCE(?,used_count), expires_at=COALESCE(?,expires_at), enabled=COALESCE(?,enabled) WHERE id=?`,
    [type ?? null, value === undefined ? null : Number(value), min_order === undefined ? null : Number(min_order), max_uses === undefined ? null : Number(max_uses), used_count === undefined ? null : Number(used_count), expires_at === undefined ? null : (expires_at ? Number(expires_at) : null), enabled === undefined ? null : (enabled ? 1 : 0), req.params.id]);
  res.json({ message: 'Coupon updated' });
}));

app.delete('/api/admin/coupons/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM coupons WHERE id=?`, [req.params.id]);
  res.json({ message: 'Coupon deleted' });
}));

// ============ REVIEWS ============
app.get('/api/admin/reviews', auth, isAdmin, wrap(async (req, res) => {
  const status = String(req.query.status || '').trim();
  const where = status ? `WHERE r.status=?` : '';
  const params = status ? [status] : [];
  res.json(await all(`SELECT r.*, COALESCE(u.email,'deleted') as email, COALESCE(p.name,'Deleted') as product_name FROM reviews r LEFT JOIN users u ON r.user_id=u.id LEFT JOIN products p ON r.product_id=p.id ${where} ORDER BY r.id DESC LIMIT 200`, params));
}));

app.patch('/api/admin/reviews/:id', auth, isAdmin, wrap(async (req, res) => {
  const status = String((req.body || {}).status || '').trim();
  if (!['approved', 'pending', 'rejected'].includes(status)) return res.status(400).json({ error: 'status must be approved/pending/rejected' });
  await run(`UPDATE reviews SET status=? WHERE id=?`, [status, req.params.id]);
  await logActivity(req.user.id, 'review_moderate', req.params.id, { status }, req.ip);
  res.json({ message: 'Review ' + status });
}));

app.delete('/api/admin/reviews/:id', auth, isAdmin, wrap(async (req, res) => {
  await run(`DELETE FROM reviews WHERE id=?`, [req.params.id]);
  res.json({ message: 'Review deleted' });
}));

// ============ TICKETS ============
app.get('/api/admin/tickets', auth, isAdmin, wrap(async (req, res) => {
  const tickets = await all(`SELECT t.*, u.email FROM tickets t JOIN users u ON t.user_id=u.id ORDER BY t.id DESC LIMIT 200`);
  for (const t of tickets) t.messages = await all(`SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id ASC`, [t.id]);
  res.json(tickets);
}));

app.post('/api/admin/reply-ticket', auth, isAdmin, wrap(async (req, res) => {
  const { ticketId, message, status } = req.body || {};
  if (!ticketId || !message) return res.status(400).json({ error: 'ticketId & message required' });
  const t = await get(`SELECT * FROM tickets WHERE id=?`, [ticketId]);
  if (!t) return res.status(404).json({ error: 'Ticket not found' });
  await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,1,?)`, [ticketId, req.user.id, String(message).slice(0, 4000)]);
  const st = ['Open', 'Pending', 'Closed'].includes(status) ? status : 'Pending';
  await run(`UPDATE tickets SET status=? WHERE id=?`, [st, ticketId]);
  await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [t.user_id, 'support', 'Support replied to ticket #' + ticketId]);
  await logActivity(req.user.id, 'ticket_reply', 'ticket:' + ticketId, null, req.ip);
  res.json({ message: 'Replied' });
}));

app.patch('/api/admin/ticket/:id', auth, isAdmin, wrap(async (req, res) => {
  const { status, priority } = req.body || {};
  await run(`UPDATE tickets SET status=COALESCE(?,status), priority=COALESCE(?,priority) WHERE id=?`, [status ?? null, priority ?? null, req.params.id]);
  res.json({ message: 'Ticket updated' });
}));

// ============ SETTINGS ============
app.get('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  res.json(await all(`SELECT * FROM settings`));
}));

app.post('/api/admin/settings', auth, isAdmin, wrap(async (req, res) => {
  const entries = Object.entries(req.body || {});
  for (const [k, v] of entries) await run(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [k, String(v)]);
  await logActivity(req.user.id, 'settings_update', null, { count: entries.length }, req.ip);
  res.json({ message: 'Saved' });
}));
    // ============ ANNOUNCEMENTS ============
  app.get('/api/admin/announcements', auth, isAdmin, wrap(async (req, res) => { res.json(await all(`SELECT * FROM announcements ORDER BY sort ASC, id ASC`)); }));
  app.post('/api/admin/announcements', auth, isAdmin, wrap(async (req, res) => {
    const { message, active, sort } = req.body || {};
    if (!message) return res.status(400).json({ error: 'message required' });
    await run(`INSERT INTO announcements (message,active,sort) VALUES (?,?,?)`, [String(message).trim(), active === undefined ? 1 : (active ? 1 : 0), Number(sort) || 0]);
    res.json({ message: 'Announcement added' });
  }));
  app.patch('/api/admin/announcements/:id', auth, isAdmin, wrap(async (req, res) => {
    const { message, active, sort } = req.body || {};
    await run(`UPDATE announcements SET message=COALESCE(?,message), active=COALESCE(?,active), sort=COALESCE(?,sort) WHERE id=?`, [message ?? null, active === undefined ? null : (active ? 1 : 0), sort === undefined ? null : Number(sort), req.params.id]);
    res.json({ message: 'Announcement updated' });
  }));
  app.delete('/api/admin/announcements/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM announcements WHERE id=?`, [req.params.id]); res.json({ message: 'Announcement deleted' }); }));

  // ============ BANNERS ============
  app.get('/api/admin/banners', auth, isAdmin, wrap(async (req, res) => { res.json(await all(`SELECT * FROM banners ORDER BY id DESC`)); }));
  app.post('/api/admin/banners', auth, isAdmin, wrap(async (req, res) => {
    const { slot, image_url, title, subtitle, link, active } = req.body || {};
    if (!slot) return res.status(400).json({ error: 'slot required' });
    await run(`INSERT INTO banners (slot,image_url,title,subtitle,link,active) VALUES (?,?,?,?,?,?)`, [String(slot).trim(), image_url || '', title || '', subtitle || '', link || '', active === undefined ? 1 : (active ? 1 : 0)]);
    res.json({ message: 'Banner added' });
  }));
  app.patch('/api/admin/banners/:id', auth, isAdmin, wrap(async (req, res) => {
    const { slot, image_url, title, subtitle, link, active } = req.body || {};
    await run(`UPDATE banners SET slot=COALESCE(?,slot), image_url=COALESCE(?,image_url), title=COALESCE(?,title), subtitle=COALESCE(?,subtitle), link=COALESCE(?,link), active=COALESCE(?,active) WHERE id=?`, [slot ?? null, image_url ?? null, title ?? null, subtitle ?? null, link ?? null, active === undefined ? null : (active ? 1 : 0), req.params.id]);
    res.json({ message: 'Banner updated' });
  }));
  app.delete('/api/admin/banners/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM banners WHERE id=?`, [req.params.id]); res.json({ message: 'Banner deleted' }); }));

  // ============ UPDATES ============
  app.get('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => { res.json(await all(`SELECT * FROM updates ORDER BY id DESC`)); }));
  app.post('/api/admin/updates', auth, isAdmin, wrap(async (req, res) => {
    const { game, type, title, note, img } = req.body || {};
    if (!title || !note) return res.status(400).json({ error: 'Title & note required' });
    await run(`INSERT INTO updates (game,type,title,note,img) VALUES (?,?,?,?,?)`, [game || '', type || 'update', String(title).trim(), String(note).trim(), img || '']);
    res.json({ message: 'Posted' });
  }));
  app.patch('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => {
    const { game, type, title, note, img } = req.body || {};
    await run(`UPDATE updates SET game=COALESCE(?,game), type=COALESCE(?,type), title=COALESCE(?,title), note=COALESCE(?,note), img=COALESCE(?,img) WHERE id=?`, [game ?? null, type ?? null, title ?? null, note ?? null, img ?? null, req.params.id]);
    res.json({ message: 'Updated' });
  }));
  app.delete('/api/admin/updates/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM updates WHERE id=?`, [req.params.id]); res.json({ message: 'Deleted' }); }));

  // ============ FAQS ============
  app.get('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => { res.json(await all(`SELECT * FROM faqs ORDER BY sort_order ASC, id ASC`)); }));
  app.post('/api/admin/faqs', auth, isAdmin, wrap(async (req, res) => {
    const { question, answer, sort_order } = req.body || {};
    if (!question || !answer) return res.status(400).json({ error: 'Question & answer required' });
    await run(`INSERT INTO faqs (question,answer,sort_order) VALUES (?,?,?)`, [String(question).trim(), String(answer).trim(), Number(sort_order) || 0]);
    res.json({ message: 'FAQ added' });
  }));
  app.patch('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => {
    const { question, answer, sort_order } = req.body || {};
    await run(`UPDATE faqs SET question=COALESCE(?,question), answer=COALESCE(?,answer), sort_order=COALESCE(?,sort_order) WHERE id=?`, [question ?? null, answer ?? null, sort_order === undefined ? null : Number(sort_order), req.params.id]);
    res.json({ message: 'Updated' });
  }));
  app.delete('/api/admin/faqs/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM faqs WHERE id=?`, [req.params.id]); res.json({ message: 'Deleted' }); }));

  // ============ PAYMENT METHODS ============
  app.get('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => { res.json(await all(`SELECT * FROM payment_methods ORDER BY sort ASC, id ASC`)); }));
  app.post('/api/admin/payment-methods', auth, isAdmin, wrap(async (req, res) => {
    const { code, name, icon, type, address, instructions, enabled, sort } = req.body || {};
    if (!code || !name) return res.status(400).json({ error: 'Code & name required' });
    const cleanCode = String(code).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    try {
      await run(`INSERT INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,?,?)`, [cleanCode, name, icon || 'fa-solid fa-coins', type || 'manual', address || '', instructions || '', enabled === undefined ? 1 : (enabled ? 1 : 0), Number(sort) || 0]);
      res.json({ message: 'Added' });
    } catch (e) { res.status(400).json({ error: 'Code exists' }); }
  }));
  app.patch('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => {
    const { name, icon, type, address, instructions, enabled, sort } = req.body || {};
    await run(`UPDATE payment_methods SET name=COALESCE(?,name), icon=COALESCE(?,icon), type=COALESCE(?,type), address=COALESCE(?,address), instructions=COALESCE(?,instructions), enabled=COALESCE(?,enabled), sort=COALESCE(?,sort) WHERE id=?`, [name ?? null, icon ?? null, type ?? null, address ?? null, instructions ?? null, enabled === undefined ? null : (enabled ? 1 : 0), sort === undefined ? null : Number(sort), req.params.id]);
    res.json({ message: 'Updated' });
  }));
  app.delete('/api/admin/payment-methods/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM payment_methods WHERE id=?`, [req.params.id]); res.json({ message: 'Deleted' }); }));

  // ============ VIDEOS ============
  app.get('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
    res.json(await all(`SELECT v.*, g.name as game_name, (SELECT name FROM products WHERE id=v.product_id) as product_name FROM videos v LEFT JOIN games g ON v.game_id=g.id ORDER BY v.id DESC`));
  }));
  app.post('/api/admin/videos', auth, isAdmin, wrap(async (req, res) => {
    const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
    if (!game_id || !title || !video_url) return res.status(400).json({ error: 'Game, title & video required' });
    await run(`INSERT INTO videos (game_id,product_id,title,subtitle,video_url,sort_order) VALUES (?,?,?,?,?,?)`, [game_id, product_id || null, String(title).trim(), String(subtitle || 'Click to watch gameplay').trim(), String(video_url).trim(), Number(sort_order) || 0]);
    res.json({ message: 'Video added' });
  }));
  app.patch('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => {
    const { game_id, product_id, title, subtitle, video_url, sort_order } = req.body || {};
    await run(`UPDATE videos SET game_id=COALESCE(?,game_id), product_id=COALESCE(?,product_id), title=COALESCE(?,title), subtitle=COALESCE(?,subtitle), video_url=COALESCE(?,video_url), sort_order=COALESCE(?,sort_order) WHERE id=?`, [game_id ?? null, product_id ?? null, title ?? null, subtitle ?? null, video_url ?? null, sort_order === undefined ? null : Number(sort_order), req.params.id]);
    res.json({ message: 'Updated' });
  }));
  app.delete('/api/admin/videos/:id', auth, isAdmin, wrap(async (req, res) => { await run(`DELETE FROM videos WHERE id=?`, [req.params.id]); res.json({ message: 'Deleted' }); }));

  // ============ STAFF ============
  app.get('/api/admin/staff', auth, isSuperAdmin, wrap(async (req, res) => {
    res.json(await all(`SELECT id,email,username,role,status,last_login,created_at FROM users WHERE role IN ('admin','staff') ORDER BY id DESC`));
  }));
  app.post('/api/admin/staff', auth, isSuperAdmin, wrap(async (req, res) => {
    const { email, password, username, role } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email & password required' });
    if (!['staff', 'admin'].includes(role)) return res.status(400).json({ error: 'role must be staff or admin' });
    if (String(password).length < 6) return res.status(400).json({ error: 'Password min 6' });
    const em = String(email).toLowerCase().trim();
    if (await get(`SELECT id FROM users WHERE email=?`, [em])) return res.status(400).json({ error: 'Email exists' });
    const h = await bcrypt.hash(String(password), 10);
    const un = username || em.split('@')[0];
    await run(`INSERT INTO users (email,password,username,role,email_verified) VALUES (?,?,?,?,1)`, [em, h, un, role]);
    await logActivity(req.user.id, 'staff_create', em, { role }, req.ip);
    res.json({ message: 'Staff created' });
  }));

  // ============ LOGS ============
  app.get('/api/admin/activity-logs', auth, isAdmin, wrap(async (req, res) => {
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit || '200', 10)));
    res.json(await all(`SELECT l.*, COALESCE(u.email,'system') as email FROM activity_logs l LEFT JOIN users u ON l.user_id=u.id ORDER BY l.id DESC LIMIT ?`, [limit]));
  }));
  app.delete('/api/admin/activity-logs', auth, isSuperAdmin, wrap(async (req, res) => {
    const before = Number((req.body || {}).before);
    if (before) await run(`DELETE FROM activity_logs WHERE created_at < datetime(?, 'unixepoch')`, [Math.floor(before / 1000)]);
    else await run(`DELETE FROM activity_logs`);
    res.json({ message: 'Logs cleared' });
  }));

  // ============ BACKUPS ============
  app.get('/api/admin/backups', auth, isAdmin, wrap(async (req, res) => {
    res.json(await all(`SELECT * FROM backups ORDER BY id DESC LIMIT 100`));
  }));
  app.post('/api/admin/backup/create', auth, isSuperAdmin, wrap(async (req, res) => {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = 'alif_backup_' + ts + '.db';
    const dest = path.join(DATA_DIR, filename);
    try { await run(`VACUUM INTO ?`, [dest]); }
    catch (e) { try { fs.copyFileSync(DB_PATH, dest); } catch (e2) { return res.status(500).json({ error: 'Backup failed: ' + e2.message }); } }
    let size = 0;
    try { size = fs.statSync(dest).size; } catch (e) {}
    const r = await run(`INSERT INTO backups (filename,size,created_by) VALUES (?,?,?)`, [filename, size, req.user.id]);
    await logActivity(req.user.id, 'backup_create', filename, { size }, req.ip);
    res.json({ message: 'Backup created', id: r.lastID, filename, size });
  }));
  app.get('/api/admin/backup/download/:id', auth, isSuperAdmin, wrap(async (req, res) => {
    const b = await get(`SELECT * FROM backups WHERE id=?`, [req.params.id]);
    if (!b) return res.status(404).json({ error: 'Backup not found' });
    const filePath = path.join(DATA_DIR, b.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Backup file missing on disk' });
    res.download(filePath, b.filename);
  }));
  app.delete('/api/admin/backup/:id', auth, isSuperAdmin, wrap(async (req, res) => {
    const b = await get(`SELECT * FROM backups WHERE id=?`, [req.params.id]);
    if (!b) return res.status(404).json({ error: 'Not found' });
    try { fs.unlinkSync(path.join(DATA_DIR, b.filename)); } catch (e) {}
    await run(`DELETE FROM backups WHERE id=?`, [req.params.id]);
    res.json({ message: 'Backup deleted' });
  }));

  // ============ ADMIN LOGIN CHANGE ============
  app.post('/api/admin/change-login', auth, isSuperAdmin, wrap(async (req, res) => {
    const { newEmail, newPassword, currentPassword } = req.body || {};
    const u = await get(`SELECT * FROM users WHERE id=?`, [req.user.id]);
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (!(await bcrypt.compare(String(currentPassword || ''), u.password || ''))) return res.status(400).json({ error: 'Current password wrong' });
    const em = newEmail ? String(newEmail).toLowerCase().trim() : u.email;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return res.status(400).json({ error: 'Invalid email' });
    if (em !== u.email && await get(`SELECT id FROM users WHERE lower(email)=lower(?) AND id!=?`, [em, u.id])) return res.status(400).json({ error: 'Email in use' });
    if (newPassword && String(newPassword).length < 6) return res.status(400).json({ error: 'Password min 6' });
    const h = newPassword ? await bcrypt.hash(String(newPassword), 10) : u.password;
    await run(`UPDATE users SET email=?, password=? WHERE id=?`, [em, h, u.id]);
    await logActivity(req.user.id, 'admin_login_change', em, null, req.ip);
    res.json({ message: 'Admin login updated — please login again' });
  }));
};
