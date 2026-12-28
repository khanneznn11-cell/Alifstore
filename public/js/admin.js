'use strict';
// ALIF STORE — admin.js Part 1: core
(function () {
  const A = window.ADM = window.ADM || {};
  A.state = A.state || { section: 'dashboard', form: null, confirmCb: null };
  A.renderers = A.renderers || {};
  A.cruds = A.cruds || {};
  A.cache = A.cache || {};

  const el = id => document.getElementById(id);
  const esc = s => window.esc ? window.esc(s) : String(s == null ? '' : s);
  const money = v => window.money ? window.money(v) : '$' + Number(v || 0);
  const toast = (m, t) => window.toast ? window.toast(m, t) : alert(m);
  A.el = el; A.esc = esc; A.money = money; A.toast = toast;

  A.openM = id => { const m = el(id); if (m) m.classList.add('active'); };
  A.closeM = id => { const m = el(id); if (m) m.classList.remove('active'); };

  A.toggleSide = function () {
    const s = el('entSide') || el('admSide');
    const b = el('entBackdrop');
    if (s) s.classList.toggle('open');
    if (b) b.classList.toggle('open');
  };

  A.head = function (title, extra) {
    return '<div class="ent-head"><div><div class="ent-crumb">Pages / ' + esc(A.state.section) + '</div>' +
      '<div class="ent-h1">' + title + '</div></div><div class="ent-filters">' + (extra || '') + '</div></div>';
  };

  A.table = function (headers, rows) {
    if (!rows || !rows.length) return '<div class="empty-state"><i class="fa-solid fa-inbox"></i>No records</div>';
    return '<div class="ent-tbl-wrap"><table class="ent-tbl"><thead><tr>' +
      headers.map(h => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  };

  A.badge = function (st) {
    const m = { Paid:'green', Pending:'yellow', Cancelled:'red', Completed:'green', Rejected:'red',
      active:'green', blocked:'red', Open:'blue', Closed:'green', approved:'green', pending:'yellow',
      rejected:'red', available:'green', sold:'blue', disabled:'gray',
      'In progress':'blue', 'Waiting for customer':'yellow', Resolved:'green',
      admin:'red', staff:'blue', user:'gray', high:'red', urgent:'red', normal:'gray', low:'gray',
      update:'blue', new_product:'green', promo:'yellow' };
    return '<span class="ent-b ' + (m[st] || 'gray') + '">' + esc(st || '—') + '</span>';
  };

  A.openEdit = function (opts) {
    A.state.form = opts;
    if (el('editTitle')) el('editTitle').textContent = opts.title || 'Edit';
    if (el('editActions')) el('editActions').style.display = 'flex';
    const fields = opts.fields || [];
    el('editForm').innerHTML = fields.map(function (f) {
      const val = f.value == null ? '' : f.value;
      if (f.type === 'checkbox') {
        return '<div class="form-row"><label class="ent-check"><input type="checkbox" name="' + f.name + '" ' + (val ? 'checked' : '') + '> ' + esc(f.label) + '</label></div>';
      }
      let inner;
      if (f.type === 'textarea') inner = '<textarea name="' + f.name + '" class="input-box" style="min-height:60px">' + esc(val) + '</textarea>';
      else if (f.type === 'select') inner = '<select name="' + f.name + '" class="input-box">' + (f.options || []).map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select>';
      else inner = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '"' + (f.step ? ' step="' + f.step + '"' : '') + '>';
      return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' + inner + '</div>';
    }).join('');
    A.openM('editModal');
  };

  A.saveEdit = async function () {
    if (!A.state.form || !A.state.form.onSave) return;
    const data = {};
    (A.state.form.fields || []).forEach(function (f) {
      const i = el('editForm').querySelector('[name="' + f.name + '"]');
      if (!i) return;
      data[f.name] = f.type === 'checkbox' ? (i.checked ? 1 : 0) : i.value;
    });
    try { await A.state.form.onSave(data); A.closeM('editModal'); }
    catch (e) { toast(e.message || 'Save failed', 'err'); }
  };

  A.askConfirm = function (msg, cb) {
    if (el('confirmMsg')) el('confirmMsg').textContent = msg;
    A.state.confirmCb = cb;
    A.openM('confirmModal');
  };
  A.confirmYes = function () {
    const cb = A.state.confirmCb; A.state.confirmCb = null;
    A.closeM('confirmModal'); if (cb) cb();
  };

  A.showSection = async function (name) {
    A.state.section = name;
    document.querySelectorAll('.ent-item,.adm-item').forEach(n => n.classList.toggle('active', n.getAttribute('data-sec') === name));
    const fn = A.renderers[name];
    if (!fn) { el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Module "' + esc(name) + '" not loaded</p></div>'; return; }
    el('admPanel').innerHTML = '<div class="ent-card"><div class="ent-skel" style="height:80px"></div></div>';
    try { await fn(); }
    catch (e) { el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Error: ' + esc(e.message) + '</p></div>'; }
  };

  // CRUD system
  A.loadCrud = async function (resource) {
    const cfg = A.cruds[resource];
    const list = await window.apiFetch(cfg.endpoint || ('/api/admin/' + resource));
    A.cache[resource] = list || [];
    const rows = (list || []).map(function (item) {
      const tds = cfg.columns.map(c => '<td>' + (c.render ? c.render(item) : esc(item[c.key])) + '</td>').join('');
      return '<tr>' + tds + '<td style="white-space:nowrap">' +
        '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.crudEdit(\'' + resource + '\',' + item.id + ')">Edit</button> ' +
        '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.crudDel(\'' + resource + '\',' + item.id + ')">Del</button></td></tr>';
    });
    el('admPanel').innerHTML = A.head(cfg.title,
      '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.crudNew(\'' + resource + '\')">+ Add</button>') +
      A.table(cfg.columns.map(c => c.label).concat(['Actions']), rows);
  };

  A.crudNew = function (resource) {
    const cfg = A.cruds[resource];
    A.openEdit({ title: 'Add ' + cfg.title, fields: cfg.fields,
      onSave: async function (d) { await window.apiFetch(cfg.endpoint || ('/api/admin/' + resource), { method: 'POST', body: JSON.stringify(d) }); toast('Added', 'ok'); A.loadCrud(resource); }
    });
  };

  A.crudEdit = function (resource, id) {
    const cfg = A.cruds[resource];
    const item = (A.cache[resource] || []).find(x => x.id === id);
    if (!item) return;
    const fields = cfg.fields.map(f => Object.assign({}, f, { value: item[f.name] }));
    A.openEdit({ title: 'Edit ' + cfg.title + ' #' + id, fields,
      onSave: async function (d) { await window.apiFetch((cfg.endpoint || ('/api/admin/' + resource)) + '/' + id, { method: 'PATCH', body: JSON.stringify(d) }); toast('Updated', 'ok'); A.loadCrud(resource); }
    });
  };

  A.crudDel = function (resource, id) {
    A.askConfirm('Delete #' + id + '?', async function () {
      try { await window.apiFetch((A.cruds[resource].endpoint || ('/api/admin/' + resource)) + '/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.loadCrud(resource); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.regCrud = function (resource, cfg) {
    A.cruds[resource] = cfg;
    A.renderers[resource] = () => A.loadCrud(resource);
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc, money = A.money;

  A.renderers.dashboard = async function () {
    let d;
    try { d = await window.apiFetch('/api/admin/dashboard'); }
    catch (e) { try { d = await window.apiFetch('/api/admin2/dashboard?range=7d'); } catch (e2) { d = {}; } }
    const c = d.cards || d || {};
    const kpi = (l, v, col) => '<div class="ent-kpi"><div class="kpi-lbl">' + l + '</div><div class="kpi-val" style="' + (col ? 'color:' + col : '') + '">' + v + '</div></div>';
    const recent = d.recentOrders || [];
    el('admPanel').innerHTML = A.head('Dashboard') +
      '<div class="ent-kpis">' +
        kpi('Total Revenue', money(c.totalRevenue), 'var(--green)') +
        kpi('Orders', c.totalOrders || 0, 'var(--accent)') +
        kpi('Users', c.totalUsers || 0, 'var(--purple)') +
        kpi('Pending Orders', c.pendingOrders || 0, 'var(--yellow)') +
        kpi('Pending Top-ups', c.pendingTopups || c.pendingPayments || 0, 'var(--yellow)') +
        kpi('Available Keys', c.availableInventory || 0, 'var(--green)') +
        kpi('Open Tickets', c.openTickets || 0, 'var(--red)') +
        kpi('Visits Today', c.todayVisits || 0, 'var(--accent)') +
      '</div>' +
      '<div class="ent-card" style="margin-top:14px"><div class="ent-card-title">Recent Orders</div>' +
      A.table(['ID','User','Amount','Status'], recent.map(o =>
        '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td><td>' + A.badge(o.status) + '</td></tr>')) +
      '</div>';
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc;
  A.regCrud('games', { title: 'Games', columns: [
    { key: 'id', label: 'ID' },
    { key: 'icon', label: 'Icon', render: g => g.icon ? '<img src="' + esc(g.icon) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—' },
    { key: 'name', label: 'Name' }, { key: 'cheat_count', label: 'Products' }
  ], fields: [
    { name: 'name', label: 'Name' }, { name: 'icon', label: 'Icon URL' }, { name: 'cover', label: 'Cover URL' },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
    { name: 'featured', label: 'Featured', type: 'checkbox' }
  ]});

  A.regCrud('categories', { title: 'Categories', columns: [
    { key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'icon', label: 'Icon' },
    { key: 'product_count', label: 'Products' }, { key: 'sort', label: 'Sort' }
  ], fields: [
    { name: 'name', label: 'Name' }, { name: 'icon', label: 'Icon class' }, { name: 'sort', label: 'Sort', type: 'number' }
  ]});

  A.regCrud('brands', { title: 'Brands', columns: [
    { key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'logo', label: 'Logo' }, { key: 'featured', label: 'Featured' }
  ], fields: [
    { name: 'name', label: 'Name' }, { name: 'logo', label: 'Logo URL' },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'featured', label: 'Featured', type: 'checkbox' }
  ]});

  A.regCrud('videos', { title: 'Videos', endpoint: '/api/admin/videos', columns: [
    { key: 'id', label: 'ID' }, { key: 'title', label: 'Title' }, { key: 'game_name', label: 'Game' }, { key: 'video_url', label: 'URL' }
  ], fields: [
    { name: 'game_id', label: 'Game ID', type: 'number' }, { name: 'product_id', label: 'Product ID (optional)', type: 'number' },
    { name: 'title', label: 'Title' }, { name: 'subtitle', label: 'Subtitle' },
    { name: 'video_url', label: 'Video URL' }, { name: 'sort_order', label: 'Sort', type: 'number' }
  ]});
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.products = async function () {
    const list = await window.apiFetch('/api/admin/products');
    A.cache.products = list || [];
    el('admPanel').innerHTML = A.head('Products',
      '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.productNew()">+ Add Product</button>') +
      A.table(['Img','Name','Game','Plans','Stock','Status','Actions'], (list || []).map(function (p) {
        const stock = (p.plans || []).reduce((s, pl) => s + Number(pl.stock || 0), 0);
        return '<tr><td>' + (p.img ? '<img src="' + esc(p.img) + '" style="width:40px;height:40px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(p.name) + '</b></td><td>' + esc(p.category || '') + '</td>' +
          '<td>' + (p.plans || []).length + '</td><td>' + stock + '</td><td>' + A.badge(p.status || 'active') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.productEdit(' + p.id + ')">Edit</button> ' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.plansOpen(' + p.id + ')">Plans</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.productDel(' + p.id + ')">Del</button>' +
          '</td></tr>';
      }));
  };

  A.productNew = function () {
    A.openEdit({ title: 'Add Product', fields: [
      { name: 'category', label: 'Game name' }, { name: 'name', label: 'Product name' },
      { name: 'description', label: 'Description', type: 'textarea' }, { name: 'img', label: 'Image URL' },
      { name: 'video', label: 'Video URL' }, { name: 'version', label: 'Version', value: '1.0' },
      { name: 'featured', label: 'Featured', type: 'checkbox' }, { name: 'trending', label: 'Trending', type: 'checkbox' }
    ], onSave: async function (d) {
      d.platforms = ['pc']; d.tags = [];
      await window.apiFetch('/api/admin/products', { method: 'POST', body: JSON.stringify(d) });
      toast('Product created', 'ok'); A.renderers.products();
    }});
  };

  A.productEdit = function (id) {
    const p = (A.cache.products || []).find(x => x.id === id); if (!p) return;
    A.openEdit({ title: 'Edit Product #' + id, fields: [
      { name: 'category', label: 'Game', value: p.category }, { name: 'name', label: 'Name', value: p.name },
      { name: 'description', label: 'Description', type: 'textarea', value: p.description },
      { name: 'img', label: 'Image URL', value: p.img }, { name: 'video', label: 'Video URL', value: p.video || '' },
      { name: 'version', label: 'Version', value: p.version || '' },
      { name: 'status', label: 'Status', type: 'select', value: p.status || 'active', options: [{ value:'active',label:'Active' },{ value:'hidden',label:'Hidden' }] },
      { name: 'featured', label: 'Featured', type: 'checkbox', value: p.featured },
      { name: 'trending', label: 'Trending', type: 'checkbox', value: p.trending }
    ], onSave: async function (d) {
      await window.apiFetch('/api/admin/products/' + id, { method: 'PATCH', body: JSON.stringify(d) });
      toast('Updated', 'ok'); A.renderers.products();
    }});
  };

  A.productDel = function (id) {
    A.askConfirm('Delete product #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/products/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.products(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.plansOpen = async function (productId) {
    const products = await window.apiFetch('/api/admin/products');
    const p = (products || []).find(x => x.id === productId); if (!p) return;
    A.cache.planProduct = productId;
    const rows = (p.plans || []).map(pl => '<div class="ent-row"><div class="ent-row-main"><div class="ent-row-title">' + esc(pl.name) + ' — ' + money(pl.price) + '</div><div class="ent-row-sub">Stock: ' + (pl.stock || 0) + '</div></div><div class="ent-row-right"><button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.planDel(' + pl.id + ')">Del</button></div></div>').join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans yet</p>';
    el('editTitle').textContent = 'Plans — ' + p.name;
    if (el('editActions')) el('editActions').style.display = 'none';
    el('editForm').innerHTML = '<div style="max-height:40vh;overflow-y:auto;margin-bottom:12px">' + rows + '</div>' +
      '<div style="border-top:1px solid var(--border);padding-top:12px">' +
      '<input id="npPlanName" class="input-box" placeholder="Plan name (Day / Week / Month)">' +
      '<input id="npPlanPrice" type="number" step="0.01" class="input-box" placeholder="Price USD">' +
      '<button class="btn-ok" style="width:100%;padding:10px" onclick="ADM.planAdd()">+ Add Plan</button></div>';
    A.state.form = null; A.openM('editModal');
  };

  A.planAdd = async function () {
    const name = el('npPlanName').value.trim();
    const price = Number(el('npPlanPrice').value);
    if (!name || !(price >= 0)) return toast('Name + price required', 'err');
    try { await window.apiFetch('/api/admin/plans', { method: 'POST', body: JSON.stringify({ product_id: A.cache.planProduct, name, price }) }); toast('Plan added', 'ok'); A.plansOpen(A.cache.planProduct); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.planDel = function (id) {
    A.askConfirm('Delete plan #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/plans/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.plansOpen(A.cache.planProduct); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.inventory = async function () {
    const products = await window.apiFetch('/api/admin/products');
    A.cache.products = products || [];
    const plans = []; (products || []).forEach(p => (p.plans || []).forEach(pl => plans.push(Object.assign({ product_name: p.name }, pl))));
    A.cache.allPlans = plans;
    el('admPanel').innerHTML = A.head('Inventory') +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Select plan</div>' +
      '<select id="invPlanSel" class="input-box" style="margin-bottom:0" onchange="ADM.invLoad()"><option value="">— choose plan —</option>' +
      plans.map(pl => '<option value="' + pl.id + '">' + esc(pl.product_name) + ' · ' + esc(pl.name) + ' · ' + money(pl.price) + ' (' + (pl.stock || 0) + ' keys)</option>').join('') + '</select></div>' +
      '<div id="invArea"></div>';
  };

  A.invLoad = async function () {
    const planId = el('invPlanSel').value; const area = el('invArea');
    if (!planId) { area.innerHTML = ''; return; }
    area.innerHTML = '<div class="ent-card"><p style="font-size:12px;color:var(--text-dim)">Loading keys...</p></div>';
    try {
      const keys = await window.apiFetch('/api/admin/keys/' + planId);
      area.innerHTML = '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Add keys (one per line)</div>' +
        '<textarea id="invBulkKeys" class="input-box" style="min-height:80px;font-family:var(--font-mono);font-size:11px" placeholder="ALIF-KEY-0001&#10;ALIF-KEY-0002"></textarea>' +
        '<button class="btn-primary btn-shine" style="padding:10px 14px" onclick="ADM.invAdd(' + planId + ')">+ Add Keys</button></div>' +
        A.table(['ID','Key','Status','Order','Actions'], (keys || []).map(k =>
          '<tr><td>#' + k.id + '</td><td style="font-family:var(--font-mono);font-size:11px">' + esc(k.key_string) + '</td>' +
          '<td>' + A.badge(k.status) + '</td><td>' + (k.order_id ? '#' + k.order_id : '—') + '</td>' +
          '<td>' + (k.status !== 'sold' ? '<button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.invDel(' + k.id + ')">Del</button>' : '—') + '</td></tr>'));
    } catch (e) { area.innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">' + esc(e.message) + '</p></div>'; }
  };

  A.invAdd = async function (planId) {
    const text = el('invBulkKeys').value.trim(); if (!text) return toast('Enter keys', 'err');
    try { const res = await window.apiFetch('/api/admin/keys', { method: 'POST', body: JSON.stringify({ plan_id: planId, keys: text }) }); toast(res.message || 'Keys added', 'ok'); A.invLoad(); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.invDel = function (id) {
    A.askConfirm('Delete key #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/keys/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.invLoad(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.orders = async function () {
    const list = await window.apiFetch('/api/admin/orders');
    A.cache.orders = list || [];
    el('admPanel').innerHTML = A.head('Orders') +
      A.table(['ID','User','Items','Total','Method','Status','Actions'], (list || []).map(o => {
        const items = (o.items || []).map(it => esc(it.product_name || '') + ' (' + esc(it.plan_name || '') + ')').join('<br>') || '—';
        return '<tr><td>#' + o.id + '</td><td>' + esc(o.email || '') + '</td><td style="font-size:11px">' + items + '</td>' +
          '<td><b>' + money(o.total_amount) + '</b></td><td>' + esc(o.payment_method || '') + '</td><td>' + A.badge(o.status) + '</td>' +
          '<td style="white-space:nowrap">' + (o.status === 'Pending' ?
            '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.orderApprove(' + o.id + ')">Approve</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.orderReject(' + o.id + ')">Reject</button>' : '—') + '</td></tr>';
      }));
  };
  A.orderApprove = function (id) { A.askConfirm('Approve order #' + id + '?', async function () { try { await window.apiFetch('/api/admin/approve-order', { method: 'POST', body: JSON.stringify({ orderId: id }) }); toast('Approved', 'ok'); A.renderers.orders(); } catch (e) { toast(e.message, 'err'); } }); };
  A.orderReject = function (id) { A.askConfirm('Reject order #' + id + '?', async function () { try { await window.apiFetch('/api/admin/reject-order', { method: 'POST', body: JSON.stringify({ orderId: id }) }); toast('Rejected', 'ok'); A.renderers.orders(); } catch (e) { toast(e.message, 'err'); } }); };

  A.renderers.topups = async function () {
    const list = await window.apiFetch('/api/admin/topups');
    el('admPanel').innerHTML = A.head('Top-ups') +
      A.table(['ID','User','Amount','Method','Reference','Status','Actions'], (list || []).map(t =>
        '<tr><td>#' + t.id + '</td><td>' + esc(t.email || '') + '</td><td><b>' + money(t.amount) + '</b></td>' +
        '<td>' + esc(t.method || '') + '</td><td style="font-size:10px;font-family:var(--font-mono)">' + esc((t.reference || '').slice(0, 30)) + '</td>' +
        '<td>' + A.badge(t.status) + '</td><td>' + (t.status === 'Pending' ?
          '<button class="btn-ok" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAct(' + t.id + ',\'approve\')">Approve</button> ' +
          '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.topupAct(' + t.id + ',\'reject\')">Reject</button>' : '—') + '</td></tr>'));
  };
  A.topupAct = function (id, action) { A.askConfirm('Confirm ' + action + '?', async function () { try { await window.apiFetch('/api/admin/topup-action', { method: 'POST', body: JSON.stringify({ id, action }) }); toast('Done', 'ok'); A.renderers.topups(); } catch (e) { toast(e.message, 'err'); } }); };
})();
'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.users = async function () {
    const list = await window.apiFetch('/api/admin/users-full');
    A.cache.users = list || [];
    el('admPanel').innerHTML = A.head('Users') +
      A.table(['ID','Email','Username','Balance','Orders','Role','Status','Actions'], (list || []).map(u =>
        '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.username || '') + '</td>' +
        '<td>' + money(u.balance || 0) + '</td><td>' + (u.orders_count || 0) + '</td>' +
        '<td>' + A.badge(u.role) + '</td><td>' + A.badge(u.status) + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userBal(' + u.id + ')">$</button> ' +
          '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userStatus(' + u.id + ',\'' + (u.status === 'active' ? 'blocked' : 'active') + '\')">' + (u.status === 'active' ? 'Block' : 'Unblock') + '</button> ' +
          '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userPass(' + u.id + ')">Reset PW</button>' +
        '</td></tr>'));
  };

  A.userBal = function (id) {
    const u = (A.cache.users || []).find(x => x.id === id); if (!u) return;
    A.openEdit({ title: 'Balance — ' + u.email, fields: [
      { name:'amount', label:'Amount (negative to subtract)', type:'number', step:'0.01' },
      { name:'mode', label:'Mode', type:'select', options:[{value:'add',label:'Add'},{value:'set',label:'Set'}] }
    ], onSave: async function(d){
      await window.apiFetch('/api/admin/user-balance',{method:'POST',body:JSON.stringify({userId:id,amount:Number(d.amount),mode:d.mode})});
      toast('Balance updated','ok'); A.renderers.users();
    }});
  };
  A.userStatus = function (id, status) {
    A.askConfirm((status === 'blocked' ? 'Block' : 'Unblock') + ' user #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/user-status', { method: 'POST', body: JSON.stringify({ userId: id, status }) }); toast('Updated', 'ok'); A.renderers.users(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
  A.userPass = function (id) {
    A.openEdit({ title: 'Reset password #' + id, fields: [{ name:'newPass', label:'New password (min 6)', type:'text' }],
      onSave: async function(d){ if(!d.newPass || d.newPass.length<6) throw new Error('Min 6'); await window.apiFetch('/api/admin/reset-password',{method:'POST',body:JSON.stringify({userId:id,newPass:d.newPass})}); toast('Password reset','ok'); }
    });
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.renderers.reviews = async function () {
    const list = await window.apiFetch('/api/admin/reviews');
    el('admPanel').innerHTML = A.head('Reviews') +
      A.table(['ID','User','Product','Rating','Comment','Status','Actions'], (list || []).map(r =>
        '<tr><td>#' + r.id + '</td><td>' + esc(r.email || '') + '</td><td>' + esc(r.product_name || '') + '</td>' +
        '<td style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</td>' +
        '<td style="max-width:220px;font-size:11px">' + esc((r.comment || '').slice(0, 80)) + '</td>' +
        '<td>' + A.badge(r.status) + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button class="btn-ok" style="padding:4px 7px;font-size:9px" onclick="ADM.revMod(' + r.id + ',\'approved\')">✓</button> ' +
          '<button class="btn-danger" style="padding:4px 7px;font-size:9px" onclick="ADM.revMod(' + r.id + ',\'rejected\')">✕</button> ' +
          '<button class="ent-pill" style="padding:4px 7px;font-size:9px" onclick="ADM.revDel(' + r.id + ')">Del</button>' +
        '</td></tr>'));
  };
  A.revMod = async function (id, status) {
    try { await window.apiFetch('/api/admin/reviews/' + id, { method: 'PATCH', body: JSON.stringify({ status }) }); toast('Review ' + status, 'ok'); A.renderers.reviews(); }
    catch (e) { toast(e.message, 'err'); }
  };
  A.revDel = function (id) {
    A.askConfirm('Delete review #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/reviews/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.reviews(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.renderers.tickets = async function () {
    const list = await window.apiFetch('/api/admin/tickets');
    A.cache.tickets = list || [];
    el('admPanel').innerHTML = A.head('Support Tickets') +
      A.table(['ID','User','Subject','Category','Status','Actions'], (list || []).map(t =>
        '<tr><td>#' + t.id + '</td><td>' + esc(t.email || '') + '</td><td>' + esc(t.subject || '') + '</td>' +
        '<td>' + esc(t.category || '') + '</td><td>' + A.badge(t.status) + '</td>' +
        '<td><button class="btn-primary btn-shine" style="padding:5px 10px;font-size:10px" onclick="ADM.ticketOpen(' + t.id + ')">Open</button></td></tr>'));
  };
  A.ticketOpen = function (id) {
    const t = (A.cache.tickets || []).find(x => x.id === id); if (!t) return;
    const msgs = (t.messages || []).map(m =>
      '<div style="padding:8px 10px;border-radius:10px;margin-bottom:6px;background:' + (m.is_admin ? 'rgba(56,189,248,.10)' : 'var(--stat-bg)') + '">' +
      '<p style="font-size:10px;color:var(--text-dim)">' + (m.is_admin ? 'Admin' : 'User') + ' · ' + esc((m.created_at || '').slice(0, 16)) + '</p>' +
      '<p style="font-size:12px">' + esc(m.message) + '</p></div>').join('') || '<p style="font-size:12px;color:var(--text-dim)">No messages</p>';
    el('editTitle').textContent = 'Ticket #' + id;
    if (el('editActions')) el('editActions').style.display = 'none';
    el('editForm').innerHTML = '<p style="font-size:12px;margin-bottom:8px"><b>' + esc(t.subject) + '</b></p>' +
      '<div style="max-height:30vh;overflow-y:auto;margin-bottom:10px">' + msgs + '</div>' +
      '<textarea id="admTicketReply" class="input-box" style="min-height:70px" placeholder="Reply..."></textarea>' +
      '<select id="admTicketStatus" class="input-box"><option value="Pending">Pending</option><option value="Open">Open</option><option value="Closed">Closed</option></select>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="ADM.ticketReply(' + id + ')">Send Reply</button>';
    A.state.form = null; A.openM('editModal');
  };
  A.ticketReply = async function (id) {
    const message = el('admTicketReply').value.trim();
    const status = el('admTicketStatus').value;
    if (!message) return toast('Write reply', 'err');
    try { await window.apiFetch('/api/admin/reply-ticket', { method: 'POST', body: JSON.stringify({ ticketId: id, message, status }) }); toast('Replied', 'ok'); A.closeM('editModal'); A.renderers.tickets(); }
    catch (e) { toast(e.message, 'err'); }
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.regCrud('coupons', { title: 'Coupons', columns: [
    { key:'code', label:'Code' }, { key:'type', label:'Type' }, { key:'value', label:'Value' },
    { key:'used_count', label:'Used' }, { key:'max_uses', label:'Max' }, { key:'enabled', label:'Enabled' }
  ], fields: [
    { name:'code', label:'Code' }, { name:'type', label:'Type', type:'select', options:[{value:'percent',label:'Percent'},{value:'flat',label:'Flat $'}] },
    { name:'value', label:'Value', type:'number', step:'0.01' }, { name:'min_order', label:'Min order $', type:'number' },
    { name:'max_uses', label:'Max uses', type:'number' }, { name:'enabled', label:'Enabled', type:'checkbox' }
  ]});

  A.regCrud('payment-methods', { title: 'Payment Methods', endpoint: '/api/admin/payment-methods', columns: [
    { key:'code', label:'Code' }, { key:'name', label:'Name' }, { key:'type', label:'Type' }, { key:'enabled', label:'Enabled' }
  ], fields: [
    { name:'code', label:'Code' }, { name:'name', label:'Name' }, { name:'icon', label:'Icon' },
    { name:'type', label:'Type', type:'select', options:[{value:'manual',label:'Manual'},{value:'auto',label:'Auto USDT'}] },
    { name:'address', label:'Address' }, { name:'instructions', label:'Instructions', type:'textarea' },
    { name:'enabled', label:'Enabled', type:'checkbox' }, { name:'sort', label:'Sort', type:'number' }
  ]});

  A.renderers.staff = async function () {
    let list;
    try { list = await window.apiFetch('/api/admin2/staff'); } catch (e) { list = await window.apiFetch('/api/admin/staff'); }
    A.cache.staff = list || [];
    el('admPanel').innerHTML = A.head('Staff') +
      '<div class="ent-form"><h3>Add Staff</h3>' +
      '<input id="nsEmail" class="input-box" placeholder="Email">' +
      '<input id="nsPass" class="input-box" placeholder="Password (min 6)">' +
      '<select id="nsRole" class="input-box"><option value="staff">Staff</option><option value="admin">Admin</option></select>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="ADM.staffAdd()">Create Staff</button></div>' +
      A.table(['ID','Email','Role','Status','Actions'], (list || []).map(u =>
        '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + A.badge(u.role) + '</td>' +
        '<td>' + A.badge(u.status) + '</td>' +
        '<td>' + (u.role !== 'admin' ? '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.staffDel(' + u.id + ')">Remove</button>' : '—') + '</td></tr>'));
  };
  A.staffAdd = async function () {
    const email = el('nsEmail').value.trim(); const password = el('nsPass').value; const role = el('nsRole').value;
    if (!email || !password || password.length < 6) return toast('Email + password (6+) required', 'err');
    try {
      try { await window.apiFetch('/api/admin2/staff', { method: 'POST', body: JSON.stringify({ email, password, role, staff_role: role === 'admin' ? 'admin' : 'support_agent' }) }); }
      catch (e) { await window.apiFetch('/api/admin/staff', { method: 'POST', body: JSON.stringify({ email, password, role }) }); }
      toast('Staff created', 'ok'); A.renderers.staff();
    } catch (e) { toast(e.message, 'err'); }
  };
  A.staffDel = function (id) {
    A.askConfirm('Remove staff #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin2/staff/' + id, { method: 'DELETE' }); toast('Removed', 'ok'); A.renderers.staff(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.regCrud('updates', { title: 'Updates', columns: [
    { key:'id', label:'ID' }, { key:'type', label:'Type' }, { key:'game', label:'Game' }, { key:'title', label:'Title' }
  ], fields: [
    { name:'type', label:'Type', type:'select', options:[{value:'update',label:'Update'},{value:'new_product',label:'New Product'},{value:'promo',label:'Promo'}] },
    { name:'game', label:'Game' }, { name:'title', label:'Title' }, { name:'note', label:'Note', type:'textarea' }, { name:'img', label:'Thumbnail URL' }
  ]});

  A.regCrud('faqs', { title: 'FAQs', columns: [
    { key:'id', label:'ID' }, { key:'question', label:'Question' }, { key:'sort_order', label:'Sort' }
  ], fields: [
    { name:'question', label:'Question' }, { name:'answer', label:'Answer', type:'textarea' }, { name:'sort_order', label:'Sort', type:'number' }
  ]});

  A.regCrud('banners', { title: 'Banners', columns: [
    { key:'id', label:'ID' }, { key:'slot', label:'Slot' }, { key:'title', label:'Title' }, { key:'active', label:'Active' }
  ], fields: [
    { name:'slot', label:'Slot' }, { name:'image_url', label:'Image URL' }, { name:'title', label:'Title' },
    { name:'subtitle', label:'Subtitle' }, { name:'link', label:'Link' }, { name:'active', label:'Active', type:'checkbox' }
  ]});

  A.regCrud('announcements', { title: 'Announcements', columns: [
    { key:'id', label:'ID' }, { key:'message', label:'Message' }, { key:'active', label:'Active' }, { key:'sort', label:'Sort' }
  ], fields: [
    { name:'message', label:'Message' }, { name:'active', label:'Active', type:'checkbox' }, { name:'sort', label:'Sort', type:'number' }
  ]});

  A.renderers.notifications = async function () {
    let list = [];
    try { list = await window.apiFetch('/api/admin2/notifications/campaigns'); } catch (e) {}
    el('admPanel').innerHTML = A.head('Notifications') +
      '<div class="ent-form"><h3>New Campaign</h3>' +
      '<input id="ncMsg" class="input-box" placeholder="Message">' +
      '<select id="ncAud" class="input-box"><option value="all">All active users</option><option value="active">Recently active</option><option value="selected">Selected user IDs</option></select>' +
      '<input id="ncIds" class="input-box" placeholder="User IDs (comma-sep, for selected)">' +
      '<select id="ncType" class="input-box"><option value="general">General</option><option value="order">Order</option><option value="update">Update</option><option value="support">Support</option></select>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="ADM.notifSend()">Send Campaign</button></div>' +
      A.table(['ID','Audience','Sent','Message','When'], (list || []).map(c =>
        '<tr><td>#' + c.id + '</td><td>' + esc(c.audience) + '</td><td>' + c.sent_count + '</td>' +
        '<td style="font-size:11px">' + esc((c.message || '').slice(0, 80)) + '</td>' +
        '<td>' + esc((c.created_at || '').slice(0, 16)) + '</td></tr>'));
  };
  A.notifSend = async function () {
    const message = el('ncMsg').value.trim(); const audience = el('ncAud').value; const type = el('ncType').value;
    if (message.length < 3) return toast('Message required', 'err');
    const user_ids = audience === 'selected' ? el('ncIds').value.split(',').map(s => Number(s.trim())).filter(Boolean) : undefined;
    try { const res = await window.apiFetch('/api/admin2/notifications/campaign', { method: 'POST', body: JSON.stringify({ message, audience, type, user_ids }) }); toast(res.message || 'Sent', 'ok'); A.renderers.notifications(); }
    catch (e) { toast(e.message, 'err'); }
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc, toast = A.toast;

  A.renderers['email-templates'] = async function () {
    let list = []; try { list = await window.apiFetch('/api/admin2/email-templates'); } catch (e) {}
    el('admPanel').innerHTML = A.head('Email Templates') +
      A.table(['Key','Subject','Body','Actions'], (list || []).map(t =>
        '<tr><td><b>' + esc(t.key) + '</b></td><td style="font-size:11px">' + esc(t.subject) + '</td>' +
        '<td style="max-width:220px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.body) + '</td>' +
        '<td><button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.emailEdit(\'' + esc(t.key) + '\')">Edit</button></td></tr>'));
  };
  A.emailEdit = async function (key) {
    const list = await window.apiFetch('/api/admin2/email-templates');
    const t = (list || []).find(x => x.key === key); if (!t) return;
    A.openEdit({ title: 'Edit ' + key, fields: [
      { name:'subject', label:'Subject', value:t.subject },
      { name:'body', label:'Body', type:'textarea', value:t.body }
    ], onSave: async function(d){ await window.apiFetch('/api/admin2/email-templates/' + key, { method: 'PUT', body: JSON.stringify(d) }); toast('Updated', 'ok'); A.renderers['email-templates'](); } });
  };

  A.renderers.security = async function () {
    let s; try { s = await window.apiFetch('/api/admin2/security'); } catch (e) { s = { summary:{}, failedByIp:[], recentAdminActions:[] }; }
    const sum = s.summary || {};
    el('admPanel').innerHTML = A.head('Security Center') +
      '<div class="ent-kpis">' +
        '<div class="ent-kpi"><div class="kpi-lbl">Active sessions</div><div class="kpi-val">' + (sum.activeSessions || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">Failed logins 7d</div><div class="kpi-val">' + (sum.failedLogins7d || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">Rate limit 24h</div><div class="kpi-val">' + (sum.rateLimited24h || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">DB status</div><div class="kpi-val">' + (sum.dbOk ? 'OK' : 'DOWN') + '</div></div>' +
      '</div>' +
      '<div class="ent-card"><div class="ent-card-title">Failed logins by IP</div>' +
      A.table(['IP','Attempts','Last'], (s.failedByIp || []).map(f =>
        '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(f.ip) + '</td><td>' + f.c + '</td>' +
        '<td style="font-size:11px">' + esc((f.last_at || '').slice(0, 16)) + '</td></tr>')) + '</div>';
  };

  A.renderers.logs = async function () {
    const list = await window.apiFetch('/api/admin/activity-logs?limit=200');
    el('admPanel').innerHTML = A.head('Activity Logs') +
      A.table(['When','User','Action','Target','IP'], (list || []).map(l =>
        '<tr><td style="font-size:10px">' + esc((l.created_at || '').slice(0, 16)) + '</td>' +
        '<td style="font-size:11px">' + esc(l.email || '') + '</td>' +
        '<td><b>' + esc(l.action || '') + '</b></td><td>' + esc(l.target || '—') + '</td>' +
        '<td style="font-size:10px">' + esc(l.ip || '—') + '</td></tr>'));
  };
})();
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.renderers.backups = async function () {
    const list = await window.apiFetch('/api/admin/backups');
    el('admPanel').innerHTML = A.head('Backups',
      '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.backupCreate()">+ Create Backup</button>') +
      A.table(['ID','Filename','Size','Created','Actions'], (list || []).map(b =>
        '<tr><td>#' + b.id + '</td><td style="font-family:var(--font-mono);font-size:11px">' + esc(b.filename) + '</td>' +
        '<td>' + ((b.size || 0) / 1024).toFixed(1) + ' KB</td>' +
        '<td style="font-size:11px">' + esc((b.created_at || '').slice(0, 16)) + '</td>' +
        '<td><button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.backupDel(' + b.id + ')">Del</button></td></tr>'));
  };
  A.backupCreate = async function () {
    try { const res = await window.apiFetch('/api/admin/backup/create', { method: 'POST' }); toast(res.message || 'Backup created', 'ok'); A.renderers.backups(); }
    catch (e) { toast(e.message, 'err'); }
  };
  A.backupDel = function (id) {
    A.askConfirm('Delete backup #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/backup/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.renderers.backups(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.renderers.reports = async function () {
    const types = [['revenue','Revenue'],['orders','Orders'],['payments','Payments'],['products','Products'],['games','Games'],['categories','Categories'],['customers','Customers'],['coupons','Coupons'],['inventory','Inventory']];
    el('admPanel').innerHTML = A.head('Reports') +
      '<div class="ent-card"><div class="ent-card-title">CSV Exports</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px">' +
      types.map(t => '<button class="ent-card" style="padding:14px;text-align:left;cursor:pointer" onclick="ADM.downloadReport(\'' + t[0] + '\')">' +
        '<b style="font-size:12px">' + t[1] + '</b><div style="font-size:10px;color:var(--text-dim)">Download CSV</div></button>').join('') +
      '</div></div>';
  };
  A.downloadReport = async function (type) {
    try {
      const token = window.ALIF.getToken();
      const res = await fetch('/api/admin2/reports/' + type + '.csv?range=30d', { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob(); const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'alif_' + type + '.csv';
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      toast('Downloaded', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  A.renderers.settings = async function () {
    const rows = await window.apiFetch('/api/admin/settings');
    const s = {}; (rows || []).forEach(r => s[r.key] = r.value);
    const f = (label, id, val) => '<div class="form-row"><label class="form-label">' + label + '</label><input id="' + id + '" class="input-box" value="' + esc(val || '') + '"></div>';
    el('admPanel').innerHTML = A.head('Settings') +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Branding</div>' +
      f('Logo URL', 'set_logo_url', s.logo_url) +
      f('Hero title', 'set_hero_title', s.hero_title) +
      f('Hero subtitle', 'set_hero_subtitle', s.hero_subtitle) +
      f('Hero image URL', 'set_hero_image', s.hero_image) +
      f('Telegram link', 'set_telegram_link', s.telegram_link) +
      f('Announcement', 'set_announcement', s.announcement) +
      '<div class="form-row"><label class="form-label">Maintenance mode</label><select id="set_maintenance" class="input-box"><option value="false"' + (s.maintenance !== 'true' ? ' selected' : '') + '>Off</option><option value="true"' + (s.maintenance === 'true' ? ' selected' : '') + '>On</option></select></div>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.settingsSave()">Save All Settings</button></div>';
  };
  A.settingsSave = async function () {
    const keys = ['logo_url','hero_title','hero_subtitle','hero_image','telegram_link','announcement','maintenance'];
    const body = {}; keys.forEach(k => { const i = el('set_' + k); if (i) body[k] = i.value; });
    try { await window.apiFetch('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) }); toast('Settings saved', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };

  // init
  document.addEventListener('DOMContentLoaded', async function () {
    if (!window.ALIF || !window.ALIF.isLoggedIn()) { location.href = '/login.html?next=/admin.html'; return; }
    let me = null;
    try { me = await window.apiFetch('/api/me'); } catch (e) {}
    if (!me || (me.role !== 'admin' && me.role !== 'staff')) { location.href = '/index.html'; return; }
    document.querySelectorAll('.ent-item,.adm-item').forEach(n => {
      n.onclick = function () { A.showSection(n.getAttribute('data-sec')); if (window.innerWidth <= 900) A.toggleSide(); };
    });
    A.showSection('dashboard');
  });
})();
window.el = function (id) { return document.getElementById(id); };
'use strict';
// Part 13: payments + reconciliation renderers
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.payments = async function () {
    let list = [];
    try { list = await window.apiFetch('/api/admin2/payment-events?limit=200'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Payments') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Payment events API load nahi hua: ' + esc(e.message) + '</p></div>';
      return;
    }
    el('admPanel').innerHTML = A.head('Payments') +
      A.table(['ID','Provider','Event','Reference','Sig','Processed','When'], (list || []).map(e =>
        '<tr><td>#' + e.id + '</td><td>' + esc(e.provider || '') + '</td>' +
        '<td><b>' + esc(e.event_type || '') + '</b></td>' +
        '<td style="font-family:var(--font-mono);font-size:10px">' + esc((e.reference || '').slice(0, 32)) + '</td>' +
        '<td>' + (e.signature_valid ? '✓' : '—') + '</td>' +
        '<td>' + (e.processed ? '✓' : '—') + '</td>' +
        '<td style="font-size:11px">' + esc((e.created_at || '').slice(0, 16)) + '</td></tr>'));
  };

  A.renderers.reconciliation = async function () {
    let r;
    try { r = await window.apiFetch('/api/admin2/reconciliation'); }
    catch (e) {
      el('admPanel').innerHTML = A.head('Reconciliation') +
        '<div class="ent-card"><p style="font-size:12px;color:#fca5a5">Reconciliation API load nahi hua: ' + esc(e.message) + '</p></div>';
      return;
    }
    const t = r.totals || {};
    const kpi = (l, v) => '<div class="ent-kpi"><div class="kpi-lbl">' + l + '</div><div class="kpi-val">' + v + '</div></div>';
    el('admPanel').innerHTML = A.head('Reconciliation') +
      '<div class="ent-kpis">' +
        kpi('Paid Orders', money(t.paidOrdersTotal)) +
        kpi('Wallet Credits', money(t.walletCredits)) +
        kpi('Wallet Debits', money(t.walletDebits)) +
        kpi('Net Wallet', money(t.netWallet)) +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Stale Pending Orders (30+ min)</div>' +
      A.table(['ID','User','Amount','Method','TXID'], (r.staleOrders || []).map(o =>
        '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td>' +
        '<td>' + esc(o.payment_method || '') + '</td><td style="font-family:var(--font-mono);font-size:10px">' + esc((o.txid || '').slice(0, 20)) + '</td></tr>')) +
      '</div>' +
      '<div class="ent-card"><div class="ent-card-title">Duplicate TXIDs</div>' +
      A.table(['TXID','Count','Orders'], (r.duplicateTxids || []).map(x =>
        '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(x.txid) + '</td><td>' + x.c + '</td><td>' + esc(x.order_ids) + '</td></tr>')) +
      '</div>';
  };
})();
