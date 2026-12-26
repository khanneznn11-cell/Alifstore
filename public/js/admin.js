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
