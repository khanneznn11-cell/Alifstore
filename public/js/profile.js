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
