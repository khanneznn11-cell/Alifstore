'use strict';
// ALIF STORE — Enterprise Admin Panel
// Part 1A: core, shell, helpers, modals, upload
(function () {
  const A = window.ADM = window.ADM || {};
  A.state = {
    section: 'dashboard', range: '7d', from: '', to: '',
    me: null, perms: [], roles: [], catalog: [],
    charts: {}, form: null, confirmCb: null, data: {}
  };
  A.renderers = A.renderers || {};

  const el = id => document.getElementById(id);
  const esc = s => window.esc(s == null ? '' : s);
  const money = v => window.money(v);
  const toast = (m, t) => window.toast(m, t);
  A.el = el; A.esc = esc; A.money = money;

  A.toggleSide = function () {
    el('entSide').classList.toggle('open');
    el('entBackdrop').classList.toggle('open');
  };

  function initNav() {
    document.querySelectorAll('.ent-item').forEach(function (n) {
      n.onclick = function () {
        showSection(n.getAttribute('data-sec'));
        if (window.innerWidth <= 900) A.toggleSide();
      };
    });
  }

  function showSection(name) {
    A.state.section = name;
    document.querySelectorAll('.ent-item').forEach(n => n.classList.toggle('active', n.getAttribute('data-sec') === name));
    el('admPanel').innerHTML =
      '<div class="ent-card"><div class="ent-skel" style="height:18px;width:36%;margin-bottom:12px"></div>' +
      '<div class="ent-skel" style="height:110px;margin-bottom:10px"></div>' +
      '<div class="ent-skel" style="height:110px"></div></div>';
    const fn = A.renderers[name];
    if (!fn) {
      el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Module "' + esc(name) + '" not loaded yet</p></div>';
      return;
    }
    Promise.resolve(fn()).catch(function (e) {
      el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Error: ' + esc(e.message || 'failed') + '</p></div>';
    });
  }
  A.showSection = showSection;

  A.head = function (title, extra) {
    return '<div class="ent-head">' +
      '<div><div class="ent-crumb">Pages / ' + esc(A.state.section) + '</div>' +
      '<div class="ent-h1">' + title + '</div></div>' +
      '<div class="ent-filters">' + (extra || '') + '</div></div>';
  };

  A.table = function (headers, rows) {
    if (!rows || !rows.length) return '<div class="empty-state"><i class="fa-solid fa-inbox"></i>No records</div>';
    return '<div class="ent-tbl-wrap"><table class="ent-tbl"><thead><tr>' +
      headers.map(h => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  };

  A.badge = function (st) {
    const m = {
      Paid: 'green', Pending: 'yellow', Cancelled: 'red',
      Completed: 'green', Rejected: 'red', active: 'green',
      blocked: 'red', Open: 'blue', Closed: 'green',
      approved: 'green', pending: 'yellow', rejected: 'red',
      available: 'green', sold: 'blue', disabled: 'gray',
      'In progress': 'blue', 'Waiting for customer': 'yellow', Resolved: 'green',
      admin: 'red', staff: 'blue', user: 'gray',
      high: 'red', normal: 'gray', low: 'gray', urgent: 'red'
    };
    return '<span class="ent-b ' + (m[st] || 'gray') + '">' + esc(st || '—') + '</span>';
  };

  A.openEdit = function (opts) {
    A.state.form = opts;
    el('editTitle').textContent = opts.title || 'Edit';
    el('editActions').style.display = 'flex';
    el('editForm').innerHTML = (opts.fields || []).map(function (f) {
      const val = f.value == null ? '' : f.value;
      if (f.type === 'checkbox') {
        return '<div class="form-row"><label class="ent-check" style="padding:6px 0"><input type="checkbox" name="' + f.name + '" ' + (val ? 'checked' : '') + '> ' + esc(f.label) + '</label></div>';
      }
      if (f.type === 'image') {
        return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' +
          '<input name="' + f.name + '" id="f_' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="/uploads/... or https://...">' +
          '<input type="file" id="ff_' + f.name + '" accept="image/*" style="display:none">' +
          '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'ff_' + f.name + '\',\'f_' + f.name + '\')"><i class="fa-solid fa-upload"></i> Upload image</button></div>';
      }
      if (f.type === 'video') {
        return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' +
          '<input name="' + f.name + '" id="f_' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="Video URL">' +
          '<input type="file" id="ff_' + f.name + '" accept="video/*" style="display:none">' +
          '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'ff_' + f.name + '\',\'f_' + f.name + '\')"><i class="fa-solid fa-video"></i> Upload video</button></div>';
      }
      let inner;
      if (f.type === 'textarea') {
        inner = '<textarea name="' + f.name + '" class="input-box" style="min-height:' + ((f.rows || 3) * 22) + 'px" placeholder="' + esc(f.placeholder || '') + '">' + esc(val) + '</textarea>';
      } else if (f.type === 'select') {
        inner = '<select name="' + f.name + '" class="input-box">' +
          (f.options || []).map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') +
          '</select>';
      } else {
        inner = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '"' +
          (f.step ? ' step="' + f.step + '"' : '') + (f.min !== undefined ? ' min="' + f.min + '"' : '') + '>';
      }
      return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' + inner + '</div>';
    }).join('');
    window.openModal('editModal');
  };

  A.saveEdit = async function () {
    if (!A.state.form || !A.state.form.onSave) return;
    const formEl = el('editForm');
    const data = {};
    (A.state.form.fields || []).forEach(function (f) {
      const i = formEl.querySelector('[name="' + f.name + '"]');
      if (!i) return;
      if (f.type === 'checkbox') data[f.name] = i.checked ? 1 : 0;
      else if (f.type === 'number') data[f.name] = i.value === '' ? null : Number(i.value);
      else data[f.name] = i.value;
    });
    try { await A.state.form.onSave(data); window.closeModal('editModal'); }
    catch (e) { toast(e.message || 'Save failed', 'err'); }
  };

  A.askConfirm = function (msg, cb) {
    el('confirmMsg').textContent = msg;
    A.state.confirmCb = cb;
    window.openModal('confirmModal');
  };
  A.confirmYes = function () {
    const cb = A.state.confirmCb; A.state.confirmCb = null;
    window.closeModal('confirmModal');
    if (cb) cb();
  };

  A.uploadFile = async function (file, targetId, previewId) {
    if (!file) return;
    const target = el(targetId);
    if (!target) return;
    const old = target.value;
    target.value = 'Uploading...';
    try {
      const data = await new Promise(function (ok, no) {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = () => no(new Error('Read failed'));
        r.readAsDataURL(file);
      });
      const res = await window.apiFetch('/api/upload', { method: 'POST', body: JSON.stringify({ filename: file.name, type: file.type, data }) });
      target.value = res.url;
      if (previewId) { const p = el(previewId); if (p) { p.src = res.url; p.style.display = 'block'; } }
      toast('Uploaded', 'ok');
    } catch (e) { target.value = old; toast(e.message || 'Upload failed', 'err'); }
  };

  A.pickFile = function (inputId, targetId, previewId) {
    const inp = el(inputId); if (!inp) return;
    inp.onchange = function () { A.uploadFile(inp.files[0], targetId, previewId); inp.value = ''; };
    inp.click();
  };

  A.drawChart = function (id, cfg) {
    if (!window.Chart) return;
    if (A.state.charts[id]) { try { A.state.charts[id].destroy(); } catch (e) {} }
    const c = el(id); if (!c) return;
    Chart.defaults.color = '#8fb0d4';
    Chart.defaults.borderColor = 'rgba(96,165,250,.12)';
    Chart.defaults.font.family = 'Inter,sans-serif';
    A.state.charts[id] = new Chart(c.getContext('2d'), cfg);
  };

  A.setRange = function (r) { A.state.range = r; showSection(A.state.section); };
  A.setCustomDate = function () {
    A.state.from = el('entFrom') ? el('entFrom').value : A.state.from;
    A.state.to = el('entTo') ? el('entTo').value : A.state.to;
    if (A.state.from && A.state.to && A.state.from <= A.state.to) showSection(A.state.section);
  };
  A.rangeChipsHtml = function () {
    const chips = [['today','Today'],['yesterday','Yesterday'],['7d','7 Days'],['30d','30 Days'],['month','This Month'],['custom','Custom']];
    let h = chips.map(([v, l]) => '<span class="ent-pill ' + (A.state.range === v ? 'active' : '') + '" onclick="ADM.setRange(\'' + v + '\')">' + l + '</span>').join('');
    if (A.state.range === 'custom') {
      h += '<span class="ent-date"><input type="date" id="entFrom" value="' + esc(A.state.from) + '" onchange="ADM.setCustomDate()"></span>' +
           '<span class="ent-date"><input type="date" id="entTo" value="' + esc(A.state.to) + '" onchange="ADM.setCustomDate()"></span>';
    }
    return h;
  };

  // Part 1B below
  // Part 1B: dashboard bento + charts + reports
A.renderers.dashboard = async function () {
  const r = A.state.range;
  const qp = ['range=' + encodeURIComponent(r)];
  if (r === 'custom') {
    if (A.state.from) qp.push('from=' + encodeURIComponent(A.state.from));
    if (A.state.to) qp.push('to=' + encodeURIComponent(A.state.to));
  }
  const qs = qp.join('&');
  const [d, recent] = await Promise.all([
    window.apiFetch('/api/admin2/dashboard?' + qs),
    window.apiFetch('/api/admin2/orders?limit=5').catch(() => ({ orders: [] }))
  ]);
  A.state.data.dashboard = d;
  const c = d.cards, ch = d.charts, me = A.state.me || {};
  const completion = c.totalOrders > 0 ? Math.round((c.completedOrders / c.totalOrders) * 100) : 0;

  const pendPills =
    '<span class="ent-pill" style="cursor:pointer" onclick="ADM.showSection(\'orders\')"><i class="fa-solid fa-hourglass-half"></i> Pending orders: <b>' + c.pendingOrders + '</b></span>' +
    '<span class="ent-pill ' + (c.pendingPayments > 0 ? 'active' : '') + '" style="cursor:pointer" onclick="ADM.showSection(\'topups\')"><i class="fa-solid fa-wallet"></i> Pending top-ups: <b>' + c.pendingPayments + '</b></span>' +
    '<span class="ent-pill" style="cursor:pointer" onclick="ADM.showSection(\'tickets\')"><i class="fa-solid fa-headset"></i> Open tickets: <b>' + c.openTickets + '</b></span>';

  const recentOrdersHtml = (recent.orders || []).map(function (o) {
    return '<div class="ent-row">' +
      '<div class="ent-row-ico"><i class="fa-solid fa-receipt"></i></div>' +
      '<div class="ent-row-main"><div class="ent-row-title">Order #' + o.id + ' — ' + esc(o.email) + '</div>' +
      '<div class="ent-row-sub">' + esc((o.created_at || '').slice(0, 16)) + ' · ' + esc(o.payment_method || '') + '</div></div>' +
      '<div class="ent-row-right"><b style="color:var(--accent)">' + money(o.total_amount) + '</b><br>' + A.badge(o.status) + '</div></div>';
  }).join('') || '<div class="empty-state"><i class="fa-solid fa-inbox"></i>No orders yet</div>';

  const topProductsHtml = A.table(['Product', 'Sold', 'Revenue'],
    (ch.productPerf || []).slice(0, 6).map(p =>
      '<tr><td>' + esc(p.name) + '</td><td>' + p.sold + '</td><td><b>' + money(p.revenue) + '</b></td></tr>'));

  const kpis = [
    ['Total Revenue', money(c.totalRevenue), 'fa-dollar-sign', '#22c55e', c.totalOrders + ' orders all-time'],
    ['Revenue (' + r + ')', money(c.rangeRevenue), 'fa-chart-line', '#38bdf8', c.rangeOrders + ' orders'],
    ['Today', money(c.todayRevenue), 'fa-bolt', '#facc15', c.todayOrders + ' orders today'],
    ['Avg Order Value', money(c.averageOrderValue), 'fa-calculator', '#a78bfa', 'per paid order'],
    ['Users', c.totalUsers, 'fa-users', '#60a5fa', c.activeUsers + ' active · ' + c.newRegistrations + ' new'],
    ['Available Keys', c.availableInventory, 'fa-key', '#4ade80', c.outOfStockProducts + ' products OOS'],
    ['Pending Orders', c.pendingOrders, 'fa-hourglass-half', '#facc15', c.cancelledOrders + ' cancelled'],
    ['Open Tickets', c.openTickets, 'fa-headset', '#f472b6', c.failedPayments + ' failed payments']
  ];
  const kpiHtml = kpis.map(k =>
    '<div class="ent-kpi"><div class="kpi-top"><span class="kpi-lbl">' + k[0] + '</span>' +
    '<div class="kpi-ico" style="color:' + k[3] + ';border-color:' + k[3] + '55;background:' + k[3] + '1f"><i class="fa-solid ' + k[2] + '"></i></div></div>' +
    '<div class="kpi-val">' + k[1] + '</div><div class="kpi-sub">' + k[4] + '</div></div>').join('');

  el('admPanel').innerHTML =
    A.head('Dashboard', A.rangeChipsHtml() + '<button class="ent-pill" onclick="ADM.downloadReport(\'revenue\')"><i class="fa-solid fa-file-csv"></i> Export</button>') +
    '<div class="ent-bento">' +
      '<div class="ent-card glow lg5">' +
        '<div class="ent-crumb">Welcome back</div>' +
        '<div style="font-size:22px;font-weight:900;margin:4px 0 6px">' + esc((me.username || me.email || 'Admin').split('@')[0]) + '</div>' +
        '<div style="font-size:12px;color:var(--text-muted);margin-bottom:14px">' + esc(me.email || '') + ' · <span class="ent-b blue">' + esc(me.staff_role || me.role || 'admin') + '</span></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">' + pendPills + '</div>' +
        '<div style="font-size:11px;color:var(--text-dim)">Range: ' + esc(d.range.from) + ' → ' + esc(d.range.to) + '</div>' +
      '</div>' +
      '<div class="ent-card lg4">' +
        '<div class="ent-card-title">Snapshot <span class="ent-sub">' + esc(r) + '</span></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
          '<div style="background:rgba(14,33,60,.6);border:1px solid rgba(96,165,250,.16);border-radius:12px;padding:10px"><div class="kpi-lbl">Products</div><div style="font-size:18px;font-weight:900;margin-top:4px">' + c.activeProducts + '<span style="font-size:10px;color:var(--text-dim);font-weight:600"> /' + c.totalProducts + '</span></div></div>' +
          '<div style="background:rgba(14,33,60,.6);border:1px solid rgba(96,165,250,.16);border-radius:12px;padding:10px"><div class="kpi-lbl">Pending Pays</div><div style="font-size:18px;font-weight:900;margin-top:4px">' + c.pendingPayments + '</div></div>' +
          '<div style="background:rgba(14,33,60,.6);border:1px solid rgba(96,165,250,.16);border-radius:12px;padding:10px"><div class="kpi-lbl">Active Users</div><div style="font-size:18px;font-weight:900;margin-top:4px">' + c.activeUsers + '</div></div>' +
          '<div style="background:rgba(14,33,60,.6);border:1px solid rgba(96,165,250,.16);border-radius:12px;padding:10px"><div class="kpi-lbl">Open Tickets</div><div style="font-size:18px;font-weight:900;margin-top:4px">' + c.openTickets + '</div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ent-card lg3" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">' +
        '<div class="ent-card-title" style="justify-content:center">Completion</div>' +
        '<div class="ent-ring" style="--p:' + completion + '"><div>' + completion + '%<small>PAID</small></div></div>' +
        '<div style="font-size:10px;color:var(--text-dim);margin-top:10px">' + c.completedOrders + ' / ' + c.totalOrders + ' orders</div>' +
      '</div>' +
      '<div class="ent-card lg5"><div class="ent-card-title">Recent Orders <button class="ent-pill" style="padding:3px 9px;font-size:10px" onclick="ADM.showSection(\'orders\')">View all →</button></div>' + recentOrdersHtml + '</div>' +
      '<div class="ent-card lg7"><div class="ent-card-title">Top Products <span class="ent-sub">' + esc(d.range.from) + ' → ' + esc(d.range.to) + '</span></div>' + topProductsHtml + '</div>' +
      '<div class="ent-kpis" style="grid-column:span 12">' + kpiHtml + '</div>' +
      '<div class="ent-card lg6"><div class="ent-card-title">Revenue</div><div class="chart-wrap tall"><canvas id="chRevenue"></canvas></div></div>' +
      '<div class="ent-card lg6"><div class="ent-card-title">Orders</div><div class="chart-wrap tall"><canvas id="chOrders"></canvas></div></div>' +
      '<div class="ent-card lg4"><div class="ent-card-title">New Users</div><div class="chart-wrap"><canvas id="chUsers"></canvas></div></div>' +
      '<div class="ent-card lg4"><div class="ent-card-title">Payment Methods</div><div class="chart-wrap"><canvas id="chPay"></canvas></div></div>' +
      '<div class="ent-card lg4"><div class="ent-card-title">Order Status</div><div class="chart-wrap"><canvas id="chStatus"></canvas></div></div>' +
      '<div class="ent-card lg6"><div class="ent-card-title">Sales by Game</div><div class="chart-wrap"><canvas id="chGame"></canvas></div></div>' +
      '<div class="ent-card lg6"><div class="ent-card-title">Sales by Category</div><div class="chart-wrap"><canvas id="chCat"></canvas></div></div>' +
    '</div>';

  A.drawChart('chRevenue', { type: 'line', data: { labels: ch.revenueSeries.map(x => x.label), datasets: [{ label: 'Revenue', data: ch.revenueSeries.map(x => x.amount), borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,.16)', fill: true, tension: .38, pointRadius: 2, borderWidth: 2 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => '$' + v } } }, maintainAspectRatio: false } });
  A.drawChart('chOrders', { type: 'bar', data: { labels: ch.ordersSeries.map(x => x.label), datasets: [{ label: 'Orders', data: ch.ordersSeries.map(x => x.count), backgroundColor: 'rgba(129,140,248,.7)', borderRadius: 6 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }, maintainAspectRatio: false } });
  A.drawChart('chUsers', { type: 'line', data: { labels: ch.usersSeries.map(x => x.label), datasets: [{ label: 'Users', data: ch.usersSeries.map(x => x.count), borderColor: '#22c55e', backgroundColor: 'rgba(34,197,94,.14)', fill: true, tension: .35, pointRadius: 2 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }, maintainAspectRatio: false } });
  A.drawChart('chPay', { type: 'doughnut', data: { labels: (ch.paymentStats || []).map(x => x.method), datasets: [{ data: (ch.paymentStats || []).map(x => Number(x.amount || 0)), backgroundColor: ['#38bdf8', '#22c55e', '#facc15', '#f472b6', '#818cf8', '#f97316'], borderWidth: 0 }] }, options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } }, maintainAspectRatio: false } });
  A.drawChart('chStatus', { type: 'doughnut', data: { labels: (ch.orderStatuses || []).map(x => x.status), datasets: [{ data: (ch.orderStatuses || []).map(x => x.count), backgroundColor: ['#22c55e', '#facc15', '#ef4444'], borderWidth: 0 }] }, options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } }, maintainAspectRatio: false } });
  A.drawChart('chGame', { type: 'bar', data: { labels: (ch.salesByGame || []).map(x => x.game), datasets: [{ label: 'Revenue', data: (ch.salesByGame || []).map(x => Number(x.revenue || 0)), backgroundColor: 'rgba(56,189,248,.65)', borderRadius: 6 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: v => '$' + v } } }, maintainAspectRatio: false } });
  A.drawChart('chCat', { type: 'bar', data: { labels: (ch.salesByCategory || []).map(x => x.game), datasets: [{ label: 'Revenue', data: (ch.salesByCategory || []).map(x => Number(x.revenue || 0)), backgroundColor: 'rgba(129,140,248,.65)', borderRadius: 6 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: v => '$' + v } } }, maintainAspectRatio: false } });
};

A.downloadReport = async function (type) {
  try {
    const token = window.ALIF.getToken();
    const r = A.state.range;
    const qp = ['range=' + encodeURIComponent(r)];
    if (r === 'custom') {
      if (A.state.from) qp.push('from=' + encodeURIComponent(A.state.from));
      if (A.state.to) qp.push('to=' + encodeURIComponent(A.state.to));
    }
    const res = await fetch('/api/admin2/reports/' + type + '.csv?' + qp.join('&'), { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'alif_' + type + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('Downloaded ' + type + '.csv', 'ok');
  } catch (e) { toast(e.message || 'Download failed', 'err'); }
};

A.renderers.reports = async function () {
  const types = [['revenue','Revenue','fa-chart-line'],['orders','Orders','fa-receipt'],['payments','Payments','fa-credit-card'],['products','Products','fa-box'],['games','Games','fa-gamepad'],['categories','Categories','fa-folder'],['customers','Customers','fa-users'],['coupons','Coupons','fa-tags'],['inventory','Inventory','fa-key']];
  el('admPanel').innerHTML =
    A.head('Reports', A.rangeChipsHtml()) +
    '<div class="ent-card"><div class="ent-card-title">CSV Exports</div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px">' +
    types.map(t => '<button class="ent-card" style="padding:14px;text-align:left;cursor:pointer;background:rgba(14,33,60,.6)" onclick="ADM.downloadReport(\'' + t[0] + '\')">' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><div class="ent-row-ico"><i class="fa-solid ' + t[2] + '"></i></div><b style="font-size:12px">' + t[1] + '</b></div>' +
      '<div style="font-size:10px;color:var(--text-dim)">Download .csv</div></button>').join('') +
    '</div></div>';
};

// Part 1C below
    // Part 1C: logout + init
  A.logout = async function () {
    try { await window.apiFetch('/api/logout', { method: 'POST' }); } catch (e) {}
    window.ALIF.logout();
    location.href = '/login.html';
  };

  async function loadMe() {
    const res = await window.apiFetch('/api/admin2/me');
    A.state.me = res.user;
    A.state.perms = res.perms || [];
    A.state.catalog = res.catalog || [];
    A.state.roles = res.roles || [];
    const av = el('admAvatar');
    if (av && res.user && res.user.avatar) av.src = res.user.avatar;
    else if (av) av.style.display = 'none';
  }

  function applyPerms() {
    const need = {
      dashboard: 'dashboard.view', products: 'products.manage', games: 'games.manage',
      categories: 'products.manage', brands: 'products.manage', videos: 'content.manage',
      inventory: 'inventory.manage', orders: 'orders.manage', topups: 'orders.manage',
      coupons: 'coupons.manage', payments: 'payments.view', reconciliation: 'payments.view',
      users: 'users.manage', reviews: 'reviews.manage', tickets: 'tickets.manage',
      staff: 'staff.manage', updates: 'content.manage', faqs: 'content.manage',
      banners: 'content.manage', announcements: 'content.manage', notifications: 'content.manage',
      'email-templates': 'content.manage', security: 'dashboard.view', logs: 'dashboard.view',
      backups: 'staff.manage', reports: 'dashboard.view', settings: 'settings.manage'
    };
    const isSuper = A.state.me && A.state.me.role === 'admin';
    document.querySelectorAll('.ent-item').forEach(function (n) {
      const sec = n.getAttribute('data-sec');
      const p = need[sec];
      if (!p) return;
      if (!isSuper && !A.state.perms.includes(p)) n.style.display = 'none';
    });
  }

  function firstVisibleSection() {
    const items = Array.from(document.querySelectorAll('.ent-item')).filter(n => n.style.display !== 'none');
    return items.length ? items[0].getAttribute('data-sec') : 'dashboard';
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=/admin.html'; return; }
    const u = window.ALIF.getUser() || {};
    if (u.role !== 'admin' && u.role !== 'staff') {
      toast('Admin access required', 'err');
      setTimeout(() => location.href = '/index.html', 1200);
      return;
    }
    try { await loadMe(); } catch (e) { toast(e.message || 'Failed to load admin profile', 'err'); }
    applyPerms();
    initNav();
    showSection(firstVisibleSection());
  });
})();
// Part 2A-a: products renderer + create
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.products = async function () {
    const [list, games] = await Promise.all([
      window.apiFetch('/api/admin/products'),
      fetch('/api/games').then(r => r.json()).catch(() => [])
    ]);
    A.state.products = list || [];
    A.state.games = Array.isArray(games) ? games : [];

    const gameOpts = A.state.games.length
      ? A.state.games.map(g => '<option value="' + esc(g.name) + '">' + esc(g.name) + '</option>').join('')
      : '<option value="">— no games yet —</option>';

    const formHtml =
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Product</h3>' +
        '<select id="npCategory" class="input-box">' + gameOpts + '</select>' +
        '<input id="npCategoryNew" class="input-box" placeholder="OR type new game name">' +
        '<input id="npName" class="input-box" placeholder="Product name">' +
        '<textarea id="npDesc" class="input-box" style="min-height:60px" placeholder="Description"></textarea>' +
        '<input id="npImg" class="input-box" placeholder="Image URL">' +
        '<input type="file" id="npImgFile" accept="image/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'npImgFile\',\'npImg\')"><i class="fa-solid fa-upload"></i> Choose image</button>' +
        '<input id="npVideo" class="input-box" placeholder="Video URL (optional)">' +
        '<input id="npVersion" class="input-box" placeholder="Version" value="1.0">' +
        '<div style="display:flex;gap:14px;margin-bottom:10px">' +
          '<label class="ent-check"><input type="checkbox" id="npFeatured"> Featured</label>' +
          '<label class="ent-check"><input type="checkbox" id="npTrending"> Trending</label>' +
        '</div>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createProduct()"><i class="fa-solid fa-plus"></i> Create Product</button>' +
      '</div>';

    el('admPanel').innerHTML =
      A.head('Products') + formHtml +
      A.table(['Image', 'Name', 'Game', 'Plans', 'Stock', 'Status', 'Actions'],
        A.state.products.map(function (p) {
          const stock = (p.plans || []).reduce((s, pl) => s + Number(pl.stock || 0), 0);
          return '<tr>' +
            '<td>' + (p.img ? '<img src="' + esc(p.img) + '" style="width:40px;height:40px;border-radius:8px;object-fit:cover">' : '—') + '</td>' +
            '<td><b>' + esc(p.name) + '</b><br><span style="font-size:10px;color:var(--text-dim)">v' + esc(p.version || '1') + '</span></td>' +
            '<td>' + esc(p.category || '') + '</td>' +
            '<td>' + (p.plans || []).length + '</td>' +
            '<td>' + stock + '</td>' +
            '<td>' + A.badge(p.status || 'active') + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editProduct(' + p.id + ')">Edit</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editPlans(' + p.id + ')">Plans</button> ' +
              '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteProduct(' + p.id + ')">Del</button>' +
            '</td></tr>';
        }));
  };

  A.createProduct = async function () {
    const sel = el('npCategory').value;
    const typed = el('npCategoryNew').value.trim();
    const category = typed || sel;
    const name = el('npName').value.trim();
    if (!category) return toast('Select or type a game name', 'err');
    if (!name) return toast('Product name required', 'err');
    try {
      await window.apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          category, name,
          description: el('npDesc').value,
          img: el('npImg').value,
          video: el('npVideo').value,
          version: el('npVersion').value,
          featured: el('npFeatured').checked,
          trending: el('npTrending').checked,
          platforms: ['pc'], tags: []
        })
      });
      toast('Product created', 'ok');
      A.renderers.products();
    } catch (e) { toast(e.message, 'err'); }
  };
})();
// Part 2A-b: edit + delete product
(function () {
  const A = window.ADM;
  const el = A.el, toast = (m, t) => window.toast(m, t);

  A.editProduct = function (id) {
    const p = (A.state.products || []).find(x => x.id === id);
    if (!p) return;
    A.openEdit({
      title: 'Edit Product #' + id,
      fields: [
        { name: 'category', label: 'Game / Category', type: 'text', value: p.category },
        { name: 'name', label: 'Name', type: 'text', value: p.name },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: p.description },
        { name: 'img', label: 'Image', type: 'image', value: p.img },
        { name: 'video', label: 'Video', type: 'video', value: p.video || '' },
        { name: 'version', label: 'Version', type: 'text', value: p.version || '' },
        { name: 'status', label: 'Status', type: 'select', value: p.status || 'active',
          options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
        { name: 'featured', label: 'Featured', type: 'checkbox', value: p.featured },
        { name: 'trending', label: 'Trending', type: 'checkbox', value: p.trending }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/products/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.products();
      }
    });
  };

  A.deleteProduct = function (id) {
    A.askConfirm('Delete product #' + id + ' with all plans & keys?', async function () {
      try {
        await window.apiFetch('/api/admin/products/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.products();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 2B: plans modal (add/delete/list)
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.editPlans = async function (productId) {
    const products = await window.apiFetch('/api/admin/products');
    const p = (products || []).find(x => x.id === productId);
    if (!p) return;
    A.state.plansProduct = productId;

    el('editTitle').textContent = 'Plans — ' + p.name;
    el('editActions').style.display = 'none';
    A.state.form = null;

    const planRows = (p.plans && p.plans.length ? p.plans : []).map(function (pl) {
      return '<div class="ent-row">' +
        '<div class="ent-row-main"><div class="ent-row-title">' + esc(pl.name) + ' — ' + money(pl.price) + '</div>' +
        '<div class="ent-row-sub">Stock: ' + (pl.stock || 0) + ' keys</div></div>' +
        '<div class="ent-row-right">' +
          '<button class="ent-pill" style="padding:3px 7px;font-size:10px" onclick="ADM.gotoInventory(' + pl.id + ')">Keys</button> ' +
          '<button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.deletePlan(' + pl.id + ')">Del</button>' +
        '</div></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans yet</p>';

    el('editForm').innerHTML =
      '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px" class="hide-scrollbar">' + planRows + '</div>' +
      '<div style="border-top:1px solid var(--border);padding-top:12px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Add new plan</p>' +
        '<input id="npPlanName" class="input-box" placeholder="Name (Day / Week / Month)">' +
        '<input id="npPlanPrice" type="number" step="0.01" min="0" class="input-box" placeholder="Price USD">' +
        '<button class="btn-ok" style="width:100%;padding:10px" onclick="ADM.addPlan()"><i class="fa-solid fa-plus"></i> Add Plan</button>' +
      '</div>';
    window.openModal('editModal');
  };

  A.addPlan = async function () {
    const name = el('npPlanName').value.trim();
    const price = Number(el('npPlanPrice').value);
    if (!name || !(price >= 0)) return toast('Name + price required', 'err');
    try {
      await window.apiFetch('/api/admin/plans', {
        method: 'POST',
        body: JSON.stringify({ product_id: A.state.plansProduct, name, price })
      });
      toast('Plan added', 'ok');
      A.editPlans(A.state.plansProduct);
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deletePlan = function (id) {
    A.askConfirm('Delete plan #' + id + ' and its keys?', async function () {
      try {
        await window.apiFetch('/api/admin/plans/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.editPlans(A.state.plansProduct);
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  A.gotoInventory = function (planId) {
    A.state.invPlan = planId;
    window.closeModal('editModal');
    A.showSection('inventory');
  };
})();
// Part 2C-1: games renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.games = async function () {
    const list = await window.apiFetch('/api/admin/games');
    A.state.gamesList = list || [];

    const formHtml =
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Game</h3>' +
        '<input id="ngName" class="input-box" placeholder="Game name">' +
        '<input id="ngIcon" class="input-box" placeholder="Icon URL">' +
        '<input type="file" id="ngIconFile" accept="image/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'ngIconFile\',\'ngIcon\')"><i class="fa-solid fa-upload"></i> Choose icon</button>' +
        '<input id="ngCover" class="input-box" placeholder="Cover URL (optional)">' +
        '<input id="ngDesc" class="input-box" placeholder="Description (optional)">' +
        '<label class="ent-check" style="margin-bottom:10px"><input type="checkbox" id="ngFeatured"> Featured</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createGame()"><i class="fa-solid fa-plus"></i> Add Game</button>' +
      '</div>';

    el('admPanel').innerHTML =
      A.head('Games') + formHtml +
      A.table(['ID', 'Icon', 'Name', 'Products', 'Featured', 'Status', 'Actions'],
        A.state.gamesList.map(g =>
          '<tr><td>#' + g.id + '</td>' +
          '<td>' + (g.icon ? '<img src="' + esc(g.icon) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(g.name) + '</b></td>' +
          '<td>' + (g.cheat_count || 0) + '</td>' +
          '<td>' + (g.featured ? '✓' : '—') + '</td>' +
          '<td>' + A.badge(g.status || 'active') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editGame(' + g.id + ')">Edit</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteGame(' + g.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createGame = async function () {
    const name = el('ngName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/games', {
        method: 'POST',
        body: JSON.stringify({
          name, icon: el('ngIcon').value, cover: el('ngCover').value,
          description: el('ngDesc').value, featured: el('ngFeatured').checked
        })
      });
      toast('Game added', 'ok');
      A.renderers.games();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editGame = function (id) {
    const g = (A.state.gamesList || []).find(x => x.id === id);
    if (!g) return;
    A.openEdit({
      title: 'Edit Game #' + id,
      fields: [
        { name: 'name', label: 'Name', type: 'text', value: g.name },
        { name: 'icon', label: 'Icon', type: 'image', value: g.icon },
        { name: 'cover', label: 'Cover', type: 'image', value: g.cover || '' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 2, value: g.description || '' },
        { name: 'status', label: 'Status', type: 'select', value: g.status || 'active',
          options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
        { name: 'featured', label: 'Featured', type: 'checkbox', value: g.featured }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/games/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.games();
      }
    });
  };

  A.deleteGame = function (id) {
    A.askConfirm('Delete game #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/games/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.games();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 2C-2: categories renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.categories = async function () {
    const list = await window.apiFetch('/api/admin/categories');
    A.state.catsList = list || [];

    el('admPanel').innerHTML =
      A.head('Categories') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Category</h3>' +
        '<input id="ncName" class="input-box" placeholder="Name">' +
        '<input id="ncIcon" class="input-box" placeholder="Icon (fa-solid fa-gamepad)">' +
        '<input id="ncSort" type="number" class="input-box" placeholder="Sort order" value="0">' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createCategory()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Name', 'Icon', 'Products', 'Sort', 'Actions'],
        A.state.catsList.map(c =>
          '<tr><td>#' + c.id + '</td><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.icon || '—') + '</td>' +
          '<td>' + (c.product_count || 0) + '</td><td>' + (c.sort || 0) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editCategory(' + c.id + ')">Edit</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteCategory(' + c.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createCategory = async function () {
    const name = el('ncName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name, icon: el('ncIcon').value, sort: Number(el('ncSort').value) || 0 })
      });
      toast('Added', 'ok');
      A.renderers.categories();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editCategory = function (id) {
    const c = (A.state.catsList || []).find(x => x.id === id);
    if (!c) return;
    A.openEdit({
      title: 'Edit Category #' + id,
      fields: [
        { name: 'name', label: 'Name', type: 'text', value: c.name },
        { name: 'icon', label: 'Icon', type: 'text', value: c.icon || '' },
        { name: 'sort', label: 'Sort', type: 'number', value: c.sort || 0 }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/categories/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.categories();
      }
    });
  };

  A.deleteCategory = function (id) {
    A.askConfirm('Delete category #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/categories/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.categories();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 2C-3: brands renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.brands = async function () {
    const list = await window.apiFetch('/api/admin/brands');
    A.state.brandsList = list || [];

    el('admPanel').innerHTML =
      A.head('Brands') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Brand</h3>' +
        '<input id="nbName" class="input-box" placeholder="Name">' +
        '<input id="nbLogo" class="input-box" placeholder="Logo URL">' +
        '<input type="file" id="nbLogoFile" accept="image/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'nbLogoFile\',\'nbLogo\')"><i class="fa-solid fa-upload"></i> Choose logo</button>' +
        '<textarea id="nbDesc" class="input-box" style="min-height:50px" placeholder="Description"></textarea>' +
        '<label class="ent-check" style="margin-bottom:10px"><input type="checkbox" id="nbFeatured"> Featured</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createBrand()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Logo', 'Name', 'Featured', 'Actions'],
        A.state.brandsList.map(b =>
          '<tr><td>#' + b.id + '</td>' +
          '<td>' + (b.logo ? '<img src="' + esc(b.logo) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(b.name) + '</b></td><td>' + (b.featured ? '✓' : '—') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editBrand(' + b.id + ')">Edit</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteBrand(' + b.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createBrand = async function () {
    const name = el('nbName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/brands', {
        method: 'POST',
        body: JSON.stringify({ name, logo: el('nbLogo').value, description: el('nbDesc').value, featured: el('nbFeatured').checked })
      });
      toast('Added', 'ok');
      A.renderers.brands();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editBrand = function (id) {
    const b = (A.state.brandsList || []).find(x => x.id === id);
    if (!b) return;
    A.openEdit({
      title: 'Edit Brand #' + id,
      fields: [
        { name: 'name', label: 'Name', type: 'text', value: b.name },
        { name: 'logo', label: 'Logo', type: 'image', value: b.logo || '' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 2, value: b.description || '' },
        { name: 'featured', label: 'Featured', type: 'checkbox', value: b.featured }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/brands/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.brands();
      }
    });
  };

  A.deleteBrand = function (id) {
    A.askConfirm('Delete brand #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/brands/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.brands();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 2D-1: videos renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.videos = async function () {
    const [list, games] = await Promise.all([
      window.apiFetch('/api/admin/videos'),
      fetch('/api/games').then(r => r.json()).catch(() => [])
    ]);
    A.state.videosList = list || [];
    A.state.games = Array.isArray(games) ? games : [];
    const gameOpts = A.state.games.map(g => '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');

    el('admPanel').innerHTML =
      A.head('Videos') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Video</h3>' +
        '<select id="nvGame" class="input-box">' + (gameOpts || '<option value="">— no games —</option>') + '</select>' +
        '<input id="nvTitle" class="input-box" placeholder="Title">' +
        '<input id="nvSub" class="input-box" placeholder="Subtitle (optional)">' +
        '<input id="nvUrl" class="input-box" placeholder="Video URL">' +
        '<input type="file" id="nvFile" accept="video/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'nvFile\',\'nvUrl\')"><i class="fa-solid fa-video"></i> Upload video</button>' +
        '<input id="nvSort" type="number" class="input-box" placeholder="Sort order" value="0">' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createVideo()">Add Video</button>' +
      '</div>' +
      A.table(['ID', 'Title', 'Game', 'URL', 'Sort', 'Actions'],
        A.state.videosList.map(v =>
          '<tr><td>#' + v.id + '</td>' +
          '<td><b>' + esc(v.title) + '</b></td>' +
          '<td>' + esc(v.game_name || '—') + '</td>' +
          '<td style="font-family:var(--font-mono);font-size:10px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(v.video_url || '') + '</td>' +
          '<td>' + (v.sort_order || 0) + '</td>' +
          '<td><button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteVideo(' + v.id + ')">Del</button></td></tr>'));
  };

  A.createVideo = async function () {
    const game_id = Number(el('nvGame').value);
    const title = el('nvTitle').value.trim();
    const video_url = el('nvUrl').value.trim();
    if (!game_id || !title || !video_url) return toast('Game, title & URL required', 'err');
    try {
      await window.apiFetch('/api/admin/videos', {
        method: 'POST',
        body: JSON.stringify({
          game_id, title, subtitle: el('nvSub').value,
          video_url, sort_order: Number(el('nvSort').value) || 0
        })
      });
      toast('Video added', 'ok');
      A.renderers.videos();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deleteVideo = function (id) {
    A.askConfirm('Delete video #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/videos/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.videos();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 2D-2a: inventory shell + plan keys
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.inventory = async function () {
    const products = await window.apiFetch('/api/admin/products');
    A.state.products = products || [];
    const plans = [];
    (products || []).forEach(p => (p.plans || []).forEach(pl => plans.push({ ...pl, product_name: p.name })));
    A.state.allPlans = plans;

    const planOpts = plans.map(pl =>
      '<option value="' + pl.id + '">' + esc(pl.product_name) + ' · ' + esc(pl.name) + ' · ' + money(pl.price) + ' (' + (pl.stock || 0) + ' avail)</option>'
    ).join('');

    el('admPanel').innerHTML =
      A.head('Inventory') +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Select plan</div>' +
        '<select id="invPlanSel" class="input-box" style="margin-bottom:0" onchange="ADM.loadPlanKeys()">' +
          '<option value="">— choose a plan —</option>' + planOpts +
        '</select>' +
      '</div>' +
      '<div id="invArea"></div>' +
      '<div class="ent-card" style="margin-top:14px">' +
        '<div class="ent-card-title">CSV Import <span class="ent-sub">plan_id,key · product,plan,key</span></div>' +
        '<textarea id="invCsv" class="input-box" style="min-height:90px;font-family:var(--font-mono);font-size:11px" placeholder="plan_id,key&#10;1,ALIF-KEY-0001&#10;1,ALIF-KEY-0002"></textarea>' +
        '<div style="display:flex;gap:8px;align-items:center">' +
          '<button class="btn-primary btn-shine" style="padding:10px 14px" onclick="ADM.importCsv()"><i class="fa-solid fa-file-import"></i> Import CSV</button>' +
          '<span id="invCsvMsg" style="font-size:11px;color:var(--text-muted)"></span>' +
        '</div>' +
      '</div>';

    if (A.state.invPlan) {
      el('invPlanSel').value = String(A.state.invPlan);
      A.state.invPlan = null;
      A.loadPlanKeys();
    }
  };

  A.loadPlanKeys = async function () {
    const planId = el('invPlanSel').value;
    const area = el('invArea');
    if (!planId) { area.innerHTML = ''; return; }
    area.innerHTML = '<div class="ent-card"><p style="font-size:12px;color:var(--text-dim)">Loading keys...</p></div>';
    try {
      const keys = await window.apiFetch('/api/admin/keys/' + planId);
      A.state.keysCache = keys || [];
      const avail = (keys || []).filter(k => k.status === 'available').length;
      const sold = (keys || []).filter(k => k.status === 'sold').length;

      area.innerHTML =
        '<div class="ent-card" style="margin-bottom:14px">' +
          '<div class="ent-card-title">Add keys <span class="ent-sub">' + avail + ' available · ' + sold + ' sold</span></div>' +
          '<textarea id="invBulkKeys" class="input-box" style="min-height:80px;font-family:var(--font-mono);font-size:11px" placeholder="ALIF-KEY-0001&#10;ALIF-KEY-0002"></textarea>' +
          '<button class="btn-primary btn-shine" style="padding:10px 14px" onclick="ADM.bulkAddKeys(' + planId + ')"><i class="fa-solid fa-plus"></i> Add Keys</button>' +
        '</div>' +
        A.table(['ID', 'Key', 'Status', 'Order', 'Actions'],
          (keys || []).map(k =>
            '<tr><td>#' + k.id + '</td>' +
            '<td style="font-family:var(--font-mono);font-size:11px;color:var(--key-color)">' + esc(k.key_string) + '</td>' +
            '<td>' + A.badge(k.status) + '</td>' +
            '<td>' + (k.order_id ? '#' + k.order_id : '—') + '</td>' +
            '<td>' + (k.status !== 'sold' ? '<button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.deleteKey(' + k.id + ')">Del</button>' : '—') + '</td></tr>'));
    } catch (e) {
      area.innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">' + esc(e.message) + '</p></div>';
    }
  };
    A.bulkAddKeys = async function (planId) {
    const text = el('invBulkKeys').value.trim();
    if (!text) return toast('No keys entered', 'err');
    try {
      const res = await window.apiFetch('/api/admin/keys', { method: 'POST', body: JSON.stringify({ plan_id: planId, keys: text }) });
      toast(res.message, 'ok');
      A.loadPlanKeys();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deleteKey = function (id) {
    A.askConfirm('Delete key #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/keys/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.loadPlanKeys(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.importCsv = async function () {
    const csv = el('invCsv').value.trim();
    const msg = el('invCsvMsg');
    if (!csv) return toast('CSV empty', 'err');
    msg.textContent = 'Importing...';
    msg.style.color = 'var(--text-muted)';
    try {
      const res = await window.apiFetch('/api/admin2/inventory/import', { method: 'POST', body: JSON.stringify({ csv }) });
      msg.textContent = res.message || 'Imported';
      msg.style.color = 'var(--green-soft)';
      toast(res.message || 'Imported', 'ok');
    } catch (e) {
      msg.textContent = 'Import failed: ' + e.message;
      msg.style.color = '#fca5a5';
    }
  };
})();
// Part 3A-1: orders list renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  if (!A.state.ordersPage) A.state.ordersPage = 1;
  if (!A.state.ordersFilter) A.state.ordersFilter = { status: '', search: '' };

  A.renderers.orders = async function () {
    const f = A.state.ordersFilter;
    const qp = ['limit=20', 'page=' + A.state.ordersPage];
    if (f.status) qp.push('status=' + encodeURIComponent(f.status));
    if (f.search) qp.push('search=' + encodeURIComponent(f.search));

    let data;
    try {
      data = await window.apiFetch('/api/admin2/orders?' + qp.join('&'));
    } catch (e) {
      const list = await window.apiFetch('/api/admin/orders');
      data = { orders: list || [], total: (list || []).length, page: 1, pages: 1 };
    }
    A.state.orders = data.orders || [];

    const chips = [['', 'All'], ['Pending', 'Pending'], ['Paid', 'Paid'], ['Cancelled', 'Cancelled']];
    const filterBar = chips.map(c =>
      '<span class="ent-pill ' + (f.status === c[0] ? 'active' : '') + '" onclick="ADM.setOrderFilter(\'' + c[0] + '\')">' + c[1] + '</span>'
    ).join('');

    el('admPanel').innerHTML =
      A.head('Orders', filterBar) +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div style="display:flex;gap:8px">' +
          '<input id="ordSearch" class="input-box" style="margin-bottom:0;flex:1" placeholder="Search email / txid / order id" value="' + esc(f.search) + '" onkeydown="if(event.key===\'Enter\') ADM.doOrderSearch()">' +
          '<button class="btn-primary btn-shine" style="padding:10px 14px" onclick="ADM.doOrderSearch()"><i class="fa-solid fa-magnifying-glass"></i></button>' +
        '</div>' +
      '</div>' +
      A.table(['ID', 'User', 'Items', 'Total', 'Method', 'Status', 'Actions'],
        (A.state.orders).map(o => {
          const itemsSummary = (o.items || []).map(it => esc(it.product_name || '') + ' (' + esc(it.plan_name || '') + ')').join('<br>') || '—';
          return '<tr>' +
            '<td>#' + o.id + '<br><span style="font-size:9px;color:var(--text-dim)">' + esc((o.created_at || '').slice(0, 16)) + '</span></td>' +
            '<td>' + esc(o.email || 'deleted') + '</td>' +
            '<td style="font-size:11px">' + itemsSummary + '</td>' +
            '<td><b>' + money(o.total_amount) + '</b></td>' +
            '<td style="font-size:11px">' + esc(o.payment_method || '') + '<br><span style="font-size:9px;color:var(--text-dim);font-family:var(--font-mono)">' + esc((o.txid || '').slice(0, 24)) + '</span></td>' +
            '<td>' + A.badge(o.status) + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.openOrder(' + o.id + ')">View</button> ' +
              (o.status === 'Pending'
                ? '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.approveOrder(' + o.id + ')">Approve</button>'
                : '') +
            '</td></tr>';
        })) +
      (data.pages > 1
        ? '<div style="display:flex;justify-content:center;gap:10px;margin-top:14px;align-items:center">' +
          '<button class="ent-pill" onclick="ADM.goOrdersPage(' + (data.page - 1) + ')" ' + (data.page <= 1 ? 'disabled' : '') + '>← Prev</button>' +
          '<span style="font-size:11px;color:var(--text-muted)">Page ' + data.page + ' / ' + data.pages + ' · ' + data.total + ' total</span>' +
          '<button class="ent-pill" onclick="ADM.goOrdersPage(' + (data.page + 1) + ')" ' + (data.page >= data.pages ? 'disabled' : '') + '>Next →</button>' +
        '</div>'
        : '');
  };

  A.setOrderFilter = function (s) {
    A.state.ordersFilter.status = s;
    A.state.ordersPage = 1;
    A.renderers.orders();
  };

  A.doOrderSearch = function () {
    A.state.ordersFilter.search = (el('ordSearch') ? el('ordSearch').value : '').trim();
    A.state.ordersPage = 1;
    A.renderers.orders();
  };

  A.goOrdersPage = function (p) {
    if (p < 1) return;
    A.state.ordersPage = p;
    A.renderers.orders();
  };

  A.approveOrder = function (id) {
    A.askConfirm('Approve order #' + id + ' and deliver keys?', async function () {
      try {
        await window.apiFetch('/api/admin2/orders/' + id + '/verify-payment', {
          method: 'POST', body: JSON.stringify({ reason: 'Approved from orders list' })
        });
      } catch (e) {
        try { await window.apiFetch('/api/admin/approve-order', { method: 'POST', body: JSON.stringify({ orderId: id }) }); }
        catch (e2) { return toast(e2.message, 'err'); }
      }
      toast('Approved', 'ok');
      A.renderers.orders();
    });
  };
})();
// Part 3A-2: order detail modal + actions
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.openOrder = async function (id) {
    let o;
    try {
      o = await window.apiFetch('/api/admin2/orders/' + id);
    } catch (e) {
      try { o = await window.apiFetch('/api/admin/order/' + id); }
      catch (e2) { return toast(e2.message, 'err'); }
    }
    A.state.curOrder = o;
    o.notes = o.notes || [];
    o.events = o.events || [];

    const itemsHtml = (o.items || []).map(it =>
      '<div class="ent-row">' +
        '<div class="ent-row-ico"><i class="fa-solid fa-key"></i></div>' +
        '<div class="ent-row-main"><div class="ent-row-title">' + esc(it.product_name || '') + ' — ' + esc(it.plan_name || '') + '</div>' +
        '<div class="ent-row-sub">' + money(it.price) + ' · ' + esc(it.delivered_key || 'PENDING') + '</div></div>' +
      '</div>').join('') || '<p style="font-size:12px;color:var(--text-dim)">No items</p>';

    const eventsHtml = o.events.map(ev =>
      '<div class="ent-row"><div class="ent-row-ico"><i class="fa-solid fa-clock-rotate-left"></i></div>' +
      '<div class="ent-row-main"><div class="ent-row-title" style="font-size:11px">' + esc(ev.type || '') + '</div>' +
      '<div class="ent-row-sub">' + esc(ev.message || '') + ' · ' + esc((ev.created_at || '').slice(0, 16)) + '</div></div></div>'
    ).join('') || '<p style="font-size:12px;color:var(--text-dim)">No events</p>';

    const notesHtml = o.notes.map(n =>
      '<div class="ent-row"><div class="ent-row-main"><div class="ent-row-title" style="font-size:11px">' + esc(n.admin_email || 'admin') + '</div>' +
      '<div class="ent-row-sub">' + esc(n.note || '') + ' · ' + esc((n.created_at || '').slice(0, 16)) + '</div></div></div>'
    ).join('') || '<p style="font-size:12px;color:var(--text-dim)">No notes</p>';

    const actions =
      (o.status === 'Pending' ? '<button class="btn-ok" style="padding:9px 14px" onclick="ADM.verifyPayment(' + o.id + ')">✓ Verify payment</button> ' : '') +
      (o.status === 'Pending' ? '<button class="btn-danger" style="padding:9px 14px" onclick="ADM.cancelOrder(' + o.id + ')">✕ Cancel</button> ' : '') +
      (o.status === 'Paid' ? '<button class="btn-danger" style="padding:9px 14px" onclick="ADM.refundOrder(' + o.id + ')">Refund</button> ' : '') +
      '<button class="ent-pill" style="padding:9px 14px" onclick="ADM.resendOrder(' + o.id + ')">Resend notif</button>';

    el('editTitle').textContent = 'Order #' + o.id;
    el('editActions').style.display = 'none';
    A.state.form = null;

    el('editForm').innerHTML =
      '<div style="font-size:12px;line-height:1.8">' +
        '<p><b>User:</b> ' + esc(o.email) + ' · <b>Status:</b> ' + A.badge(o.status) + '</p>' +
        '<p><b>Total:</b> ' + money(o.total_amount) + ' · <b>Method:</b> ' + esc(o.payment_method || '') + '</p>' +
        '<p><b>TXID:</b> <span style="font-family:var(--font-mono);font-size:11px">' + esc(o.txid || '—') + '</span></p>' +
        '<p><b>Created:</b> ' + esc((o.created_at || '').slice(0, 16)) + '</p>' +
      '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Actions</p>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px">' + actions + '</div>' +
      '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Items</p>' + itemsHtml +
      '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Timeline</p>' + eventsHtml +
      '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Internal notes</p>' + notesHtml +
        '<textarea id="ordNote" class="input-box" style="min-height:50px;margin-top:6px" placeholder="Add internal note..."></textarea>' +
        '<button class="ent-pill" style="padding:8px 12px" onclick="ADM.addOrderNote(' + o.id + ')">Save note</button>' +
      '</div>';
    window.openModal('editModal');
  };

  A.verifyPayment = function (id) {
    A.askConfirm('Verify payment for order #' + id + '? Keys will be delivered.', async function () {
      try {
        await window.apiFetch('/api/admin2/orders/' + id + '/verify-payment', {
          method: 'POST', body: JSON.stringify({ reason: 'Verified from admin panel' })
        });
      } catch (e) {
        try { await window.apiFetch('/api/admin/approve-order', { method: 'POST', body: JSON.stringify({ orderId: id }) }); }
        catch (e2) { return toast(e2.message, 'err'); }
      }
      toast('Payment verified', 'ok');
      A.openOrder(id);
      if (A.renderers.orders) A.renderers.orders();
    });
  };

  A.cancelOrder = function (id) {
    A.openEdit({
      title: 'Cancel order #' + id,
      fields: [{ name: 'reason', label: 'Reason (min 3 chars)', type: 'text', placeholder: 'Customer requested' }],
      onSave: async function (d) {
        if (!d.reason || d.reason.length < 3) throw new Error('Reason required');
        try {
          await window.apiFetch('/api/admin2/orders/' + id + '/cancel', { method: 'POST', body: JSON.stringify({ reason: d.reason }) });
        } catch (e) {
          await window.apiFetch('/api/admin/reject-order', { method: 'POST', body: JSON.stringify({ orderId: id }) });
        }
        toast('Cancelled', 'ok');
        if (A.renderers.orders) A.renderers.orders();
      }
    });
  };

  A.refundOrder = function (id) {
    const o = A.state.curOrder || {};
    const maxR = (o.total_amount || 0) - (o.refund_amount || 0);
    A.openEdit({
      title: 'Refund order #' + id,
      fields: [
        { name: 'amount', label: 'Amount (max ' + money(maxR) + ')', type: 'number', step: '0.01', value: maxR },
        { name: 'reason', label: 'Reason', type: 'text', value: 'Refund by admin' }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin2/orders/' + id + '/refund', { method: 'POST', body: JSON.stringify({ amount: Number(d.amount), reason: d.reason }) });
        toast('Refunded to wallet', 'ok');
        if (A.renderers.orders) A.renderers.orders();
      }
    });
  };

  A.resendOrder = async function (id) {
    try {
      await window.apiFetch('/api/admin2/orders/' + id + '/resend', { method: 'POST' });
      toast('Notification resent', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  A.addOrderNote = async function (id) {
    const note = el('ordNote') ? el('ordNote').value.trim() : '';
    if (!note) return toast('Write a note', 'err');
    try {
      await window.apiFetch('/api/admin2/orders/' + id + '/notes', { method: 'POST', body: JSON.stringify({ note }) });
      toast('Note saved', 'ok');
      A.openOrder(id);
    } catch (e) { toast(e.message, 'err'); }
  };
})();
// Part 3B-1: topups renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.topups = async function () {
    const list = await window.apiFetch('/api/admin/topups');
    A.state.topups = list || [];

    el('admPanel').innerHTML =
      A.head('Top-ups') +
      A.table(['ID', 'User', 'Amount', 'Method', 'Reference', 'Status', 'Actions'],
        (A.state.topups || []).map(t =>
          '<tr>' +
            '<td>#' + t.id + '</td>' +
            '<td>' + esc(t.email || '') + '</td>' +
            '<td><b>' + money(t.amount) + '</b></td>' +
            '<td>' + esc(t.method || '') + '</td>' +
            '<td style="font-family:var(--font-mono);font-size:10px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc((t.reference || '').slice(0, 40)) + '</td>' +
            '<td>' + A.badge(t.status) + '</td>' +
            '<td style="white-space:nowrap">' +
              (t.status === 'Pending'
                ? '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAction(' + t.id + ',\'approve\')">Approve</button> ' +
                  '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAction(' + t.id + ',\'reject\')">Reject</button>'
                : '—') +
            '</td></tr>'));
  };

  A.topupAction = function (id, action) {
    A.askConfirm((action === 'approve' ? 'Approve' : 'Reject') + ' top-up #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/topup-action', { method: 'POST', body: JSON.stringify({ id, action }) });
        toast('Done', 'ok');
        A.renderers.topups();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 3B-2: coupons renderer + CRUD + restrictions
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.coupons = async function () {
    const list = await window.apiFetch('/api/admin/coupons');
    A.state.coupons = list || [];

    el('admPanel').innerHTML =
      A.head('Coupons', '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.newCoupon()"><i class="fa-solid fa-plus"></i> New Coupon</button>') +
      A.table(['Code', 'Type', 'Value', 'Min Order', 'Used / Max', 'Expires', 'Enabled', 'Actions'],
        (A.state.coupons || []).map(c => {
          const exp = c.expires_at ? new Date(Number(c.expires_at)).toISOString().slice(0, 10) : '—';
          return '<tr>' +
            '<td><b>' + esc(c.code) + '</b></td>' +
            '<td>' + esc(c.type) + '</td>' +
            '<td>' + (c.type === 'percent' ? c.value + '%' : money(c.value)) + '</td>' +
            '<td>' + money(c.min_order) + '</td>' +
            '<td>' + c.used_count + ' / ' + c.max_uses + '</td>' +
            '<td style="font-size:11px">' + exp + '</td>' +
            '<td>' + (c.enabled ? '✓' : '—') + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editCoupon(' + c.id + ')">Edit</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editCouponRestrict(' + c.id + ')">Restrict</button> ' +
              '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteCoupon(' + c.id + ')">Del</button>' +
            '</td></tr>';
        }));
  };

  A.newCoupon = function () {
    A.openEdit({
      title: 'New Coupon',
      fields: [
        { name: 'code', label: 'Code', type: 'text', placeholder: 'e.g. SAVE20' },
        { name: 'type', label: 'Type', type: 'select', options: [{ value: 'percent', label: 'Percent' }, { value: 'flat', label: 'Flat $' }] },
        { name: 'value', label: 'Value (e.g. 10 for 10% or $10)', type: 'number', step: '0.01' },
        { name: 'min_order', label: 'Min order $', type: 'number', value: 0 },
        { name: 'max_uses', label: 'Max uses', type: 'number', value: 100 },
        { name: 'expires_at', label: 'Expires (YYYY-MM-DD, empty = never)', type: 'text', placeholder: '2026-12-31' },
        { name: 'enabled', label: 'Enabled', type: 'checkbox', value: true }
      ],
      onSave: async function (d) {
        d.code = String(d.code || '').toUpperCase().trim();
        if (!d.code) throw new Error('Code required');
        if (!(Number(d.value) > 0)) throw new Error('Value required');
        const exp = d.expires_at && /^\d{4}-\d{2}-\d{2}$/.test(d.expires_at) ? new Date(d.expires_at + 'T23:59:59').getTime() : null;
        await window.apiFetch('/api/admin/coupons', {
          method: 'POST',
          body: JSON.stringify({
            code: d.code, type: d.type, value: Number(d.value),
            min_order: Number(d.min_order || 0), max_uses: Number(d.max_uses || 100),
            expires_at: exp, enabled: d.enabled ? 1 : 0
          })
        });
        toast('Coupon created', 'ok');
        A.renderers.coupons();
      }
    });
  };

  A.editCoupon = function (id) {
    const c = (A.state.coupons || []).find(x => x.id === id);
    if (!c) return;
    A.openEdit({
      title: 'Edit ' + c.code,
      fields: [
        { name: 'type', label: 'Type', type: 'select', value: c.type, options: [{ value: 'percent', label: 'Percent' }, { value: 'flat', label: 'Flat $' }] },
        { name: 'value', label: 'Value', type: 'number', step: '0.01', value: c.value },
        { name: 'min_order', label: 'Min order $', type: 'number', value: c.min_order },
        { name: 'max_uses', label: 'Max uses', type: 'number', value: c.max_uses },
        { name: 'expires_at', label: 'Expires (YYYY-MM-DD, empty = never)', type: 'text', value: c.expires_at ? new Date(Number(c.expires_at)).toISOString().slice(0, 10) : '' },
        { name: 'enabled', label: 'Enabled', type: 'checkbox', value: c.enabled }
      ],
      onSave: async function (d) {
        const exp = d.expires_at && /^\d{4}-\d{2}-\d{2}$/.test(d.expires_at) ? new Date(d.expires_at + 'T23:59:59').getTime() : null;
        await window.apiFetch('/api/admin/coupons/' + id, {
          method: 'PATCH',
          body: JSON.stringify({
            type: d.type, value: Number(d.value), min_order: Number(d.min_order || 0),
            max_uses: Number(d.max_uses || 100), expires_at: exp, enabled: d.enabled ? 1 : 0
          })
        });
        toast('Updated', 'ok');
        A.renderers.coupons();
      }
    });
  };

  A.editCouponRestrict = async function (id) {
    let r;
    try { r = await window.apiFetch('/api/admin2/coupons/' + id + '/restrictions'); }
    catch (e) { return toast('Restrictions API not loaded (admin_api3?)', 'err'); }
    A.openEdit({
      title: 'Restrictions — ' + r.code,
      fields: [
        { name: 'starts_at', label: 'Starts (YYYY-MM-DD or empty)', type: 'text', value: r.starts_at ? new Date(Number(r.starts_at)).toISOString().slice(0, 10) : '' },
        { name: 'expires_at', label: 'Expires (YYYY-MM-DD or empty)', type: 'text', value: r.expires_at ? new Date(Number(r.expires_at)).toISOString().slice(0, 10) : '' },
        { name: 'min_order', label: 'Min order $', type: 'number', value: r.min_order || 0 },
        { name: 'max_uses', label: 'Max uses', type: 'number', value: r.max_uses || 100 },
        { name: 'product_ids', label: 'Product IDs (comma-sep, empty = all)', type: 'text', value: (r.product_ids || []).join(',') },
        { name: 'category_ids', label: 'Category names (comma-sep, empty = all)', type: 'text', value: (r.category_ids || []).join(',') },
        { name: 'user_ids', label: 'User IDs (comma-sep, empty = all)', type: 'text', value: (r.user_ids || []).join(',') }
      ],
      onSave: async function (d) {
        const toArr = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
        const toTs = v => v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00').getTime() : null;
        const toTsEnd = v => v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T23:59:59').getTime() : null;
        await window.apiFetch('/api/admin2/coupons/' + id + '/restrictions', {
          method: 'PUT',
          body: JSON.stringify({
            starts_at: toTs(d.starts_at),
            expires_at: toTsEnd(d.expires_at),
            min_order: Number(d.min_order || 0),
            max_uses: Number(d.max_uses || 100),
            product_ids: toArr(d.product_ids),
            category_ids: toArr(d.category_ids),
            user_ids: toArr(d.user_ids)
          })
        });
        toast('Restrictions updated', 'ok');
        A.renderers.coupons();
      }
    });
  };

  A.deleteCoupon = function (id) {
    A.askConfirm('Delete coupon #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/coupons/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.coupons(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 3B-3: payments (events) + reconciliation
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.payments = async function () {
    let list;
    try { list = await window.apiFetch('/api/admin2/payment-events?limit=200'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Payments') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Payment events API not loaded (admin_api3.js check karo): ' + esc(e.message) + '</p></div>';
      return;
    }
    A.state.paymentEvents = list || [];

    el('admPanel').innerHTML =
      A.head('Payments', '<button class="ent-pill" onclick="ADM.refreshPayments()"><i class="fa-solid fa-rotate"></i> Refresh</button>') +
      A.table(['ID', 'Provider', 'Event', 'Reference', 'Sig', 'Processed', 'When'],
        (A.state.paymentEvents || []).map(e =>
          '<tr>' +
            '<td>#' + e.id + '</td>' +
            '<td>' + esc(e.provider || '') + '</td>' +
            '<td><b>' + esc(e.event_type || '') + '</b></td>' +
            '<td style="font-family:var(--font-mono);font-size:10px">' + esc((e.reference || '').slice(0, 40)) + '</td>' +
            '<td>' + (e.signature_valid ? '✓' : '—') + '</td>' +
            '<td>' + (e.processed ? '✓' : '—') + '</td>' +
            '<td style="font-size:11px">' + esc((e.created_at || '').slice(0, 16)) + '</td>' +
          '</tr>'));
  };

  A.refreshPayments = function () { A.renderers.payments(); };

  A.renderers.reconciliation = async function () {
    let r;
    try { r = await window.apiFetch('/api/admin2/reconciliation'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Reconciliation') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Reconciliation API not loaded (admin_api3.js): ' + esc(e.message) + '</p></div>';
      return;
    }
    const t = r.totals || {};
    const kpi = (label, val) =>
      '<div class="ent-kpi"><div class="kpi-top"><span class="kpi-lbl">' + label + '</span></div><div class="kpi-val">' + val + '</div></div>';

    const staleOrdersHtml = A.table(['ID', 'User', 'Amount', 'Method', 'TXID', 'Created'],
      (r.staleOrders || []).map(o =>
        '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td>' +
        '<td>' + esc(o.payment_method || '') + '</td><td style="font-family:var(--font-mono);font-size:10px">' + esc((o.txid || '').slice(0, 20)) + '</td>' +
        '<td style="font-size:11px">' + esc((o.created_at || '').slice(0, 16)) + '</td></tr>'));

    const staleTopupsHtml = A.table(['ID', 'User', 'Amount', 'Method', 'Reference', 'Created'],
      (r.staleTopups || []).map(x =>
        '<tr><td>#' + x.id + '</td><td>' + esc(x.email) + '</td><td>' + money(x.amount) + '</td>' +
        '<td>' + esc(x.method || '') + '</td><td style="font-family:var(--font-mono);font-size:10px">' + esc((x.reference || '').slice(0, 24)) + '</td>' +
        '<td style="font-size:11px">' + esc((x.created_at || '').slice(0, 16)) + '</td></tr>'));

    const dupHtml = A.table(['TXID', 'Count', 'Order IDs'],
      (r.duplicateTxids || []).map(x =>
        '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(x.txid) + '</td><td><b>' + x.c + '</b></td><td>' + esc(x.order_ids) + '</td></tr>'));

    el('admPanel').innerHTML =
      A.head('Reconciliation', '<button class="ent-pill" onclick="ADM.renderers.reconciliation()"><i class="fa-solid fa-rotate"></i> Refresh</button>') +
      '<div class="ent-kpis">' +
        kpi('Paid Orders Total', money(t.paidOrdersTotal)) +
        kpi('Wallet Credits', money(t.walletCredits)) +
        kpi('Wallet Debits', money(t.walletDebits)) +
        kpi('Net Wallet', money(t.netWallet)) +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Stale pending orders (30+ min)</div>' + staleOrdersHtml +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Stale pending top-ups (30+ min)</div>' + staleTopupsHtml +
      '</div>' +
      '<div class="ent-card">' +
        '<div class="ent-card-title">Duplicate TXIDs</div>' + dupHtml +
      '</div>';
  };
})();
// Part 4A-1: users renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  A.renderers.users = async function () {
    const list = await window.apiFetch('/api/admin/users-full');
    A.state.usersList = list || [];

    el('admPanel').innerHTML =
      A.head('Users') +
      A.table(['ID', 'Email', 'Username', 'Balance', 'Orders', 'Spent', 'Role', 'Status', 'Actions'],
        (A.state.usersList || []).map(u =>
          '<tr>' +
            '<td>#' + u.id + '</td>' +
            '<td>' + esc(u.email) + '</td>' +
            '<td>' + esc(u.username || '—') + '</td>' +
            '<td>' + money(u.balance || 0) + '</td>' +
            '<td>' + (u.orders_count || 0) + '</td>' +
            '<td>' + money(u.spent || 0) + '</td>' +
            '<td>' + A.badge(u.role) + '</td>' +
            '<td>' + A.badge(u.status) + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.openUser(' + u.id + ')">View</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editUserBalance(' + u.id + ')">$</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.toggleUserStatus(' + u.id + ',\'' + (u.status === 'active' ? 'blocked' : 'active') + '\')">' + (u.status === 'active' ? 'Block' : 'Unblock') + '</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.resetUserPass(' + u.id + ')">Reset PW</button> ' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.notifyUser(' + u.id + ')">Notify</button>' +
            '</td></tr>'));
  };

  A.editUserBalance = function (id) {
    const u = (A.state.usersList || []).find(x => x.id === id);
    if (!u) return;
    A.openEdit({
      title: 'Balance — ' + u.email,
      fields: [
        { name: 'current', label: 'Current balance', type: 'text', value: money(u.balance || 0) },
        { name: 'amount', label: 'Amount (positive = add, negative = subtract)', type: 'number', step: '0.01', placeholder: 'e.g. 10 or -5' },
        { name: 'mode', label: 'Mode', type: 'select', options: [{ value: 'add', label: 'Add to balance' }, { value: 'set', label: 'Set balance to' }] }
      ],
      onSave: async function (d) {
        const amount = Number(d.amount);
        if (isNaN(amount)) throw new Error('Amount required');
        await window.apiFetch('/api/admin/user-balance', {
          method: 'POST',
          body: JSON.stringify({ userId: id, amount, mode: d.mode })
        });
        toast('Balance updated', 'ok');
        A.renderers.users();
      }
    });
  };

  A.toggleUserStatus = function (id, status) {
    A.askConfirm((status === 'blocked' ? 'Block' : 'Unblock') + ' user #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/user-status', { method: 'POST', body: JSON.stringify({ userId: id, status }) });
        toast('Updated', 'ok');
        A.renderers.users();
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  A.resetUserPass = function (id) {
    A.openEdit({
      title: 'Reset password for user #' + id,
      fields: [{ name: 'newPass', label: 'New password (min 6)', type: 'text', placeholder: 'New password' }],
      onSave: async function (d) {
        if (!d.newPass || d.newPass.length < 6) throw new Error('Password min 6');
        await window.apiFetch('/api/admin/reset-password', { method: 'POST', body: JSON.stringify({ userId: id, newPass: d.newPass }) });
        toast('Password reset', 'ok');
      }
    });
  };

  A.notifyUser = function (id) {
    A.openEdit({
      title: 'Send notification to user #' + id,
      fields: [
        { name: 'type', label: 'Type', type: 'select', options: [{ value: 'general', label: 'General' }, { value: 'order', label: 'Order' }, { value: 'update', label: 'Update' }, { value: 'support', label: 'Support' }] },
        { name: 'message', label: 'Message', type: 'textarea', rows: 3, placeholder: 'Write a short message...' }
      ],
      onSave: async function (d) {
        if (!d.message || d.message.length < 2) throw new Error('Message required');
        await window.apiFetch('/api/admin2/users/' + id + '/notify', { method: 'POST', body: JSON.stringify({ type: d.type, message: d.message }) });
        toast('Notification sent', 'ok');
      }
    });
  };
    A.openUser = async function (id) {
    let agg;
    try {
      agg = await window.apiFetch('/api/admin2/users/' + id + '/aggregate');
    } catch (e) {
      const list = await window.apiFetch('/api/admin/users-full').catch(() => []);
      const u = (list || []).find(x => x.id === id);
      if (!u) return toast(e.message, 'err');
      agg = { user: u, orders: [], payments: [], tickets: [], purchases: [] };
    }
    A.state.curUser = agg.user;

    const u = agg.user || {};
    const ordersHtml = A.table(['ID', 'Amount', 'Status', 'Method', 'Created'],
      (agg.orders || []).map(o =>
        '<tr><td>#' + o.id + '</td><td>' + money(o.total_amount) + '</td><td>' + A.badge(o.status) + '</td>' +
        '<td style="font-size:11px">' + esc(o.payment_method || '') + '</td>' +
        '<td style="font-size:11px">' + esc((o.created_at || '').slice(0, 16)) + '</td></tr>'));

    const payHtml = A.table(['ID', 'Amount', 'Method', 'Status', 'When'],
      (agg.payments || []).map(x =>
        '<tr><td>#' + x.id + '</td><td>' + money(x.amount) + '</td><td>' + esc(x.method || '') + '</td>' +
        '<td>' + A.badge(x.status) + '</td><td style="font-size:11px">' + esc((x.created_at || '').slice(0, 16)) + '</td></tr>'));

    const ticketsHtml = (agg.tickets || []).map(t =>
      '<div class="ent-row"><div class="ent-row-ico"><i class="fa-solid fa-headset"></i></div>' +
      '<div class="ent-row-main"><div class="ent-row-title">#' + t.id + ' — ' + esc(t.subject) + '</div>' +
      '<div class="ent-row-sub">' + esc(t.priority || '') + ' · ' + esc((t.created_at || '').slice(0, 16)) + '</div></div>' +
      '<div class="ent-row-right">' + A.badge(t.status) + '</div></div>'
    ).join('') || '<p style="font-size:12px;color:var(--text-dim)">No tickets</p>';

    const purchHtml = A.table(['Product', 'Plan', 'Key', 'When'],
      (agg.purchases || []).map(p =>
        '<tr><td>' + esc(p.product_name || '') + '</td><td>' + esc(p.plan_name || '') + '</td>' +
        '<td style="font-family:var(--font-mono);font-size:10px;color:var(--key-color)">' + esc(p.delivered_key || '') + '</td>' +
        '<td style="font-size:11px">' + esc((p.created_at || '').slice(0, 16)) + '</td></tr>'));

    el('editTitle').textContent = 'User — ' + (u.email || '#' + id);
    el('editActions').style.display = 'none';
    A.state.form = null;

    el('editForm').innerHTML =
      '<div style="font-size:12px;line-height:1.8">' +
        '<p><b>Email:</b> ' + esc(u.email || '') + ' · <b>Username:</b> ' + esc(u.username || '—') + '</p>' +
        '<p><b>Role:</b> ' + A.badge(u.role || 'user') + ' · <b>Status:</b> ' + A.badge(u.status || 'active') + '</p>' +
        '<p><b>Balance:</b> ' + money(u.balance || 0) + ' · <b>Last login:</b> ' + esc((u.last_login || '—').slice(0, 16)) + '</p>' +
        '<p><b>Joined:</b> ' + esc((u.created_at || '').slice(0, 16)) + '</p>' +
      '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Orders (' + (agg.orders || []).length + ')</p>' + ordersHtml + '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Payments (' + (agg.payments || []).length + ')</p>' + payHtml + '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Purchases</p>' + purchHtml + '</div>' +
      '<div style="border-top:1px solid var(--border);margin:10px 0;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Support tickets</p>' + ticketsHtml + '</div>';
    window.openModal('editModal');
  };
})();
// Part 4B: reviews renderer (moderation + reported)
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  if (!A.state.reviewsFilter) A.state.reviewsFilter = '';

  A.renderers.reviews = async function () {
    const qp = A.state.reviewsFilter ? ('?status=' + A.state.reviewsFilter) : '';
    const list = await window.apiFetch('/api/admin/reviews' + qp);
    A.state.reviewsList = list || [];

    let reported = [];
    try { reported = await window.apiFetch('/api/admin2/reviews/reported'); } catch (e) {}

    const chips = [['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']];
    const filterBar = chips.map(c =>
      '<span class="ent-pill ' + (A.state.reviewsFilter === c[0] ? 'active' : '') + '" onclick="ADM.setReviewFilter(\'' + c[0] + '\')">' + c[1] + '</span>'
    ).join('');

    const repHtml = (reported || []).length
      ? '<div class="ent-card" style="margin-bottom:14px">' +
          '<div class="ent-card-title">Reported reviews (' + reported.length + ')</div>' +
          A.table(['ID', 'Product', 'User', 'Rating', 'Reports', 'Reasons', 'Comment'], (reported || []).map(r =>
            '<tr><td>#' + r.id + '</td><td>' + esc(r.product_name || '') + '</td><td>' + esc(r.email || '') + '</td>' +
            '<td style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</td>' +
            '<td><b>' + (r.reports || 0) + '</b></td>' +
            '<td style="font-size:10px;max-width:200px">' + esc(r.reasons || '') + '</td>' +
            '<td style="font-size:11px;max-width:200px">' + esc((r.comment || '').slice(0, 80)) + '</td></tr>')) +
        '</div>'
      : '';

    el('admPanel').innerHTML =
      A.head('Reviews', filterBar) + repHtml +
      A.table(['ID', 'User', 'Product', 'Rating', 'Comment', 'Status', 'Actions'],
        (A.state.reviewsList || []).map(r =>
          '<tr><td>#' + r.id + '</td>' +
          '<td>' + esc(r.email || '—') + '</td>' +
          '<td>' + esc(r.product_name || '—') + '</td>' +
          '<td style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</td>' +
          '<td style="max-width:240px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc((r.comment || '').slice(0, 100)) + '</td>' +
          '<td>' + A.badge(r.status) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn-ok" style="padding:4px 7px;font-size:9px" onclick="ADM.moderateReview(' + r.id + ',\'approved\')">✓</button> ' +
            '<button class="btn-danger" style="padding:4px 7px;font-size:9px" onclick="ADM.moderateReview(' + r.id + ',\'rejected\')">✕</button> ' +
            '<button class="ent-pill" style="padding:4px 7px;font-size:9px" onclick="ADM.deleteReview(' + r.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.setReviewFilter = function (s) { A.state.reviewsFilter = s; A.renderers.reviews(); };

  A.moderateReview = async function (id, status) {
    try {
      await window.apiFetch('/api/admin/reviews/' + id, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast('Review ' + status, 'ok');
      A.renderers.reviews();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deleteReview = function (id) {
    A.askConfirm('Delete review #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin/reviews/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.reviews();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 4C-1: tickets list + open
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.tickets = async function () {
    const list = await window.apiFetch('/api/admin/tickets');
    A.state.tickets = list || [];

    el('admPanel').innerHTML =
      A.head('Support Tickets') +
      A.table(['ID', 'User', 'Subject', 'Category', 'Priority', 'Status', 'Actions'],
        (A.state.tickets || []).map(t =>
          '<tr>' +
            '<td>#' + t.id + '</td>' +
            '<td>' + esc(t.email || '') + '</td>' +
            '<td style="max-width:200px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.subject || '') + '</td>' +
            '<td>' + esc(t.category || '') + '</td>' +
            '<td>' + A.badge(t.priority || 'normal') + '</td>' +
            '<td>' + A.badge(t.status) + '</td>' +
            '<td><button class="btn-primary btn-shine" style="padding:5px 10px;font-size:10px" onclick="ADM.openTicket(' + t.id + ')">Open</button></td></tr>'));
  };

  A.openTicket = async function (id) {
    let t;
    try {
      t = await window.apiFetch('/api/admin2/tickets/' + id);
    } catch (e) {
      t = (A.state.tickets || []).find(x => x.id === id);
      if (!t) return toast('Ticket not found', 'err');
      t.notes = [];
    }
    A.state.curTicket = t;

    const msgs = (t.messages || []).map(m =>
      '<div style="padding:8px 10px;border-radius:10px;margin-bottom:6px;background:' + (m.is_admin ? 'rgba(56,189,248,.10)' : 'var(--stat-bg)') + '">' +
        '<p style="font-size:10px;color:var(--text-dim)">' + (m.is_admin ? 'Admin' : 'User') + ' · ' + esc((m.created_at || '').slice(0, 16)) + '</p>' +
        '<p style="font-size:12px;color:var(--text-sec)">' + esc(m.message) + '</p></div>'
    ).join('') || '<p style="font-size:12px;color:var(--text-dim)">No messages</p>';

    const notes = (t.notes || []).map(n =>
      '<div class="ent-row"><div class="ent-row-main"><div class="ent-row-title" style="font-size:11px">' + esc(n.admin_email || 'admin') + '</div>' +
      '<div class="ent-row-sub">' + esc(n.note || '') + ' · ' + esc((n.created_at || '').slice(0, 16)) + '</div></div></div>'
    ).join('');

    el('editTitle').textContent = 'Ticket #' + id;
    el('editActions').style.display = 'none';
    A.state.form = null;

    el('editForm').innerHTML =
      '<div style="font-size:12px;line-height:1.7;margin-bottom:10px">' +
        '<p><b>' + esc(t.subject) + '</b> · ' + A.badge(t.status) + ' ' + A.badge(t.priority || 'normal') + '</p>' +
        '<p style="color:var(--text-muted)">' + esc(t.email || '') + ' · ' + esc((t.created_at || '').slice(0, 16)) + '</p>' +
      '</div>' +
      '<div style="max-height:30vh;overflow-y:auto;margin-bottom:10px" class="hide-scrollbar">' + msgs + '</div>' +
      '<textarea id="admTicketReply" class="input-box" style="min-height:70px" placeholder="Reply to user..."></textarea>' +
      '<select id="admTicketStatus" class="input-box">' +
        '<option value="Pending">Pending</option>' +
        '<option value="Open">Keep Open</option>' +
        '<option value="Closed">Closed</option>' +
      '</select>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="ADM.replyTicket(' + id + ')">Send Reply</button>' +
      '<div style="border-top:1px solid var(--border);margin-top:12px;padding-top:10px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:6px">Internal notes</p>' + (notes || '') +
        '<textarea id="admTicketNote" class="input-box" style="min-height:44px" placeholder="Add internal note..."></textarea>' +
        '<button class="ent-pill" style="padding:8px 12px" onclick="ADM.addTicketNote(' + id + ')">Save note</button>' +
      '</div>';
    window.openModal('editModal');
  };
    A.replyTicket = async function (id) {
    const message = el('admTicketReply') ? el('admTicketReply').value.trim() : '';
    const status = el('admTicketStatus') ? el('admTicketStatus').value : 'Pending';
    if (!message) return toast('Write reply', 'err');
    try {
      await window.apiFetch('/api/admin/reply-ticket', { method: 'POST', body: JSON.stringify({ ticketId: id, message, status }) });
      toast('Replied', 'ok');
      window.closeModal('editModal');
      A.renderers.tickets();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.addTicketNote = async function (id) {
    const note = el('admTicketNote') ? el('admTicketNote').value.trim() : '';
    if (!note) return toast('Write a note', 'err');
    try {
      await window.apiFetch('/api/admin2/tickets/' + id + '/note', { method: 'POST', body: JSON.stringify({ note }) });
      toast('Note saved', 'ok');
      A.openTicket(id);
    } catch (e) { toast(e.message, 'err'); }
  };

  A.setTicketPriority = async function (id, priority) {
    try {
      await window.apiFetch('/api/admin2/tickets/' + id, { method: 'PATCH', body: JSON.stringify({ priority }) });
      toast('Priority set to ' + priority, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
})();
// Part 4D: staff + roles + permissions
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  async function loadRoles() {
    try { A.state.roles = await window.apiFetch('/api/admin2/roles'); }
    catch (e) { A.state.roles = []; }
    return A.state.roles;
  }

  A.renderers.staff = async function () {
    const [list] = await Promise.all([
      window.apiFetch('/api/admin2/staff'),
      loadRoles()
    ]);
    A.state.staffList = list || [];
    const roles = A.state.roles || [];

    const roleOpts = roles.map(r =>
      '<option value="' + esc(r.name) + '">' + esc(r.label) + ' (' + (r.permissions || []).length + ' perms)</option>'
    ).join('');

    el('admPanel').innerHTML =
      A.head('Staff', '<button class="ent-pill" onclick="ADM.newStaffRole()"><i class="fa-solid fa-shield"></i> New Role</button>') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Staff</h3>' +
        '<input id="nsEmail" class="input-box" placeholder="Email">' +
        '<input id="nsPass" class="input-box" placeholder="Password (min 6)">' +
        '<input id="nsName" class="input-box" placeholder="Username (optional)">' +
        '<select id="nsRole" class="input-box">' + (roleOpts || '<option value="">— no roles —</option>') + '</select>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createStaff()">Create Staff</button>' +
      '</div>' +
      A.table(['ID', 'Email', 'Username', 'Role', 'Staff Role', 'Status', 'Sessions', 'Actions'],
        (A.state.staffList || []).map(u =>
          '<tr>' +
            '<td>#' + u.id + '</td>' +
            '<td>' + esc(u.email) + '</td>' +
            '<td>' + esc(u.username || '—') + '</td>' +
            '<td>' + A.badge(u.role) + '</td>' +
            '<td><b>' + esc(u.staff_role || '—') + '</b></td>' +
            '<td>' + A.badge(u.status) + '</td>' +
            '<td>' + (u.sessions || 0) + '</td>' +
            '<td style="white-space:nowrap">' +
              (u.role !== 'admin'
                ? '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editStaff(' + u.id + ')">Edit</button> ' +
                  '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.removeStaff(' + u.id + ')">Remove</button>'
                : '—') +
            '</td></tr>'));
  };

  A.createStaff = async function () {
    const email = el('nsEmail').value.trim();
    const password = el('nsPass').value;
    const username = el('nsName').value.trim();
    const staff_role = el('nsRole').value;
    if (!email || !password) return toast('Email + password required', 'err');
    if (password.length < 6) return toast('Password min 6', 'err');
    if (!staff_role) return toast('Select a role', 'err');
    try {
      await window.apiFetch('/api/admin2/staff', {
        method: 'POST',
        body: JSON.stringify({ email, password, username, staff_role })
      });
      toast('Staff created', 'ok');
      A.renderers.staff();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editStaff = function (id) {
    const u = (A.state.staffList || []).find(x => x.id === id);
    if (!u) return;
    const roleOpts = (A.state.roles || []).map(r => ({ value: r.name, label: r.label }));
    A.openEdit({
      title: 'Edit staff — ' + u.email,
      fields: [
        { name: 'staff_role', label: 'Role', type: 'select', value: u.staff_role || '', options: roleOpts },
        { name: 'status', label: 'Status', type: 'select', value: u.status, options: [{ value: 'active', label: 'Active' }, { value: 'blocked', label: 'Blocked' }] }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin2/staff/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.staff();
      }
    });
  };

  A.removeStaff = function (id) {
    A.askConfirm('Remove staff access for user #' + id + '?', async function () {
      try {
        await window.apiFetch('/api/admin2/staff/' + id, { method: 'DELETE' });
        toast('Removed', 'ok');
        A.renderers.staff();
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  A.newStaffRole = function () {
    A.openEdit({
      title: 'New Role',
      fields: [
        { name: 'name', label: 'Role key (lowercase, underscores)', type: 'text', placeholder: 'inventory_manager' },
        { name: 'label', label: 'Display label', type: 'text', placeholder: 'Inventory Manager' },
        { name: 'permissions', label: 'Permissions (comma-separated)', type: 'text', value: 'dashboard.view', hint: 'Available: ' + (A.state.catalog || []).join(', ') }
      ],
      onSave: async function (d) {
        const perms = String(d.permissions || '').split(',').map(s => s.trim()).filter(Boolean);
        await window.apiFetch('/api/admin2/roles', {
          method: 'POST',
          body: JSON.stringify({ name: d.name, label: d.label, permissions: perms })
        });
        toast('Role created', 'ok');
        await loadRoles();
        A.renderers.staff();
      }
    });
  };
})();
// Part 5A: updates renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.updates = async function () {
    const list = await window.apiFetch('/api/admin/updates');
    A.state.updatesList = list || [];

    el('admPanel').innerHTML =
      A.head('Updates') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Post Update</h3>' +
        '<select id="nuType" class="input-box">' +
          '<option value="update">Update</option>' +
          '<option value="new_product">New Product</option>' +
          '<option value="promo">Promo</option>' +
        '</select>' +
        '<input id="nuGame" class="input-box" placeholder="Game name">' +
        '<input id="nuTitle" class="input-box" placeholder="Title">' +
        '<textarea id="nuNote" class="input-box" style="min-height:60px" placeholder="Note / description"></textarea>' +
        '<input id="nuImg" class="input-box" placeholder="Thumbnail URL">' +
        '<input type="file" id="nuImgFile" accept="image/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'nuImgFile\',\'nuImg\')"><i class="fa-solid fa-upload"></i> Choose thumbnail</button>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createUpdate()">Post</button>' +
      '</div>' +
      A.table(['ID', 'Type', 'Game', 'Title', 'Note', 'Actions'],
        (A.state.updatesList || []).map(u =>
          '<tr>' +
            '<td>#' + u.id + '</td>' +
            '<td>' + A.badge(u.type || 'update') + '</td>' +
            '<td>' + esc(u.game || '—') + '</td>' +
            '<td><b>' + esc(u.title || '') + '</b></td>' +
            '<td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px">' + esc(u.note || '') + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editUpdate(' + u.id + ')">Edit</button> ' +
              '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteUpdate(' + u.id + ')">Del</button>' +
            '</td></tr>'));
  };

  A.createUpdate = async function () {
    const title = el('nuTitle').value.trim();
    const note = el('nuNote').value.trim();
    if (!title || !note) return toast('Title + note required', 'err');
    try {
      await window.apiFetch('/api/admin/updates', {
        method: 'POST',
        body: JSON.stringify({
          game: el('nuGame').value, type: el('nuType').value,
          title, note, img: el('nuImg').value
        })
      });
      toast('Posted', 'ok');
      A.renderers.updates();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editUpdate = function (id) {
    const u = (A.state.updatesList || []).find(x => x.id === id);
    if (!u) return;
    A.openEdit({
      title: 'Edit Update #' + id,
      fields: [
        { name: 'type', label: 'Type', type: 'select', value: u.type || 'update', options: [{ value: 'update', label: 'Update' }, { value: 'new_product', label: 'New Product' }, { value: 'promo', label: 'Promo' }] },
        { name: 'game', label: 'Game', type: 'text', value: u.game || '' },
        { name: 'title', label: 'Title', type: 'text', value: u.title || '' },
        { name: 'note', label: 'Note', type: 'textarea', rows: 3, value: u.note || '' },
        { name: 'img', label: 'Thumbnail', type: 'image', value: u.img || '' }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/updates/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers.updates();
      }
    });
  };

  A.deleteUpdate = function (id) {
    A.askConfirm('Delete update #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/updates/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.updates(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 5B: faqs + announcements
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.faqs = async function () {
    const list = await window.apiFetch('/api/admin/faqs');
    A.state.faqsList = list || [];
    el('admPanel').innerHTML =
      A.head('FAQs') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add FAQ</h3>' +
        '<input id="nfQ" class="input-box" placeholder="Question">' +
        '<textarea id="nfA" class="input-box" style="min-height:60px" placeholder="Answer"></textarea>' +
        '<input id="nfSort" type="number" class="input-box" placeholder="Sort order" value="0">' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createFaq()">Add FAQ</button>' +
      '</div>' +
      A.table(['ID', 'Question', 'Answer', 'Sort', 'Actions'],
        (A.state.faqsList || []).map(f =>
          '<tr><td>#' + f.id + '</td>' +
          '<td style="max-width:220px;font-size:11px">' + esc(f.question) + '</td>' +
          '<td style="max-width:300px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(f.answer) + '</td>' +
          '<td>' + (f.sort_order || 0) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editFaq(' + f.id + ')">Edit</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteFaq(' + f.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createFaq = async function () {
    const q = el('nfQ').value.trim();
    const a = el('nfA').value.trim();
    if (!q || !a) return toast('Question + answer required', 'err');
    try {
      await window.apiFetch('/api/admin/faqs', { method: 'POST', body: JSON.stringify({ question: q, answer: a, sort_order: Number(el('nfSort').value) || 0 }) });
      toast('Added', 'ok'); A.renderers.faqs();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editFaq = function (id) {
    const f = (A.state.faqsList || []).find(x => x.id === id); if (!f) return;
    A.openEdit({
      title: 'Edit FAQ #' + id,
      fields: [
        { name: 'question', label: 'Question', type: 'text', value: f.question },
        { name: 'answer', label: 'Answer', type: 'textarea', rows: 3, value: f.answer },
        { name: 'sort_order', label: 'Sort', type: 'number', value: f.sort_order || 0 }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/faqs/' + id, { method: 'PATCH', body: JSON.stringify(d) });
        toast('Updated', 'ok'); A.renderers.faqs();
      }
    });
  };

  A.deleteFaq = function (id) {
    A.askConfirm('Delete FAQ #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/faqs/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.faqs(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.renderers.announcements = async function () {
    const list = await window.apiFetch('/api/admin/announcements');
    A.state.annList = list || [];
    el('admPanel').innerHTML =
      A.head('Announcements') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> New Announcement</h3>' +
        '<input id="naMsg" class="input-box" placeholder="Message (shown in marquee)">' +
        '<input id="naSort" type="number" class="input-box" placeholder="Sort order" value="0">' +
        '<label class="ent-check" style="margin-bottom:10px"><input type="checkbox" id="naActive" checked> Active</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createAnn()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Message', 'Active', 'Sort', 'Actions'],
        (A.state.annList || []).map(a =>
          '<tr><td>#' + a.id + '</td>' +
          '<td style="font-size:12px">' + esc(a.message) + '</td>' +
          '<td>' + (a.active ? '✓' : '—') + '</td>' +
          '<td>' + (a.sort || 0) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.toggleAnn(' + a.id + ',' + (a.active ? 0 : 1) + ')">' + (a.active ? 'Disable' : 'Enable') + '</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteAnn(' + a.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createAnn = async function () {
    const msg = el('naMsg').value.trim();
    if (!msg) return toast('Message required', 'err');
    try {
      await window.apiFetch('/api/admin/announcements', { method: 'POST', body: JSON.stringify({ message: msg, active: el('naActive').checked, sort: Number(el('naSort').value) || 0 }) });
      toast('Added', 'ok'); A.renderers.announcements();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.toggleAnn = async function (id, active) {
    try { await window.apiFetch('/api/admin/announcements/' + id, { method: 'PATCH', body: JSON.stringify({ active }) }); toast('Updated', 'ok'); A.renderers.announcements(); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.deleteAnn = function (id) {
    A.askConfirm('Delete announcement #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/announcements/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.announcements(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 5C: banners + notification campaigns
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.banners = async function () {
    const list = await window.apiFetch('/api/admin/banners');
    A.state.bannersList = list || [];
    el('admPanel').innerHTML =
      A.head('Banners') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Banner</h3>' +
        '<input id="nbSlot" class="input-box" placeholder="Slot (e.g. hero, promo)">' +
        '<input id="nbImgUrl" class="input-box" placeholder="Image URL">' +
        '<input type="file" id="nbImgFile" accept="image/*" style="display:none">' +
        '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'nbImgFile\',\'nbImgUrl\')"><i class="fa-solid fa-upload"></i> Choose image</button>' +
        '<input id="nbTitle" class="input-box" placeholder="Title (optional)">' +
        '<input id="nbSub" class="input-box" placeholder="Subtitle (optional)">' +
        '<input id="nbLink" class="input-box" placeholder="Link (optional)">' +
        '<label class="ent-check" style="margin-bottom:10px"><input type="checkbox" id="nbActive" checked> Active</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createBanner()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Slot', 'Image', 'Title', 'Link', 'Active', 'Actions'],
        (A.state.bannersList || []).map(b =>
          '<tr><td>#' + b.id + '</td>' +
          '<td><b>' + esc(b.slot) + '</b></td>' +
          '<td>' + (b.image_url ? '<img src="' + esc(b.image_url) + '" style="width:60px;height:30px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td>' + esc(b.title || '—') + '</td>' +
          '<td style="font-size:11px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(b.link || '—') + '</td>' +
          '<td>' + (b.active ? '✓' : '—') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.toggleBanner(' + b.id + ',' + (b.active ? 0 : 1) + ')">' + (b.active ? 'Disable' : 'Enable') + '</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteBanner(' + b.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createBanner = async function () {
    const slot = el('nbSlot').value.trim();
    if (!slot) return toast('Slot required', 'err');
    try {
      await window.apiFetch('/api/admin/banners', {
        method: 'POST',
        body: JSON.stringify({ slot, image_url: el('nbImgUrl').value, title: el('nbTitle').value, subtitle: el('nbSub').value, link: el('nbLink').value, active: el('nbActive').checked })
      });
      toast('Added', 'ok'); A.renderers.banners();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.toggleBanner = async function (id, active) {
    try { await window.apiFetch('/api/admin/banners/' + id, { method: 'PATCH', body: JSON.stringify({ active }) }); toast('Updated', 'ok'); A.renderers.banners(); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.deleteBanner = function (id) {
    A.askConfirm('Delete banner #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/banners/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.banners(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.renderers.notifications = async function () {
    let campaigns = [];
    try { campaigns = await window.apiFetch('/api/admin2/notifications/campaigns'); } catch (e) {}

    el('admPanel').innerHTML =
      A.head('Notification Campaigns') +
      '<div class="ent-form">' +
        '<h3><i class="fa-solid fa-paper-plane"></i> New Campaign</h3>' +
        '<input id="ncMsg" class="input-box" placeholder="Message">' +
        '<select id="ncAud" class="input-box">' +
          '<option value="all">All active users</option>' +
          '<option value="active">Recently active (30d)</option>' +
          '<option value="selected">Selected user IDs</option>' +
        '</select>' +
        '<input id="ncIds" class="input-box" placeholder="User IDs (comma-sep, only for selected)">' +
        '<select id="ncType" class="input-box">' +
          '<option value="general">General</option>' +
          '<option value="order">Order</option>' +
          '<option value="update">Update</option>' +
          '<option value="support">Support</option>' +
        '</select>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.sendCampaign()"><i class="fa-solid fa-paper-plane"></i> Send Campaign</button>' +
      '</div>' +
      A.table(['ID', 'Audience', 'Sent', 'Message', 'By', 'When'],
        (campaigns || []).map(c =>
          '<tr><td>#' + c.id + '</td>' +
          '<td>' + esc(c.audience) + '</td>' +
          '<td><b>' + c.sent_count + '</b></td>' +
          '<td style="font-size:11px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.message) + '</td>' +
          '<td style="font-size:11px">' + esc(c.email || 'system') + '</td>' +
          '<td style="font-size:11px">' + esc((c.created_at || '').slice(0, 16)) + '</td></tr>'));
  };

  A.sendCampaign = async function () {
    const message = el('ncMsg').value.trim();
    const audience = el('ncAud').value;
    const type = el('ncType').value;
    const user_ids = audience === 'selected'
      ? el('ncIds').value.split(',').map(s => Number(s.trim())).filter(Boolean)
      : undefined;
    if (message.length < 3) return toast('Message required', 'err');
    if (audience === 'selected' && (!user_ids || !user_ids.length)) return toast('User IDs required', 'err');
    A.askConfirm('Send to ' + audience + '?', async function () {
      try {
        const res = await window.apiFetch('/api/admin2/notifications/campaign', {
          method: 'POST',
          body: JSON.stringify({ message, audience, type, user_ids })
        });
        toast(res.message, 'ok');
        A.renderers.notifications();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 5D: email templates + security center
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers['email-templates'] = async function () {
    let list;
    try { list = await window.apiFetch('/api/admin2/email-templates'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Email Templates') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Email templates API not loaded (admin_api3.js): ' + esc(e.message) + '</p></div>';
      return;
    }
    A.state.emailTemplates = list || [];
    el('admPanel').innerHTML =
      A.head('Email Templates') +
      A.table(['Key', 'Subject', 'Body', 'Updated', 'Actions'],
        (A.state.emailTemplates || []).map(t =>
          '<tr><td><b>' + esc(t.key) + '</b></td>' +
          '<td style="font-size:11px">' + esc(t.subject) + '</td>' +
          '<td style="max-width:280px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.body) + '</td>' +
          '<td style="font-size:10px;color:var(--text-dim)">' + esc((t.updated_at || '').slice(0, 16)) + '</td>' +
          '<td><button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.editEmailTpl(\'' + esc(t.key) + '\')">Edit</button></td></tr>'));
  };

  A.editEmailTpl = function (key) {
    const t = (A.state.emailTemplates || []).find(x => x.key === key);
    if (!t) return;
    A.openEdit({
      title: 'Edit template — ' + key,
      fields: [
        { name: 'subject', label: 'Subject', type: 'text', value: t.subject },
        { name: 'body', label: 'Body', type: 'textarea', rows: 4, value: t.body, hint: 'Placeholders: {{name}} {{link}} {{order}} {{total}} {{amount}} {{ticket}}' }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin2/email-templates/' + key, { method: 'PUT', body: JSON.stringify(d) });
        toast('Updated', 'ok');
        A.renderers['email-templates']();
      }
    });
  };

  A.renderers.security = async function () {
    let s;
    try { s = await window.apiFetch('/api/admin2/security'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Security Center') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Security API not loaded (admin_api2.js): ' + esc(e.message) + '</p></div>';
      return;
    }
    const sum = s.summary || {};
    const kpi = (label, val, color) =>
      '<div class="ent-kpi"><div class="kpi-top"><span class="kpi-lbl">' + label + '</span></div>' +
      '<div class="kpi-val" style="' + (color ? 'color:' + color : '') + '">' + val + '</div></div>';

    const failedIpHtml = A.table(['IP', 'Attempts', 'Last Attempt'],
      (s.failedByIp || []).map(f =>
        '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(f.ip) + '</td>' +
        '<td><b>' + f.c + '</b></td>' +
        '<td style="font-size:11px">' + esc((f.last_at || '').slice(0, 16)) + '</td></tr>'));

    const actionsHtml = A.table(['When', 'Admin', 'Action', 'Target', 'IP'],
      (s.recentAdminActions || []).slice(0, 40).map(a =>
        '<tr><td style="font-size:10px">' + esc((a.created_at || '').slice(0, 16)) + '</td>' +
        '<td style="font-size:11px">' + esc(a.email || '') + '</td>' +
        '<td><b style="font-size:11px">' + esc(a.action || '') + '</b></td>' +
        '<td style="font-size:11px">' + esc(a.target || '—') + '</td>' +
        '<td style="font-size:10px;font-family:var(--font-mono)">' + esc(a.ip || '—') + '</td></tr>'));

    el('admPanel').innerHTML =
      A.head('Security Center', '<button class="ent-pill" onclick="ADM.renderers.security()"><i class="fa-solid fa-rotate"></i> Refresh</button>') +
      '<div class="ent-kpis">' +
        kpi('Active Sessions (24h)', sum.activeSessions || 0) +
        kpi('Failed Logins (7d)', sum.failedLogins7d || 0, (sum.failedLogins7d > 5 ? '#f87171' : null)) +
        kpi('Rate Limit Hits (24h)', sum.rateLimited24h || 0) +
        kpi('Admin/Staff Accounts', sum.adminUsers || 0) +
        kpi('Blocked Users', sum.blockedUsers || 0) +
        kpi('DB Status', sum.dbOk ? 'OK' : 'DOWN', sum.dbOk ? '#4ade80' : '#f87171') +
        kpi('Last Backup', sum.lastBackup ? esc((sum.lastBackup.created_at || '').slice(0, 10)) : 'never') +
        kpi('Total Sessions', sum.totalSessions || 0) +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Failed login attempts by IP (7d)</div>' + failedIpHtml +
      '</div>' +
      '<div class="ent-card">' +
        '<div class="ent-card-title">Recent admin activity</div>' + actionsHtml +
      '</div>';
  };
})();
// Part 5E: activity logs + backups
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.logs = async function () {
    const list = await window.apiFetch('/api/admin/activity-logs?limit=200');
    A.state.logsList = list || [];
    el('admPanel').innerHTML =
      A.head('Activity Logs', '<button class="ent-pill" onclick="ADM.clearLogs()"><i class="fa-solid fa-trash"></i> Clear all</button>') +
      A.table(['When', 'User', 'Action', 'Target', 'IP', 'Meta'],
        (A.state.logsList || []).map(l =>
          '<tr><td style="font-size:10px">' + esc((l.created_at || '').slice(0, 16)) + '</td>' +
          '<td style="font-size:11px">' + esc(l.email || 'system') + '</td>' +
          '<td><b style="font-size:11px">' + esc(l.action || '') + '</b></td>' +
          '<td style="font-size:11px">' + esc(l.target || '—') + '</td>' +
          '<td style="font-size:10px;font-family:var(--font-mono)">' + esc(l.ip || '—') + '</td>' +
          '<td style="font-size:10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(l.meta || '') + '</td></tr>'));
  };

  A.clearLogs = function () {
    A.askConfirm('Clear ALL activity logs? This cannot be undone.', async function () {
      try {
        await window.apiFetch('/api/admin/activity-logs', { method: 'DELETE', body: JSON.stringify({}) });
        toast('Logs cleared', 'ok');
        A.renderers.logs();
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  A.renderers.backups = async function () {
    const list = await window.apiFetch('/api/admin/backups');
    A.state.backups = list || [];
    el('admPanel').innerHTML =
      A.head('Backups', '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.createBackup()"><i class="fa-solid fa-database"></i> Create Backup</button>') +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<p style="font-size:11px;color:var(--text-muted)">Backups DB ko <code style="color:var(--key-color)">DATA_DIR</code> me copy karte hain. Render free tier me <code>/tmp</code> ephemeral hai — Disk mount karke <code>DATA_DIR=/var/data</code> set karo taaki backups permanently rahein.</p>' +
      '</div>' +
      A.table(['ID', 'Filename', 'Size', 'Created', 'Actions'],
        (A.state.backups || []).map(b =>
          '<tr><td>#' + b.id + '</td>' +
          '<td style="font-family:var(--font-mono);font-size:11px">' + esc(b.filename) + '</td>' +
          '<td>' + ((b.size || 0) / 1024).toFixed(1) + ' KB</td>' +
          '<td style="font-size:11px">' + esc((b.created_at || '').slice(0, 16)) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.downloadBackup(' + b.id + ')">Download</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deleteBackup(' + b.id + ')">Del</button>' +
          '</td></tr>'));
  };

  A.createBackup = async function () {
    try {
      const res = await window.apiFetch('/api/admin/backup/create', { method: 'POST' });
      toast(res.message || 'Backup created', 'ok');
      A.renderers.backups();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.downloadBackup = async function (id) {
    try {
      const token = window.ALIF.getToken();
      const res = await fetch('/api/admin/backup/download/' + id, { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'alif_backup_' + id + '.db';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      toast('Downloaded', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deleteBackup = function (id) {
    A.askConfirm('Delete backup #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/backup/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.backups(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
// Part 5F: settings renderer
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = (m, t) => window.toast(m, t);

  A.renderers.settings = async function () {
    const rows = await window.apiFetch('/api/admin/settings');
    const s = {};
    (rows || []).forEach(r => s[r.key] = r.value);

    const field = (label, id, val, type, hint) =>
      '<div class="form-row"><label class="form-label">' + label + '</label>' +
      (type === 'textarea'
        ? '<textarea id="' + id + '" class="input-box" style="min-height:60px">' + esc(val || '') + '</textarea>'
        : type === 'select'
          ? '<select id="' + id + '" class="input-box">' + val + '</select>'
          : '<input id="' + id + '" type="' + (type || 'text') + '" class="input-box" value="' + esc(val || '') + '">') +
      (hint ? '<p style="font-size:10px;color:var(--text-dim);margin:-6px 0 8px">' + hint + '</p>' : '') +
      '</div>';

    const maintOpts =
      '<option value="false"' + (s.maintenance !== 'true' ? ' selected' : '') + '>Disabled</option>' +
      '<option value="true"' + (s.maintenance === 'true' ? ' selected' : '') + '>Enabled</option>';

    el('admPanel').innerHTML =
      A.head('Settings') +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Branding</div>' +
        '<div class="form-row"><label class="form-label">Logo</label>' +
          '<input id="set_logo_url" class="input-box" value="' + esc(s.logo_url || '') + '">' +
          '<input type="file" id="setLogoFile" accept="image/*" style="display:none">' +
          '<button type="button" class="ent-upload" onclick="ADM.pickFile(\'setLogoFile\',\'set_logo_url\',\'logoPreview\')"><i class="fa-solid fa-upload"></i> Upload logo</button>' +
          '<img id="logoPreview" src="' + esc(s.logo_url || '') + '" style="width:64px;height:64px;border-radius:12px;object-fit:cover;' + (s.logo_url ? '' : 'display:none;') + '">' +
        '</div>' +
        field('Hero title', 'set_hero_title', s.hero_title) +
        field('Hero subtitle', 'set_hero_subtitle', s.hero_subtitle) +
        field('Hero image URL', 'set_hero_image', s.hero_image) +
        field('Telegram link', 'set_telegram_link', s.telegram_link) +
        field('Contact email', 'set_contact_email', s.contact_email) +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px">' +
        '<div class="ent-card-title">Announcements & Display</div>' +
        field('Announcement (fallback)', 'set_announcement', s.announcement) +
        '<div class="form-row"><label class="form-label">Maintenance mode</label>' +
          '<select id="set_maintenance" class="input-box">' + maintOpts + '</select></div>' +
        field('Theme default', 'set_theme_default', s.theme_default, 'select',
          '<option value="dark"' + (s.theme_default === 'dark' ? ' selected' : '') + '>Dark</option><option value="light"' + (s.theme_default === 'light' ? ' selected' : '') + '>Light</option>') +
        field('Sound default', 'set_sound_enabled', s.sound_enabled, 'select',
          '<option value="true"' + (s.sound_enabled !== 'false' ? ' selected' : '') + '>On</option><option value="false"' + (s.sound_enabled === 'false' ? ' selected' : '') + '>Off</option>') +
        field('Snow effect', 'set_snow_enabled', s.snow_enabled, 'select',
          '<option value="true"' + (s.snow_enabled === 'true' ? ' selected' : '') + '>On</option><option value="false"' + (s.snow_enabled !== 'true' ? ' selected' : '') + '>Off</option>') +
      '</div>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:12px" onclick="ADM.saveSettings()"><i class="fa-solid fa-save"></i> Save All Settings</button>';
  };

  A.saveSettings = async function () {
    const keys = [
      'logo_url', 'hero_title', 'hero_subtitle', 'hero_image', 'telegram_link',
      'contact_email', 'announcement', 'maintenance', 'theme_default',
      'sound_enabled', 'snow_enabled'
    ];
    const body = {};
    keys.forEach(k => {
      const input = el('set_' + k);
      if (input) body[k] = input.value;
    });
    try {
      await window.apiFetch('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) });
      toast('Settings saved', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
})();
