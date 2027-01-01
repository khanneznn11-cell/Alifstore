'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  // ============ ORDERS ============
  A.renderers.orders = async function () {
    const list = await window.apiFetch('/api/admin/orders');
    el('admPanel').innerHTML = A.head('Orders') +
      A.table(['ID', 'User', 'Items', 'Total', 'Method', 'Status', 'Actions'], (list || []).map(function (o) {
        const items = (o.items || []).map(function (it) { return esc(it.product_name || '') + ' (' + esc(it.plan_name || '') + ')'; }).join('<br>') || '—';
        return '<tr><td>#' + o.id + '</td><td>' + esc(o.email || '') + '</td><td style="font-size:11px">' + items + '</td>' +
          '<td><b>' + money(o.total_amount) + '</b></td><td>' + esc(o.payment_method || '') + '</td><td>' + A.badge(o.status) + '</td>' +
          '<td style="white-space:nowrap">' + (o.status === 'Pending' ?
            '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.orderApprove(' + o.id + ')">Approve</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.orderReject(' + o.id + ')">Reject</button>' : '—') + '</td></tr>';
      }));
  };

  A.orderApprove = async function (id) {
    let o = null;
    try { o = await window.apiFetch('/api/admin/order/' + id); } catch (e) {}
    const itemList = o ? (o.items || []) : [];
    const need = itemList.filter(it => !it.delivered_key).length;
    const summary = itemList.map(function (it, i) {
      return (i + 1) + '. ' + (it.product_name || '') + ' — ' + (it.plan_name || '') +
        ' · ' + money(it.price) + (it.delivered_key ? ' [delivered]' : ' [needs key]');
    }).join('\n');
    A.openEdit({
      title: 'Approve Order #' + id,
      fields: [
        { name: 'info', label: 'Order items (' + need + ' key(s) needed)', type: 'textarea', rows: 3, value: summary || '(no items)' },
        { name: 'keys', label: 'Paste key(s) — one per line (leave empty to auto-pick from inventory)', type: 'textarea', rows: 4, value: '', placeholder: 'ALIF-KEY-0001\nALIF-KEY-0002' }
      ],
      onSave: async function (d) {
        try {
          const res = await window.apiFetch('/api/admin/approve-order', { method: 'POST', body: JSON.stringify({ orderId: id, keys: d.keys || '' }) });
          toast(res.message || 'Approved', 'ok');
          A.renderers.orders();
        } catch (e) { toast(e.message, 'err'); }
      }
    });
  };

  A.orderReject = function (id) {
    A.askConfirm('Reject order #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/reject-order', { method: 'POST', body: JSON.stringify({ orderId: id }) }); toast('Rejected', 'ok'); A.renderers.orders(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  // ============ TOPUPS ============
  A.renderers.topups = async function () {
    const list = await window.apiFetch('/api/admin/topups');
    el('admPanel').innerHTML = A.head('Top-ups') +
      A.table(['ID', 'User', 'Amount', 'Method', 'Reference', 'Status', 'Actions'], (list || []).map(function (t) {
        return '<tr><td>#' + t.id + '</td><td>' + esc(t.email || '') + '</td><td><b>' + money(t.amount) + '</b></td>' +
          '<td>' + esc(t.method || '') + '</td><td style="font-size:10px;font-family:var(--font-mono)">' + esc((t.reference || '').slice(0, 30)) + '</td>' +
          '<td>' + A.badge(t.status) + '</td><td>' + (t.status === 'Pending' ?
            '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAct(' + t.id + ',\'approve\')">Approve</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAct(' + t.id + ',\'reject\')">Reject</button>' : '—') + '</td></tr>';
      }));
  };

  A.topupAct = function (id, action) {
    A.askConfirm('Confirm ' + action + '?', async function () {
      try { await window.apiFetch('/api/admin/topup-action', { method: 'POST', body: JSON.stringify({ id: id, action: action }) }); toast('Done', 'ok'); A.renderers.topups(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  // ============ COUPONS ============
  A.regCrud('coupons', { title: 'Coupons', columns: [
    { key: 'code', label: 'Code' }, { key: 'type', label: 'Type' }, { key: 'value', label: 'Value' },
    { key: 'used_count', label: 'Used' }, { key: 'max_uses', label: 'Max' }, { key: 'enabled', label: 'Enabled' }
  ], fields: [
    { name: 'code', label: 'Code' },
    { name: 'type', label: 'Type', type: 'select', options: [{ value: 'percent', label: 'Percent' }, { value: 'flat', label: 'Flat $' }] },
    { name: 'value', label: 'Value', type: 'number', step: '0.01' }, { name: 'min_order', label: 'Min order $', type: 'number' },
    { name: 'max_uses', label: 'Max uses', type: 'number' }, { name: 'enabled', label: 'Enabled', type: 'checkbox' }
  ]});

  // ============ PAYMENT METHODS ============
  A.regCrud('payment-methods', { title: 'Payment Methods', endpoint: '/api/admin/payment-methods', columns: [
    { key: 'code', label: 'Code' }, { key: 'name', label: 'Name' }, { key: 'type', label: 'Type' }, { key: 'enabled', label: 'Enabled' }
  ], fields: [
    { name: 'code', label: 'Code' }, { name: 'name', label: 'Name' }, { name: 'icon', label: 'Icon' },
    { name: 'type', label: 'Type', type: 'select', options: [{ value: 'manual', label: 'Manual' }, { value: 'auto', label: 'Auto USDT' }] },
    { name: 'address', label: 'Address' }, { name: 'instructions', label: 'Instructions', type: 'textarea' },
    { name: 'enabled', label: 'Enabled', type: 'checkbox' }, { name: 'sort', label: 'Sort', type: 'number' }
  ]});

  // ============ PAYMENT EVENTS ============
  A.renderers.payments = async function () {
    let list = [];
    try { list = await window.apiFetch('/api/admin2/payment-events?limit=200'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Payments') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Payment events API load nahi hua: ' + esc(e.message) + '</p></div>';
      return;
    }
    el('admPanel').innerHTML = A.head('Payments') +
      A.table(['ID', 'Provider', 'Event', 'Reference', 'Sig', 'When'], (list || []).map(function (e) {
        return '<tr><td>#' + e.id + '</td><td>' + esc(e.provider || '') + '</td>' +
          '<td><b>' + esc(e.event_type || '') + '</b></td>' +
          '<td style="font-family:var(--font-mono);font-size:10px">' + esc((e.reference || '').slice(0, 32)) + '</td>' +
          '<td>' + (e.signature_valid ? '✓' : '—') + '</td>' +
          '<td style="font-size:11px">' + esc((e.created_at || '').slice(0, 16)) + '</td></tr>';
      }));
  };

  // ============ RECONCILIATION ============
  A.renderers.reconciliation = async function () {
    let r;
    try { r = await window.apiFetch('/api/admin2/reconciliation'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Reconciliation') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Reconciliation API load nahi hua: ' + esc(e.message) + '</p></div>';
      return;
    }
    const t = r.totals || {};
    const kpi = function (l, v) {
      return '<div class="ent-kpi"><div class="kpi-lbl">' + l + '</div><div class="kpi-val">' + v + '</div></div>';
    };
    el('admPanel').innerHTML = A.head('Reconciliation') +
      '<div class="ent-kpis">' +
        kpi('Paid Orders', money(t.paidOrdersTotal || 0)) +
        kpi('Wallet Credits', money(t.walletCredits || 0)) +
        kpi('Wallet Debits', money(t.walletDebits || 0)) +
        kpi('Net Wallet', money(t.netWallet || 0)) +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Stale Pending Orders</div>' +
      A.table(['ID', 'User', 'Amount', 'Method'], (r.staleOrders || []).map(function (o) {
        return '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td><td>' + esc(o.payment_method || '') + '</td></tr>';
      })) + '</div>' +
      '<div class="ent-card"><div class="ent-card-title">Duplicate TXIDs</div>' +
      A.table(['TXID', 'Count', 'Orders'], (r.duplicateTxids || []).map(function (x) {
        return '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(x.txid) + '</td><td>' + x.c + '</td><td>' + esc(x.order_ids) + '</td></tr>';
      })) + '</div>';
  };
})();
