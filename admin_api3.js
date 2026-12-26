'use strict';
// ALIF STORE — Enterprise Admin API — Part 3/3
module.exports = function registerAdminApi3(app, ctx) {
  const { run, get, all, wrap, auth, logActivity } = ctx;
  const G = global.__alifAdmin;
  if (!G) { console.error('[admin_api3] global __alifAdmin missing'); return; }
  const { perm, ready } = G;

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
  const rows = await all(`SELECT o.*, COALESCE(u.email,'deleted') email FROM orders o LEFT JOIN users u ON o.user_id=u.id ${where} ORDER BY o.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  for (const o of rows) {
    o.items = await all(`SELECT oi.id, oi.price, COALESCE(oi.delivered_key,'PENDING') delivered_key, pl.name plan_name, pr.name product_name FROM order_items oi LEFT JOIN plans pl ON oi.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id WHERE oi.order_id=?`, [o.id]);
  }
  res.json({ orders: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
}));

app.get('/api/admin2/orders/:id', auth, perm('orders.manage'), wrap(async (req, res) => {
  await ready; await ready3;
  const id = Number(req.params.id);
  const o = await get(`SELECT o.*, COALESCE(u.email,'deleted') email, u.username, u.balance user_balance FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.id=?`, [id]);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  o.items = await all(`SELECT oi.*, pl.name plan_name, pr.name product_name FROM order_items oi LEFT JOIN plans pl ON oi.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id WHERE oi.order_id=?`, [id]);
  o.notes = await all(`SELECT n.*, COALESCE(u.email,'admin') admin_email FROM order_notes n LEFT JOIN users u ON n.admin_id=u.id WHERE n.order_id=? ORDER BY n.id DESC`, [id]);
  o.events = await all(`SELECT e.*, COALESCE(u.email,'system') admin_email FROM order_events e LEFT JOIN users u ON e.admin_id=u.id WHERE e.order_id=? ORDER BY e.id DESC`, [id]);
  res.json(o);
}));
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
  await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`, [id, 'verify', 'Payment verified: ' + reason, req.user.id]);
  if (o.user_id) await notifyUser(o.user_id, 'order', 'Order #' + id + ' payment verified — keys delivered');
  await logActivity(req.user.id, 'order_verify', 'order:' + id, { reason }, req.ip);
  res.json({ message: 'Payment verified & keys delivered' });
}));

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
  await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`, [id, 'cancel', 'Cancelled: ' + reason, req.user.id]);
  if (o.user_id) await notifyUser(o.user_id, 'order', 'Order #' + id + ' cancelled — ' + reason);
  await logActivity(req.user.id, 'order_cancel', 'order:' + id, { reason }, req.ip);
  res.json({ message: 'Order cancelled' });
}));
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
    await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [o.user_id, amount, 'refund', 'REFUND-ORDER-' + id + '-' + Date.now(), 'Completed']);
  }
  await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`, [id, 'refund', 'Refund $' + amount.toFixed(2) + ' — ' + reason, req.user.id]);
  if (o.user_id) await notifyUser(o.user_id, 'order', 'Refund $' + amount.toFixed(2) + ' for order #' + id + ' credited to wallet');
  await logActivity(req.user.id, 'order_refund', 'order:' + id, { amount, reason }, req.ip);
  res.json({ message: 'Refunded $' + amount.toFixed(2) + ' to wallet' });
}));

