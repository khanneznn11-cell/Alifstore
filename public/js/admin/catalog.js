'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  // ---- Games ----
  A.regCrud('games', { title: 'Games', columns: [
    { key: 'id', label: 'ID' },
    { key: 'icon', label: 'Icon', render: function (g) { return g.icon ? '<img src="' + esc(g.icon) + '" style="width:32px;height:32px;border-radius:6px;object-fit:cover">' : '—'; } },
    { key: 'name', label: 'Name' }, { key: 'cheat_count', label: 'Products' }
  ], fields: [
    { name: 'name', label: 'Game name' },
    { name: 'icon', label: 'Icon (choose image)', type: 'image' },
    { name: 'cover', label: 'Cover (choose image)', type: 'image' },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
    { name: 'featured', label: 'Featured', type: 'checkbox' }
  ]});

  // ---- Brands ----
  A.regCrud('brands', { title: 'Brands', columns: [
    { key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'logo', label: 'Logo' }, { key: 'featured', label: 'Featured' }
  ], fields: [
    { name: 'name', label: 'Name' }, { name: 'logo', label: 'Logo (choose image)', type: 'image' },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'featured', label: 'Featured', type: 'checkbox' }
  ]});

  // ---- Videos ----
  A.regCrud('videos', { title: 'Videos', endpoint: '/api/admin/videos', columns: [
    { key: 'id', label: 'ID' }, { key: 'title', label: 'Title' }, { key: 'game_name', label: 'Game' }, { key: 'video_url', label: 'URL' }
  ], fields: [
    { name: 'game_id', label: 'Game ID', type: 'number' }, { name: 'product_id', label: 'Product ID (optional)', type: 'number' },
    { name: 'title', label: 'Title' }, { name: 'subtitle', label: 'Subtitle' },
    { name: 'video_url', label: 'Video (choose video)', type: 'video' }, { name: 'sort_order', label: 'Sort', type: 'number' }
  ]});

  // ---- Products ----
  A.renderers.products = async function () {
    const list = await window.apiFetch('/api/admin/products');
    A.cache.products = list || [];el('admPanel').innerHTML = A.head('Products',
  '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.productNew()">+ Add Product</button>' +
  '<button class="ent-pill" style="padding:8px 12px;font-size:11px;margin-left:8px" onclick="ADM.seedCatalog()"><i class="fa-solid fa-seedling"></i> Seed Catalog</button>') +
      A.table(['Img', 'Name', 'Game', 'Plans', 'Stock', 'Telegram', 'Status', 'Actions'], (list || []).map(function (p) {
        const stock = (p.plans || []).reduce(function (s, pl) { return s + Number(pl.stock || 0); }, 0);
        return '<tr><td>' + (p.img ? '<img src="' + esc(p.img) + '" style="width:40px;height:40px;border-radius:6px;object-fit:cover">' : '—') + '</td>' +
          '<td><b>' + esc(p.name) + '</b></td><td>' + esc(p.category || '') + '</td>' +
          '<td>' + (p.plans || []).length + '</td><td>' + stock + '</td>' +
          '<td>' + (p.telegram_link ? '✓' : '—') + '</td>' +
          '<td>' + A.badge(p.status || 'active') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.productEdit(' + p.id + ')">Edit</button> ' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.plansOpen(' + p.id + ')">Plans</button> ' +
            '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.productDel(' + p.id + ')">Del</button>' +
          '</td></tr>';
      }));
  };

  A.productNew = async function () {
    let games = [];
    try { const g = await fetch('/api/games').then(r => r.json()); games = Array.isArray(g) ? g : []; } catch (e) {}
    const opts = [{ value: '', label: '— select game —' }]
      .concat(games.map(function (g) { return { value: g.name, label: g.name + ' (' + (g.cheat_count || 0) + ' products)' }; }));
    A.openEdit({ title: 'Add Product', fields: [
      { name: 'category', label: 'Game (from Games tab)', type: 'select', options: opts },
      { name: 'category_new', label: 'OR type new game name (optional)', type: 'text', placeholder: 'e.g. BGMI' },
      { name: 'name', label: 'Product / Cheat name' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'img', label: 'Product image', type: 'image' },
      { name: 'video', label: 'Product video', type: 'video' },
      { name: 'telegram_link', label: 'Telegram Download Link (shown after key)', placeholder: 'https://t.me/+...' },
      { name: 'version', label: 'Version', value: '1.0' },
      { name: 'featured', label: 'Featured', type: 'checkbox' },
      { name: 'trending', label: 'Trending', type: 'checkbox' }
    ], onSave: async function (d) {
      const cat = (d.category_new && d.category_new.trim()) || (d.category && d.category.trim());
      if (!cat) throw new Error('Select a game or type a new name');
      if (!d.name || !d.name.trim()) throw new Error('Product / Cheat name required');
      await window.apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          category: cat, name: d.name.trim(), description: d.description || '',
          img: d.img || '', video: d.video || '', telegram_link: d.telegram_link || '',
          version: d.version || '1.0',
          featured: d.featured ? 1 : 0, trending: d.trending ? 1 : 0,
          platforms: ['pc'], tags: []
        })
      });
      toast('Product created', 'ok'); A.renderers.products();
    }});
  };

  A.productEdit = function (id) {
    const p = (A.cache.products || []).find(function (x) { return x.id === id; });
    if (!p) return;
    A.openEdit({ title: 'Edit Product #' + id, fields: [
      { name: 'category', label: 'Game name (linked game)', value: p.category || '' },
      { name: 'name', label: 'Product / Cheat name', value: p.name },
      { name: 'description', label: 'Description', type: 'textarea', value: p.description || '' },
      { name: 'img', label: 'Product image', value: p.img || '' },
      { name: 'video', label: 'Product video', value: p.video || '' },
      { name: 'telegram_link', label: 'Telegram Download Link', value: p.telegram_link || '' },
      { name: 'version', label: 'Version', value: p.version || '' },
      { name: 'status', label: 'Status', type: 'select', value: p.status || 'active', options: [{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }] },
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
    const p = (products || []).find(function (x) { return x.id === productId; });
    if (!p) return;
    A.cache.planProduct = productId;
    const rows = (p.plans || []).map(function (pl) {
      return '<div class="ent-row"><div class="ent-row-main"><div class="ent-row-title">' + esc(pl.name) + ' — ' + money(pl.price) + '</div>' +
        '<div class="ent-row-sub">Stock: ' + (pl.stock || 0) + '</div></div>' +
        '<div class="ent-row-right"><button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.planDel(' + pl.id + ')">Del</button></div></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans yet</p>';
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
    try {
      await window.apiFetch('/api/admin/plans', { method: 'POST', body: JSON.stringify({ product_id: A.cache.planProduct, name: name, price: price }) });
      toast('Plan added', 'ok'); A.plansOpen(A.cache.planProduct);
    } catch (e) { toast(e.message, 'err'); }
  };

  A.planDel = function (id) {
    A.askConfirm('Delete plan #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/plans/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.plansOpen(A.cache.planProduct); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
  A.seedCatalog = function () {
  A.askConfirm('Seed all games + products + plans (skips existing)?', async function () {
    try {
      const res = await window.apiFetch('/api/admin/seed-catalog', { method: 'POST' });
      A.toast('Seeded: ' + res.added.games + ' games, ' + res.added.products + ' products, ' + res.added.plans + ' plans', 'ok');
      A.renderers.products();
    } catch (e) { A.toast(e.message, 'err'); }
  });
};
  // ---- Inventory ----
  A.renderers.inventory = async function () {
    const products = await window.apiFetch('/api/admin/products');
    const plans = [];
    (products || []).forEach(function (p) { (p.plans || []).forEach(function (pl) { plans.push(Object.assign({ product_name: p.name }, pl)); }); });
    el('admPanel').innerHTML = A.head('Inventory') +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Select plan</div>' +
      '<select id="invPlanSel" class="input-box" style="margin-bottom:0" onchange="ADM.invLoad()"><option value="">— choose plan —</option>' +
      plans.map(function (pl) {
        return '<option value="' + pl.id + '">' + esc(pl.product_name) + ' · ' + esc(pl.name) + ' · ' + money(pl.price) + ' (' + (pl.stock || 0) + ' keys)</option>';
      }).join('') + '</select></div><div id="invArea"></div>';
  };

  A.invLoad = async function () {
    const planId = el('invPlanSel').value, area = el('invArea');
    if (!planId) { area.innerHTML = ''; return; }
    area.innerHTML = '<div class="ent-card"><p style="font-size:12px;color:var(--text-dim)">Loading keys...</p></div>';
    try {
      const keys = await window.apiFetch('/api/admin/keys/' + planId);
      area.innerHTML = '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Add keys (one per line)</div>' +
        '<textarea id="invBulkKeys" class="input-box" style="min-height:80px;font-family:var(--font-mono);font-size:11px" placeholder="ALIF-KEY-0001&#10;ALIF-KEY-0002"></textarea>' +
        '<button class="btn-primary btn-shine" style="padding:10px 14px" onclick="ADM.invAdd(' + planId + ')">+ Add Keys</button></div>' +
        A.table(['ID', 'Key', 'Status', 'Order', 'Actions'], (keys || []).map(function (k) {
          return '<tr><td>#' + k.id + '</td><td style="font-family:var(--font-mono);font-size:11px">' + esc(k.key_string) + '</td>' +
            '<td>' + A.badge(k.status) + '</td><td>' + (k.order_id ? '#' + k.order_id : '—') + '</td>' +
            '<td>' + (k.status !== 'sold' ? '<button class="btn-danger" style="padding:3px 7px;font-size:10px" onclick="ADM.invDel(' + k.id + ')">Del</button>' : '—') + '</td></tr>';
        }));
    } catch (e) { area.innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">' + esc(e.message) + '</p></div>'; }
  };

  A.invAdd = async function (planId) {
    const text = el('invBulkKeys').value.trim();
    if (!text) return toast('Enter keys', 'err');
    try {
      const res = await window.apiFetch('/api/admin/keys', { method: 'POST', body: JSON.stringify({ plan_id: planId, keys: text }) });
      toast(res.message || 'Keys added', 'ok'); A.invLoad();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.invDel = function (id) {
    A.askConfirm('Delete key #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/keys/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.invLoad(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };
})();
