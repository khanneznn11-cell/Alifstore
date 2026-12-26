// ALIF STORE — admin panel
// Part 1: core, dashboard with Chart.js, upload helper
(function () {
  const A = window.ADM = window.ADM || {};
  A.state = { section: 'dashboard', form: null, confirmCb: null };
  A.renderers = A.renderers || {};
  A.charts = {};

  const el = id => document.getElementById(id);
  const esc = s => window.esc(s);
  const money = v => window.money(v);
  const toast = (m, t) => window.toast(m, t);
  A.el = el; A.esc = esc; A.money = money;

  // ---- generic table helper ----
  A.table = function (headers, rows) {
    if (!rows || !rows.length) return '<div class="empty-state"><i class="fa-solid fa-inbox"></i>No records</div>';
    return '<div class="data-table-wrap"><table class="data-table"><thead><tr>' +
      headers.map(h => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  };

  A.head = function (title, extra) {
    return '<div class="adm-head"><h2>' + title + '</h2><div style="display:flex;gap:8px;flex-wrap:wrap">' + (extra || '') + '</div></div>';
  };

  A.badge = function (st) {
    const m = { Paid: 'badge-green', Pending: 'badge-yellow', Cancelled: 'badge-red',
      Completed: 'badge-green', Rejected: 'badge-red', active: 'badge-green',
      blocked: 'badge-red', Open: 'badge-blue', Closed: 'badge-green',
      approved: 'badge-green', pending: 'badge-yellow', rejected: 'badge-red',
      available: 'badge-green', sold: 'badge-blue' };
    return '<span class="badge ' + (m[st] || 'badge-gray') + '">' + esc(st || '—') + '</span>';
  };

  // ---- sidebar ----
  A.toggleSide = function () { el('admSide').classList.toggle('open'); };

  function initNav() {
    document.querySelectorAll('.adm-item').forEach(function (n) {
      n.onclick = function () {
        showSection(n.getAttribute('data-sec'));
        if (window.innerWidth < 768) el('admSide').classList.remove('open');
      };
    });
  }

  function showSection(name) {
    A.state.section = name;
    document.querySelectorAll('.adm-item').forEach(n => n.classList.toggle('active', n.getAttribute('data-sec') === name));
    el('admPanel').innerHTML = '<p style="font-size:12px;color:var(--text-dim);padding:20px">Loading...</p>';
    const fn = A.renderers[name];
    if (!fn) { el('admPanel').innerHTML = '<p style="color:#fca5a5;font-size:12px;padding:20px">Module "' + esc(name) + '" not loaded yet</p>'; return; }
    Promise.resolve(fn()).catch(function (e) {
      el('admPanel').innerHTML = '<p style="color:#fca5a5;font-size:12px;padding:20px">Error: ' + esc(e.message) + '</p>';
    });
  }
  A.showSection = showSection;

  // ---- chart helper ----
  A.drawChart = function (id, cfg) {
    if (!window.Chart) return;
    if (A.charts[id]) A.charts[id].destroy();
    const c = el(id);
    if (!c) return;
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.borderColor = 'rgba(255,255,255,.06)';
    Chart.defaults.font.family = 'Inter,sans-serif';
    A.charts[id] = new Chart(c.getContext('2d'), cfg);
  };

  // ---- file upload ----
  A.uploadFile = async function (file, targetId, isPreview) {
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
      const res = await window.apiFetch('/api/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, type: file.type, data })
      });
      target.value = res.url;
      if (isPreview) {
        const p = el(isPreview);
        if (p) { p.src = res.url; p.style.display = 'block'; }
      }
      toast('Uploaded', 'ok');
    } catch (e) {
      target.value = old;
      toast(e.message || 'Upload failed', 'err');
    }
  };

  A.pickFile = function (inputId, targetId, isPreview) {
    const inp = el(inputId);
    if (!inp) return;
    inp.onchange = function () { A.uploadFile(inp.files[0], targetId, isPreview); inp.value = ''; };
    inp.click();
  };

  // ---- generic edit modal ----
  A.openEdit = function (opts) {
    A.state.form = opts;
    el('editTitle').textContent = opts.title || 'Edit';
    el('editActions').style.display = 'flex';
    el('editForm').innerHTML = (opts.fields || []).map(function (f) {
      const val = f.value == null ? '' : f.value;
      let input = '';
      if (f.type === 'textarea') {
        input = '<textarea name="' + f.name + '" class="input-box" style="min-height:' + ((f.rows || 3) * 22) + 'px" placeholder="' + esc(f.placeholder || '') + '">' + esc(val) + '</textarea>';
      } else if (f.type === 'select') {
        input = '<select name="' + f.name + '" class="input-box">' +
          (f.options || []).map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') +
        '</select>';
      } else if (f.type === 'checkbox') {
        return '<div class="form-row"><label style="display:flex;align-items:center;gap:8px;font-size:12px;padding:8px 0;cursor:pointer"><input type="checkbox" name="' + f.name + '" ' + (val ? 'checked' : '') + ' style="width:auto;margin:0;accent-color:var(--accent)"> ' + esc(f.label) + '</label></div>';
      } else if (f.type === 'image') {
        return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' +
          '<input name="' + f.name + '" id="f_' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '/uploads/... or https://...') + '">' +
          '<input type="file" id="ff_' + f.name + '" accept="image/*" style="display:none">' +
          '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'ff_' + f.name + '\', \'f_' + f.name + '\')">📷 Upload image</button></div>';
      } else if (f.type === 'video') {
        return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' +
          '<input name="' + f.name + '" id="f_' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="Video URL">' +
          '<input type="file" id="ff_' + f.name + '" accept="video/*" style="display:none">' +
          '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'ff_' + f.name + '\', \'f_' + f.name + '\')">🎬 Upload video</button></div>';
      } else {
        input = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '"' + (f.step ? ' step="' + f.step + '"' : '') + (f.min !== undefined ? ' min="' + f.min + '"' : '') + '>';
      }
      return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' + input + (f.hint ? '<p style="font-size:10px;color:var(--text-dim);margin:-6px 0 8px">' + esc(f.hint) + '</p>' : '') + '</div>';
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
    try {
      await A.state.form.onSave(data);
      window.closeModal('editModal');
    } catch (e) { toast(e.message || 'Save failed', 'err'); }
  };

  A.askConfirm = function (msg, cb) {
    el('confirmMsg').textContent = msg;
    A.state.confirmCb = cb;
    window.openModal('confirmModal');
  };
  A.confirmYes = function () {
    const cb = A.state.confirmCb;
    A.state.confirmCb = null;
    window.closeModal('confirmModal');
    if (cb) cb();
  };

  // ============ DASHBOARD ============
  function kpi(label, value, icon, color, sub) {
    return '<div class="kpi"><div class="kpi-top"><span class="kpi-lbl">' + label + '</span>' +
      '<div class="kpi-ic" style="background:rgba(56,189,248,.15);color:' + color + '"><i class="fa-solid ' + icon + '"></i></div></div>' +
      '<div class="kpi-val">' + value + '</div>' + (sub ? '<div class="kpi-sub">' + sub + '</div>' : '') + '</div>';
  }

  A.renderers.dashboard = async function () {
    const d = await window.apiFetch('/api/admin/dashboard');
    const pendingPills =
      '<div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">' +
      '<span class="toggle-pill" onclick="ADM.showSection(\'orders\')"><i class="fa-solid fa-hourglass-half"></i> Pending orders: <b>' + d.pendingOrders + '</b></span>' +
      '<span class="toggle-pill ' + (d.pendingTopups > 0 ? 'on' : '') + '" onclick="ADM.showSection(\'topups\')"><i class="fa-solid fa-wallet"></i> Pending top-ups: <b>' + d.pendingTopups + '</b></span>' +
      '</div>';

    const topHtml = (d.topProducts || []).map(function (p) {
      return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:6px 0;border-bottom:1px solid var(--border)">' +
        '<span>' + esc(p.name) + '</span><b>' + p.c + ' orders</b></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No sales yet</p>';

    el('admPanel').innerHTML =
      A.head('Dashboard') +
      '<div class="kpi-grid">' +
        kpi('Total Revenue', money(d.totalRevenue), 'fa-dollar-sign', 'var(--green)', d.totalOrders + ' total orders') +
        kpi("Today's Sales", money(d.todaySales), 'fa-chart-line', 'var(--green)', d.todayOrders + ' orders today') +
        kpi('Users', d.totalUsers, 'fa-users', 'var(--purple)', 'registered') +
        kpi('Visits', d.totalVisits, 'fa-eye', 'var(--accent)', d.todayVisits + ' today') +
      '</div>' +
      pendingPills +
      '<div style="display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:14px" class="dash-grid">' +
        '<div class="chart-card"><div class="chart-title">Sales — last 7 days</div><div class="chart-wrap"><canvas id="chSales"></canvas></div></div>' +
        '<div class="chart-card"><div class="chart-title">Sales by Payment Method</div><div class="chart-wrap"><canvas id="chPay"></canvas></div></div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:14px" class="dash-grid">' +
        '<div class="chart-card"><div class="chart-title">Orders by Status</div><div class="chart-wrap"><canvas id="chStatus"></canvas></div></div>' +
        '<div class="chart-card"><div class="chart-title">Top Products</div><div>' + topHtml + '</div></div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr;gap:14px" class="dash-grid">' +
        '<div class="chart-card"><div class="chart-title">Recent Orders</div>' +
          A.table(['ID', 'User', 'Amount', 'Status'], (d.recentOrders || []).map(o =>
            '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td><td>' + A.badge(o.status) + '</td></tr>')) +
        '</div>' +
        '<div class="chart-card"><div class="chart-title">Recent Users</div>' +
          A.table(['ID', 'Email', 'Status'], (d.recentUsers || []).map(u =>
            '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + A.badge(u.status) + '</td></tr>')) +
        '</div>' +
      '</div>';

    // responsive grid for dashboards
    const st = document.createElement('style');
    st.textContent = '@media(min-width:768px){.dash-grid{grid-template-columns:1fr 1fr !important}}';
    document.head.appendChild(st);

    // ---- charts ----
    A.drawChart('chSales', {
      type: 'line',
      data: {
        labels: d.salesByDay.map(x => x.label),
        datasets: [{
          label: 'Sales', data: d.salesByDay.map(x => x.amount),
          borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,.15)',
          fill: true, tension: .35, pointRadius: 3
        }]
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => '$' + v } } }, maintainAspectRatio: false }
    });

    A.drawChart('chPay', {
      type: 'bar',
      data: {
        labels: (d.paymentBreakdown || []).map(x => x.m || 'unknown'),
        datasets: [{ label: 'Amount', data: (d.paymentBreakdown || []).map(x => Number(x.s || 0)),
          backgroundColor: 'rgba(56,189,248,.6)', borderRadius: 6 }]
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => '$' + v } } }, maintainAspectRatio: false }
    });

    A.drawChart('chStatus', {
      type: 'doughnut',
      data: {
        labels: (d.orderStatuses || []).map(x => x.status),
        datasets: [{ data: (d.orderStatuses || []).map(x => x.c),
          backgroundColor: ['#22c55e', '#facc15', '#ef4444', '#60a5fa'], borderWidth: 0 }]
      },
      options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } }, maintainAspectRatio: false }
    });
  };

  // ---- logout ----
  A.logout = async function () {
    try { await window.apiFetch('/api/logout', { method: 'POST' }); } catch (e) {}
    window.ALIF.logout();
    location.href = '/login.html';
  };

  // ---- init ----
  function checkAdmin() {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=/admin.html'; return false; }
    const u = window.ALIF.getUser() || {};
    if (u.role !== 'admin' && u.role !== 'staff') {
      toast('Admin access required', 'err');
      setTimeout(() => location.href = '/index.html', 1200);
      return false;
    }
    return true;
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!checkAdmin()) return;
    const u = window.ALIF.getUser() || {};
    const ub = el('admUser');
    if (ub) { ub.textContent = u.email || ''; ub.style.display = 'inline'; }
    initNav();
    showSection('dashboard');
  });
})();
// ALIF STORE — admin panel
// Part 2: products + plans + games + categories + brands
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = (m, t) => window.toast(m, t);

  // ============ PRODUCTS ============
  A.renderers.products = async function () {
    const [list, games] = await Promise.all([
      window.apiFetch('/api/admin/products'),
      fetch('/api/games').then(r => r.json()).catch(() => [])
    ]);
    A._products = list;
    A._games = Array.isArray(games) ? games : [];

    // inline add form
    const gameOpts = A._games.map(g => '<option value="' + esc(g.name) + '">' + esc(g.name) + '</option>').join('');

    el('admPanel').innerHTML =
      A.head('Products') +
      '<div class="form-inline">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Product</h3>' +
        '<select id="npCategory" class="input-box">' +
          (A._games.length ? gameOpts : '<option value="">— no games yet, create one first —</option>') +
        '</select>' +
        '<input id="npCategoryNew" class="input-box" placeholder="OR type new game name">' +
        '<input id="npName" class="input-box" placeholder="Product name (e.g. ULTIMA iOS)">' +
        '<textarea id="npDesc" class="input-box" style="min-height:60px" placeholder="Description"></textarea>' +
        '<input id="npImg" class="input-box" placeholder="Image URL (or upload below)">' +
        '<input type="file" id="npImgFile" accept="image/*" style="display:none">' +
        '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'npImgFile\',\'npImg\')">📷 Choose Product Image</button>' +
        '<input id="npVideo" class="input-box" placeholder="Video URL (optional)">' +
        '<input type="file" id="npVideoFile" accept="video/*" style="display:none">' +
        '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'npVideoFile\',\'npVideo\')">🎬 Choose Product Video</button>' +
        '<input id="npVersion" class="input-box" placeholder="Version (e.g. 1.0)" value="1.0">' +
        '<div style="display:flex;gap:14px;margin-bottom:10px">' +
          '<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer"><input type="checkbox" id="npFeatured" style="width:auto;margin:0"> Featured</label>' +
          '<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer"><input type="checkbox" id="npTrending" style="width:auto;margin:0"> Trending</label>' +
        '</div>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createProduct()"><i class="fa-solid fa-plus"></i> Create Product</button>' +
      '</div>' +
      A.table(['Img', 'Name', 'Game', 'Plans', 'Stock', 'Status', 'Actions'], (list || []).map(function (p) {
        const stock = (p.plans || []).reduce((s, pl) => s + Number(pl.stock || 0), 0);
        return '<tr>' +
          '<td>' + (p.img ? '<img src="' + esc(p.img) + '" style="width:40px;height:40px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(p.name) + '</b><br><span style="font-size:10px;color:var(--text-dim)">v' + esc(p.version || '1') + '</span></td>' +
          '<td>' + esc(p.category || '') + '</td>' +
          '<td>' + (p.plans || []).length + ' plans</td>' +
          '<td>' + stock + '</td>' +
          '<td>' + (p.status === 'active' ? '<span class="badge badge-green">Active</span>' : '<span class="badge badge-gray">' + esc(p.status) + '</span>') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editProduct(' + p.id + ')">Edit</button> ' +
            '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editPlans(' + p.id + ')">Plans</button> ' +
            '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteProduct(' + p.id + ')">Del</button>' +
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

  A.editProduct = function (id) {
    const p = (A._products || []).find(x => x.id === id);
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
        { name: 'status', label: 'Status', type: 'select', value: p.status || 'active', options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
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
      try { await window.apiFetch('/api/admin/products/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.products(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  // ---- Plans ----
  A.editPlans = async function (productId) {
    const products = await window.apiFetch('/api/admin/products');
    const p = products.find(x => x.id === productId);
    if (!p) return;
    A._plansProduct = productId;

    el('editTitle').textContent = 'Plans — ' + p.name;
    el('editActions').style.display = 'none';
    el('editForm').innerHTML =
      '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px" class="hide-scrollbar">' +
        (p.plans && p.plans.length ? p.plans.map(function (pl) {
          return '<div class="plan-row">' +
            '<div style="flex:1"><b style="font-size:12px">' + esc(pl.name) + '</b> · ' + money(pl.price) +
            '<span style="font-size:10px;color:var(--text-dim);margin-left:6px">Stock: ' + (pl.stock || 0) + '</span></div>' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.deletePlan(' + pl.id + ')">Del</button>' +
          '</div>';
        }).join('') : '<p style="font-size:12px;color:var(--text-dim)">No plans yet</p>') +
      '</div>' +
      '<div style="border-top:1px solid var(--border);padding-top:12px">' +
        '<p style="font-size:11px;font-weight:800;margin-bottom:8px">Add new plan</p>' +
        '<input id="newPlanName" class="input-box" placeholder="Name (e.g. Day, Week, Month)">' +
        '<input id="newPlanPrice" type="number" step="0.01" min="0" class="input-box" placeholder="Price USD">' +
        '<button class="btn-ok" style="width:100%;padding:10px" onclick="ADM.addPlan()"><i class="fa-solid fa-plus"></i> Add Plan</button>' +
      '</div>';
    A.state.form = null;
    window.openModal('editModal');
  };

  A.addPlan = async function () {
    const name = el('newPlanName').value.trim();
    const price = Number(el('newPlanPrice').value);
    if (!name || !(price >= 0)) return toast('Name + price required', 'err');
    try {
      await window.apiFetch('/api/admin/plans', { method: 'POST', body: JSON.stringify({ product_id: A._plansProduct, name, price }) });
      toast('Plan added', 'ok');
      A.editPlans(A._plansProduct);
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deletePlan = function (id) {
    A.askConfirm('Delete plan #' + id + ' and its keys?', async function () {
      try { await window.apiFetch('/api/admin/plans/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.editPlans(A._plansProduct); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  // ============ GAMES ============
  A.renderers.games = async function () {
    const list = await window.apiFetch('/api/admin/games');
    A._gamesList = list;

    el('admPanel').innerHTML =
      A.head('Games') +
      '<div class="form-inline">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Game</h3>' +
        '<input id="ngName" class="input-box" placeholder="Game name">' +
        '<input id="ngIcon" class="input-box" placeholder="Icon URL (or upload)">' +
        '<input type="file" id="ngIconFile" accept="image/*" style="display:none">' +
        '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'ngIconFile\',\'ngIcon\')">📷 Choose Icon</button>' +
        '<input id="ngCover" class="input-box" placeholder="Cover image URL (optional)">' +
        '<input id="ngDesc" class="input-box" placeholder="Description (optional)">' +
        '<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;margin-bottom:10px"><input type="checkbox" id="ngFeatured" style="width:auto;margin:0"> Featured</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createGame()"><i class="fa-solid fa-plus"></i> Add Game</button>' +
      '</div>' +
      A.table(['ID', 'Icon', 'Name', 'Products', 'Featured', 'Actions'], (list || []).map(g =>
        '<tr><td>#' + g.id + '</td>' +
        '<td>' + (g.icon ? '<img src="' + esc(g.icon) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
        '<td><b>' + esc(g.name) + '</b></td>' +
        '<td>' + (g.cheat_count || 0) + '</td>' +
        '<td>' + (g.featured ? '✓' : '—') + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editGame(' + g.id + ')">Edit</button> ' +
          '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteGame(' + g.id + ')">Del</button>' +
        '</td></tr>'));
  };

  A.createGame = async function () {
    const name = el('ngName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/games', {
        method: 'POST',
        body: JSON.stringify({
          name,
          icon: el('ngIcon').value,
          cover: el('ngCover').value,
          description: el('ngDesc').value,
          featured: el('ngFeatured').checked
        })
      });
      toast('Game added', 'ok');
      A.renderers.games();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.editGame = function (id) {
    const g = (A._gamesList || []).find(x => x.id === id); if (!g) return;
    A.openEdit({
      title: 'Edit Game #' + id,
      fields: [
        { name: 'name', label: 'Name', type: 'text', value: g.name },
        { name: 'icon', label: 'Icon', type: 'image', value: g.icon },
        { name: 'cover', label: 'Cover', type: 'image', value: g.cover || '' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 2, value: g.description || '' },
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
      try { await window.apiFetch('/api/admin/games/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.games(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  // ============ CATEGORIES ============
  A.renderers.categories = async function () {
    const list = await window.apiFetch('/api/admin/categories');
    A._cats = list;
    el('admPanel').innerHTML =
      A.head('Categories') +
      '<div class="form-inline">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Category</h3>' +
        '<input id="ncName" class="input-box" placeholder="Name">' +
        '<input id="ncIcon" class="input-box" placeholder="Icon class (fa-solid fa-gamepad)">' +
        '<input id="ncSort" type="number" class="input-box" placeholder="Sort order" value="0">' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createCategory()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Name', 'Icon', 'Products', 'Actions'], (list || []).map(c =>
        '<tr><td>#' + c.id + '</td><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.icon || '—') + '</td><td>' + (c.product_count || 0) + '</td>' +
        '<td style="white-space:nowrap"><button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editCategory(' + c.id + ')">Edit</button> ' +
        '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteCategory(' + c.id + ')">Del</button></td></tr>'));
  };
  A.createCategory = async function () {
    const name = el('ncName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name, icon: el('ncIcon').value, sort: Number(el('ncSort').value) || 0 }) });
      toast('Added', 'ok'); A.renderers.categories();
    } catch (e) { toast(e.message, 'err'); }
  };
  A.editCategory = function (id) {
    const c = (A._cats || []).find(x => x.id === id); if (!c) return;
    A.openEdit({
      title: 'Edit Category #' + id,
      fields: [{ name: 'name', label: 'Name', type: 'text', value: c.name }, { name: 'icon', label: 'Icon', type: 'text', value: c.icon }, { name: 'sort', label: 'Sort', type: 'number', value: c.sort || 0 }],
      onSave: async d => { await window.apiFetch('/api/admin/categories/' + id, { method: 'PATCH', body: JSON.stringify(d) }); toast('Updated', 'ok'); A.renderers.categories(); }
    });
  };
  A.deleteCategory = id => A.askConfirm('Delete category #' + id + '?', async () => { try { await window.apiFetch('/api/admin/categories/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.categories(); } catch (e) { toast(e.message, 'err'); } });

  // ============ BRANDS ============
  A.renderers.brands = async function () {
    const list = await window.apiFetch('/api/admin/brands');
    A._brands = list;
    el('admPanel').innerHTML =
      A.head('Brands') +
      '<div class="form-inline">' +
        '<h3><i class="fa-solid fa-plus"></i> Add Brand</h3>' +
        '<input id="nbName" class="input-box" placeholder="Name">' +
        '<input id="nbLogo" class="input-box" placeholder="Logo URL">' +
        '<input type="file" id="nbLogoFile" accept="image/*" style="display:none">' +
        '<button type="button" class="upload-btn" onclick="ADM.pickFile(\'nbLogoFile\',\'nbLogo\')">📷 Choose Logo</button>' +
        '<textarea id="nbDesc" class="input-box" style="min-height:50px" placeholder="Description"></textarea>' +
        '<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;margin-bottom:10px"><input type="checkbox" id="nbFeatured" style="width:auto;margin:0"> Featured</label>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.createBrand()">Add</button>' +
      '</div>' +
      A.table(['ID', 'Logo', 'Name', 'Featured', 'Actions'], (list || []).map(b =>
        '<tr><td>#' + b.id + '</td>' +
        '<td>' + (b.logo ? '<img src="' + esc(b.logo) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
        '<td><b>' + esc(b.name) + '</b></td><td>' + (b.featured ? '✓' : '—') + '</td>' +
        '<td style="white-space:nowrap"><button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editBrand(' + b.id + ')">Edit</button> ' +
        '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteBrand(' + b.id + ')">Del</button></td></tr>'));
  };
  A.createBrand = async function () {
    const name = el('nbName').value.trim();
    if (!name) return toast('Name required', 'err');
    try {
      await window.apiFetch('/api/admin/brands', { method: 'POST', body: JSON.stringify({ name, logo: el('nbLogo').value, description: el('nbDesc').value, featured: el('nbFeatured').checked }) });
      toast('Added', 'ok'); A.renderers.brands();
    } catch (e) { toast(e.message, 'err'); }
  };
  A.editBrand = function (id) {
    const b = (A._brands || []).find(x => x.id === id); if (!b) return;
    A.openEdit({
      title: 'Edit Brand #' + id,
      fields: [{ name: 'name', label: 'Name', type: 'text', value: b.name }, { name: 'logo', label: 'Logo', type: 'image', value: b.logo }, { name: 'description', label: 'Description', type: 'textarea', rows: 2, value: b.description }, { name: 'featured', label: 'Featured', type: 'checkbox', value: b.featured }],
      onSave: async d => { await window.apiFetch('/api/admin/brands/' + id, { method: 'PATCH', body: JSON.stringify(d) }); toast('Updated', 'ok'); A.renderers.brands(); }
    });
  };
  A.deleteBrand = id => A.askConfirm('Delete brand #' + id + '?', async () => { try { await window.apiFetch('/api/admin/brands/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.brands(); } catch (e) { toast(e.message, 'err'); } });
})();
