'use strict';
(function () {
  const A = window.ADM = window.ADM || {};
  A.state = A.state || { section: 'dashboard', form: null, confirmCb: null };
  A.renderers = A.renderers || {};
  A.cruds = A.cruds || {};
  A.cache = A.cache || {};

  window.el = function (id) { return document.getElementById(id); };
  const el = window.el; A.el = el;

  A.esc = function (s) {
    if (window.esc) return window.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  A.money = function (v) { return window.money ? window.money(v) : '$' + Number(v || 0); };
  A.toast = function (m, t) { if (window.toast) window.toast(m, t); else console.log(m); };
  const esc = A.esc, toast = A.toast;

  A.openM = function (id) { const m = el(id); if (m) m.classList.add('active'); };
  A.closeM = function (id) { const m = el(id); if (m) m.classList.remove('active'); };
  A.toggleSide = function () {
    const s = el('entSide'), b = el('entBackdrop');
    if (s) s.classList.toggle('open'); if (b) b.classList.toggle('open');
  };

  A.head = function (title, extra) {
    return '<div class="ent-head"><div><div class="ent-crumb">Pages / ' + esc(A.state.section) + '</div>' +
      '<div class="ent-h1">' + title + '</div></div><div class="ent-filters">' + (extra || '') + '</div></div>';
  };

  A.table = function (headers, rows) {
    if (!rows || !rows.length) return '<div class="ent-empty"><i class="fa-solid fa-inbox"></i><br>No records</div>';
    return '<div class="ent-tbl-wrap"><table class="ent-tbl"><thead><tr>' +
      headers.map(h => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  };

  A.badge = function (st) {
    const m = { Paid:'green', Pending:'yellow', Cancelled:'red', Completed:'green', Rejected:'red',
      active:'green', blocked:'red', Open:'blue', Closed:'green', approved:'green', pending:'yellow',
      rejected:'red', available:'green', sold:'blue', disabled:'gray',
      admin:'red', staff:'blue', user:'gray', high:'red', urgent:'red', normal:'gray', low:'gray',
      update:'blue', new_product:'green', promo:'yellow' };
    return '<span class="ent-b ' + (m[st] || 'gray') + '">' + esc(st || '—') + '</span>';
  };

  A.openEdit = function (opts) {
    A.state.form = opts;
    if (el('editTitle')) el('editTitle').textContent = opts.title || 'Edit';
    if (el('editActions')) el('editActions').style.display = 'flex';
    el('editForm').innerHTML = (opts.fields || []).map(function (f) {
      const val = f.value == null ? '' : f.value;
      const name = f.name || '';
      if (f.type === 'checkbox') {
        return '<div class="form-row"><label class="ent-check"><input type="checkbox" name="' + name + '" ' + (val ? 'checked' : '') + '> ' + esc(f.label) + '</label></div>';
      }
      const isImage = f.type === 'image' || /(img|image|cover|logo|thumb|banner|avatar|photo)/i.test(name);
      const isVideo = f.type === 'video' || /video/i.test(name);
      if (isImage || isVideo) {
        return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' +
          '<input name="' + name + '" id="f_' + name + '" class="input-box" value="' + esc(val) + '" placeholder="Upload or paste URL">' +
          '<input type="file" id="ff_' + name + '" accept="' + (isVideo ? 'video/*' : 'image/*') + '" style="display:none">' +
          '<button type="button" class="btn-ghost" style="width:100%;padding:8px;font-size:11px" onclick="ADM.pickFile(\'ff_' + name + '\',\'f_' + name + '\')"><i class="fa-solid fa-upload"></i> ' + (isVideo ? 'Choose video' : 'Choose image') + '</button></div>';
      }
      let inner;
      if (f.type === 'textarea') inner = '<textarea name="' + name + '" class="input-box" style="min-height:60px">' + esc(val) + '</textarea>';
      else if (f.type === 'select') inner = '<select name="' + name + '" class="input-box">' + (f.options || []).map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select>';
      else inner = '<input type="' + (f.type || 'text') + '" name="' + name + '" class="input-box" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '">';
      return '<div class="form-row"><label class="form-label">' + esc(f.label) + '</label>' + inner + '</div>';
    }).join('');
    A.openM('editModal');
  };

  A.uploadFile = async function (file, targetId, previewId) {
    if (!file) return;
    const target = el(targetId); if (!target) return;
    const old = target.value; target.value = 'Uploading...';
    try {
      const data = await new Promise(function (ok, no) {
        const r = new FileReader();
        r.onload = function () { ok(r.result); };
        r.onerror = function () { no(new Error('Read failed')); };
        r.readAsDataURL(file);
      });
      const res = await window.apiFetch('/api/upload', { method: 'POST', body: JSON.stringify({ filename: file.name, type: file.type, data: data }) });
      target.value = res.url;
      if (previewId) {
        const p = el(previewId);
        if (p) { p.src = res.url; p.style.display = 'block'; }
      }
      A.toast('Uploaded', 'ok');
    } catch (e) { target.value = old; A.toast(e.message || 'Upload failed', 'err'); }
  };

  A.pickFile = function (inputId, targetId, previewId) {
    const inp = el(inputId); if (!inp) return;
    inp.onchange = function () { A.uploadFile(inp.files[0], targetId, previewId); inp.value = ''; };
    inp.click();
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
    A.state.confirmCb = cb; A.openM('confirmModal');
  };
  A.confirmYes = function () {
    const cb = A.state.confirmCb; A.state.confirmCb = null;
    A.closeM('confirmModal'); if (cb) cb();
  };

  A.showSection = async function (name) {
    A.state.section = name;
    document.querySelectorAll('.ent-item').forEach(n => n.classList.toggle('active', n.getAttribute('data-sec') === name));
    const fn = A.renderers[name];
    if (!fn) { el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Module "' + esc(name) + '" missing</p></div>'; return; }
    el('admPanel').innerHTML = '<div class="ent-card"><div class="ent-skel" style="height:90px"></div></div>';
    try { await fn(); }
    catch (e) { el('admPanel').innerHTML = '<div class="ent-card"><p style="color:#fca5a5;font-size:12px">Error: ' + esc(e.message) + '</p></div>'; }
  };

  A.regCrud = function (resource, cfg) {
    A.cruds[resource] = cfg;
    A.renderers[resource] = function () { return A.loadCrud(resource); };
  };

  A.loadCrud = async function (resource) {
    const cfg = A.cruds[resource];
    const base = cfg.endpoint || ('/api/admin/' + resource);
    const list = await window.apiFetch(base);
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
    const base = cfg.endpoint || ('/api/admin/' + resource);
    A.openEdit({ title: 'Add ' + cfg.title, fields: cfg.fields,
      onSave: async function (d) { await window.apiFetch(base, { method: 'POST', body: JSON.stringify(d) }); toast('Added', 'ok'); A.loadCrud(resource); }
    });
  };

  A.crudEdit = function (resource, id) {
    const cfg = A.cruds[resource];
    const item = (A.cache[resource] || []).find(x => x.id === id);
    if (!item) return;
    const base = cfg.endpoint || ('/api/admin/' + resource);
    const fields = cfg.fields.map(f => Object.assign({}, f, { value: item[f.name] }));
    A.openEdit({ title: 'Edit ' + cfg.title + ' #' + id, fields,
      onSave: async function (d) { await window.apiFetch(base + '/' + id, { method: 'PATCH', body: JSON.stringify(d) }); toast('Updated', 'ok'); A.loadCrud(resource); }
    });
  };

  A.crudDel = function (resource, id) {
    const cfg = A.cruds[resource];
    const base = cfg.endpoint || ('/api/admin/' + resource);
    A.askConfirm('Delete #' + id + '?', async function () {
      try { await window.apiFetch(base + '/' + id, { method: 'DELETE' }); toast('Deleted', 'ok'); A.loadCrud(resource); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.logout = async function () {
    try { await window.apiFetch('/api/logout', { method: 'POST' }); } catch (e) {}
    if (window.ALIF) window.ALIF.logout();
    location.href = '/login.html';
  };

  document.addEventListener('DOMContentLoaded', async function () {
    fetch('/api/migrate/games-status').catch(function () {});
    if (!window.ALIF || !window.ALIF.isLoggedIn()) { location.href = '/login.html?next=/admin.html'; return; }
    let me = null;
    try { me = await window.apiFetch('/api/me'); } catch (e) {}
    if (!me) { window.ALIF.logout(); location.href = '/login.html?next=/admin.html'; return; }
    window.ALIF.setUser(Object.assign({}, window.ALIF.getUser() || {}, me));
    if (me.role !== 'admin' && me.role !== 'staff') {
      el('admPanel').innerHTML = '<div class="ent-card" style="text-align:center;padding:26px"><p style="font-size:15px;font-weight:900;margin-bottom:6px">Admin access required</p><p style="font-size:12px;color:#94a3b8;margin-bottom:14px">Logged in as ' + esc(me.email) + ' (' + esc(me.role) + ')</p><a href="/login.html?next=/admin.html" class="btn-primary" style="padding:10px 16px">Login as admin</a></div>';
      return;
    }
    document.querySelectorAll('.ent-item').forEach(function (n) {
      n.onclick = function () { A.showSection(n.getAttribute('data-sec')); if (window.innerWidth <= 900) A.toggleSide(); };
    });
    A.showSection('dashboard');
  });
})();
