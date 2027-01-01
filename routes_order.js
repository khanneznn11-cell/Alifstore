'use strict';
module.exports = function registerOrderRoutes(app, ctx) {
  const { run, get, all, wrap, auth, tx, crypto, sha256, logActivity } = ctx;

  async function getRate() {
    try { const r = await get(`SELECT value FROM settings WHERE key='usd_to_inr'`); return parseFloat(r && r.value) || 84; }
    catch (e) { return 84; }
  }
  async function notifyAdmin(text) {
    try { if (ctx.notifyAdminTelegram) ctx.notifyAdminTelegram(text); } catch (e) {}
  }

  app.get('/api/cart', auth, wrap(async (req, res) => {
    const rows = await all(`
      SELECT c.id, c.quantity, p.id as plan_id, p.name as plan_name, p.price,
             pr.id as product_id, pr.name as product_name, pr.img
      FROM cart c JOIN plans p ON c.plan_id=p.id JOIN products pr ON p.product_id=pr.id
      WHERE c.user_id=?`, [req.user.id]);
    const subtotal = rows.reduce((s, r) => s + Number(r.price) * Number(r.quantity), 0);
    res.json({ items: rows, subtotal: Math.round(subtotal * 100) / 100 });
  }));

  app.post('/api/cart', auth, wrap(async (req, res) => {
    const plan_id = Number((req.body || {}).plan_id);
    if (!plan_id) return res.status(400).json({ error: 'plan_id required' });
    const plan = await get(`SELECT * FROM plans WHERE id=?`, [plan_id]);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    const ex = await get(`SELECT * FROM cart WHERE user_id=? AND plan_id=?`, [req.user.id, plan_id]);
    if (ex) await run(`UPDATE cart SET quantity=quantity+1 WHERE id=?`, [ex.id]);
    else await run(`INSERT INTO cart (user_id,plan_id) VALUES (?,?)`, [req.user.id, plan_id]);
    res.json({ message: 'Added' });
  }));

  app.patch('/api/cart/:id', auth, wrap(async (req, res) => {
    const q = Math.max(1, Math.min(99, parseInt((req.body || {}).quantity || 1, 10)));
    await run(`UPDATE cart SET quantity=? WHERE id=? AND user_id=?`, [q, req.params.id, req.user.id]);
    res.json({ message: 'Updated' });
  }));

  app.delete('/api/cart/:id', auth, wrap(async (req, res) => {
    await run(`DELETE FROM cart WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
    res.json({ message: 'Removed' });
  }));

  app.post('/api/coupon', auth, wrap(async (req, res) => {
    const code = String((req.body || {}).code || '').toUpperCase().trim();
    const c = await get(`SELECT * FROM coupons WHERE code=? AND enabled=1`, [code]);
    if (!c) return res.status(400).json({ error: 'Invalid coupon' });
    if (Number(c.used_count) >= Number(c.max_uses)) return res.status(400).json({ error: 'Limit reached' });
    if (c.expires_at && c.expires_at < Date.now()) return res.status(400).json({ error: 'Coupon expired' });
    if (c.starts_at && c.starts_at > Date.now()) return res.status(400).json({ error: 'Coupon not started' });
    if (typeof global.couponUsable === 'function' && !(await global.couponUsable(c, req.user.id))) return res.status(400).json({ error: 'Coupon not applicable to your cart' });
    const cart = await all(`SELECT c.quantity, p.price FROM cart c JOIN plans p ON c.plan_id=p.id WHERE c.user_id=?`, [req.user.id]);
    const subtotal = cart.reduce((s, it) => s + Number(it.price) * Number(it.quantity), 0);
    if (subtotal < Number(c.min_order)) return res.status(400).json({ error: 'Min $' + c.min_order });
    const disc = c.type === 'percent' ? subtotal * (Number(c.value) / 100) : Number(c.value);
    res.json({ discount: Math.round(disc * 100) / 100, new_total: Math.round(Math.max(0, subtotal - disc) * 100) / 100 });
  }));

  app.get('/api/wallet', auth, wrap(async (req, res) => {
    const u = await get(`SELECT balance FROM users WHERE id=?`, [req.user.id]);
    const txs = await all(`SELECT * FROM wallet_transactions WHERE user_id=? ORDER BY id DESC LIMIT 50`, [req.user.id]);
    res.json({ balance: u.balance || 0, transactions: txs });
  }));

  app.post('/api/wallet/topup', auth, wrap(async (req, res) => {
    const amount = Number((req.body || {}).amount || 0);
    const method = String((req.body || {}).method || '').toLowerCase();
    const reference = String((req.body || {}).reference || '').trim();
    if (!(amount >= 1 && amount <= 10000)) return res.status(400).json({ error: 'Amount $1 - $10000' });
    if (!reference || reference.length < 4) return res.status(400).json({ error: 'Reference required' });
    if (await get(`SELECT id FROM wallet_transactions WHERE lower(reference)=?`, [reference.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });
    const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [method]);
    if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
    let auto = false;
    if (pm.type === 'auto' && method === 'usdt_trc20' && typeof ctx.verifyUsdt === 'function') {
      auto = await ctx.verifyUsdt(reference, amount);
      if (!auto) return res.status(400).json({ error: 'TXID not verified' });
    }
    const status = auto ? 'Completed' : 'Pending';
    await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [req.user.id, amount, method, reference, status]);
    if (auto) {
      await run(`UPDATE users SET balance=COALESCE(balance,0)+? WHERE id=?`, [amount, req.user.id]);
      await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [req.user.id, 'wallet', 'Wallet credited +$' + amount.toFixed(2)]);
      return res.json({ message: 'Wallet credited +$' + amount.toFixed(2), status: 'Completed' });
    }
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [req.user.id, 'wallet', 'Top-up $' + amount.toFixed(2) + ' (' + pm.name + ') submitted — awaiting approval']);
    await notifyAdmin('💰 <b>Top-up request</b>\n👤 ' + req.user.email + '\n💵 $' + amount.toFixed(2) + ' via ' + (pm.name || method) + '\n🔑 Ref: <code>' + reference.slice(0, 80) + '</code>\n\n👉 ' + (process.env.APP_URL || 'https://alifstore.onrender.com') + '/admin.html');
    res.json({ message: 'Top-up submitted — pending ' + pm.name + ' approval', status: 'Pending' });
  }));

  app.post('/api/checkout', auth, wrap(async (req, res) => {
    const methodCode = String((req.body || {}).method || 'usdt_trc20').toLowerCase();
    const couponInput = String((req.body || {}).coupon_code || '').toUpperCase().trim();
    const ref = String((req.body || {}).reference || (req.body || {}).txid || '').trim();
    const cart = await all(`SELECT c.plan_id, c.quantity, p.price FROM cart c JOIN plans p ON c.plan_id=p.id WHERE c.user_id=?`, [req.user.id]);
    if (!cart.length) return res.status(400).json({ error: 'Cart empty' });
    const rate = await getRate();
    let subtotal = cart.reduce((s, it) => s + Number(it.price) * Number(it.quantity), 0);
    let total = subtotal, appliedCoupon = null, discount = 0;
    if (couponInput) {
      const c = await get(`SELECT * FROM coupons WHERE code=? AND enabled=1`, [couponInput]);
      if (c && Number(c.used_count) < Number(c.max_uses) &&
          (!c.starts_at || c.starts_at < Date.now()) &&
          (!c.expires_at || c.expires_at > Date.now()) &&
          total >= Number(c.min_order) &&
          (typeof global.couponUsable !== 'function' || await global.couponUsable(c, req.user.id))) {
        discount = c.type === 'percent' ? total * (Number(c.value) / 100) : Number(c.value);
        total = Math.max(0, total - discount);
        appliedCoupon = c.code;
      }
    }
    total = Math.round(total * 100) / 100; subtotal = Math.round(subtotal * 100) / 100; discount = Math.round(discount * 100) / 100;
    const totalInr = Math.round(total * rate);
    if (!(total > 0)) return res.status(400).json({ error: 'Invalid order total' });

    if (methodCode === 'wallet') {
      try {
        const orderId = await tx(async () => {
          const deduct = await run(`UPDATE users SET balance=balance-? WHERE id=? AND balance>=?`, [total, req.user.id, total]);
          if (!deduct.changes) throw new Error('INSUFFICIENT');
          const o = await run(`INSERT INTO orders (user_id,total_amount,total_inr,subtotal,discount,coupon_code,txid,status,payment_method,delivered_at) VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`,
            [req.user.id, total, totalInr, subtotal, discount, appliedCoupon, 'WALLET-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'), 'Paid', 'wallet']);
          const id = o.lastID;
          for (const it of cart) for (let q = 0; q < it.quantity; q++) {
            const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
            const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
            if (k) await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id, k.id]);
            await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`, [id, it.plan_id, it.price, dv]);
          }
          if (appliedCoupon) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [appliedCoupon]);
          await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
          await run(`INSERT INTO wallet_transactions (user_id,amount,method,reference,status) VALUES (?,?,?,?,?)`, [req.user.id, -total, 'wallet', 'ORDER-' + id, 'Completed']);
          return id;
        });
        await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [req.user.id, 'order', 'Order #' + orderId + ' paid from wallet — keys delivered']);
        await notifyAdmin('💳 <b>Wallet order #' + orderId + '</b>\n👤 ' + req.user.email + '\n💰 $' + total.toFixed(2) + ' (≈₹' + totalInr + ')\n✅ Auto-paid · keys delivered\n\n👉 ' + (process.env.APP_URL || 'https://alifstore.onrender.com') + '/admin.html');
        return res.json({ message: 'Paid with wallet — keys delivered!', orderId, status: 'Paid', total });
      } catch (e) {
        if (e.message === 'INSUFFICIENT') return res.status(400).json({ error: 'Insufficient wallet balance' });
        throw e;
      }
    }

    const pm = await get(`SELECT * FROM payment_methods WHERE code=? AND enabled=1`, [methodCode]);
    if (!pm) return res.status(400).json({ error: 'Payment method unavailable' });
    if (!ref) return res.status(400).json({ error: 'Payment reference required' });
    if (await get(`SELECT id FROM orders WHERE lower(txid)=?`, [ref.toLowerCase()])) return res.status(400).json({ error: 'Reference already used' });
    let auto = false;
    if (pm.type === 'auto') {
      if (methodCode !== 'usdt_trc20') return res.status(400).json({ error: 'Auto verify not configured' });
      auto = typeof ctx.verifyUsdt === 'function' ? await ctx.verifyUsdt(ref, total) : false;
      if (!auto) return res.status(400).json({ error: 'Payment not verified — TXID not found, not credited, or insufficient' });
    } else if (ref.length < 6 || ref.length > 200) return res.status(400).json({ error: 'Reference 6-200 chars' });

    const orderId = await tx(async () => {
      const o = await run(`INSERT INTO orders (user_id,total_amount,total_inr,subtotal,discount,coupon_code,txid,status,payment_method${auto ? ',delivered_at' : ''}) VALUES (?,?,?,?,?,?,?,?,?${auto ? ',CURRENT_TIMESTAMP' : ''})`,
        [req.user.id, total, totalInr, subtotal, discount, appliedCoupon, ref, auto ? 'Paid' : 'Pending', methodCode]);
      const id = o.lastID;
      for (const it of cart) for (let q = 0; q < it.quantity; q++) {
        if (auto) {
          const k = await get(`SELECT id,key_string FROM keys WHERE plan_id=? AND status='available' LIMIT 1`, [it.plan_id]);
          const dv = k ? k.key_string : 'OUT-OF-STOCK-CONTACT-ADMIN';
          if (k) await run(`UPDATE keys SET status='sold',order_id=?,delivered_at=CURRENT_TIMESTAMP WHERE id=?`, [id, k.id]);
          await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,?)`, [id, it.plan_id, it.price, dv]);
        } else {
          await run(`INSERT INTO order_items (order_id,plan_id,price,delivered_key) VALUES (?,?,?,NULL)`, [id, it.plan_id, it.price]);
        }
      }
      if (appliedCoupon) await run(`UPDATE coupons SET used_count=used_count+1 WHERE code=?`, [appliedCoupon]);
      await run(`DELETE FROM cart WHERE user_id=?`, [req.user.id]);
      return id;
    });
    await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [req.user.id, 'order', auto ? ('Order #' + orderId + ' paid — keys delivered') : ('Order #' + orderId + ' submitted — awaiting ' + pm.name + ' approval')]);
    await logActivity(req.user.id, 'checkout', 'order:' + orderId, { total, method: methodCode }, req.ip);

    const currencyNote = methodCode === 'upi' ? ' (≈₹' + totalInr + ')' : '';
    await notifyAdmin(
      '🛒 <b>New order #' + orderId + '</b>\n👤 ' + req.user.email + '\n💰 $' + total.toFixed(2) + currencyNote + ' via ' + (pm.name || methodCode) +
      '\n🔑 Ref: <code>' + String(ref).slice(0, 80) + '</code>\n' +
      (auto ? '✅ Auto-paid · keys delivered' : '⏳ PENDING approval') +
      '\n\n👉 ' + (process.env.APP_URL || 'https://alifstore.onrender.com') + '/admin.html'
    );

    res.json({
      message: auto ? 'Verified & delivered' : ('Order submitted — pending ' + pm.name + ' approval'),
      orderId,
      status: auto ? 'Paid' : 'Pending',
      total
    });
  }));

  app.get('/api/my-orders', auth, wrap(async (req, res) => {
    const orders = await all(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`, [req.user.id]);
    for (const o of orders) {
      o.items = await all(`
        SELECT oi.price, COALESCE(oi.delivered_key,'PENDING-APPROVAL') as delivered_key,
               p.name as plan_name, pr.name as product_name, pr.img, pr.id as product_id,
               COALESCE(pr.telegram_link,'') as telegram_link
        FROM order_items oi
        JOIN plans p ON oi.plan_id=p.id
        JOIN products pr ON p.product_id=pr.id
        WHERE oi.order_id=?`, [o.id]);
      o.payment_status = o.status;
      const hasOut = o.items.some(it => it.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN');
      o.delivery_status = o.status === 'Paid' ? (hasOut ? 'Processing' : 'Delivered') : o.status === 'Cancelled' ? 'Cancelled' : 'Pending';
    }
    res.json(orders);
  }));

  app.get('/api/wishlist', auth, wrap(async (req, res) => {
    res.json(await all(`SELECT w.id as wishlist_id, p.* FROM wishlist w JOIN products p ON w.product_id=p.id WHERE w.user_id=?`, [req.user.id]));
  }));
  app.post('/api/wishlist', auth, wrap(async (req, res) => {
    const pid = Number((req.body || {}).product_id);
    if (!pid) return res.status(400).json({ error: 'product_id required' });
    const ex = await get(`SELECT id FROM wishlist WHERE user_id=? AND product_id=?`, [req.user.id, pid]);
    if (ex) await run(`DELETE FROM wishlist WHERE id=?`, [ex.id]);
    else await run(`INSERT INTO wishlist (user_id,product_id) VALUES (?,?)`, [req.user.id, pid]);
    res.json({ message: 'Updated' });
  }));
  app.delete('/api/wishlist/:id', auth, wrap(async (req, res) => {
    await run(`DELETE FROM wishlist WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
    res.json({ message: 'Removed' });
  }));

  app.post('/api/review', auth, wrap(async (req, res) => {
    const { product_id, rating, comment } = req.body || {};
    if (!product_id) return res.status(400).json({ error: 'product_id required' });
    const r = Math.min(5, Math.max(1, Number(rating) || 5));
    const bought = await get(`SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN plans p ON oi.plan_id=p.id WHERE o.user_id=? AND o.status='Paid' AND p.product_id=? LIMIT 1`, [req.user.id, product_id]);
    await run(`INSERT INTO reviews (user_id,product_id,order_id,rating,comment,status) VALUES (?,?,?,?,?,?)`, [req.user.id, product_id, bought ? bought.id : null, r, String(comment || '').slice(0, 500), bought ? 'approved' : 'pending']);
    res.json({ message: bought ? 'Review posted' : 'Review submitted — pending moderation', verified_purchase: !!bought });
  }));
  app.post('/api/review/:id/report', auth, wrap(async (req, res) => {
    const review = await get(`SELECT id FROM reviews WHERE id=?`, [req.params.id]);
    if (!review) return res.status(404).json({ error: 'Not found' });
    await run(`INSERT INTO review_reports (review_id,reporter_id,reason) VALUES (?,?,?)`, [review.id, req.user.id, String((req.body || {}).reason || '').slice(0, 300)]);
    res.json({ message: 'Reported' });
  }));

  app.get('/api/notifications', auth, wrap(async (req, res) => {
    res.json(await all(`SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50`, [req.user.id]));
  }));
  app.post('/api/notifications/read', auth, wrap(async (req, res) => {
    await run(`UPDATE notifications SET is_read=1 WHERE user_id=?`, [req.user.id]);
    res.json({ message: 'Read' });
  }));

  app.post('/api/support', auth, wrap(async (req, res) => {
    const { subject, message, category, priority } = req.body || {};
    if (!subject || !message) return res.status(400).json({ error: 'Subject & message required' });
    const t = await run(`INSERT INTO tickets (user_id,subject,category,priority) VALUES (?,?,?,?)`, [req.user.id, String(subject).slice(0, 120), String(category || 'general').slice(0, 40), String(priority || 'normal').slice(0, 20)]);
    await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,0,?)`, [t.lastID, req.user.id, String(message).slice(0, 4000)]);
    await notifyAdmin('🎫 <b>New ticket #' + t.lastID + '</b>\n👤 ' + req.user.email + '\n📌 ' + subject + '\n' + String(message).slice(0, 300));
    res.json({ message: 'Ticket created', ticketId: t.lastID });
  }));
  app.get('/api/my-tickets', auth, wrap(async (req, res) => {
    const tickets = await all(`SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC`, [req.user.id]);
    for (const t of tickets) t.messages = await all(`SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id ASC`, [t.id]);
    res.json(tickets);
  }));
  app.post('/api/ticket/:id/reply', auth, wrap(async (req, res) => {
    const tid = Number(req.params.id);
    const t = await get(`SELECT * FROM tickets WHERE id=? AND user_id=?`, [tid, req.user.id]);
    if (!t) return res.status(404).json({ error: 'Ticket not found' });
    const msg = String((req.body || {}).message || '').trim();
    if (!msg) return res.status(400).json({ error: 'Message required' });
    await run(`INSERT INTO ticket_messages (ticket_id,user_id,is_admin,message) VALUES (?,?,0,?)`, [tid, req.user.id, msg.slice(0, 4000)]);
    if (t.status === 'Closed') await run(`UPDATE tickets SET status='Open' WHERE id=?`, [tid]);
    res.json({ message: 'Reply sent' });
  }));
};
