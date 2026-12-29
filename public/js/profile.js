'use strict';
(function () {
  const state = { me: null, orders: [], wallet: { balance: 0, transactions: [] }, notifications: [], wishlist: [], tickets: [], methods: [] };
  const $ = id => document.getElementById(id);
  const esc = s => window.esc ? window.esc(s) : String(s == null ? '' : s);
  const usd = v => '$' + Number(v || 0);

  window.showProfTab = function (name) {
    document.querySelectorAll('#profTabs .tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === name));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
  };

  async function loadProfile() {
    try {
      const me = await window.apiFetch('/api/me');
      state.me = me;
      $('profAvatar').src = me.avatar || window.FALLBACK_IMG || '';
      $('profName').textContent = me.username || me.email.split('@')[0];
      $('profEmail').textContent = me.email;
      $('statBalance').textContent = usd(me.balance || 0);
      $('setUsername').value = me.username || '';
      $('setAvatar').value = me.avatar || '';
      $('tgOrders').classList.toggle('on', me.notify_orders !== 0);
      $('tgUpdates').classList.toggle('on', me.notify_updates !== 0);
      $('tgSupport').classList.toggle('on', me.notify_support !== 0);
      $('profileLoading').classList.add('hidden');
      $('profileContent').classList.remove('hidden');
    } catch (e) { window.toast(e.message || 'Failed to load profile', 'err'); }
  }

  function orderBadge(status) {
    const map = { 'Paid': 'badge-green', 'Pending': 'badge-yellow', 'Cancelled': 'badge-red' };
    return '<span class="badge ' + (map[status] || 'badge-gray') + '">' + esc(status) + '</span>';
  }

  async function loadOrders() {
    try {
      const orders = await window.apiFetch('/api/my-orders');
      state.orders = Array.isArray(orders) ? orders : [];
      const spent = state.orders.filter(o => o.status === 'Paid').reduce((s, o) => s + Number(o.total_amount || 0), 0);
      $('statOrders').textContent = state.orders.length;
      $('statSpent').textContent = usd(spent);
      renderOrders();
      renderOverviewOrders();
    } catch (e) { $('ordersList').innerHTML = '<p style="font-size:12px;color:#fca5a5;text-align:center;padding:30px">' + esc(e.message) + '</p>'; }
  }

  function renderOrders() {
    if (!state.orders.length) { $('ordersList').innerHTML = '<div class="empty-state"><i class="fa-solid fa-box-open"></i>No orders yet</div>'; return; }
    $('ordersList').innerHTML = state.orders.map(function (o) {
      const items = (o.items || []).map(function (it) {
        const isKey = it.delivered_key && it.delivered_key !== 'PENDING-APPROVAL' && it.delivered_key !== 'OUT-OF-STOCK-CONTACT-ADMIN';
        return '<div class="order-item-row">' +
          window.imgTag(it.img, it.product_name, '') +
          '<div style="flex:1;min-width:0">' +
          '<p style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(it.product_name) + '</p>' +
          '<p style="font-size:10px;color:var(--text-muted)">' + esc(it.plan_name) + ' · ' + usd(it.price) + '</p>' +
          (isKey
            ? '<div class="key-box" style="margin-top:6px">' + esc(it.delivered_key) + '</div>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">' +
              '<button class="btn-ghost" style="padding:5px 10px;font-size:10px" onclick="copyText(\'' + esc(it.delivered_key) + '\')"><i class="fa-solid fa-copy"></i> Copy key</button>' +
              (it.telegram_link ? '<a href="' + esc(it.telegram_link) + '" target="_blank" rel="noopener" class="btn-primary btn-shine" style="padding:5px 10px;font-size:10px;display:inline-flex;align-items:center;gap:5px"><i class="fa-brands fa-telegram"></i> Download files</a>' : '') +
              '</div>'
            : (it.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN'
                ? '<p style="font-size:10px;color:#fca5a5;margin-top:6px">⚠ Out of stock — contact support</p>'
                : '<p style="font-size:10px;color:var(--yellow);margin-top:6px">Pending admin approval</p>')) +
          '</div></div>';
      }).join('');
      return '<div class="order-card"><div class="order-head">' +
        '<div><p style="font-size:13px;font-weight:900">Order #' + esc(o.id) + '</p>' +
        '<p style="font-size:10px;color:var(--text-muted)">' + esc((o.created_at || '').slice(0, 16)) + ' · ' + esc(o.payment_method || '') + '</p></div>' +
        '<div style="text-align:right"><p style="font-size:14px;font-weight:900;color:var(--accent)">' + usd(o.total_amount) + '</p>' + orderBadge(o.status) + '</div></div>' +
        (items || '<p style="font-size:11px;color:var(--text-dim)">No items</p>') + '</div>';
    }).join('');
  }

  function renderOverviewOrders() {
    const recent = state.orders.slice(0, 3);
    if (!recent.length) { $('overviewOrders').innerHTML = '<p style="font-size:12px;color:var(--text-dim)">No orders yet</p>'; return; }
    $('overviewOrders').innerHTML = recent.map(o =>
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">' +
      '<div><p style="font-size:12px;font-weight:800">Order #' + esc(o.id) + '</p><p style="font-size:10px;color:var(--text-dim)">' + (o.items || []).length + ' item(s)</p></div>' +
      '<div style="text-align:right"><p style="font-size:12px;font-weight:900;color:var(--accent)">' + usd(o.total_amount) + '</p>' + orderBadge(o.status) + '</div></div>').join('');
  }

  window.copyText = function (t) { try { navigator.clipboard.writeText(t).then(() => window.toast('Copied', 'ok')); } catch (e) { window.toast('Copy failed', 'err'); } };

  async function loadWallet() {
    try {
      const w = await window.apiFetch('/api/wallet');
      state.wallet = w || { balance: 0, transactions: [] };
      $('walletBalanceBig').textContent = usd(state.wallet.balance || 0);
      $('statBalance').textContent = usd(state.wallet.balance || 0);
      $('walletTxList').innerHTML = (state.wallet.transactions || []).length
        ? state.wallet.transactions.map(function (t) {
            const amt = Number(t.amount || 0), pos = amt >= 0;
            return '<div class="wallet-tx"><div style="flex:1;min-width:0"><p style="font-size:12px;font-weight:800">' + esc(t.method || '') + '</p>' +
              '<p style="font-size:10px;color:var(--text-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.reference || '') + '</p>' +
              '<p style="font-size:10px;color:var(--text-dim)">' + esc((t.created_at || '').slice(0, 16)) + '</p></div>' +
              '<div style="text-align:right"><p style="font-size:13px;font-weight:900;color:' + (pos ? 'var(--green-soft)' : '#fca5a5') + '">' + (pos ? '+' : '') + usd(amt) + '</p>' +
              '<p style="font-size:10px;font-weight:700;color:' + (t.status === 'Completed' ? 'var(--green-soft)' : t.status === 'Rejected' ? '#fca5a5' : 'var(--yellow)') + '">' + esc(t.status) + '</p></div></div>';
          }).join('')
        : '<p style="font-size:12px;color:var(--text-dim)">No transactions yet</p>';
    } catch (e) { $('walletTxList').innerHTML = '<p style="font-size:12px;color:#fca5a5">' + esc(e.message) + '</p>'; }
  }

  async function loadMethods() {
    try {
      const methods = await fetch('/api/payment-methods').then(r => r.json()).catch(() => []);
      state.methods = Array.isArray(methods) ? methods : [];
      $('topupMethod').innerHTML = state.methods.map(m => '<option value="' + esc(m.code) + '">' + esc(m.name) + '</option>').join('');
      renderTopupInstructions();
      $('topupMethod').addEventListener('change', renderTopupInstructions);
    } catch (e) {}
  }

  function renderTopupInstructions() {
    const code = $('topupMethod').value;
    const m = state.methods.find(x => x.code === code);
    if (!m) { $('topupInstructions').innerHTML = ''; return; }
    let html = '';
    if (m.address) html += '<p style="margin-bottom:4px"><b>Send to:</b> <code style="background:var(--key-bg);padding:2px 6px;border-radius:4px;color:var(--key-color)">' + esc(m.address) + '</code> <button onclick="copyText(\'' + esc(m.address) + '\')" style="color:var(--accent);font-weight:700;margin-left:4px;background:none;border:0">Copy</button></p>';
    if (m.instructions) html += '<p>' + esc(m.instructions) + '</p>';
    $('topupInstructions').innerHTML = html;
  }

  window.submitTopup = async function () {
    const amount = Number($('topupAmount').value);
    const method = $('topupMethod').value;
    const reference = $('topupReference').value.trim();
    if (!(amount >= 1)) return window.toast('Enter amount $1+', 'err');
    if (!reference) return window.toast('Enter reference', 'err');
    const btn = $('topupBtn'); btn.disabled = true; const orig = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> Submitting...';
    try {
      const res = await window.apiFetch('/api/wallet/topup', { method: 'POST', body: JSON.stringify({ amount, method, reference }) });
      window.toast(res.message || 'Submitted', 'ok');
      $('topupAmount').value = ''; $('topupReference').value = '';
      await loadWallet();
    } catch (e) { window.toast(e.message || 'Failed', 'err'); }
    finally { btn.disabled = false; btn.innerHTML = orig; }
  };
    async function loadWishlist() {
    try {
      const items = await window.apiFetch('/api/wishlist');
      state.wishlist = Array.isArray(items) ? items : [];
      $('wishlistGrid').innerHTML = state.wishlist.length ? state.wishlist.map(function (p) {
        const min = (p.plans && p.plans.length) ? Math.min.apply(null, p.plans.map(pl => Number(pl.price) || 0)) : 0;
        return '<div class="cheat-card"><div style="cursor:pointer" onclick="location.href=\'/product-details.html?id=' + p.id + '\'">' + window.imgTag(p.img, p.name, 'cc-img') + '</div>' +
          '<h4 class="cc-title">' + esc(p.name) + '</h4><p class="cc-sub">' + esc(p.category || '') + '</p>' +
          '<p class="cc-price">' + (min ? 'From ' + usd(min) : 'Contact') + '</p>' +
          '<button class="btn-ghost" style="width:100%;padding:7px;font-size:11px;color:#fca5a5" onclick="removeWishlist(' + p.wishlist_id + ')">Remove</button></div>';
      }).join('') : '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-heart"></i>No items in wishlist</div>';
    } catch (e) { $('wishlistGrid').innerHTML = '<p style="font-size:12px;color:#fca5a5;grid-column:1/-1;text-align:center;padding:30px">' + esc(e.message) + '</p>'; }
  }
  window.removeWishlist = async function (wid) {
    try { await window.apiFetch('/api/wishlist/' + wid, { method: 'DELETE' }); window.toast('Removed', 'ok'); loadWishlist(); }
    catch (e) { window.toast(e.message, 'err'); }
  };

  async function loadTickets() {
    try {
      const list = await window.apiFetch('/api/my-tickets');
      state.tickets = Array.isArray(list) ? list : [];
      $('ticketsList').innerHTML = state.tickets.length ? state.tickets.map(function (t) {
        const stColor = { 'Open': 'badge-blue', 'Pending': 'badge-yellow', 'Closed': 'badge-green' };
        const lastMsg = (t.messages || []).slice(-1)[0];
        return '<div class="ticket-row" onclick="openTicket(' + t.id + ')">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><p style="font-size:12px;font-weight:800">#' + t.id + ' · ' + esc(t.subject) + '</p><span class="badge ' + (stColor[t.status] || 'badge-gray') + '">' + esc(t.status) + '</span></div>' +
          '<p style="font-size:10px;color:var(--text-dim)">' + esc(t.category || 'general') + ' · ' + esc((t.created_at || '').slice(0, 16)) + '</p>' +
          (lastMsg ? '<p style="font-size:11px;color:var(--text-muted);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc((lastMsg.is_admin ? 'Support: ' : 'You: ') + lastMsg.message) + '</p>' : '') + '</div>';
      }).join('') : '<p style="font-size:12px;color:var(--text-dim)">No tickets yet</p>';
    } catch (e) { $('ticketsList').innerHTML = '<p style="font-size:12px;color:#fca5a5">' + esc(e.message) + '</p>'; }
  }
  window.openTicket = function (id) {
    const t = state.tickets.find(x => x.id === id); if (!t) return;
    const msgs = (t.messages || []).map(m =>
      '<div style="padding:10px 12px;border-radius:10px;margin-bottom:8px;background:' + (m.is_admin ? 'rgba(56,189,248,.10)' : 'var(--stat-bg)') + '">' +
      '<p style="font-size:10px;color:var(--text-dim);margin-bottom:4px">' + (m.is_admin ? 'Support' : 'You') + ' · ' + esc((m.created_at || '').slice(0, 16)) + '</p>' +
      '<p style="font-size:12px;color:var(--text-sec)">' + esc(m.message) + '</p></div>').join('');
    const modal = document.createElement('div');
    modal.className = 'modal-overlay active';
    modal.innerHTML = '<div class="modal-box"><button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove(); document.body.style.overflow=\'\'">✕</button>' +
      '<h3 style="font-size:16px;font-weight:900;margin-bottom:4px">#' + t.id + ' — ' + esc(t.subject) + '</h3>' +
      '<p style="font-size:11px;color:var(--text-dim);margin-bottom:12px">' + esc(t.category) + ' · ' + esc(t.status) + '</p>' +
      '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px" class="hide-scrollbar">' + (msgs || '<p style="font-size:12px;color:var(--text-dim)">No messages</p>') + '</div>' +
      (t.status !== 'Closed' ? '<textarea id="replyText_' + t.id + '" class="input-box" style="min-height:60px" placeholder="Write a reply..."></textarea>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="replyTicket(' + t.id + ')">Send Reply</button>' : '') + '</div>';
    document.body.appendChild(modal);
    document.body.style.overflow = 'hidden';
  };
  window.replyTicket = async function (id) {
    const box = $('replyText_' + id); if (!box) return;
    const message = box.value.trim();
    if (!message) return window.toast('Write a message', 'err');
    try {
      await window.apiFetch('/api/ticket/' + id + '/reply', { method: 'POST', body: JSON.stringify({ message }) });
      window.toast('Reply sent', 'ok');
      document.querySelectorAll('.modal-overlay.active').forEach(m => m.remove());
      document.body.style.overflow = '';
      await loadTickets();
    } catch (e) { window.toast(e.message, 'err'); }
  };
  window.submitTicket = async function () {
    const subject = $('ticketSubject').value.trim();
    const message = $('ticketMessage').value.trim();
    const category = $('ticketCategory').value;
    if (!subject || !message) return window.toast('Subject & message required', 'err');
    const btn = $('ticketBtn'); btn.disabled = true; const orig = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> Creating...';
    try {
      const res = await window.apiFetch('/api/support', { method: 'POST', body: JSON.stringify({ subject, message, category, priority: 'normal' }) });
      window.toast('Ticket created #' + res.ticketId, 'ok');
      $('ticketSubject').value = ''; $('ticketMessage').value = '';
      await loadTickets();
    } catch (e) { window.toast(e.message || 'Failed', 'err'); }
    finally { btn.disabled = false; btn.innerHTML = orig; }
  };

  async function loadNotifications() {
    try {
      const list = await window.apiFetch('/api/notifications');
      state.notifications = Array.isArray(list) ? list : [];
      const recent = state.notifications.slice(0, 5);
      $('overviewNotifications').innerHTML = recent.length ? recent.map(n =>
        '<div class="notif-row ' + (n.is_read ? '' : 'unread') + '"><i class="fa-solid fa-bell" style="color:var(--accent);margin-top:2px"></i>' +
        '<div style="flex:1;min-width:0"><p style="font-size:12px;color:var(--text-sec);line-height:1.4">' + esc(n.message) + '</p>' +
        '<p style="font-size:10px;color:var(--text-dim);margin-top:2px">' + esc((n.created_at || '').slice(0, 16)) + '</p></div></div>').join('')
        : '<p style="font-size:12px;color:var(--text-dim)">No notifications</p>';
      if (state.notifications.some(n => !n.is_read)) window.apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => {});
    } catch (e) {}
  }

  window.saveProfile = async function () {
    const username = $('setUsername').value.trim();
    const avatar = $('setAvatar').value.trim();
    try {
      await window.apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ username, avatar }) });
      window.toast('Profile updated', 'ok');
      if (avatar) $('profAvatar').src = avatar;
      $('profName').textContent = username;
      if (state.me) { state.me.username = username; state.me.avatar = avatar; window.ALIF.setUser(state.me); }
    } catch (e) { window.toast(e.message, 'err'); }
  };
  window.toggleNotify = async function (kind, node) {
    const map = { orders: 'notify_orders', updates: 'notify_updates', support: 'notify_support' };
    const key = map[kind]; const on = !node.classList.contains('on');
    node.classList.toggle('on', on);
    try { await window.apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ [key]: on ? 1 : 0 }) }); }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.changePassword = async function () {
    const oldPass = $('curPass').value, newPass = $('newPass').value, newPass2 = $('newPass2').value;
    if (!newPass || newPass.length < 6) return window.toast('New password min 6', 'err');
    if (newPass !== newPass2) return window.toast('Passwords do not match', 'err');
    try {
      await window.apiFetch('/api/change-password', { method: 'POST', body: JSON.stringify({ oldPass, newPass }) });
      window.toast('Password updated', 'ok');
      $('curPass').value = ''; $('newPass').value = ''; $('newPass2').value = '';
    } catch (e) { window.toast(e.message, 'err'); }
  };
  window.logoutAll = async function () {
    if (!confirm('Logout from all devices?')) return;
    try { await window.apiFetch('/api/logout-all', { method: 'POST' }); window.ALIF.logout(); location.href = '/login.html'; }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.doLogout = async function () {
    try { await window.apiFetch('/api/logout', { method: 'POST' }); } catch (e) {}
    window.ALIF.logout();
    location.href = '/index.html';
  };

  document.addEventListener('DOMContentLoaded', async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=/profile.html'; return; }
    if (window.initHeaderAuth) window.initHeaderAuth();
    await loadProfile();
    await Promise.all([loadOrders(), loadWallet(), loadWishlist(), loadTickets()]);
    await loadNotifications();
    await loadMethods();
  });
})();
