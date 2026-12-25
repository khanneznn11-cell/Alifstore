// ALIF STORE — profile page logic
// Part 1: state, init, load profile + overview
(function () {
  'use strict';

  const state = {
    me: null,
    orders: [],
    wallet: { balance: 0, transactions: [] },
    notifications: [],
    wishlist: [],
    tickets: [],
    methods: [],
    activeTicket: null
  };

  function el(id) { return document.getElementById(id); }

  window.showProfTab = function (name) {
    document.querySelectorAll('#profTabs .tab-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === name);
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
  };

  async function loadProfile() {
    try {
      const me = await window.apiFetch('/api/me');
      state.me = me;
      el('profAvatar').src = me.avatar || window.FALLBACK_IMG;
      el('profName').textContent = me.username || me.email.split('@')[0];
      el('profEmail').textContent = me.email;
      el('statBalance').textContent = window.money(me.balance || 0);

      el('setUsername').value = me.username || '';
      el('setAvatar').value = me.avatar || '';

      el('tgOrders').classList.toggle('on', me.notify_orders !== 0);
      el('tgUpdates').classList.toggle('on', me.notify_updates !== 0);
      el('tgSupport').classList.toggle('on', me.notify_support !== 0);

      el('profileLoading').classList.add('hidden');
      el('profileContent').classList.remove('hidden');
    } catch (e) {
      window.toast(e.message || 'Failed to load profile', 'err');
    }
  }

  async function loadOrders() {
    try {
      const orders = await window.apiFetch('/api/my-orders');
      state.orders = Array.isArray(orders) ? orders : [];
      const totalSpent = state.orders
        .filter(function (o) { return o.status === 'Paid'; })
        .reduce(function (s, o) { return s + Number(o.total_amount || 0); }, 0);
      el('statOrders').textContent = state.orders.length;
      el('statSpent').textContent = window.money(totalSpent);
      renderOrders();
      renderOverviewOrders();
    } catch (e) {
      el('ordersList').innerHTML = '<p style="font-size:12px;color:#fca5a5;text-align:center;padding:30px">' + window.esc(e.message) + '</p>';
    }
  }

  function orderStatusBadge(status) {
    const map = {
      'Paid': 'badge-green',
      'Pending': 'badge-yellow',
      'Cancelled': 'badge-red'
    };
    return '<span class="badge ' + (map[status] || 'badge-gray') + '">' + window.esc(status) + '</span>';
  }

  function renderOrders() {
    if (!state.orders.length) {
      el('ordersList').innerHTML = '<div class="empty-state"><i class="fa-solid fa-box-open"></i>No orders yet</div>';
      return;
    }
    el('ordersList').innerHTML = state.orders.map(function (o) {
      const items = (o.items || []).map(function (it) {
        const isKey = it.delivered_key && it.delivered_key !== 'PENDING-APPROVAL' && it.delivered_key !== 'OUT-OF-STOCK-CONTACT-ADMIN';
        return '<div class="order-item-row">' +
          window.imgTag(it.img, it.product_name, '') +
          '<div style="flex:1;min-width:0">' +
            '<p style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(it.product_name) + '</p>' +
            '<p style="font-size:10px;color:var(--text-muted)">' + window.esc(it.plan_name) + ' · ' + window.money(it.price) + '</p>' +
            (isKey
              ? '<div class="key-box" style="margin-top:6px">' + window.esc(it.delivered_key) + '</div>' +
                '<button class="btn-ghost" style="padding:5px 10px;font-size:10px;margin-top:6px" onclick="copyText(\'' + window.esc(it.delivered_key) + '\')"><i class="fa-solid fa-copy"></i> Copy key</button>'
              : (it.delivered_key === 'OUT-OF-STOCK-CONTACT-ADMIN'
                  ? '<p style="font-size:10px;color:#fca5a5;margin-top:6px">⚠ Out of stock — contact support</p>'
                  : '<p style="font-size:10px;color:var(--yellow);margin-top:6px">Pending admin approval</p>')) +
          '</div>' +
        '</div>';
      }).join('');

      return '<div class="order-card">' +
        '<div class="order-head">' +
          '<div><p style="font-size:13px;font-weight:900">Order #' + window.esc(o.id) + '</p>' +
          '<p style="font-size:10px;color:var(--text-muted)">' + window.esc((o.created_at || '').slice(0, 16)) + ' · ' + window.esc(o.payment_method || '') + '</p></div>' +
          '<div style="text-align:right">' +
            '<p style="font-size:14px;font-weight:900;color:var(--accent)">' + window.money(o.total_amount) + '</p>' +
            orderStatusBadge(o.status) +
          '</div>' +
        '</div>' +
        (items || '<p style="font-size:11px;color:var(--text-dim)">No items</p>') +
      '</div>';
    }).join('');
  }

  function renderOverviewOrders() {
    const recent = state.orders.slice(0, 3);
    if (!recent.length) {
      el('overviewOrders').innerHTML = '<p style="font-size:12px;color:var(--text-dim)">No orders yet</p>';
      return;
    }
    el('overviewOrders').innerHTML = recent.map(function (o) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">' +
        '<div><p style="font-size:12px;font-weight:800">Order #' + window.esc(o.id) + '</p>' +
        '<p style="font-size:10px;color:var(--text-dim)">' + (o.items || []).length + ' item(s)</p></div>' +
        '<div style="text-align:right"><p style="font-size:12px;font-weight:900;color:var(--accent)">' + window.money(o.total_amount) + '</p>' + orderStatusBadge(o.status) + '</div>' +
      '</div>';
    }).join('');
  }

  window.copyText = function (t) {
    try {
      navigator.clipboard.writeText(t).then(function () { window.toast('Copied', 'ok'); });
    } catch (e) { window.toast('Copy failed', 'err'); }
  };

  // ============================================================
  //  PART 1 END — PART 2 IMMEDIATELY BELOW
  // ============================================================
  
// Part 2: wallet, wishlist, notifications, overview render

async function loadWallet() {
  try {
    const w = await window.apiFetch('/api/wallet');
    state.wallet = w || { balance: 0, transactions: [] };
    el('walletBalanceBig').textContent = window.money(state.wallet.balance || 0);
    el('statBalance').textContent = window.money(state.wallet.balance || 0);
    renderWalletTx();
  } catch (e) {
    el('walletTxList').innerHTML = '<p style="font-size:12px;color:#fca5a5">' + window.esc(e.message) + '</p>';
  }
}

function renderWalletTx() {
  const txs = state.wallet.transactions || [];
  if (!txs.length) {
    el('walletTxList').innerHTML = '<p style="font-size:12px;color:var(--text-dim)">No transactions yet</p>';
    return;
  }
  el('walletTxList').innerHTML = txs.map(function (t) {
    const amt = Number(t.amount || 0);
    const pos = amt >= 0;
    const statusColor = t.status === 'Completed' ? 'var(--green-soft)' : t.status === 'Rejected' ? '#fca5a5' : 'var(--yellow)';
    return '<div class="wallet-tx">' +
      '<div style="flex:1;min-width:0">' +
        '<p style="font-size:12px;font-weight:800">' + window.esc(t.method || '') + '</p>' +
        '<p style="font-size:10px;color:var(--text-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(t.reference || '') + '</p>' +
        '<p style="font-size:10px;color:var(--text-dim)">' + window.esc((t.created_at || '').slice(0, 16)) + '</p>' +
      '</div>' +
      '<div style="text-align:right">' +
        '<p style="font-size:13px;font-weight:900;color:' + (pos ? 'var(--green-soft)' : '#fca5a5') + '">' + (pos ? '+' : '') + window.money(amt) + '</p>' +
        '<p style="font-size:10px;font-weight:700;color:' + statusColor + '">' + window.esc(t.status) + '</p>' +
      '</div>' +
    '</div>';
  }).join('');
}

async function loadMethods() {
  try {
    const methods = await fetch('/api/payment-methods').then(r => r.json()).catch(() => []);
    state.methods = Array.isArray(methods) ? methods : [];
    el('topupMethod').innerHTML = state.methods.map(function (m) {
      return '<option value="' + window.esc(m.code) + '">' + window.esc(m.name) + '</option>';
    }).join('');
    renderTopupInstructions();
    el('topupMethod').addEventListener('change', renderTopupInstructions);
  } catch (e) {}
}

function renderTopupInstructions() {
  const code = el('topupMethod').value;
  const m = state.methods.find(function (x) { return x.code === code; });
  if (!m) { el('topupInstructions').innerHTML = ''; return; }
  let html = '';
  if (m.address) {
    html += '<p style="margin-bottom:4px"><b>Send to:</b> <code style="background:var(--key-bg);padding:2px 6px;border-radius:4px;color:var(--key-color)">' + window.esc(m.address) + '</code> <button onclick="copyText(\'' + window.esc(m.address) + '\')" style="color:var(--accent);font-weight:700;margin-left:4px">Copy</button></p>';
  }
  if (m.instructions) html += '<p>' + window.esc(m.instructions) + '</p>';
  el('topupInstructions').innerHTML = html;
}

window.submitTopup = async function () {
  const amount = Number(el('topupAmount').value);
  const method = el('topupMethod').value;
  const reference = el('topupReference').value.trim();
  if (!(amount >= 1)) return window.toast('Enter amount $1+', 'err');
  if (!reference) return window.toast('Enter reference', 'err');
  const btn = el('topupBtn');
  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<span class="spinner"></span> Submitting...';
  try {
    const res = await window.apiFetch('/api/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amount, method, reference })
    });
    window.toast(res.message || 'Submitted', 'ok');
    el('topupAmount').value = '';
    el('topupReference').value = '';
    await loadWallet();
  } catch (e) {
    window.toast(e.message || 'Failed', 'err');
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
  }
};

async function loadWishlist() {
  try {
    const items = await window.apiFetch('/api/wishlist');
    state.wishlist = Array.isArray(items) ? items : [];
    renderWishlist();
  } catch (e) {
    el('wishlistGrid').innerHTML = '<p style="font-size:12px;color:#fca5a5;grid-column:1/-1;text-align:center;padding:30px">' + window.esc(e.message) + '</p>';
  }
}

function renderWishlist() {
  if (!state.wishlist.length) {
    el('wishlistGrid').innerHTML = '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-heart"></i>No items in wishlist</div>';
    return;
  }
  el('wishlistGrid').innerHTML = state.wishlist.map(function (p) {
    const min = (p.plans && p.plans.length)
      ? Math.min.apply(null, p.plans.map(function (pl) { return Number(pl.price) || 0; }))
      : 0;
    return '<div class="cheat-card">' +
      '<div style="cursor:pointer" onclick="location.href=\'/product-details.html?id=' + p.id + '\'">' + window.imgTag(p.img, p.name, 'cc-img') + '</div>' +
      '<h4 class="cc-title">' + window.esc(p.name) + '</h4>' +
      '<p class="cc-sub">' + window.esc(p.category || '') + '</p>' +
      '<p class="cc-price">' + (min ? 'From ' + window.money(min) : 'Contact') + '</p>' +
      '<button class="btn-ghost" style="width:100%;padding:7px;font-size:11px;color:#fca5a5" onclick="removeWishlist(' + p.wishlist_id + ')">Remove</button>' +
    '</div>';
  }).join('');
}

window.removeWishlist = async function (wid) {
  try {
    await window.apiFetch('/api/wishlist/' + wid, { method: 'DELETE' });
    window.toast('Removed', 'ok');
    loadWishlist();
  } catch (e) { window.toast(e.message, 'err'); }
};

async function loadNotifications() {
  try {
    const list = await window.apiFetch('/api/notifications');
    state.notifications = Array.isArray(list) ? list : [];
    renderOverviewNotifications();
    if (state.notifications.some(n => !n.is_read)) {
      window.apiFetch('/api/notifications/read', { method: 'POST' }).catch(function () {});
    }
  } catch (e) {}
}

function renderOverviewNotifications() {
  const recent = state.notifications.slice(0, 5);
  if (!recent.length) {
    el('overviewNotifications').innerHTML = '<p style="font-size:12px;color:var(--text-dim)">No notifications</p>';
    return;
  }
  el('overviewNotifications').innerHTML = recent.map(function (n) {
    return '<div class="notif-row ' + (n.is_read ? '' : 'unread') + '">' +
      '<i class="fa-solid fa-bell" style="color:var(--accent);margin-top:2px"></i>' +
      '<div style="flex:1;min-width:0">' +
        '<p style="font-size:12px;color:var(--text-sec);line-height:1.4">' + window.esc(n.message) + '</p>' +
        '<p style="font-size:10px;color:var(--text-dim);margin-top:2px">' + window.esc((n.created_at || '').slice(0, 16)) + '</p>' +
      '</div>' +
    '</div>';
  }).join('');
}

// ============================================================
//  PART 2 END — PART 3 IMMEDIATELY BELOW (closes IIFE)
// ============================================================
    // Part 3: support tickets, settings, logout, init

  async function loadTickets() {
    try {
      const list = await window.apiFetch('/api/my-tickets');
      state.tickets = Array.isArray(list) ? list : [];
      renderTickets();
    } catch (e) {
      el('ticketsList').innerHTML = '<p style="font-size:12px;color:#fca5a5">' + window.esc(e.message) + '</p>';
    }
  }

  function renderTickets() {
    if (!state.tickets.length) {
      el('ticketsList').innerHTML = '<p style="font-size:12px;color:var(--text-dim)">No tickets yet</p>';
      return;
    }
    const stColor = { 'Open': 'badge-blue', 'Pending': 'badge-yellow', 'Closed': 'badge-green' };
    el('ticketsList').innerHTML = state.tickets.map(function (t) {
      const lastMsg = (t.messages || []).slice(-1)[0];
      return '<div class="ticket-row" onclick="openTicket(' + t.id + ')">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
          '<p style="font-size:12px;font-weight:800">#' + t.id + ' · ' + window.esc(t.subject) + '</p>' +
          '<span class="badge ' + (stColor[t.status] || 'badge-gray') + '">' + window.esc(t.status) + '</span>' +
        '</div>' +
        '<p style="font-size:10px;color:var(--text-dim)">' + window.esc(t.category || 'general') + ' · ' + window.esc((t.created_at || '').slice(0, 16)) + '</p>' +
        (lastMsg ? '<p style="font-size:11px;color:var(--text-muted);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc((lastMsg.is_admin ? 'Support: ' : 'You: ') + lastMsg.message) + '</p>' : '') +
      '</div>';
    }).join('');
  }

  window.openTicket = function (id) {
    const t = state.tickets.find(function (x) { return x.id === id; });
    if (!t) return;
    const msgs = (t.messages || []).map(function (m) {
      return '<div style="padding:10px 12px;border-radius:10px;margin-bottom:8px;background:' + (m.is_admin ? 'rgba(56,189,248,.10)' : 'var(--stat-bg)') + '">' +
        '<p style="font-size:10px;color:var(--text-dim);margin-bottom:4px">' + (m.is_admin ? 'Support' : 'You') + ' · ' + window.esc((m.created_at || '').slice(0, 16)) + '</p>' +
        '<p style="font-size:12px;color:var(--text-sec)">' + window.esc(m.message) + '</p>' +
      '</div>';
    }).join('');

    const modal = document.createElement('div');
    modal.className = 'modal-overlay active';
    modal.innerHTML =
      '<div class="modal-box">' +
        '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove(); document.body.style.overflow=\'\'">✕</button>' +
        '<h3 style="font-size:16px;font-weight:900;margin-bottom:4px">#' + t.id + ' — ' + window.esc(t.subject) + '</h3>' +
        '<p style="font-size:11px;color:var(--text-dim);margin-bottom:12px">' + window.esc(t.category) + ' · ' + window.esc(t.status) + '</p>' +
        '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px" class="hide-scrollbar">' + (msgs || '<p style="font-size:12px;color:var(--text-dim)">No messages</p>') + '</div>' +
        (t.status !== 'Closed' ? '<textarea id="replyText_' + t.id + '" class="input-box" style="min-height:60px" placeholder="Write a reply..."></textarea>' +
          '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="replyTicket(' + t.id + ')">Send Reply</button>' : '') +
      '</div>';
    document.body.appendChild(modal);
    document.body.style.overflow = 'hidden';
  };

  window.replyTicket = async function (id) {
    const box = el('replyText_' + id);
    if (!box) return;
    const message = box.value.trim();
    if (!message) return window.toast('Write a message', 'err');
    try {
      await window.apiFetch('/api/ticket/' + id + '/reply', {
        method: 'POST',
        body: JSON.stringify({ message })
      });
      window.toast('Reply sent', 'ok');
      document.querySelectorAll('.modal-overlay.active').forEach(m => m.remove());
      document.body.style.overflow = '';
      await loadTickets();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.submitTicket = async function () {
    const subject = el('ticketSubject').value.trim();
    const message = el('ticketMessage').value.trim();
    const category = el('ticketCategory').value;
    if (!subject || !message) return window.toast('Subject & message required', 'err');
    const btn = el('ticketBtn');
    btn.disabled = true;
    const orig = btn.innerHTML;
    btn.innerHTML = '<span class="spinner"></span> Creating...';
    try {
      const res = await window.apiFetch('/api/support', {
        method: 'POST',
        body: JSON.stringify({ subject, message, category, priority: 'normal' })
      });
      window.toast('Ticket created #' + res.ticketId, 'ok');
      el('ticketSubject').value = '';
      el('ticketMessage').value = '';
      await loadTickets();
    } catch (e) {
      window.toast(e.message || 'Failed', 'err');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  };

  window.saveProfile = async function () {
    const username = el('setUsername').value.trim();
    const avatar = el('setAvatar').value.trim();
    try {
      await window.apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ username, avatar })
      });
      window.toast('Profile updated', 'ok');
      if (avatar) el('profAvatar').src = avatar;
      el('profName').textContent = username;
      if (state.me) {
        state.me.username = username;
        state.me.avatar = avatar;
        window.ALIF.setUser(state.me);
      }
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.toggleNotify = async function (kind, node) {
    const map = { orders: 'notify_orders', updates: 'notify_updates', support: 'notify_support' };
    const key = map[kind];
    const on = !node.classList.contains('on');
    node.classList.toggle('on', on);
    try {
      await window.apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: on ? 1 : 0 })
      });
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.changePassword = async function () {
    const oldPass = el('curPass').value;
    const newPass = el('newPass').value;
    const newPass2 = el('newPass2').value;
    if (!newPass || newPass.length < 6) return window.toast('New password min 6', 'err');
    if (newPass !== newPass2) return window.toast('Passwords do not match', 'err');
    try {
      await window.apiFetch('/api/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPass, newPass })
      });
      window.toast('Password updated', 'ok');
      el('curPass').value = '';
      el('newPass').value = '';
      el('newPass2').value = '';
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.logoutAll = async function () {
    if (!confirm('Logout from all devices? You will need to login again.')) return;
    try {
      await window.apiFetch('/api/logout-all', { method: 'POST' });
      window.ALIF.logout();
      location.href = '/login.html';
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.doLogout = async function () {
    try { await window.apiFetch('/api/logout', { method: 'POST' }); } catch (e) {}
    window.ALIF.logout();
    location.href = '/index.html';
  };

  document.addEventListener('DOMContentLoaded', async function () {
    if (!window.ALIF.isLoggedIn()) {
      location.href = '/login.html?next=/profile.html';
      return;
    }
    window.initHeaderAuth();
    await loadProfile();
    await Promise.all([
      loadOrders(),
      loadWallet(),
      loadWishlist(),
      loadTickets()
    ]);
    await loadNotifications();
    await loadMethods();
    window.initReveal();
  });
})();
