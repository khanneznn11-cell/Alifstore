// ALIF STORE — admin panel
// Part 1: core helpers, nav, dashboard
(function () {
  const A = window.ADM = window.ADM || {};
  A.state = { section: 'dashboard', form: null, confirmCb: null };
  A.renderers = A.renderers || {};

  const el = id => document.getElementById(id);
  const esc = s => window.esc(s);
  const money = v => window.money(v);
  const toast = (m, t) => window.toast(m, t);
  A.el = el; A.esc = esc; A.money = money;

  // ---- helpers ----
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
    document.querySelectorAll('.adm-item').forEach(function (n) {
      n.classList.toggle('active', n.getAttribute('data-sec') === name);
    });
    el('admPanel').innerHTML = '<p style="font-size:12px;color:var(--text-dim);padding:20px">Loading...</p>';
    const fn = A.renderers[name];
    if (!fn) { el('admPanel').innerHTML = '<p style="color:#fca5a5;font-size:12px;padding:20px">Module not loaded</p>'; return; }
    Promise.resolve(fn()).catch(function (e) {
      el('admPanel').innerHTML = '<p style="color:#fca5a5;font-size:12px;padding:20px">Error: ' + esc(e.message) + '</p>';
    });
  }
  A.showSection = showSection;

  // ---- generic form modal ----
  A.openEdit = function (opts) {
    A.state.form = opts;
    el('editTitle').textContent = opts.title || 'Edit';
    el('editForm').innerHTML = (opts.fields || []).map(function (f) {
      const val = f.value == null ? '' : f.value;
      let input;
      if (f.type === 'textarea') {
        input = '<textarea name="' + f.name + '" class="input-box" style="min-height:' + ((f.rows || 3) * 22) + 'px" placeholder="' + esc(f.placeholder || '') + '">' + esc(val) + '</textarea>';
      } else if (f.type === 'select') {
        input = '<select name="' + f.name + '" class="input-box">' +
          (f.options || []).map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') +
        '</select>';
      } else if (f.type === 'checkbox') {
        return '<div class="form-row"><label style="display:flex;align-items:center;gap:8px;font-size:12px;padding:8px 0;cursor:pointer"><input type="checkbox" name="' + f.name + '" ' + (val ? 'checked' : '') + ' style="width:auto;margin:0;accent-color:var(--accent)"> ' + esc(f.label) + '</label></div>';
      } else {
        input = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '"' + (f.step ? ' step="' + f.step + '"' : '') + (f.min !== undefined ? ' min="' + f.min + '"' : '') + '>';
      }
      return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' + input + (f.hint ? '<p style="font-size:10px;color:var(--text-dim);margin-top:-6px;margin-bottom:8px">' + esc(f.hint) + '</p>' : '') + '</div>';
    }).join('');
    const saveBtn = document.querySelector('#editModal .btn-primary');
    if (saveBtn) saveBtn.style.display = '';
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

  // ---- dashboard ----
  function kpi(label, value, icon, color) {
    return '<div class="kpi"><div class="kpi-top"><span class="kpi-lbl">' + label + '</span>' +
      '<div class="kpi-ic" style="background:rgba(56,189,248,.15);color:' + color + '"><i class="fa-solid ' + icon + '"></i></div></div>' +
      '<div class="kpi-val">' + value + '</div></div>';
  }

  A.renderers.dashboard = async function () {
    const d = await window.apiFetch('/api/admin/dashboard');
    const max = Math.max(1, ...d.salesByDay.map(x => x.amount));
    const bars = d.salesByDay.map(function (x) {
      const h = Math.round((x.amount / max) * 100);
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">' +
        '<div style="width:100%;height:100px;display:flex;align-items:flex-end">' +
          '<div style="width:100%;height:' + h + '%;background:var(--grad-primary);border-radius:6px 6px 0 0;min-height:3px" title="' + money(x.amount) + '"></div>' +
        '</div><span style="font-size:9px;color:var(--text-dim)">' + esc(x.label) + '</span></div>';
    }).join('');

    el('admPanel').innerHTML =
      A.head('Dashboard') +
      '<div class="kpi-grid">' +
        kpi('Total Revenue', money(d.totalRevenue), 'fa-dollar-sign', 'var(--green)') +
        kpi('Orders', d.totalOrders, 'fa-receipt', 'var(--accent)') +
        kpi('Users', d.totalUsers, 'fa-users', 'var(--purple)') +
        kpi('Pending Orders', d.pendingOrders, 'fa-hourglass', 'var(--yellow)') +
        kpi('Pending Top-ups', d.pendingTopups, 'fa-wallet', 'var(--yellow)') +
        kpi("Today's Sales", money(d.todaySales), 'fa-chart-line', 'var(--green)') +
        kpi('Total Visits', d.totalVisits, 'fa-eye', 'var(--accent)') +
        kpi("Today's Visits", d.todayVisits, 'fa-user-check', 'var(--accent)') +
      '</div>' +
      '<div class="glass-strong" style="border-radius:16px;padding:16px;margin-bottom:16px">' +
        '<h3 style="font-size:14px;font-weight:800;margin-bottom:14px">Last 7 Days Sales</h3>' +
        '<div style="display:flex;gap:8px;height:140px;align-items:flex-end">' + bars + '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr;gap:16px">' +
        '<div class="glass-strong" style="border-radius:16px;padding:16px">' +
          '<h3 style="font-size:14px;font-weight:800;margin-bottom:12px">Recent Orders</h3>' +
          A.table(['ID', 'User', 'Amount', 'Status'], (d.recentOrders || []).map(o => '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td><td>' + A.badge(o.status) + '</td></tr>')) +
        '</div>' +
        '<div class="glass-strong" style="border-radius:16px;padding:16px">' +
          '<h3 style="font-size:14px;font-weight:800;margin-bottom:12px">Recent Users</h3>' +
          A.table(['ID', 'Email', 'Status'], (d.recentUsers || []).map(u => '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + A.badge(u.status) + '</td></tr>')) +
        '</div>' +
      '</div>';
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
// Part 2: products + plans + games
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

    el('admPanel').innerHTML =
      A.head('Products', '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.newProduct()"><i class="fa-solid fa-plus"></i> New Product</button>') +
      A.table(['Img', 'Name', 'Game', 'Plans', 'Status', 'Actions'], list.map(function (p) {
        const planCount = (p.plans || []).length;
        const stock = (p.plans || []).reduce((s, pl) => s + Number(pl.stock || 0), 0);
        return '<tr>' +
          '<td>' + (p.img ? '<img src="' + esc(p.img) + '" style="width:40px;height:40px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(p.name) + '</b><br><span style="font-size:10px;color:var(--text-dim)">v' + esc(p.version || '1') + '</span></td>' +
          '<td>' + esc(p.category || '') + '</td>' +
          '<td>' + planCount + ' plans<br><span style="font-size:10px;color:var(--text-dim)">' + stock + ' keys</span></td>' +
          '<td>' + (p.status === 'active' ? '<span class="badge badge-green">Active</span>' : '<span class="badge badge-gray">' + esc(p.status) + '</span>') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editProduct(' + p.id + ')">Edit</button> ' +
            '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editPlans(' + p.id + ')">Plans</button> ' +
            '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteProduct(' + p.id + ')">Del</button>' +
          '</td></tr>';
      }));
  };

  A.newProduct = function () {
    const games = A._games || [];
    const gameOpts = games.map(g => ({ value: g.name, label: g.name }))
      .concat([{ value: '__new__', label: '+ New game (type below)' }]);
    A.openEdit({
      title: 'New Product',
      fields: [
        { name: 'category', label: 'Game', type: 'select', options: gameOpts },
        { name: 'category_custom', label: 'OR type new game name', type: 'text', placeholder: 'Leave blank if game selected above' },
        { name: 'name', label: 'Product name', type: 'text', placeholder: 'e.g. ULTIMA iOS' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
        { name: 'img', label: 'Image URL', type: 'text', placeholder: '/uploads/... or https://...' },
        { name: 'video', label: 'Video URL (optional)', type: 'text' },
        { name: 'version', label: 'Version', type: 'text', value: '1.0' },
        { name: 'featured', label: 'Featured', type: 'checkbox' },
        { name: 'trending', label: 'Trending', type: 'checkbox' }
      ],
      onSave: async function (d) {
        const cat = (d.category_custom && d.category_custom.trim()) ||
          (d.category && d.category !== '__new__' ? d.category : '');
        if (!cat) throw new Error('Game / category required');
        if (!d.name || !d.name.trim()) throw new Error('Product name required');
        await window.apiFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            category: cat, name: d.name.trim(), description: d.description,
            img: d.img, video: d.video, version: d.version,
            featured: d.featured, trending: d.trending,
            platforms: ['pc'], tags: []
          })
        });
        toast('Product created', 'ok');
        A.renderers.products();
      }
    });
  };

  A.editProduct = function (id) {
    const p = (A._products || []).find(x => x.id === id);
    if (!p) return;
    A.openEdit({
      title: 'Edit Product #' + id,
      fields: [
        { name: 'category', label: 'Category', type: 'text', value: p.category },
        { name: 'name', label: 'Name', type: 'text', value: p.name },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: p.description },
        { name: 'img', label: 'Image URL', type: 'text', value: p.img },
        { name: 'video', label: 'Video URL', type: 'text', value: p.video || '' },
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
    A.askConfirm('Delete product #' + id + ' and all its plans & keys?', async function () {
      try {
        await window.apiFetch('/api/admin/products/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.products();
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  // ---- Plans sub-modal ----
  A.editPlans = async function (productId) {
    const products = await window.apiFetch('/api/admin/products');
    const p = products.find(x => x.id === productId);
    if (!p) return;
    A._plansProduct = productId;
    A._plansList = p.plans || [];

    el('editTitle').textContent = 'Plans — ' + p.name;
    el('editForm').innerHTML =
      '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px" class="hide-scrollbar">' +
        (A._plansList.length ? A._plansList.map(function (pl) {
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
    const saveBtn = document.querySelector('#editModal .btn-primary');
    if (saveBtn) saveBtn.style.display = 'none';
    window.openModal('editModal');
  };

  A.addPlan = async function () {
    const name = el('newPlanName').value.trim();
    const price = Number(el('newPlanPrice').value);
    if (!name || !(price >= 0)) return toast('Name + price required', 'err');
    try {
      await window.apiFetch('/api/admin/plans', {
        method: 'POST',
        body: JSON.stringify({ product_id: A._plansProduct, name, price })
      });
      toast('Plan added', 'ok');
      A.editPlans(A._plansProduct);
    } catch (e) { toast(e.message, 'err'); }
  };

  A.deletePlan = function (id) {
    A.askConfirm('Delete plan #' + id + ' and its keys?', async function () {
      try {
        await window.apiFetch('/api/admin/plans/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.editPlans(A._plansProduct);
      } catch (e) { toast(e.message, 'err'); }
    });
  };

  // ============ GAMES ============
  A.renderers.games = async function () {
    const list = await window.apiFetch('/api/admin/games');
    A._gamesList = list;
    el('admPanel').innerHTML =
      A.head('Games', '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.newGame()"><i class="fa-solid fa-plus"></i> New Game</button>') +
      A.table(['ID', 'Name', 'Icon', 'Products', 'Featured', 'Actions'], list.map(function (g) {
        return '<tr>' +
          '<td>#' + g.id + '</td>' +
          '<td><b>' + esc(g.name) + '</b></td>' +
          '<td>' + (g.icon ? '<img src="' + esc(g.icon) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td>' + (g.cheat_count || 0) + '</td>' +
          '<td>' + (g.featured ? '✓' : '—') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn-ghost" style="padding:5px 8px;font-size:10px" onclick="ADM.editGame(' + g.id + ')">Edit</button> ' +
            '<button class="btn-danger" style="padding:5px 8px;font-size:10px" onclick="ADM.deleteGame(' + g.id + ')">Del</button>' +
          '</td></tr>';
      }));
  };

  A.newGame = function () {
    A.openEdit({
      title: 'New Game',
      fields: [
        { name: 'name', label: 'Name', type: 'text' },
        { name: 'icon', label: 'Icon URL', type: 'text', placeholder: '/uploads/... or https://...' },
        { name: 'cover', label: 'Cover URL', type: 'text' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
        { name: 'featured', label: 'Featured', type: 'checkbox' }
      ],
      onSave: async function (d) {
        await window.apiFetch('/api/admin/games', { method: 'POST', body: JSON.stringify(d) });
        toast('Game added', 'ok');
        A.renderers.games();
      }
    });
  };

  A.editGame = function (id) {
    const g = (A._gamesList || []).find(x => x.id === id);
    if (!g) return;
    A.openEdit({
      title: 'Edit Game #' + id,
      fields: [
        { name: 'name', label: 'Name', type: 'text', value: g.name },
        { name: 'icon', label: 'Icon URL', type: 'text', value: g.icon },
        { name: 'cover', label: 'Cover URL', type: 'text', value: g.cover || '' },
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
    A.askConfirm('Delete game #' + id + '? Products stay but lose the game link.', async function () {
      try {
        await window.apiFetch('/api/admin/games/' + id, { method: 'DELETE' });
        toast('Deleted', 'ok');
        A.renderers.games();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
})();
