'use strict';
module.exports = function buildAuth(ctx) {
  const { run, get, jwt, crypto, wrap, JWT_SECRET } = ctx;

  const auth = wrap(async (req, res, next) => {
    const hdr = req.headers.authorization || '';
    const t = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
    if (!t) return res.status(401).json({ error: 'Unauthorized' });
    let p;
    try { p = jwt.verify(t, JWT_SECRET); }
    catch (e) { return res.status(401).json({ error: 'Invalid token' }); }
    const u = await get(`SELECT * FROM users WHERE id=?`, [p.id]);
    if (!u) return res.status(401).json({ error: 'Unauthorized' });
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    if ((p.tv || 0) !== (u.token_version || 0)) return res.status(401).json({ error: 'Session expired' });
    if (p.jti) {
      const s = await get(`SELECT id FROM sessions WHERE id=? AND user_id=?`, [p.jti, u.id]);
      if (!s) return res.status(401).json({ error: 'Session expired' });
      await run(`UPDATE sessions SET last_seen=CURRENT_TIMESTAMP WHERE id=?`, [p.jti]);
    }
    req.user = { id: u.id, email: u.email, role: u.role, jti: p.jti };
    next();
  });

  const isAdmin = wrap(async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    const u = await get(`SELECT id,role,staff_role,permissions,status FROM users WHERE id=?`, [req.user.id]);
    if (!u) return res.status(401).json({ error: 'Unauthorized' });
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    if (u.role === 'admin') return next();
    if (u.role !== 'staff') return res.status(403).json({ error: 'Admin only' });
    const G = global.__alifAdmin;
    if (!G) return res.status(403).json({ error: 'Admin extension not loaded' });
    const perms = await G.permsOf(u);
    const map = [
      [/^\/api\/admin\/products|\/plans|\/keys/, 'products.manage'],
      [/^\/api\/admin\/games/, 'games.manage'],
      [/^\/api\/admin\/categories|\/brands/, 'products.manage'],
      [/^\/api\/admin\/orders|\/approve-order|\/reject-order/, 'orders.manage'],
      [/^\/api\/admin\/topups|\/topup-action/, 'payments.view'],
      [/^\/api\/admin\/users|\/user-status|\/reset-password|\/user-balance|\/user-role/, 'users.manage'],
      [/^\/api\/admin\/coupons/, 'coupons.manage'],
      [/^\/api\/admin\/reviews/, 'reviews.manage'],
      [/^\/api\/admin\/tickets|\/reply-ticket/, 'tickets.manage'],
      [/^\/api\/admin\/settings/, 'settings.manage'],
      [/^\/api\/admin\/updates|\/faqs|\/banners|\/announcements|\/videos/, 'content.manage'],
      [/^\/api\/admin\/payment-methods/, 'settings.manage'],
      [/^\/api\/admin\/staff/, 'staff.manage'],
      [/^\/api\/admin\/backup/, 'staff.manage'],
      [/^\/api\/admin\/activity-logs/, 'dashboard.view'],
      [/^\/api\/admin\/dashboard|\/stats/, 'dashboard.view']
    ];
    for (const [re, p] of map) {
      if (re.test(req.path) && !perms.includes(p)) return res.status(403).json({ error: 'Missing permission: ' + p });
    }
    next();
  });

  const isSuperAdmin = (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Super admin only' });
    next();
  };

  const logActivity = async (userId, action, target, meta, ip) => {
    try {
      await run(`INSERT INTO activity_logs (user_id,action,target,meta,ip) VALUES (?,?,?,?,?)`,
        [userId || null, action, target || null, meta ? JSON.stringify(meta) : null, ip || null]);
    } catch (e) {}
  };

  async function issueSession(u, req) {
    const jti = crypto.randomUUID();
    await run(`INSERT INTO sessions (id,user_id,user_agent,ip) VALUES (?,?,?,?)`,
      [jti, u.id, String(req.headers['user-agent'] || '').slice(0, 240), req.ip || '']);
    await run(`UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?`, [u.id]);
    const token = jwt.sign({ id: u.id, email: u.email, role: u.role, tv: u.token_version || 0, jti }, JWT_SECRET, { expiresIn: '7d' });
    await logActivity(u.id, 'login', null, null, req.ip);
    return { token, email: u.email, role: u.role, user: { id: u.id, email: u.email, username: u.username } };
  }

  return { auth, isAdmin, isSuperAdmin, logActivity, issueSession };
};