app.post('/api/admin2/orders/:id/resend', auth, perm('orders.manage'), wrap(async (req, res) => {
  await ready3;
  const id = Number(req.params.id);
  const o = await get(`SELECT * FROM orders WHERE id=?`, [id]);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!o.user_id) return res.status(400).json({ error: 'No user for order' });
  await notifyUser(o.user_id, 'order', 'Order #' + id + ' — your keys are in My Orders dashboard');
  await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`, [id, 'resend', 'Delivery notification resent', req.user.id]);
  res.json({ message: 'Notification resent' });
}));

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
  await run(`INSERT INTO order_events (order_id,type,message,admin_id) VALUES (?,?,?,?)`, [id, 'status', 'Status ' + o.status + ' → ' + status + ': ' + reason, req.user.id]);
  await logActivity(req.user.id, 'order_status_manual', 'order:' + id, { from: o.status, to: status, reason }, req.ip);
  res.json({ message: 'Status updated' });
}));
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

app.get('/api/admin2/reconciliation', auth, perm('payments.view'), wrap(async (req, res) => {
  await ready3;
  const staleTopups = await all(`SELECT t.id, t.amount, t.method, t.reference, t.created_at, COALESCE(u.email,'') email FROM wallet_transactions t LEFT JOIN users u ON t.user_id=u.id WHERE t.status='Pending' AND t.created_at <= datetime('now','-30 minutes') ORDER BY t.id DESC LIMIT 50`);
  const staleOrders = await all(`SELECT o.id, o.total_amount, o.payment_method, o.txid, o.created_at, COALESCE(u.email,'') email FROM orders o LEFT JOIN users u ON o.user_id=u.id WHERE o.status='Pending' AND o.created_at <= datetime('now','-30 minutes') ORDER BY o.id DESC LIMIT 50`);
  const dupTx = await all(`SELECT lower(txid) txid, COUNT(*) c, GROUP_CONCAT(id) order_ids FROM orders WHERE txid IS NOT NULL AND txid != '' GROUP BY lower(txid) HAVING c > 1 LIMIT 30`);
  const crossRef = await all(`SELECT lower(o.txid) ref, o.id order_id, t.id tx_id FROM orders o JOIN wallet_transactions t ON lower(t.reference)=lower(o.txid) WHERE o.txid IS NOT NULL AND o.txid != '' LIMIT 30`);
  const paidTotal   = ((await get(`SELECT COALESCE(SUM(total_amount),0) s FROM orders WHERE status='Paid'`)) || { s: 0 }).s;
  const walletCred  = ((await get(`SELECT COALESCE(SUM(amount),0) s FROM wallet_transactions WHERE status='Completed' AND amount>0`)) || { s: 0 }).s;
  const walletDebit = ((await get(`SELECT COALESCE(SUM(amount),0) s FROM wallet_transactions WHERE status='Completed' AND amount<0`)) || { s: 0 }).s;
  res.json({ staleTopups, staleOrders, duplicateTxids: dupTx, crossReference: crossRef,
    totals: { paidOrdersTotal: Number(paidTotal), walletCredits: Number(walletCred), walletDebits: Number(walletDebit), netWallet: Number(walletCred) + Number(walletDebit) } });
}));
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
  const total = ((await get(`SELECT COUNT(*) c FROM keys k LEFT JOIN plans pl ON k.plan_id=pl.id ${where}`, params)) || { c: 0 }).c;
  const rows = await all(`SELECT k.*, pl.name plan_name, COALESCE(pr.name,'') product_name, pl.price plan_price FROM keys k LEFT JOIN plans pl ON k.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id ${where} ORDER BY k.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ items: rows, total, limit, offset });
}));

