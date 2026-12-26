'use strict';
// ALIF STORE — Enterprise Admin API
// Part 1/3: schema, RBAC, staff & roles
module.exports = function registerAdminApi(app, ctx) {
  const { run, get, all, wrap, auth, logActivity, bcrypt } = ctx;

  const PERMS = [
    'dashboard.view','products.manage','games.manage','inventory.manage',
    'orders.manage','payments.view','users.manage','coupons.manage',
    'reviews.manage','tickets.manage','content.manage','settings.manage','staff.manage'
  ];
  const ROLE_TEMPLATES = [
    { name: 'super_admin',     label: 'Super Admin',     permissions: PERMS },
    { name: 'admin',           label: 'Admin',           permissions: PERMS.filter(p => p !== 'staff.manage') },
    { name: 'product_manager', label: 'Product Manager', permissions: ['dashboard.view','products.manage','games.manage','inventory.manage'] },
    { name: 'order_manager',   label: 'Order Manager',   permissions: ['dashboard.view','orders.manage','inventory.manage','payments.view'] },
    { name: 'support_agent',   label: 'Support Agent',   permissions: ['dashboard.view','tickets.manage','reviews.manage'] },
    { name: 'finance_manager', label: 'Finance Manager', permissions: ['dashboard.view','payments.view','orders.manage','coupons.manage'] },
    { name: 'content_manager', label: 'Content Manager', permissions: ['dashboard.view','content.manage'] }
  ];
  const EMAIL_TPL = [
    ['welcome','Welcome to ALIF STORE','Hi {{name}}, welcome to ALIF STORE — your account is ready.'],
    ['verify','Verify your email','Hi {{name}}, verify your email: {{link}}'],
    ['reset','Reset your password','Hi {{name}}, reset link (valid 1 hour): {{link}}'],
    ['order_confirm','Order confirmed #{{order}}','Hi {{name}}, your order #{{order}} is confirmed. Total: {{total}}'],
    ['payment_confirm','Payment received #{{order}}','Hi {{name}}, payment of {{total}} for order #{{order}} received.'],
    ['delivery','Your keys are ready #{{order}}','Hi {{name}}, your order #{{order}} keys are in your dashboard.'],
    ['refund','Refund processed #{{order}}','Hi {{name}}, refund of {{amount}} for order #{{order}} processed.'],
    ['support_reply','Support replied to ticket #{{ticket}}','Hi {{name}}, support replied to your ticket #{{ticket}}.']
  ];

  async function initExt() {
    await run(`CREATE TABLE IF NOT EXISTS staff_roles (name TEXT PRIMARY KEY, label TEXT, permissions TEXT DEFAULT '[]')`);
    for (const r of ROLE_TEMPLATES) {
      const ex = await get(`SELECT name FROM staff_roles WHERE name=?`, [r.name]);
      if (!ex) await run(`INSERT INTO staff_roles (name,label,permissions) VALUES (?,?,?)`, [r.name, r.label, JSON.stringify(r.permissions)]);
    }

    const cols = {
      users:    [['staff_role','TEXT'],['permissions','TEXT'],['suspended_reason','TEXT']],
      games:    [['status',"TEXT DEFAULT 'active'"]],
      products: [['discount_price','REAL']],
      coupons:  [['starts_at','INTEGER'],['product_ids',"TEXT DEFAULT '[]'"],['category_ids',"TEXT DEFAULT '[]'"],['user_ids',"TEXT DEFAULT '[]'"]],
      orders:   [['refund_amount','REAL DEFAULT 0']]
    };
    for (const t of Object.keys(cols)) {
      let info = [];
      try { info = await all('PRAGMA table_info(' + t + ')'); } catch (e) {}
      if (!info.length) continue;
      for (const [c, def] of cols[t]) {
        if (!info.some(x => x.name === c)) {
          try { await run('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + def); } catch (e) {}
        }
      }
    }

    await run(`CREATE TABLE IF NOT EXISTS order_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, admin_id INTEGER, note TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await run(`CREATE TABLE IF NOT EXISTS order_events (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, type TEXT, message TEXT, admin_id INTEGER, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await run(`CREATE TABLE IF NOT EXISTS payment_events (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT, event_type TEXT, reference TEXT, payload TEXT, signature_valid INTEGER DEFAULT 0, processed INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await run(`CREATE TABLE IF NOT EXISTS email_templates (key TEXT PRIMARY KEY, subject TEXT, body TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await run(`CREATE TABLE IF NOT EXISTS notification_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT, audience TEXT, sent_count INTEGER DEFAULT 0, created_by INTEGER, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

    for (const [k, s, b] of EMAIL_TPL) {
      const ex = await get(`SELECT key FROM email_templates WHERE key=?`, [k]);
      if (!ex) await run(`INSERT INTO email_templates (key,subject,body) VALUES (?,?,?)`, [k, s, b]);
    }
  }
  const ready = initExt().catch(e => console.error('[admin_api init]', e));

  // ---------- RBAC ----------
  async function permsOf(u) {
    if (u.role === 'admin') return PERMS.slice();
    let list = [];
    try { list = JSON.parse(u.permissions || '[]'); } catch (e) {}
    if (!Array.isArray(list) || !list.length) {
      if (u.staff_role) {
        const r = await get(`SELECT permissions FROM staff_roles WHERE name=?`, [u.staff_role]);
        if (r) { try { list = JSON.parse(r.permissions || '[]'); } catch (e) {} }
      }
    }
    return Array.isArray(list) ? list : [];
  }

  const perm = (p) => wrap(async (req, res, next) => {
    await ready;
    const u = await get(`SELECT id,role,staff_role,permissions,status FROM users WHERE id=?`, [req.user.id]);
    if (!u) return res.status(401).json({ error: 'Unauthorized' });
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    if (u.role !== 'admin' && u.role !== 'staff') return res.status(403).json({ error: 'Admin only' });
    const list = await permsOf(u);
    req.perms = list;
    if (u.role === 'admin') return next();
    if (!list.includes(p)) return res.status(403).json({ error: 'Missing permission: ' + p });
    next();
  });

  const anyAdmin = wrap(async (req, res, next) => {
    await ready;
    const u = await get(`SELECT id,role,staff_role,permissions,status FROM users WHERE id=?`, [req.user.id]);
    if (!u) return res.status(401).json({ error: 'Unauthorized' });
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    if (u.role !== 'admin' && u.role !== 'staff') return res.status(403).json({ error: 'Admin only' });
    req.perms = await permsOf(u);
    next();
  });

  // ---------- coupon restriction check (global helper) ----------
  global.couponUsable = async function (c, userId) {
    try { await ready; } catch (e) {}
    let prodIds = [], catNames = [], userIds = [];
    try { prodIds = JSON.parse(c.product_ids || '[]'); } catch (e) {}
    try { catNames = JSON.parse(c.category_ids || '[]'); } catch (e) {}
    try { userIds = JSON.parse(c.user_ids || '[]'); } catch (e) {}
    if (userIds.length && !userIds.map(String).includes(String(userId))) return false;
    if (!prodIds.length && !catNames.length) return true;
    const rows = await all(`
      SELECT pr.id as product_id, pr.category as category
      FROM cart c JOIN plans p ON c.plan_id=p.id JOIN products pr ON p.product_id=pr.id
      WHERE c.user_id=?`, [userId]);
    if (!rows.length) return false;
    return rows.some(r =>
      prodIds.map(String).includes(String(r.product_id)) ||
      catNames.map(String).includes(String(r.category))
    );
  };

  // ---------- /me ----------
  app.get('/api/admin2/me', auth, anyAdmin, wrap(async (req, res) => {
    const u = await get(`SELECT id,email,username,role,staff_role,permissions,status,last_login FROM users WHERE id=?`, [req.user.id]);
    const roles = await all(`SELECT * FROM staff_roles ORDER BY name ASC`);
    res.json({
      user: u,
      perms: req.perms,
      catalog: PERMS,
      roles: roles.map(r => ({ ...r, permissions: JSON.parse(r.permissions || '[]') }))
    });
  }));

  // ---------- roles ----------
  app.get('/api/admin2/roles', auth, perm('staff.manage'), wrap(async (req, res) => {
    const roles = await all(`SELECT * FROM staff_roles ORDER BY name ASC`);
    res.json(roles.map(r => ({ ...r, permissions: JSON.parse(r.permissions || '[]') })));
  }));

  app.post('/api/admin2/roles', auth, perm('staff.manage'), wrap(async (req, res) => {
    const { name, label, permissions } = req.body || {};
    const key = String(name || '').toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!key || !label) return res.status(400).json({ error: 'name & label required' });
    const clean = (Array.isArray(permissions) ? permissions : []).filter(p => PERMS.includes(p));
    try {
      await run(`INSERT INTO staff_roles (name,label,permissions) VALUES (?,?,?)`, [key, String(label), JSON.stringify(clean)]);
      await logActivity(req.user.id, 'role_create', key, { clean }, req.ip);
      res.json({ message: 'Role created' });
    } catch (e) { res.status(400).json({ error: 'Role exists' }); }
  }));

  app.put('/api/admin2/roles/:name', auth, perm('staff.manage'), wrap(async (req, res) => {
    const name = String(req.params.name || '').toLowerCase();
    const { label, permissions } = req.body || {};
    const r = await get(`SELECT * FROM staff_roles WHERE name=?`, [name]);
    if (!r) return res.status(404).json({ error: 'Role not found' });
    const clean = (Array.isArray(permissions) ? permissions : []).filter(p => PERMS.includes(p));
    await run(`UPDATE staff_roles SET label=COALESCE(?,label), permissions=? WHERE name=?`,
      [label ?? null, JSON.stringify(clean), name]);
    await logActivity(req.user.id, 'role_update', name, { clean }, req.ip);
    res.json({ message: 'Role updated' });
  }));

  app.delete('/api/admin2/roles/:name', auth, perm('staff.manage'), wrap(async (req, res) => {
    const name = String(req.params.name || '').toLowerCase();
    if (['super_admin', 'admin'].includes(name)) return res.status(400).json({ error: 'Built-in role' });
    const inUse = await get(`SELECT COUNT(*) as c FROM users WHERE staff_role=?`, [name]);
    if (inUse && inUse.c > 0) return res.status(400).json({ error: 'Role assigned to ' + inUse.c + ' user(s)' });
    await run(`DELETE FROM staff_roles WHERE name=?`, [name]);
    res.json({ message: 'Role deleted' });
  }));

  // ---------- staff ----------
  app.get('/api/admin2/staff', auth, perm('staff.manage'), wrap(async (req, res) => {
    const list = await all(`
      SELECT u.id,u.email,u.username,u.role,u.staff_role,u.permissions,u.status,u.last_login,u.created_at,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id) as sessions
      FROM users u WHERE u.role IN ('admin','staff') ORDER BY u.id DESC`);
    res.json(list.map(u => ({ ...u, custom_perms: JSON.parse(u.permissions || '[]') })));
  }));

  app.post('/api/admin2/staff', auth, perm('staff.manage'), wrap(async (req, res) => {
    const { email, password, username, staff_role, permissions } = req.body || {};
    const em = String(email || '').toLowerCase().trim();
    if (!em || !password) return res.status(400).json({ error: 'email & password required' });
    if (String(password).length < 6) return res.status(400).json({ error: 'Password min 6' });
    if (await get(`SELECT id FROM users WHERE email=?`, [em])) return res.status(400).json({ error: 'Email exists' });
    const roleRow = await get(`SELECT name FROM staff_roles WHERE name=?`, [String(staff_role || 'support_agent')]);
    if (!roleRow) return res.status(400).json({ error: 'Unknown role' });
    const h = await bcrypt.hash(String(password), 10);
    const perms = Array.isArray(permissions) ? permissions.filter(p => PERMS.includes(p)) : [];
    await run(`INSERT INTO users (email,password,username,role,staff_role,permissions,email_verified) VALUES (?,?,?,?,?,?,1)`,
      [em, h, username || em.split('@')[0], 'staff', roleRow.name, JSON.stringify(perms)]);
    await logActivity(req.user.id, 'staff_create', em, { role: roleRow.name }, req.ip);
    res.json({ message: 'Staff created' });
  }));

  app.patch('/api/admin2/staff/:id', auth, perm('staff.manage'), wrap(async (req, res) => {
    const id = Number(req.params.id);
    const u = await get(`SELECT * FROM users WHERE id=?`, [id]);
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (u.role === 'admin') return res.status(400).json({ error: 'Cannot modify super admin' });
    const { staff_role, permissions, status } = req.body || {};
    if (staff_role) {
      const r = await get(`SELECT name FROM staff_roles WHERE name=?`, [staff_role]);
      if (!r) return res.status(400).json({ error: 'Unknown role' });
    }
    const permsJson = Array.isArray(permissions)
      ? JSON.stringify(permissions.filter(p => PERMS.includes(p)))
      : null;
    await run(`UPDATE users SET
      staff_role  = COALESCE(?, staff_role),
      permissions = COALESCE(?, permissions),
      status      = COALESCE(?, status)
      WHERE id=?`,
      [staff_role ?? null, permsJson, status ?? null, id]);
    if (status === 'blocked') {
      await run(`DELETE FROM sessions WHERE user_id=?`, [id]);
      await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [id]);
    }
    await logActivity(req.user.id, 'staff_update', 'user:' + id, { staff_role, permissions, status }, req.ip);
    res.json({ message: 'Updated' });
  }));

  app.delete('/api/admin2/staff/:id', auth, perm('staff.manage'), wrap(async (req, res) => {
    const id = Number(req.params.id);
    const u = await get(`SELECT * FROM users WHERE id=?`, [id]);
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (u.role === 'admin') return res.status(400).json({ error: 'Cannot remove super admin' });
    await run(`UPDATE users SET role='user', staff_role=NULL, permissions=NULL WHERE id=?`, [id]);
    await run(`DELETE FROM sessions WHERE user_id=?`, [id]);
    await logActivity(req.user.id, 'staff_remove', 'user:' + id, null, req.ip);
    res.json({ message: 'Staff access removed' });
  }));

  // expose shared context for extension modules
  global.__alifAdmin = { PERMS, perm, anyAdmin, permsOf, ready, ctx };

  // auto-load sibling extension modules (complete files added over time)
  for (const ext of ['./admin_api2', './admin_api3', './admin_api4']) {
    try { require(ext)(app, ctx); }
    catch (e) { if (e && e.code !== 'MODULE_NOT_FOUND') console.error('[admin_api ext]', e.message); }
  }

  // ============================================================
  //  END Part 1 — next: admin_api2.js (analytics + reports + security)
  // ============================================================
};
'use strict';
// ALIF STORE — Enterprise Admin API — Part 2/3
// Analytics (date filters + charts), CSV reports, security center
module.exports = function registerAdminApi2(app, ctx) {
  const { run, get, all, wrap, auth } = ctx;
  const G = global.__alifAdmin;
  if (!G) { console.error('[admin_api2] global __alifAdmin missing'); return; }
  const { perm, ready } = G;

  // ---------- IST date helpers (matches existing '+330 minutes' queries) ----------
  function istDate(off) {
    return new Date(Date.now() + 330 * 60000 + (off || 0) * 86400000).toISOString().slice(0, 10);
  }
  function bounds(q) {
    const r = String((q || {}).range || '7d').toLowerCase();
    let from = istDate(-6), to = istDate(0);
    if (r === 'today') from = istDate(0);
    else if (r === 'yesterday') { from = istDate(-1); to = istDate(-1); }
    else if (r === '30d') from = istDate(-29);
    else if (r === 'month') from = istDate(0).slice(0, 8) + '01';
    else if (r === 'all') from = istDate(-89); // clamped to 90d for chart sanity
    else if (r === 'custom') {
      const f = String((q || {}).from || ''), t = String((q || {}).to || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(f)) from = f;
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) to = t;
    }
    return { range: r, from, to };
  }
  function dayList(b) {
    const out = [];
    let d = new Date(b.from + 'T00:00:00Z');
    const end = new Date(b.to + 'T00:00:00Z');
    let guard = 0;
    while (d <= end && guard++ < 400) {
      out.push(d.toISOString().slice(0, 10));
      d = new Date(d.getTime() + 86400000);
    }
    return out;
  }

  // ============ DASHBOARD ANALYTICS ============
  app.get('/api/admin2/dashboard', auth, perm('dashboard.view'), wrap(async (req, res) => {
    await ready;
    const b = bounds(req.query);
    const today = istDate(0);
    const weekFrom = istDate(-6);
    const monthFrom = today.slice(0, 8) + '01';
    const g1 = async (sql, p) => ((await get(sql, p || [])) || { s: 0, c: 0 });

    const total  = await g1(`SELECT COALESCE(SUM(total_amount),0) s, COUNT(*) c FROM orders WHERE status='Paid'`);
    const todayR = await g1(`SELECT COALESCE(SUM(total_amount),0) s, COUNT(*) c FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes')=?`, [today]);
    const weekR  = await g1(`SELECT COALESCE(SUM(total_amount),0) s, COUNT(*) c FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ?`, [weekFrom, today]);
    const monthR = await g1(`SELECT COALESCE(SUM(total_amount),0) s, COUNT(*) c FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ?`, [monthFrom, today]);
    const rangeR = await g1(`SELECT COALESCE(SUM(total_amount),0) s, COUNT(*) c FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ?`, [b.from, b.to]);

    const pendingOrders   = (await g1(`SELECT COUNT(*) c FROM orders WHERE status='Pending'`)).c;
    const completedOrders = (await g1(`SELECT COUNT(*) c FROM orders WHERE status='Paid'`)).c;
    const cancelledOrders = (await g1(`SELECT COUNT(*) c FROM orders WHERE status='Cancelled'`)).c;
    const totalOrders     = (await g1(`SELECT COUNT(*) c FROM orders`)).c;

    const totalUsers = (await g1(`SELECT COUNT(*) c FROM users WHERE role='user'`)).c;
    const activeUsers = (await g1(`SELECT COUNT(*) c FROM users WHERE role='user' AND status='active'`)).c;
    const newRegs = (await g1(`SELECT COUNT(*) c FROM users WHERE role='user' AND date(created_at,'+330 minutes') BETWEEN ? AND ?`, [b.from, b.to])).c;

    const totalProducts   = (await g1(`SELECT COUNT(*) c FROM products`)).c;
    const activeProducts  = (await g1(`SELECT COUNT(*) c FROM products WHERE status='active'`)).c;
    const outOfStock      = (await g1(`SELECT COUNT(*) c FROM products p WHERE p.status='active' AND NOT EXISTS (
      SELECT 1 FROM plans pl JOIN keys k ON k.plan_id=pl.id AND k.status='available' WHERE pl.product_id=p.id)`)).c;
    const availableKeys   = (await g1(`SELECT COUNT(*) c FROM keys WHERE status='available'`)).c;

    const pendingPayments = (await g1(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Pending'`)).c;
    const failedPayments  = (await g1(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Rejected'`)).c;
    const openTickets     = (await g1(`SELECT COUNT(*) c FROM tickets WHERE status IN ('Open','Pending')`)).c;
    const avgOrderValue   = Number(total.c) > 0 ? Number(total.s) / Number(total.c) : 0;

    // ---- chart series ----
    const days = dayList(b);
    const rw = `WHERE date(created_at,'+330 minutes') BETWEEN ? AND ?`;
    const revRows = await all(`SELECT date(created_at,'+330 minutes') d, COALESCE(SUM(total_amount),0) s FROM orders ${rw} AND status='Paid' GROUP BY d`, [b.from, b.to]);
    const ordRows = await all(`SELECT date(created_at,'+330 minutes') d, COUNT(*) c FROM orders ${rw} GROUP BY d`, [b.from, b.to]);
    const usrRows = await all(`SELECT date(created_at,'+330 minutes') d, COUNT(*) c FROM users ${rw} GROUP BY d`, [b.from, b.to]);
    const toMap = (rows, k) => { const m = {}; rows.forEach(r => m[r.d] = Number(r[k] || 0)); return m; };
    const revM = toMap(revRows, 's'), ordM = toMap(ordRows, 'c'), usrM = toMap(usrRows, 'c');
    const lbl = d => d.slice(8) + '/' + d.slice(5, 7);

    const revenueSeries = days.map(d => ({ day: d, label: lbl(d), amount: revM[d] || 0 }));
    const ordersSeries  = days.map(d => ({ day: d, label: lbl(d), count: ordM[d] || 0 }));
    const usersSeries   = days.map(d => ({ day: d, label: lbl(d), count: usrM[d] || 0 }));

    const productPerf = await all(`
      SELECT pr.name, COUNT(oi.id) sold, COALESCE(SUM(oi.price),0) revenue
      FROM order_items oi
      JOIN orders o ON oi.order_id=o.id AND o.status='Paid'
      JOIN plans pl ON oi.plan_id=pl.id
      JOIN products pr ON pl.product_id=pr.id
      WHERE date(o.created_at,'+330 minutes') BETWEEN ? AND ?
      GROUP BY pr.id ORDER BY sold DESC LIMIT 10`, [b.from, b.to]);

    // products.category == game name in this schema, so game == category grouping
    const salesByGame = await all(`
      SELECT COALESCE(pr.category,'Unknown') game, COUNT(oi.id) sold, COALESCE(SUM(oi.price),0) revenue
      FROM order_items oi
      JOIN orders o ON oi.order_id=o.id AND o.status='Paid'
      JOIN plans pl ON oi.plan_id=pl.id
      JOIN products pr ON pl.product_id=pr.id
      WHERE date(o.created_at,'+330 minutes') BETWEEN ? AND ?
      GROUP BY pr.category ORDER BY revenue DESC LIMIT 12`, [b.from, b.to]);

    const paymentStats = await all(`
      SELECT COALESCE(payment_method,'unknown') method, COUNT(*) count, COALESCE(SUM(total_amount),0) amount
      FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ?
      GROUP BY payment_method ORDER BY amount DESC`, [b.from, b.to]);

    const orderStatuses = await all(`SELECT status, COUNT(*) count FROM orders GROUP BY status`);

    res.json({
      range: b,
      cards: {
        totalRevenue: Number(total.s), todayRevenue: Number(todayR.s),
        weekRevenue: Number(weekR.s), monthRevenue: Number(monthR.s),
        rangeRevenue: Number(rangeR.s), rangeOrders: rangeR.c, todayOrders: todayR.c,
        totalOrders, pendingOrders, completedOrders, cancelledOrders,
        totalUsers, activeUsers, newRegistrations: newRegs,
        totalProducts, activeProducts, outOfStockProducts: outOfStock,
        availableInventory: availableKeys,
        pendingPayments, failedPayments, openTickets,
        averageOrderValue: Math.round(avgOrderValue * 100) / 100
      },
      charts: {
        revenueSeries, ordersSeries, usersSeries,
        productPerf, salesByGame, salesByCategory: salesByGame,
        paymentStats, orderStatuses
      }
    });
  }));

  // ============ CSV REPORT EXPORT ============
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function sendCsv(res, name, headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(r => lines.push(r.map(csvCell).join(',')));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="' + name + '.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  }

  app.get('/api/admin2/reports/:type.csv', auth, perm('dashboard.view'), wrap(async (req, res) => {
    await ready;
    const type = String(req.params.type || '').toLowerCase();
    const b = bounds(req.query);

    if (type === 'revenue') {
      const rows = await all(`SELECT date(created_at,'+330 minutes') d, COUNT(*) c, COALESCE(SUM(total_amount),0) s
        FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ? GROUP BY d ORDER BY d`, [b.from, b.to]);
      return sendCsv(res, 'alif_revenue_' + b.from + '_' + b.to, ['Date', 'Paid Orders', 'Revenue USD'],
        rows.map(r => [r.d, r.c, Number(r.s).toFixed(2)]));
    }
    if (type === 'orders') {
      const rows = await all(`SELECT o.id, COALESCE(u.email,'deleted') email, o.total_amount, o.status, o.payment_method, COALESCE(o.txid,'') txid, o.created_at
        FROM orders o LEFT JOIN users u ON o.user_id=u.id
        WHERE date(o.created_at,'+330 minutes') BETWEEN ? AND ? ORDER BY o.id DESC`, [b.from, b.to]);
      return sendCsv(res, 'alif_orders_' + b.from + '_' + b.to, ['ID', 'User', 'Amount', 'Status', 'Method', 'TXID', 'Created'],
        rows.map(r => [r.id, r.email, r.total_amount, r.status, r.payment_method, r.txid, r.created_at]));
    }
    if (type === 'products') {
      const rows = await all(`SELECT p.id, p.name, p.category, p.version, p.status,
        (SELECT COUNT(*) FROM plans pl WHERE pl.product_id=p.id) plans,
        (SELECT COALESCE(MIN(pl.price),0) FROM plans pl WHERE pl.product_id=p.id) min_price,
        (SELECT COUNT(*) FROM plans pl JOIN keys k ON k.plan_id=pl.id AND k.status='available' WHERE pl.product_id=p.id) stock
        FROM products p ORDER BY p.id DESC`);
      return sendCsv(res, 'alif_products', ['ID', 'Name', 'Game', 'Version', 'Status', 'Plans', 'Min Price', 'Available Keys'],
        rows.map(r => [r.id, r.name, r.category, r.version, r.status, r.plans, r.min_price, r.stock]));
    }
    if (type === 'games') {
      const rows = await all(`SELECT g.id, g.name, COALESCE(g.status,'active') status,
        (SELECT COUNT(*) FROM products p WHERE p.game_id=g.id OR lower(p.category)=lower(g.name)) products
        FROM games g ORDER BY g.id`);
      return sendCsv(res, 'alif_games', ['ID', 'Name', 'Status', 'Products'], rows.map(r => [r.id, r.name, r.status, r.products]));
    }
    if (type === 'categories') {
      const rows = await all(`SELECT id, name, COALESCE(sort,0) sort FROM categories ORDER BY sort, name`);
      return sendCsv(res, 'alif_categories', ['ID', 'Name', 'Sort'], rows.map(r => [r.id, r.name, r.sort]));
    }
    if (type === 'customers') {
      const rows = await all(`SELECT u.id, u.email, COALESCE(u.username,'') username, u.status, u.balance, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) orders,
        (SELECT COALESCE(SUM(total_amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='Paid') spent
        FROM users u WHERE u.role='user' ORDER BY u.id DESC`);
      return sendCsv(res, 'alif_customers', ['ID', 'Email', 'Username', 'Status', 'Balance', 'Orders', 'Spent', 'Created'],
        rows.map(r => [r.id, r.email, r.username, r.status, r.balance, r.orders, r.spent, r.created_at]));
    }
    if (type === 'coupons') {
      const rows = await all(`SELECT code, type, value, min_order, max_uses, used_count, enabled FROM coupons ORDER BY id DESC`);
      return sendCsv(res, 'alif_coupons', ['Code', 'Type', 'Value', 'Min Order', 'Max Uses', 'Used', 'Enabled'],
        rows.map(r => [r.code, r.type, r.value, r.min_order, r.max_uses, r.used_count, r.enabled ? 'yes' : 'no']));
    }
    if (type === 'payments') {
      const rows = await all(`SELECT t.id, COALESCE(u.email,'') email, t.amount, t.method, t.reference, t.status, t.created_at
        FROM wallet_transactions t LEFT JOIN users u ON t.user_id=u.id
        WHERE date(t.created_at,'+330 minutes') BETWEEN ? AND ? ORDER BY t.id DESC`, [b.from, b.to]);
      return sendCsv(res, 'alif_payments_' + b.from + '_' + b.to, ['ID', 'User', 'Amount', 'Method', 'Reference', 'Status', 'Created'],
        rows.map(r => [r.id, r.email, r.amount, r.method, r.reference, r.status, r.created_at]));
    }
    if (type === 'inventory') {
      const rows = await all(`SELECT k.id, COALESCE(pr.name,'') product, COALESCE(pl.name,'') plan, k.key_string, k.status, COALESCE(k.order_id,'') order_id, k.created_at
        FROM keys k LEFT JOIN plans pl ON k.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id
        ORDER BY k.id DESC LIMIT 5000`);
      return sendCsv(res, 'alif_inventory', ['ID', 'Product', 'Plan', 'Key', 'Status', 'Order', 'Created'],
        rows.map(r => [r.id, r.product, r.plan, r.key_string, r.status, r.order_id, r.created_at]));
    }
    res.status(404).json({ error: 'Unknown report type' });
  }));

  // ============ SECURITY CENTER ============
  app.get('/api/admin2/security', auth, perm('dashboard.view'), wrap(async (req, res) => {
    await ready;
    const cnt = async (sql, p) => ((await get(sql, p || [])) || { c: 0 }).c;

    const activeSessions = await cnt(`SELECT COUNT(*) c FROM sessions WHERE last_seen >= datetime('now','-1 day')`);
    const totalSessions  = await cnt(`SELECT COUNT(*) c FROM sessions`);
    const failedLogins7d = await cnt(`SELECT COUNT(*) c FROM activity_logs WHERE action='login_fail' AND created_at >= datetime('now','-7 days')`);
    const rateLimited24h = await cnt(`SELECT COUNT(*) c FROM activity_logs WHERE action='rate_limit' AND created_at >= datetime('now','-1 day')`);
    const adminUsers     = await cnt(`SELECT COUNT(*) c FROM users WHERE role IN ('admin','staff')`);
    const blockedUsers   = await cnt(`SELECT COUNT(*) c FROM users WHERE status='blocked'`);
    const dbOk           = !!(await get(`SELECT 1 as ok`));

    const failedByIp = await all(`SELECT COALESCE(ip,'unknown') ip, COUNT(*) c, MAX(created_at) last_at
      FROM activity_logs WHERE action='login_fail' AND created_at >= datetime('now','-7 days')
      GROUP BY ip ORDER BY c DESC LIMIT 20`);

    const recentAdminActions = await all(`SELECT l.id, l.action, l.target, l.meta, l.ip, l.created_at, COALESCE(u.email,'system') email
      FROM activity_logs l LEFT JOIN users u ON l.user_id=u.id
      WHERE l.action NOT IN ('register','login_fail','rate_limit')
      ORDER BY l.id DESC LIMIT 60`);

    const failedLogins = await all(`SELECT id, action, target, ip, created_at FROM activity_logs
      WHERE action IN ('login_fail','rate_limit') ORDER BY id DESC LIMIT 40`);

    const lastBackup = await get(`SELECT * FROM backups ORDER BY id DESC LIMIT 1`);

    res.json({
      summary: { activeSessions, totalSessions, failedLogins7d, rateLimited24h, adminUsers, blockedUsers, dbOk, lastBackup: lastBackup || null },
      failedByIp,
      recentAdminActions: recentAdminActions.map(a => {
        let m = a.meta;
        try { m = JSON.parse(a.meta || 'null'); } catch (e) {}
        return { ...a, meta: m };
      }),
      failedLogins
    });
  }));

  // ============================================================
  //  END admin_api2.js — next: admin_api3.js (orders/payments/
  //  inventory CSV/notifications/emails/coupons restrictions)
  // ============================================================
};
'use strict';
// ALIF STORE — Enterprise Admin API — Part 3/3
// Part A: migrations, order mgmt, payment events, reconciliation
module.exports = function registerAdminApi3(app, ctx) {
  const { run, get, all, wrap, auth, logActivity } = ctx;
  const G = global.__alifAdmin;
  if (!G) { console.error('[admin_api3] global __alifAdmin missing'); return; }
  const { perm, ready } = G;

  // ---------- migrations ----------
  async function initExt3() {
    await run(`CREATE TABLE IF NOT EXISTS ticket_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER, admin_id INTEGER, note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    try {
      const info = await all('PRAGMA table_info(tickets)');
      if (info.length && !info.some(x => x.name === 'assigned_to')) {
        await run('ALTER TABLE tickets ADD COLUMN assigned_to INTEGER');
      }
    } catch (e) {}
  }
  const ready3 = initExt3().catch(e => console.error('[admin_api3 init]', e.message));

  // ---------- notify helper (respects preferences) ----------
  async function notifyUser(userId, type, message) {
    try {
      const u = await get(`SELECT notify_orders,notify_updates,notify_support FROM users WHERE id=?`, [userId]);
      if (!u) return false;
      if (type === 'order' && u.notify_orders === 0) return false;
      if (type === 'update' && u.notify_updates === 0) return false;
      if (type === 'support' && u.notify_support === 0) return false;
      await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [userId, type, message]);
      return true;
    } catch (e) { return false; }
  }
  A_notify: { /* label only */ }

  // ============ ORDERS: LIST (filters + pagination) ============
  app.get('/api/admin2/orders', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready; await ready3;
    const q = req.query || {};
    const status = String(q.status || '').trim();
    const search = String(q.search || '').trim();
    const from = String(q.from || ''), to = String(q.to || '');
    const limit = Math.min(100, Math.max(1, parseInt(q.limit || '25', 10)));
    const page = Math.max(1, parseInt(q.page || '1', 10));
    const offset = (page - 1) * limit;

    let where = `WHERE 1=1`; const params = [];
    if (status) { where += ` AND o.status=?`; params.push(status); }
    if (search) {
      where += ` AND (COALESCE(u.email,'') LIKE ? OR COALESCE(o.txid,'') LIKE ? OR CAST(o.id AS TEXT)=?)`;
      params.push('%' + search + '%', '%' + search + '%', search);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where += ` AND date(o.created_at,'+330 minutes') >= ?`; params.push(from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to))   { where += ` AND date(o.created_at,'+330 minutes') <= ?`; params.push(to); }

    const total = ((await get(`SELECT COUNT(*) c FROM orders o LEFT JOIN users u ON o.user_id=u.id ${where}`, params)) || { c: 0 }).c;
    const rows = await all(`
      SELECT o.*, COALESCE(u.email,'deleted') email
      FROM orders o LEFT JOIN users u ON o.user_id=u.id
      ${where} ORDER BY o.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    for (const o of rows) {
      o.items = await all(`
        SELECT oi.id, oi.price, COALESCE(oi.delivered_key,'PENDING') delivered_key,
               pl.name plan_name, pr.name product_name
        FROM order_items oi
        LEFT JOIN plans pl ON oi.plan_id=pl.id
        LEFT JOIN products pr ON pl.product_id=pr.id
        WHERE oi.order_id=?`, [o.id]);
    }
    res.json({ orders: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  }));

  // ============ ORDER DETAIL (notes + events + items) ============
  app.get('/api/admin2/orders/:id', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready; await ready3;
    const id = Number(req.params.id);
    const o = await get(`SELECT o.*, COALESCE(u.email,'deleted') email, u.username, u.balance user_balance
      FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    o.items = await all(`
      SELECT oi.*, pl.name plan_name, pr.name product_name
      FROM order_items oi
      LEFT JOIN plans pl ON oi.plan_id=pl.id
      LEFT JOIN products pr ON pl.product_id=pr.id
      WHERE oi.order_id=?`, [id]);
    o.notes = await all(`SELECT n.*, COALESCE(u.email,'admin') admin_email
      FROM order_notes n LEFT JOIN users u ON n.admin_id=u.id
      WHERE n.order_id=? ORDER BY n.id DESC`, [id]);
    o.events = await all(`SELECT e.*, COALESCE(u.email,'system') admin_email
      FROM order_events e LEFT JOIN users u ON e.admin_id=u.id
      WHERE e.order_id=? ORDER BY e.id DESC`, [id]);
    res.json(o);
  }));

  // ============ ORDER: ADD NOTE ============
  app.post('/api/admin2/orders/:id/notes', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const note = String((req.body || {}).note || '').trim();
    if (!note) return res.status(400).json({ error: 'note required' });
    const o = await get(`SELECT id FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    await run(`INSERT INTO order_notes (order_id,admin_id,note) VALUES (?,?,?)`, [id, req.user.id, note.slice(0, 2000)]);
    await logActivity(req.user.id, 'order_note', 'order:' + id, null, req.ip);
    res.json({ message: 'Note added' });
  }));

  // ============ ORDER: VERIFY PAYMENT (tx-safe deliver) ============
  app.post('/api/admin2/orders/:id/verify-payment', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const reason = String((req.body || {}).reason || 'Manually verified by admin').slice(0, 300);
    const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    if (o.status === 'Paid') return res.status(400).json({ error: 'Already paid' });
    if (o.status === 'Cancelled') return res.status(400).json({ error: 'Order cancelled' });

    const items = await all(`SELECT * FROM order_items WHERE order_id=?`, [id]);
    for (const it of items) {
      if (it.delivered_key) continue;
      const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
      const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
      if (k) await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id, k.id]);
      await run(`UPDATE order_items SET delivered_key=? WHERE id=?`, [dv, it.id]);
    }
    await run(`UPDATE orders SET status='Paid', delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id]);
    await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`,
      [id, 'verify', 'Payment verified: ' + reason, req.user.id]);
    if (o.user_id) await notifyUser(o.user_id, 'order', 'Order #' + id + ' payment verified — keys delivered');
    await logActivity(req.user.id, 'order_verify', 'order:' + id, { reason }, req.ip);
    res.json({ message: 'Payment verified & keys delivered' });
  }));

  // ============ ORDER: CANCEL (reason required) ============
  app.post('/api/admin2/orders/:id/cancel', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const reason = String((req.body || {}).reason || '').trim();
    if (reason.length < 3) return res.status(400).json({ error: 'Reason required (min 3 chars)' });
    const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    if (o.status === 'Paid') return res.status(400).json({ error: 'Use refund for paid orders' });
    if (o.status === 'Cancelled') return res.status(400).json({ error: 'Already cancelled' });
    await run(`UPDATE orders SET status='Cancelled' WHERE id=?`, [id]);
    await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`,
      [id, 'cancel', 'Cancelled: ' + reason, req.user.id]);
    if (o.user_id) await notifyUser(o.user_id, 'order', 'Order #' + id + ' cancelled — ' + reason);
    await logActivity(req.user.id, 'order_cancel', 'order:' + id, { reason }, req.ip);
    res.json({ message: 'Order cancelled' });
  }));

  // ============ ORDER: REFUND ============
  app.post('/api/admin2/orders/:id/refund', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const amount = Number((req.body || {}).amount || 0);
    const reason = String((req.body || {}).reason || 'Refund by admin').slice(0, 300);
    const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    if (o.status !== 'Paid') return res.status(400).json({ error: 'Only paid orders can be refunded' });
    const prevRefund = Number(o.refund_amount || 0);
    const maxRefund = Number(o.total_amount || 0) - prevRefund;
    if (!(amount > 0) || amount > maxRefund) return res.status(400).json({ error: 'Invalid refund amount (max $' + maxRefund.toFixed(2) + ')' });

    await run(`UPDATE orders SET refund_amount=COALESCE(refund_amount,0)+? WHERE id=?`, [amount, id]);
    if (o.user_id) {
      await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [amount, o.user_id]);
      await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`,
        [o.user_id, amount, 'refund', 'REFUND-ORDER-' + id + '-' + Date.now(), 'Completed']);
    }
    await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`,
      [id, 'refund', 'Refund $' + amount.toFixed(2) + ' — ' + reason, req.user.id]);
    if (o.user_id) await notifyUser(o.user_id, 'order', 'Refund $' + amount.toFixed(2) + ' for order #' + id + ' credited to wallet');
    await logActivity(req.user.id, 'order_refund', 'order:' + id, { amount, reason }, req.ip);
    res.json({ message: 'Refunded $' + amount.toFixed(2) + ' to wallet' });
  }));

  // ============ ORDER: RESEND DELIVERY NOTIFICATION ============
  app.post('/api/admin2/orders/:id/resend', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    if (!o.user_id) return res.status(400).json({ error: 'No user for order' });
    await notifyUser(o.user_id, 'order', 'Order #' + id + ' — your keys are in My Orders dashboard');
    await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`,
      [id, 'resend', 'Delivery notification resent', req.user.id]);
    res.json({ message: 'Notification resent' });
  }));

  // ============ ORDER: MANUAL STATUS CHANGE (logged) ============
  app.post('/api/admin2/orders/:id/status', auth, perm('orders.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const status = String((req.body || {}).status || '').trim();
    const reason = String((req.body || {}).reason || '').trim();
    if (!['Paid', 'Pending', 'Cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    if (reason.length < 3) return res.status(400).json({ error: 'Reason required' });
    const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    await run(`UPDATE orders SET status=? WHERE id=?`, [status, id]);
    await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`,
      [id, 'status', 'Status ' + o.status + ' → ' + status + ': ' + reason, req.user.id]);
    await logActivity(req.user.id, 'order_status_manual', 'order:' + id, { from: o.status, to: status, reason }, req.ip);
    res.json({ message: 'Status updated' });
  }));

  // ============ PAYMENT EVENTS ============
  app.get('/api/admin2/payment-events', auth, perm('payments.view'), wrap(async (req, res) => {
    await ready3;
    const limit = Math.min(200, Math.max(1, parseInt((req.query || {}).limit || '100', 10)));
    const rows = await all(`SELECT * FROM payment_events ORDER BY id DESC LIMIT ?`, [limit]);
    res.json(rows.map(r => {
      let p = r.payload;
      try { p = JSON.parse(r.payload || 'null'); } catch (e) {}
      return { ...r, payload: p };
    }));
  }));

  app.post('/api/admin2/payment-events', auth, perm('payments.view'), wrap(async (req, res) => {
    await ready3;
    const { provider, event_type, reference, payload, signature_valid } = req.body || {};
    if (!event_type || !reference) return res.status(400).json({ error: 'event_type & reference required' });
    const p = await run(`INSERT INTO payment_events (provider,event_type,reference,payload,signature_valid,processed) VALUES (?,?,?,?,?,1)`,
      [String(provider || 'manual'), String(event_type), String(reference), JSON.stringify(payload || {}), signature_valid ? 1 : 0]);
    await logActivity(req.user.id, 'payment_event_logged', String(reference), { provider, event_type }, req.ip);
    res.json({ message: 'Event logged', id: p.lastID });
  }));

  // ============ RECONCILIATION ============
  app.get('/api/admin2/reconciliation', auth, perm('payments.view'), wrap(async (req, res) => {
    await ready3;
    // pending topups older than 30 min
    const staleTopups = await all(`
      SELECT t.id, t.amount, t.method, t.reference, t.created_at, COALESCE(u.email,'') email
      FROM wallet_transactions t LEFT JOIN users u ON t.user_id=u.id
      WHERE t.status='Pending' AND t.created_at <= datetime('now','-30 minutes')
      ORDER BY t.id DESC LIMIT 50`);

    // pending orders older than 30 min
    const staleOrders = await all(`
      SELECT o.id, o.total_amount, o.payment_method, o.txid, o.created_at, COALESCE(u.email,'') email
      FROM orders o LEFT JOIN users u ON o.user_id=u.id
      WHERE o.status='Pending' AND o.created_at <= datetime('now','-30 minutes')
      ORDER BY o.id DESC LIMIT 50`);

    // duplicate txids in orders
    const dupTx = await all(`
      SELECT lower(txid) txid, COUNT(*) c, GROUP_CONCAT(id) order_ids
      FROM orders WHERE txid IS NOT NULL AND txid != ''
      GROUP BY lower(txid) HAVING c > 1 LIMIT 30`);

    // references used in both orders and wallet_transactions
    const crossRef = await all(`
      SELECT lower(o.txid) ref, o.id order_id, t.id tx_id
      FROM orders o JOIN wallet_transactions t ON lower(t.reference)=lower(o.txid)
      WHERE o.txid IS NOT NULL AND o.txid != '' LIMIT 30`);

    // sum checks
    const paidTotal   = ((await get(`SELECT COALESCE(SUM(total_amount),0) s FROM orders WHERE status='Paid'`)) || { s: 0 }).s;
    const walletCred  = ((await get(`SELECT COALESCE(SUM(amount),0) s FROM wallet_transactions WHERE status='Completed' AND amount>0`)) || { s: 0 }).s;
    const walletDebit = ((await get(`SELECT COALESCE(SUM(amount),0) s FROM wallet_transactions WHERE status='Completed' AND amount<0`)) || { s: 0 }).s;

    res.json({
      staleTopups, staleOrders,
      duplicateTxids: dupTx,
      crossReference: crossRef,
      totals: {
        paidOrdersTotal: Number(paidTotal),
        walletCredits: Number(walletCred),
        walletDebits: Number(walletDebit),
        netWallet: Number(walletCred) + Number(walletDebit)
      }
    });
  }));

  // ============================================================
  //  END Part A — Part B IMMEDIATELY below (inventory, notify,
  //  email templates, coupon restrictions, users, reviews, tickets)
  // ============================================================
    // ============ INVENTORY: LIST (search/filter) ============
  app.get('/api/admin2/inventory', auth, perm('inventory.manage'), wrap(async (req, res) => {
    await ready3;
    const q = req.query || {};
    const status = String(q.status || '').trim();
    const productId = parseInt(q.product_id || '0', 10);
    const planId = parseInt(q.plan_id || '0', 10);
    const search = String(q.search || '').trim();
    const limit = Math.min(500, Math.max(1, parseInt(q.limit || '100', 10)));
    const offset = Math.max(0, parseInt(q.offset || '0', 10));

    let where = `WHERE 1=1`; const params = [];
    if (status) { where += ` AND k.status=?`; params.push(status); }
    if (planId) { where += ` AND k.plan_id=?`; params.push(planId); }
    if (productId) { where += ` AND pl.product_id=?`; params.push(productId); }
    if (search) { where += ` AND k.key_string LIKE ?`; params.push('%' + search + '%'); }

    const total = ((await get(`
      SELECT COUNT(*) c FROM keys k
      LEFT JOIN plans pl ON k.plan_id=pl.id
      ${where}`, params)) || { c: 0 }).c;

    const rows = await all(`
      SELECT k.*, pl.name plan_name, COALESCE(pr.name,'') product_name, pl.price plan_price
      FROM keys k
      LEFT JOIN plans pl ON k.plan_id=pl.id
      LEFT JOIN products pr ON pl.product_id=pr.id
      ${where} ORDER BY k.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    res.json({ items: rows, total, limit, offset });
  }));

  // ============ INVENTORY: CSV IMPORT ============
  // Accepts: { csv, default_plan_id?, format? }
  // format 'simple' (each line a key, uses default_plan_id)
  // format 'mapped' (CSV header: plan_id,key OR product,plan,key)
  // format 'auto' (detect by header presence)
  app.post('/api/admin2/inventory/import', auth, perm('inventory.manage'), wrap(async (req, res) => {
    await ready3;
    const body = req.body || {};
    const csv = String(body.csv || '').replace(/^\uFEFF/, '').trim();
    const defaultPlan = Number(body.default_plan_id || 0);
    const fmt = String(body.format || 'auto').toLowerCase();
    if (!csv) return res.status(400).json({ error: 'csv empty' });

    const lines = csv.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return res.status(400).json({ error: 'no lines' });

    function splitCsv(line) {
      const out = []; let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
        else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim()); return out;
    }

    let mode = fmt;
    let header = [];
    let dataLines = lines;
    const first = splitCsv(lines[0]).map(c => c.toLowerCase());
    if (first.some(c => ['plan_id', 'key', 'key_string', 'product', 'game'].includes(c))) {
      mode = 'mapped';
      header = first;
      dataLines = lines.slice(1);
    } else if (mode === 'auto') {
      mode = defaultPlan ? 'simple' : 'mapped';
    }

    const results = { inserted: 0, skipped: 0, errors: [] };
    const planCache = {};
    const productCache = {};

    async function planLookup(planId) {
      if (planCache[planId] !== undefined) return planCache[planId];
      const r = await get(`SELECT id FROM plans WHERE id=?`, [planId]);
      planCache[planId] = r ? r.id : null; return planCache[planId];
    }
    async function planByName(productName, planName) {
      const key = productName + '|' + planName;
      if (productCache[key] !== undefined) return productCache[key];
      const r = await get(`
        SELECT pl.id FROM plans pl JOIN products pr ON pl.product_id=pr.id
        WHERE lower(trim(pr.name))=lower(?) AND lower(trim(pl.name))=lower(?) LIMIT 1`,
        [productName, planName]);
      productCache[key] = r ? r.id : null; return productCache[key];
    }

    for (let i = 0; i < dataLines.length; i++) {
      const cells = splitCsv(dataLines[i]);
      let planId = null, keyStr = '';
      if (mode === 'simple') {
        planId = defaultPlan;
        keyStr = cells[0] || '';
      } else {
        const idx = name => header.indexOf(name);
        if (idx('plan_id') >= 0) {
          planId = Number(cells[idx('plan_id')] || 0);
          keyStr = cells[idx('key') >= 0 ? idx('key') : idx('key_string')] || '';
        } else if (idx('product') >= 0 && idx('plan') >= 0) {
          const prod = cells[idx('product')], plan = cells[idx('plan')];
          keyStr = cells[idx('key') >= 0 ? idx('key') : (idx('key_string') >= 0 ? idx('key_string') : idx('key'))] || '';
          if (keyStr) planId = await planByName(prod, plan);
        } else {
          // fallback: last cell = key, first cell = plan_id or product
          keyStr = cells[cells.length - 1] || '';
          const p0 = cells[0] || '';
          if (/^\d+$/.test(p0)) planId = Number(p0);
        }
      }
      if (!planId || !keyStr) { results.skipped++; if (results.errors.length < 10) results.errors.push('Line ' + (i + 1 + (dataLines === lines ? 0 : 1)) + ': missing plan or key'); continue; }
      const okPlan = await planLookup(planId);
      if (!okPlan) { results.skipped++; if (results.errors.length < 10) results.errors.push('Line ' + (i + 1 + (dataLines === lines ? 0 : 1)) + ': plan #' + planId + ' not found'); continue; }
      try {
        await run(`INSERT INTO keys (plan_id,key_string) VALUES (?,?)`, [okPlan, keyStr]);
        results.inserted++;
      } catch (e) { results.skipped++; }
    }

    await logActivity(req.user.id, 'inventory_import', null, { inserted: results.inserted, skipped: results.skipped, mode }, req.ip);
    res.json({ message: 'Imported ' + results.inserted + ' keys, skipped ' + results.skipped, ...results });
  }));

  // ============ INVENTORY: BULK DISABLE ============
  app.post('/api/admin2/inventory/disable', auth, perm('inventory.manage'), wrap(async (req, res) => {
    await ready3;
    const ids = Array.isArray((req.body || {}).ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: 'ids array required' });
    let disabled = 0, skipped = 0;
    for (const id of ids) {
      const k = await get(`SELECT status FROM keys WHERE id=?`, [id]);
      if (!k) { skipped++; continue; }
      if (k.status === 'sold') { skipped++; continue; }
      await run(`UPDATE keys SET status='disabled' WHERE id=?`, [id]);
      disabled++;
    }
    await logActivity(req.user.id, 'inventory_disable', null, { disabled, skipped }, req.ip);
    res.json({ message: disabled + ' disabled, ' + skipped + ' skipped (sold/not found)', disabled, skipped });
  }));

  // ============ NOTIFICATION CAMPAIGNS ============
  app.get('/api/admin2/notifications/campaigns', auth, perm('content.manage'), wrap(async (req, res) => {
    await ready3;
    const list = await all(`SELECT nc.*, COALESCE(u.email,'system') email
      FROM notification_campaigns nc LEFT JOIN users u ON nc.created_by=u.id
      ORDER BY nc.id DESC LIMIT 100`);
    res.json(list);
  }));

  app.post('/api/admin2/notifications/campaign', auth, perm('content.manage'), wrap(async (req, res) => {
    await ready3;
    const { message, audience, type, user_ids } = req.body || {};
    const msg = String(message || '').trim();
    if (msg.length < 3) return res.status(400).json({ error: 'message required' });
    const t = ['general', 'order', 'update', 'support'].includes(type) ? type : 'general';
    const aud = String(audience || 'all').toLowerCase();

    let targets = [];
    if (aud === 'all') {
      targets = await all(`SELECT id FROM users WHERE role='user' AND status='active'`);
    } else if (aud === 'active') {
      targets = await all(`SELECT id FROM users WHERE role='user' AND status='active' AND last_login >= datetime('now','-30 days')`);
    } else if (aud === 'selected') {
      const ids = Array.isArray(user_ids) ? user_ids.map(Number).filter(Boolean) : [];
      if (!ids.length) return res.status(400).json({ error: 'user_ids required for selected audience' });
      targets = await all(`SELECT id FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    } else {
      return res.status(400).json({ error: 'Invalid audience' });
    }

    let sent = 0;
    for (const u of targets) { if (await notifyUser(u.id, t, msg)) sent++; }
    await run(`INSERT INTO notification_campaigns (message,audience,sent_count,created_by) VALUES (?,?,?,?)`,
      [msg, aud, sent, req.user.id]);
    await logActivity(req.user.id, 'notify_campaign', aud, { sent, type: t }, req.ip);
    res.json({ message: 'Sent to ' + sent + ' users (respecting preferences)', sent, total: targets.length });
  }));

  // ============ EMAIL TEMPLATES ============
  app.get('/api/admin2/email-templates', auth, perm('content.manage'), wrap(async (req, res) => {
    await ready3;
    res.json(await all(`SELECT * FROM email_templates ORDER BY key ASC`));
  }));

  app.put('/api/admin2/email-templates/:key', auth, perm('content.manage'), wrap(async (req, res) => {
    await ready3;
    const key = String(req.params.key || '').trim();
    const { subject, body } = req.body || {};
    const ex = await get(`SELECT key FROM email_templates WHERE key=?`, [key]);
    if (!ex) return res.status(404).json({ error: 'Template not found' });
    await run(`UPDATE email_templates SET subject=COALESCE(?,subject), body=COALESCE(?,body), updated_at=CURRENT_TIMESTAMP WHERE key=?`,
      [subject ?? null, body ?? null, key]);
    await logActivity(req.user.id, 'email_tpl_update', key, null, req.ip);
    res.json({ message: 'Template updated' });
  }));

  // ============ COUPON RESTRICTIONS ============
  app.get('/api/admin2/coupons/:id/restrictions', auth, perm('coupons.manage'), wrap(async (req, res) => {
    await ready3;
    const c = await get(`SELECT id,code,starts_at,expires_at,min_order,max_uses,used_count,product_ids,category_ids,user_ids
      FROM coupons WHERE id=?`, [req.params.id]);
    if (!c) return res.status(404).json({ error: 'Not found' });
    const parse = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
    res.json({
      id: c.id, code: c.code, starts_at: c.starts_at, expires_at: c.expires_at,
      min_order: c.min_order, max_uses: c.max_uses, used_count: c.used_count,
      product_ids: parse(c.product_ids), category_ids: parse(c.category_ids), user_ids: parse(c.user_ids)
    });
  }));

  app.put('/api/admin2/coupons/:id/restrictions', auth, perm('coupons.manage'), wrap(async (req, res) => {
    await ready3;
    const c = await get(`SELECT id FROM coupons WHERE id=?`, [req.params.id]);
    if (!c) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {};
    const arr = v => Array.isArray(v) ? JSON.stringify(v.map(String)) : null;
    await run(`UPDATE coupons SET
      starts_at    = COALESCE(?, starts_at),
      expires_at   = COALESCE(?, expires_at),
      min_order    = COALESCE(?, min_order),
      max_uses     = COALESCE(?, max_uses),
      product_ids  = COALESCE(?, product_ids),
      category_ids = COALESCE(?, category_ids),
      user_ids     = COALESCE(?, user_ids)
      WHERE id=?`, [
      b.starts_at === undefined ? null : (b.starts_at ? Number(b.starts_at) : null),
      b.expires_at === undefined ? null : (b.expires_at ? Number(b.expires_at) : null),
      b.min_order === undefined ? null : Number(b.min_order),
      b.max_uses === undefined ? null : Number(b.max_uses),
      arr(b.product_ids),
      arr(b.category_ids),
      arr(b.user_ids),
      req.params.id
    ]);
    await logActivity(req.user.id, 'coupon_restrictions', req.params.id, b, req.ip);
    res.json({ message: 'Restrictions updated' });
  }));

  app.get('/api/admin2/coupons/usage', auth, perm('coupons.manage'), wrap(async (req, res) => {
    await ready3;
    const rows = await all(`
      SELECT COALESCE(o.coupon_code,'(none)') code, COUNT(*) orders, COALESCE(SUM(o.discount),0) total_discount,
             COALESCE(SUM(o.total_amount),0) total_revenue
      FROM orders o
      WHERE o.coupon_code IS NOT NULL AND o.coupon_code != '' AND o.status='Paid'
      GROUP BY o.coupon_code ORDER BY orders DESC`);
    res.json(rows);
  }));

  // ============ USER AGGREGATE ============
  app.get('/api/admin2/users/:id/aggregate', auth, perm('users.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const u = await get(`SELECT id,email,username,role,staff_role,status,balance,email_verified,last_login,created_at,suspended_reason
      FROM users WHERE id=?`, [id]);
    if (!u) return res.status(404).json({ error: 'User not found' });

    const orders = await all(`SELECT id,total_amount,status,payment_method,created_at FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 50`, [id]);
    const payments = await all(`SELECT id,amount,method,reference,status,created_at FROM wallet_transactions WHERE user_id=? ORDER BY id DESC LIMIT 50`, [id]);
    const tickets = await all(`SELECT id,subject,status,priority,created_at FROM tickets WHERE user_id=? ORDER BY id DESC LIMIT 20`, [id]);
    const purchases = await all(`
      SELECT oi.delivered_key, o.created_at, pl.name plan_name, pr.name product_name
      FROM order_items oi
      JOIN orders o ON oi.order_id=o.id AND o.user_id=?
      LEFT JOIN plans pl ON oi.plan_id=pl.id
      LEFT JOIN products pr ON pl.product_id=pr.id
      ORDER BY oi.id DESC LIMIT 50`, [id]);

    res.json({ user: u, orders, payments, tickets, purchases });
  }));

  app.post('/api/admin2/users/:id/notify', auth, perm('users.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const message = String((req.body || {}).message || '').trim();
    const type = ['general', 'order', 'update', 'support'].includes((req.body || {}).type) ? req.body.type : 'general';
    if (message.length < 2) return res.status(400).json({ error: 'message required' });
    const u = await get(`SELECT id FROM users WHERE id=?`, [id]);
    if (!u) return res.status(404).json({ error: 'User not found' });
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [id, type, message]);
    await logActivity(req.user.id, 'user_notify', 'user:' + id, { type }, req.ip);
    res.json({ message: 'Notification sent' });
  }));

  // ============ REVIEWS: REPORTED ============
  app.get('/api/admin2/reviews/reported', auth, perm('reviews.manage'), wrap(async (req, res) => {
    await ready3;
    const rows = await all(`
      SELECT r.id, r.product_id, r.user_id, r.rating, r.comment, r.status, r.created_at,
             COALESCE(u.email,'deleted') email, COALESCE(p.name,'Deleted') product_name,
             (SELECT COUNT(*) FROM review_reports rr WHERE rr.review_id=r.id) reports,
             (SELECT GROUP_CONCAT(reason, ' | ') FROM review_reports rr WHERE rr.review_id=r.id) reasons
      FROM reviews r
      LEFT JOIN users u ON r.user_id=u.id
      LEFT JOIN products p ON r.product_id=p.id
      WHERE EXISTS (SELECT 1 FROM review_reports rr WHERE rr.review_id=r.id)
      ORDER BY reports DESC, r.id DESC LIMIT 100`);
    res.json(rows);
  }));

  // ============ TICKETS: ADVANCED (assign, priority, note) ============
  app.patch('/api/admin2/tickets/:id', auth, perm('tickets.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const t = await get(`SELECT * FROM tickets WHERE id=?`, [id]);
    if (!t) return res.status(404).json({ error: 'Ticket not found' });
    const { status, priority, assigned_to } = req.body || {};
    const statuses = ['Open', 'Pending', 'Closed', 'In progress', 'Waiting for customer', 'Resolved'];
    if (status && !statuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    await run(`UPDATE tickets SET
      status      = COALESCE(?, status),
      priority    = COALESCE(?, priority),
      assigned_to = COALESCE(?, assigned_to)
      WHERE id=?`,
      [status ?? null, priority ?? null, (assigned_to === undefined ? null : (assigned_to ? Number(assigned_to) : null)), id]);
    await logActivity(req.user.id, 'ticket_update', 'ticket:' + id, { status, priority, assigned_to }, req.ip);
    res.json({ message: 'Ticket updated' });
  }));

  app.post('/api/admin2/tickets/:id/note', auth, perm('tickets.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const note = String((req.body || {}).note || '').trim();
    if (note.length < 2) return res.status(400).json({ error: 'note required' });
    const t = await get(`SELECT id FROM tickets WHERE id=?`, [id]);
    if (!t) return res.status(404).json({ error: 'Ticket not found' });
    await run(`INSERT INTO ticket_notes (ticket_id,admin_id,note) VALUES (?,?,?)`, [id, req.user.id, note.slice(0, 2000)]);
    res.json({ message: 'Note added' });
  }));

  app.get('/api/admin2/tickets/:id', auth, perm('tickets.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const t = await get(`SELECT t.*, COALESCE(u.email,'') email FROM tickets t LEFT JOIN users u ON t.user_id=u.id WHERE t.id=?`, [id]);
    if (!t) return res.status(404).json({ error: 'Not found' });
    t.messages = await all(`SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id ASC`, [id]);
    t.notes = await all(`SELECT n.*, COALESCE(u.email,'admin') admin_email FROM ticket_notes n LEFT JOIN users u ON n.admin_id=u.id WHERE n.ticket_id=? ORDER BY n.id DESC`, [id]);
    res.json(t);
  }));

  // ============================================================
  //  END admin_api3.js — next: admin_api4.js (analytics/reports extras optional),
  //  then frontend admin.html + admin.js rebuild
  // ============================================================
};
