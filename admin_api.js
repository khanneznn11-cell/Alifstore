'use strict';
// ALIF STORE — Enterprise Admin API — Part 1/3
// schema, RBAC, staff & roles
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
      await run(`INSERT OR IGNORE INTO staff_roles (name,label,permissions) VALUES (?,?,?)`, [r.name, r.label, JSON.stringify(r.permissions)]);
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
      await run(`INSERT OR IGNORE INTO email_templates (key,subject,body) VALUES (?,?,?)`, [k, s, b]);
    }
  }
  const ready = initExt().catch(e => console.error('[admin_api init]', e.message));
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

app.get('/api/admin2/me', auth, anyAdmin, wrap(async (req, res) => {
  const u = await get(`SELECT id,email,username,role,staff_role,permissions,status,last_login,avatar FROM users WHERE id=?`, [req.user.id]);
  const roles = await all(`SELECT * FROM staff_roles ORDER BY name ASC`);
  res.json({
    user: u,
    perms: req.perms,
    catalog: PERMS,
    roles: roles.map(r => ({ ...r, permissions: JSON.parse(r.permissions || '[]') }))
  });
}));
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
  await run(`UPDATE staff_roles SET label=COALESCE(?,label), permissions=? WHERE name=?`, [label ?? null, JSON.stringify(clean), name]);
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
  const permsJson = Array.isArray(permissions) ? JSON.stringify(permissions.filter(p => PERMS.includes(p))) : null;
  await run(`UPDATE users SET staff_role=COALESCE(?,staff_role), permissions=COALESCE(?,permissions), status=COALESCE(?,status) WHERE id=?`,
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
  
  global.__alifAdmin = { PERMS, perm, anyAdmin, permsOf, ready, ctx };

  for (const ext of ['./admin_api2', './admin_api3', './admin_api4']) {
    try { require(ext)(app, ctx); }
    catch (e) { if (e && e.code !== 'MODULE_NOT_FOUND') console.error('[admin_api ext]', e.message); }
  }
};