app.post('/api/admin2/inventory/disable', auth, perm('inventory.manage'), wrap(async (req, res) => {
  await ready3;
  const ids = Array.isArray((req.body || {}).ids) ? req.body.ids : [];
  if (!ids.length) return res.status(400).json({ error: 'ids array required' });
  let disabled = 0, skipped = 0;
  for (const id of ids) {
    const k = await get(`SELECT status FROM keys WHERE id=?`, [id]);
    if (!k || k.status === 'sold') { skipped++; continue; }
    await run(`UPDATE keys SET status='disabled' WHERE id=?`, [id]);
    disabled++;
  }
  await logActivity(req.user.id, 'inventory_disable', null, { disabled, skipped }, req.ip);
  res.json({ message: disabled + ' disabled, ' + skipped + ' skipped (sold/not found)', disabled, skipped });
}));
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

  let mode = fmt, header = [], dataLines = lines;
  const first = splitCsv(lines[0]).map(c => c.toLowerCase());
  if (first.some(c => ['plan_id', 'key', 'key_string', 'product', 'game'].includes(c))) {
    mode = 'mapped'; header = first; dataLines = lines.slice(1);
  } else if (mode === 'auto') {
    mode = defaultPlan ? 'simple' : 'mapped';
  }

  const results = { inserted: 0, skipped: 0, errors: [] };
  const planCache = {}, productCache = {};
  async function planLookup(planId) {
    if (planCache[planId] !== undefined) return planCache[planId];
    const r = await get(`SELECT id FROM plans WHERE id=?`, [planId]);
    planCache[planId] = r ? r.id : null; return planCache[planId];
  }
  async function planByName(productName, planName) {
    const key = productName + '|' + planName;
    if (productCache[key] !== undefined) return productCache[key];
    const r = await get(`SELECT pl.id FROM plans pl JOIN products pr ON pl.product_id=pr.id WHERE lower(trim(pr.name))=lower(?) AND lower(trim(pl.name))=lower(?) LIMIT 1`, [productName, planName]);
    productCache[key] = r ? r.id : null; return productCache[key];
  }

  for (let i = 0; i < dataLines.length; i++) {
    const cells = splitCsv(dataLines[i]);
    let planId = null, keyStr = '';
    if (mode === 'simple') { planId = defaultPlan; keyStr = cells[0] || ''; }
    else {
      const idx = name => header.indexOf(name);
      if (idx('plan_id') >= 0) {
        planId = Number(cells[idx('plan_id')] || 0);
        keyStr = cells[idx('key') >= 0 ? idx('key') : idx('key_string')] || '';
      } else if (idx('product') >= 0 && idx('plan') >= 0) {
        const prod = cells[idx('product')], plan = cells[idx('plan')];
        keyStr = cells[idx('key') >= 0 ? idx('key') : (idx('key_string') >= 0 ? idx('key_string') : idx('key'))] || '';
        if (keyStr) planId = await planByName(prod, plan);
      } else {
        keyStr = cells[cells.length - 1] || '';
        const p0 = cells[0] || '';
        if (/^\d+$/.test(p0)) planId = Number(p0);
      }
    }
    if (!planId || !keyStr) { results.skipped++; if (results.errors.length < 10) results.errors.push('Line ' + (i + 1) + ': missing plan or key'); continue; }
    const okPlan = await planLookup(planId);
    if (!okPlan) { results.skipped++; if (results.errors.length < 10) results.errors.push('Line ' + (i + 1) + ': plan #' + planId + ' not found'); continue; }
    try { await run(`INSERT INTO keys (plan_id,key_string) VALUES (?,?)`, [okPlan, keyStr]); results.inserted++; }
    catch (e) { results.skipped++; }
  }
  await logActivity(req.user.id, 'inventory_import', null, { inserted: results.inserted, skipped: results.skipped, mode }, req.ip);
  res.json({ message: 'Imported ' + results.inserted + ' keys, skipped ' + results.skipped, ...results });
}));
  app.get('/api/admin2/notifications/campaigns', auth, perm('content.manage'), wrap(async (req, res) => {
  await ready3;
  const list = await all(`SELECT nc.*, COALESCE(u.email,'system') email FROM notification_campaigns nc LEFT JOIN users u ON nc.created_by=u.id ORDER BY nc.id DESC LIMIT 100`);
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
  if (aud === 'all') targets = await all(`SELECT id FROM users WHERE role='user' AND status='active'`);
  else if (aud === 'active') targets = await all(`SELECT id FROM users WHERE role='user' AND status='active' AND last_login >= datetime('now','-30 days')`);
  else if (aud === 'selected') {
    const ids = Array.isArray(user_ids) ? user_ids.map(Number).filter(Boolean) : [];
    if (!ids.length) return res.status(400).json({ error: 'user_ids required for selected audience' });
    targets = await all(`SELECT id FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  } else return res.status(400).json({ error: 'Invalid audience' });
  let sent = 0;
  for (const u of targets) { if (await notifyUser(u.id, t, msg)) sent++; }
  await run(`INSERT INTO notification_campaigns (message,audience,sent_count,created_by) VALUES (?,?,?,?)`, [msg, aud, sent, req.user.id]);
  await logActivity(req.user.id, 'notify_campaign', aud, { sent, type: t }, req.ip);
  res.json({ message: 'Sent to ' + sent + ' users (respecting preferences)', sent, total: targets.length });
}));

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
  await run(`UPDATE email_templates SET subject=COALESCE(?,subject), body=COALESCE(?,body), updated_at=CURRENT_TIMESTAMP WHERE key=?`, [subject ?? null, body ?? null, key]);
  await logActivity(req.user.id, 'email_tpl_update', key, null, req.ip);
  res.json({ message: 'Template updated' });
}));
  app.get('/api/admin2/coupons/:id/restrictions', auth, perm('coupons.manage'), wrap(async (req, res) => {
  await ready3;
  const c = await get(`SELECT id,code,starts_at,expires_at,min_order,max_uses,used_count,product_ids,category_ids,user_ids FROM coupons WHERE id=?`, [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const parse = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  res.json({ id: c.id, code: c.code, starts_at: c.starts_at, expires_at: c.expires_at, min_order: c.min_order, max_uses: c.max_uses, used_count: c.used_count, product_ids: parse(c.product_ids), category_ids: parse(c.category_ids), user_ids: parse(c.user_ids) });
}));

app.put('/api/admin2/coupons/:id/restrictions', auth, perm('coupons.manage'), wrap(async (req, res) => {
  await ready3;
  const c = await get(`SELECT id FROM coupons WHERE id=?`, [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const b = req.body || {};
  const arr = v => Array.isArray(v) ? JSON.stringify(v.map(String)) : null;
  await run(`UPDATE coupons SET starts_at=COALESCE(?,starts_at), expires_at=COALESCE(?,expires_at), min_order=COALESCE(?,min_order), max_uses=COALESCE(?,max_uses), product_ids=COALESCE(?,product_ids), category_ids=COALESCE(?,category_ids), user_ids=COALESCE(?,user_ids) WHERE id=?`,
    [b.starts_at === undefined ? null : (b.starts_at ? Number(b.starts_at) : null),
     b.expires_at === undefined ? null : (b.expires_at ? Number(b.expires_at) : null),
     b.min_order === undefined ? null : Number(b.min_order),
     b.max_uses === undefined ? null : Number(b.max_uses),
     arr(b.product_ids), arr(b.category_ids), arr(b.user_ids), req.params.id]);
  await logActivity(req.user.id, 'coupon_restrictions', req.params.id, b, req.ip);
  res.json({ message: 'Restrictions updated' });
}));

app.get('/api/admin2/coupons/usage', auth, perm('coupons.manage'), wrap(async (req, res) => {
  await ready3;
  const rows = await all(`SELECT COALESCE(o.coupon_code,'(none)') code, COUNT(*) orders, COALESCE(SUM(o.discount),0) total_discount, COALESCE(SUM(o.total_amount),0) total_revenue FROM orders o WHERE o.coupon_code IS NOT NULL AND o.coupon_code != '' AND o.status='Paid' GROUP BY o.coupon_code ORDER BY orders DESC`);
  res.json(rows);
}));
  app.get('/api/admin2/users/:id/aggregate', auth, perm('users.manage'), wrap(async (req, res) => {
  await ready3;
  const id = Number(req.params.id);
  const u = await get(`SELECT id,email,username,role,staff_role,status,balance,email_verified,last_login,created_at,suspended_reason FROM users WHERE id=?`, [id]);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const orders = await all(`SELECT id,total_amount,status,payment_method,created_at FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 50`, [id]);
  const payments = await all(`SELECT id,amount,method,reference,status,created_at FROM wallet_transactions WHERE user_id=? ORDER BY id DESC LIMIT 50`, [id]);
  const tickets = await all(`SELECT id,subject,status,priority,created_at FROM tickets WHERE user_id=? ORDER BY id DESC LIMIT 20`, [id]);
  const purchases = await all(`SELECT oi.delivered_key, o.created_at, pl.name plan_name, pr.name product_name FROM order_items oi JOIN orders o ON oi.order_id=o.id AND o.user_id=? LEFT JOIN plans pl ON oi.plan_id=pl.id LEFT JOIN products pr ON pl.product_id=pr.id ORDER BY oi.id DESC LIMIT 50`, [id]);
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

app.get('/api/admin2/reviews/reported', auth, perm('reviews.manage'), wrap(async (req, res) => {
  await ready3;
  const rows = await all(`SELECT r.id, r.product_id, r.user_id, r.rating, r.comment, r.status, r.created_at, COALESCE(u.email,'deleted') email, COALESCE(p.name,'Deleted') product_name, (SELECT COUNT(*) FROM review_reports rr WHERE rr.review_id=r.id) reports, (SELECT GROUP_CONCAT(reason, ' | ') FROM review_reports rr WHERE rr.review_id=r.id) reasons FROM reviews r LEFT JOIN users u ON r.user_id=u.id LEFT JOIN products p ON r.product_id=p.id WHERE EXISTS (SELECT 1 FROM review_reports rr WHERE rr.review_id=r.id) ORDER BY reports DESC, r.id DESC LIMIT 100`);
  res.json(rows);
}));
    app.patch('/api/admin2/tickets/:id', auth, perm('tickets.manage'), wrap(async (req, res) => {
    await ready3;
    const id = Number(req.params.id);
    const t = await get(`SELECT * FROM tickets WHERE id=?`, [id]);
    if (!t) return res.status(404).json({ error: 'Ticket not found' });
    const { status, priority, assigned_to } = req.body || {};
    const statuses = ['Open', 'Pending', 'Closed', 'In progress', 'Waiting for customer', 'Resolved'];
    if (status && !statuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    await run(`UPDATE tickets SET status=COALESCE(?,status), priority=COALESCE(?,priority), assigned_to=COALESCE(?,assigned_to) WHERE id=?`,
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
};
