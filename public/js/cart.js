// ALIF STORE — cart page logic
// Part 1: state, load, render, qty, remove, coupon
(function () {
  'use strict';

  const state = {
    items: [],
    subtotal: 0,
    discount: 0,
    total: 0,
    couponCode: null,
    methods: [],
    selectedMethod: null,
    walletBalance: 0,
    loading: false
  };

  function el(id) { return document.getElementById(id); }

  async function loadCart() {
    if (!window.ALIF.isLoggedIn()) {
      location.href = '/login.html?next=/cart.html';
      return;
    }
    try {
      const data = await window.apiFetch('/api/cart');
      state.items = data.items || [];
      state.subtotal = Number(data.subtotal || 0);
      state.discount = 0;
      state.total = state.subtotal;
      state.couponCode = null;
      if (el('couponInput')) el('couponInput').value = '';
      if (el('couponMsg')) el('couponMsg').textContent = '';
      renderCart();
      updateTotals();
    } catch (e) {
      window.toast(e.message || 'Failed to load cart', 'err');
    }
  }

  function renderCart() {
    const empty = !state.items.length;
    el('cartEmpty').classList.toggle('hidden', !empty);
    el('cartLayout').classList.toggle('hidden', empty);
    if (empty) return;

    el('cartItems').innerHTML = state.items.map(function (it) {
      const lineTotal = Number(it.price) * Number(it.quantity);
      return '<div class="glass" style="border-radius:16px;padding:12px;display:flex;gap:12px;align-items:center">' +
        window.imgTag(it.img, it.product_name, 'cart-thumb') +
        '<div style="flex:1;min-width:0">' +
          '<p style="font-size:13px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(it.product_name) + '</p>' +
          '<p style="font-size:11px;color:var(--text-muted)">' + window.esc(it.plan_name) + ' · ' + window.money(it.price) + '</p>' +
          '<div style="display:flex;align-items:center;gap:6px;margin-top:8px">' +
            '<button class="qty-btn" onclick="changeQty(' + it.id + ',' + (it.quantity - 1) + ')">−</button>' +
            '<span style="font-size:12px;font-weight:800;min-width:20px;text-align:center">' + it.quantity + '</span>' +
            '<button class="qty-btn" onclick="changeQty(' + it.id + ',' + (it.quantity + 1) + ')">+</button>' +
            '<button class="btn-ghost" style="padding:6px 10px;font-size:11px;margin-left:auto;color:#fca5a5" onclick="removeItem(' + it.id + ')"><i class="fa-solid fa-trash"></i></button>' +
          '</div>' +
        '</div>' +
        '<div style="font-size:14px;font-weight:900;color:var(--accent);white-space:nowrap">' + window.money(lineTotal) + '</div>' +
      '</div>';
    }).join('');
  }

  function updateTotals() {
    el('sumSubtotal').textContent = window.money(state.subtotal);
    const discRow = el('sumDiscountRow');
    if (state.discount > 0) {
      discRow.classList.remove('hidden');
      discRow.style.display = 'flex';
      el('sumDiscount').textContent = '-' + window.money(state.discount);
    } else {
      discRow.classList.add('hidden');
    }
    el('sumTotal').textContent = window.money(state.total);
    if (state.selectedMethod) renderPayDetail();
  }

  window.changeQty = async function (cartId, qty) {
    if (qty < 1) return;
    try {
      await window.apiFetch('/api/cart/' + cartId, { method: 'PATCH', body: JSON.stringify({ quantity: qty }) });
      await loadCart();
      window.loadCartBadge();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.removeItem = async function (cartId) {
    try {
      await window.apiFetch('/api/cart/' + cartId, { method: 'DELETE' });
      window.toast('Removed', 'ok');
      await loadCart();
      window.loadCartBadge();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.applyCoupon = async function () {
    const code = el('couponInput').value.trim().toUpperCase();
    const msg = el('couponMsg');
    if (!code) { msg.textContent = 'Enter a coupon code'; msg.style.color = '#fca5a5'; return; }
    try {
      const res = await window.apiFetch('/api/coupon', { method: 'POST', body: JSON.stringify({ code }) });
      state.discount = Number(res.discount || 0);
      state.total = Number(res.new_total || state.subtotal);
      state.couponCode = code;
      updateTotals();
      msg.textContent = 'Coupon applied — you save ' + window.money(state.discount);
      msg.style.color = 'var(--green-soft)';
      window.toast('Coupon applied', 'ok');
    } catch (e) {
      state.couponCode = null;
      state.discount = 0;
      state.total = state.subtotal;
      updateTotals();
      msg.textContent = e.message || 'Invalid coupon';
      msg.style.color = '#fca5a5';
    }
  };

  // ============================================================
  //  PART 1 END — PART 2 IMMEDIATELY BELOW (closes IIFE)
  // ============================================================
    // Part 2: payment methods, pay detail, place order, modal, init

  async function loadMethodsAndWallet() {
    try {
      const [methods, wallet] = await Promise.all([
        fetch('/api/payment-methods').then(r => r.json()).catch(() => []),
        window.apiFetch('/api/wallet').catch(() => ({ balance: 0 }))
      ]);
      state.methods = Array.isArray(methods) ? methods : [];
      state.walletBalance = Number((wallet && wallet.balance) || 0);
      if (!state.selectedMethod) state.selectedMethod = 'wallet';
      renderMethods();
      renderPayDetail();
    } catch (e) {}
  }

  function renderMethods() {
    const cards = [];

    cards.push(
      '<div class="pm-card ' + (state.selectedMethod === 'wallet' ? 'active' : '') + '" onclick="selectMethod(\'wallet\')" style="' + (state.walletBalance <= 0 ? 'opacity:.6' : '') + '">' +
        '<div class="pm-ic"><i class="fa-solid fa-wallet"></i></div>' +
        '<div style="flex:1;min-width:0"><div style="font-size:12px">Wallet</div>' +
        '<div style="font-size:10px;color:var(--text-muted);font-weight:600">Bal ' + window.money(state.walletBalance) + '</div></div>' +
      '</div>'
    );

    state.methods.forEach(function (m) {
      const ic = (m.icon && m.icon.indexOf('http') === 0)
        ? '<img src="' + window.esc(m.icon) + '" alt="">'
        : '<i class="' + window.esc(m.icon || 'fa-solid fa-coins') + '"></i>';
      cards.push(
        '<div class="pm-card ' + (state.selectedMethod === m.code ? 'active' : '') + '" onclick="selectMethod(\'' + window.esc(m.code) + '\')">' +
          '<div class="pm-ic">' + ic + '</div>' +
          '<div style="flex:1;min-width:0;font-size:12px">' + window.esc(m.name) + '</div>' +
        '</div>'
      );
    });

    el('payMethods').innerHTML = cards.join('');
  }

  window.selectMethod = function (code) {
    state.selectedMethod = code;
    renderMethods();
    renderPayDetail();
  };

  function renderPayDetail() {
    const box = el('payDetail');
    const code = state.selectedMethod;
    if (!code) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');

    if (code === 'wallet') {
      const enough = state.walletBalance >= state.total;
      box.innerHTML =
        '<p style="font-size:12px;font-weight:800;margin-bottom:4px">Pay from wallet</p>' +
        '<p style="font-size:11px;color:var(--text-muted)">Balance: <b>' + window.money(state.walletBalance) + '</b> · Total: <b>' + window.money(state.total) + '</b></p>' +
        (enough ? '' : '<p style="font-size:11px;color:#fca5a5;margin-top:6px">Insufficient balance — top up in Profile → Wallet or pick another method.</p>');
      return;
    }

    const m = state.methods.find(function (x) { return x.code === code; });
    if (!m) { box.innerHTML = ''; return; }

    const isAuto = m.type === 'auto' && code === 'usdt_trc20';
    const refLabel = isAuto ? 'TXID (64-char transaction hash)' : 'Payment reference / UTR / Order ID';

    let html = '';
    if (m.address) {
      html +=
        '<p style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:var(--text-muted);margin-bottom:4px">' + (isAuto ? 'Send USDT (TRC20) to' : 'Pay to') + '</p>' +
        '<div class="copy-row" style="margin-bottom:10px">' +
          '<code style="flex:1;font-size:11px;background:var(--key-bg);padding:8px 10px;border-radius:8px;color:var(--key-color);word-break:break-all">' + window.esc(m.address) + '</code>' +
          '<button class="btn-ghost" style="padding:8px 10px" onclick="copyText(\'' + window.esc(m.address) + '\')"><i class="fa-solid fa-copy"></i></button>' +
        '</div>';
    }
    if (m.instructions) {
      html += '<p style="font-size:11px;color:var(--text-muted);line-height:1.5;margin-bottom:10px">' + window.esc(m.instructions) + '</p>';
    }
    html +=
      '<label class="form-label">' + refLabel + '</label>' +
      '<input id="payRef" class="input-box" style="margin-bottom:0" placeholder="' + (isAuto ? 'Paste transaction hash' : 'Enter reference') + '">';

    box.innerHTML = html;
  }

  window.copyText = function (t) {
    try {
      navigator.clipboard.writeText(t).then(function () { window.toast('Copied', 'ok'); });
    } catch (e) { window.toast('Copy failed', 'err'); }
  };

  function setLoading(btnId, loading, text) {
    const b = el(btnId);
    if (!b) return;
    b.disabled = !!loading;
    if (loading) {
      b.dataset.orig = b.innerHTML;
      b.innerHTML = '<span class="spinner"></span> ' + (text || 'Please wait...');
    } else if (b.dataset.orig) {
      b.innerHTML = b.dataset.orig;
    }
  }

  window.placeOrder = async function () {
    if (state.loading) return;
    const method = state.selectedMethod;
    if (!method) return window.toast('Select a payment method', 'err');
    if (method === 'wallet' && state.walletBalance < state.total) {
      return window.toast('Insufficient wallet balance', 'err');
    }

    let reference = '';
    if (method !== 'wallet') {
      const refInput = el('payRef');
      reference = refInput ? refInput.value.trim() : '';
      if (!reference) return window.toast('Payment reference required', 'err');
    }

    state.loading = true;
    setLoading('checkoutBtn', true, 'Placing order...');

    try {
      const res = await window.apiFetch('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          method: method,
          coupon_code: state.couponCode || undefined,
          reference: reference || undefined
        })
      });
      showOrderModal(res);
      window.loadCartBadge();
    } catch (e) {
      window.toast(e.message || 'Checkout failed', 'err');
    } finally {
      state.loading = false;
      setLoading('checkoutBtn', false);
    }
  };

  function showOrderModal(res) {
    const ok = res.status === 'Paid';
    const icon = el('omIcon');
    icon.style.background = ok ? 'rgba(34,197,94,.15)' : 'rgba(250,204,21,.15)';
    icon.style.color = ok ? 'var(--green)' : 'var(--yellow)';
    icon.innerHTML = ok ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-clock"></i>';

    el('omTitle').textContent = ok ? 'Order Paid — Keys Delivered' : 'Order Submitted';
    el('omMsg').textContent = res.message || '';
    el('omDetails').innerHTML =
      '<div style="background:var(--stat-bg);border-radius:10px;padding:10px 12px">' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:4px"><span style="color:var(--text-muted)">Order ID</span><b>#' + window.esc(res.orderId) + '</b></div>' +
        '<div style="display:flex;justify-content:space-between"><span style="color:var(--text-muted)">Total</span><b>' + window.money(res.total) + '</b></div>' +
      '</div>';

    window.openModal('orderModal');
    loadCart();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    window.initHeaderAuth();
    await loadCart();
    await loadMethodsAndWallet();
    window.initReveal();
  });
})();
  
