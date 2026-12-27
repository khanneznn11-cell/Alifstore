'use strict';
// ALIF STORE — Enterprise Admin API — Part 2/3
// Analytics (date filters + charts), CSV reports, security center
module.exports = function registerAdminApi2(app, ctx) {
  const { run, get, all, wrap, auth } = ctx;
  const G = global.__alifAdmin;
  if (!G) { console.error('[admin_api2] global __alifAdmin missing'); return; }
  const { perm, ready } = G;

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
    else if (r === 'all') from = istDate(-89);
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
    const outOfStock      = (await g1(`SELECT COUNT(*) c FROM products p WHERE p.status='active' AND NOT EXISTS (SELECT 1 FROM plans pl JOIN keys k ON k.plan_id=pl.id AND k.status='available' WHERE pl.product_id=p.id)`)).c;
    const availableKeys   = (await g1(`SELECT COUNT(*) c FROM keys WHERE status='available'`)).c;

    const pendingPayments = (await g1(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Pending'`)).c;
    const failedPayments  = (await g1(`SELECT COUNT(*) c FROM wallet_transactions WHERE status='Rejected'`)).c;
    const openTickets     = (await g1(`SELECT COUNT(*) c FROM tickets WHERE status IN ('Open','Pending')`)).c;
    const avgOrderValue   = Number(total.c) > 0 ? Number(total.s) / Number(total.c) : 0;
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
      const rows = await all(`SELECT date(created_at,'+330 minutes') d, COUNT(*) c, COALESCE(SUM(total_amount),0) s FROM orders WHERE status='Paid' AND date(created_at,'+330 minutes') BETWEEN ? AND ? GROUP BY d ORDER BY d`, [b.from, b.to]);
      return sendCsv(res, 'alif_revenue_' + b.from + '_' + b.to, ['Date','Paid Orders','Revenue USD'], rows.map(r => [r.d, r.c, Number(r.s).toFixed(2)]));
    }
    if (type === 'orders') {
      const rows = await all(`SELECT o.id, COALESCE(u.email,'deleted') email, o.total_amount, o.status, o.payment_method, COALESCE(o.txid,'') txid, o.created_at FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE date(o.created_at,'+330 minutes') BETWEEN ? AND ? ORDER BY o.id DESC`, [b.from, b.to]);
      return sendCsv(res, 'alif_orders_' + b.from + '_' + b.to, ['ID','User','Amount','Status','Method','TXID','Created'], rows.map(r => [r.id, r.email, r.total_amount, r.status, r.payment_method, r.txid, r.created_at]));
    }
    if (type === 'products') {
      const rows = await all(`SELECT p.id, p.name, p.category, p.version, p.status, (SELECT COUNT(*) FROM plans pl WHERE pl.product_id=p.id) plans, (SELECT COALESCE(MIN(pl.price),0) FROM plans pl WHERE pl.product_id=p.id) min_price, (SELECT COUNT(*) FROM plans pl JOIN keys k ON k.plan_id=pl.id AND k.status='available' WHERE pl.product_id=p.id) stock FROM products p ORDER BY p.id DESC`);
      return sendCsv(res, 'alif_products', ['ID','Name','Game','Version','Status','Plans','Min Price','Available Keys'], rows.map(r => [r.id, r.name, r.category, r.version, r.status, r.plans, r.min_price, r.stock]));
    }
    if (type === 'games') {
      const rows = await all(`SELECT g.id, g.name, COALESCE(g.status,'active') status, (SELECT COUNT(*) FROM products p WHERE p.game_id=g.id OR lower(p.category)=lower(g.name)) products FROM games g ORDER BY g.id`);
      return sendCsv(res, 'alif_games', ['ID','Name','Status','Products'], rows.map(r => [r.id, r.name, r.status, r.products]));
    }
    if (type === 'categories') {
      const rows = await all(`SELECT id, name, COALESCE(sort,0) sort FROM categories ORDER BY sort, name`);
      return sendCsv(res, 'alif_categories', ['ID','Name','Sort'], rows.map(r => [r.id, r.name, r.sort]));
    }
    if (type === 'customers') {
      const rows = await all(`SELECT u.id, u.email, COALESCE(u.username,'') username, u.status, u.balance, u.created_at, (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) orders, (SELECT COALESCE(SUM(total_amount),0) FROM orders o WHERE o.user_id=u.id AND o.status='Paid') spent FROM users u WHERE u.role='user' ORDER BY u.id DESC`);
      return sendCsv(res, 'alif_customers', ['ID','Email','Username','Status','Balance','Orders','Spent','Created'], rows.map(r => [r.id, r.email, r.username, r.status, r.balance, r.orders, r.spent, r.created_at]));
    }
    if (type === 'coupons') {
      const rows = await all(`SELECT code, type, value, min_order, max_uses, used_count, enabled FROM coupons ORDER BY id DESC`);
      return sendCsv(res, 'alif_coupons', ['Code','Type','Value','Min Order','Max Uses','Used','Enabled'], rows.map(r => [r.code, r.type, r.value, r.min_order, r.max_uses, r.used_count, r.enabled ? 'yes' : 'no']));
    }
    if (type === 'payments') {
      const rows = await all(`SELECT t.id, COALESCE(u.email,'') email, t.amount, t.method, t.reference, t.status, t.created_at FROM wallet_transactions t LEFT JOIN users u ON t.user_id=u.id WHERE date(t.created_at,'+330 minutes') BETWEEN ? AND ? ORDER BY t.id DESC`, [b.from, b.to]);
      return sendCsv(res, 'alif_payments_' + b.from + '_' + b.to, ['ID','User','Amount','Method','Reference','Status','Created'], rows.map(r => [r.id, r.email, r.amount, r.method, r.reference, r.status, r.created_at]));
    }
    if (type === 'inventory') {
      const rows = await all(`SELECT k.id, COALESCE(pr.name,'') product, COALESCE(pl.name,'') plan, k.key_string, k.status, COALESCE(k.order_id,'') order_id, k.created_at FROM keys k LEFT JOIN plans pl ON k.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id ORDER BY k.id DESC LIMIT 5000`);
      return sendCsv(res, 'alif_inventory', ['ID','Product','Plan','Key','Status','Order','Created'], rows.map(r => [r.id, r.product, r.plan, r.key_string, r.status, r.order_id, r.created_at]));
    }
    res.status(404).json({ error: 'Unknown report type' });
  }));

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
    const failedByIp = await all(`SELECT COALESCE(ip,'unknown') ip, COUNT(*) c, MAX(created_at) last_at FROM activity_logs WHERE action='login_fail' AND created_at >= datetime('now','-7 days') GROUP BY ip ORDER BY c DESC LIMIT 20`);
    const recentAdminActions = await all(`SELECT l.id, l.action, l.target, l.meta, l.ip, l.created_at, COALESCE(u.email,'system') email FROM activity_logs l LEFT JOIN users u ON l.user_id=u.id WHERE l.action NOT IN ('register','login_fail','rate_limit') ORDER BY l.id DESC LIMIT 60`);
    const failedLogins = await all(`SELECT id, action, target, ip, created_at FROM activity_logs WHERE action IN ('login_fail','rate_limit') ORDER BY id DESC LIMIT 40`);
    const lastBackup = await get(`SELECT * FROM backups ORDER BY id DESC LIMIT 1`);
    res.json({
      summary: { activeSessions, totalSessions, failedLogins7d, rateLimited24h, adminUsers, blockedUsers, dbOk, lastBackup: lastBackup || null },
      failedByIp,
      recentAdminActions: recentAdminActions.map(a => { let m = a.meta; try { m = JSON.parse(a.meta || 'null'); } catch (e) {} return { ...a, meta: m }; }),
      failedLogins
    });
  }));
};
