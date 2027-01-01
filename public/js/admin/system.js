'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.renderers.security = async function () {
    let s = { summary: {}, failedByIp: [] };
    try { s = await window.apiFetch('/api/admin2/security'); } catch (e) {}
    const sum = s.summary || {};
    el('admPanel').innerHTML = A.head('Security Center') +
      '<div class="ent-kpis">' +
        '<div class="ent-kpi"><div class="kpi-lbl">Active sessions</div><div class="kpi-val">' + (sum.activeSessions || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">Failed logins 7d</div><div class="kpi-val">' + (sum.failedLogins7d || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">Rate limit 24h</div><div class="kpi-val">' + (sum.rateLimited24h || 0) + '</div></div>' +
        '<div class="ent-kpi"><div class="kpi-lbl">DB status</div><div class="kpi-val">' + (sum.dbOk ? 'OK' : 'DOWN') + '</div></div>' +
      '</div>' +
      '<div class="ent-card"><div class="ent-card-title">Failed logins by IP</div>' +
      A.table(['IP', 'Attempts', 'Last'], (s.failedByIp || []).map(function (f) {
        return '<tr><td style="font-family:var(--font-mono);font-size:11px">' + esc(f.ip) + '</td><td>' + f.c + '</td>' +
          '<td style="font-size:11px">' + esc((f.last_at || '').slice(0, 16)) + '</td></tr>';
      })) + '</div>';
  };

  A.renderers.logs = async function () {
    const list = await window.apiFetch('/api/admin/activity-logs?limit=200');
    el('admPanel').innerHTML = A.head('Activity Logs') +
      A.table(['When', 'User', 'Action', 'Target', 'IP'], (list || []).map(function (l) {
        return '<tr><td style="font-size:10px">' + esc((l.created_at || '').slice(0, 16)) + '</td>' +
          '<td style="font-size:11px">' + esc(l.email || '') + '</td>' +
          '<td><b>' + esc(l.action || '') + '</b></td><td>' + esc(l.target || '—') + '</td>' +
          '<td style="font-size:10px">' + esc(l.ip || '—') + '</td></tr>';
      }));
  };

  A.renderers.backups = async function () {
    const list = await window.apiFetch('/api/admin/backups');
    el('admPanel').innerHTML = A.head('Backups',
      '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="ADM.backupCreate()">+ Create Backup</button>') +
      A.table(['ID', 'Filename', 'Size', 'Created', 'Actions'], (list || []).map(function (b) {
        return '<tr><td>#' + b.id + '</td><td style="font-family:var(--font-mono);font-size:11px">' + esc(b.filename) + '</td>' +
          '<td>' + ((b.size || 0) / 1024).toFixed(1) + ' KB</td>' +
          '<td style="font-size:11px">' + esc((b.created_at || '').slice(0, 16)) + '</td>' +
          '<td><button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.backupDel(' + b.id + ')">Del</button></td></tr>';
      }));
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
    const types = [['revenue', 'Revenue'], ['orders', 'Orders'], ['payments', 'Payments'], ['products', 'Products'], ['games', 'Games'], ['categories', 'Categories'], ['customers', 'Customers'], ['coupons', 'Coupons'], ['inventory', 'Inventory']];
    el('admPanel').innerHTML = A.head('Reports') +
      '<div class="ent-card"><div class="ent-card-title">CSV Exports</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px">' +
      types.map(function (t) {
        return '<button class="ent-card" style="padding:14px;text-align:left;cursor:pointer" onclick="ADM.downloadReport(\'' + t[0] + '\')">' +
          '<b style="font-size:12px">' + t[1] + '</b><div style="font-size:10px;color:var(--text-dim)">Download CSV</div></button>';
      }).join('') + '</div></div>';
  };
  A.downloadReport = async function (type) {
    try {
      const token = window.ALIF.getToken();
      const res = await fetch('/api/admin2/reports/' + type + '.csv?range=30d', { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob(), url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'alif_' + type + '.csv';
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      toast('Downloaded', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  A.renderers.settings = async function () {
    const rows = await window.apiFetch('/api/admin/settings');
    const s = {}; (rows || []).forEach(function (r) { s[r.key] = r.value; });
    const f = function (label, id, val) {
      return '<div class="form-row"><label class="form-label">' + label + '</label><input id="' + id + '" class="input-box" value="' + esc(val || '') + '"></div>';
    };
    el('admPanel').innerHTML = A.head('Settings') +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Branding</div>' +
        '<div class="form-row"><label class="form-label">Logo</label>' +
          '<img id="logoPreview" src="' + esc(s.logo_url || '') + '" style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:#0a1c34;border:1px solid rgba(96,165,250,.3);' + (s.logo_url ? '' : 'display:none;') + 'margin-bottom:8px">' +
          '<input id="set_logo_url" class="input-box" value="' + esc(s.logo_url || '') + '" placeholder="Upload or paste URL">' +
          '<input type="file" id="setLogoFile" accept="image/*" style="display:none">' +
          '<button type="button" class="btn-ghost" style="width:100%;padding:8px;font-size:11px" onclick="ADM.pickFile(\'setLogoFile\',\'set_logo_url\',\'logoPreview\')"><i class="fa-solid fa-upload"></i> Choose image</button>' +
        '</div>' +
        f('Hero title', 'set_hero_title', s.hero_title) +
        f('Hero subtitle', 'set_hero_subtitle', s.hero_subtitle) +
        f('Hero image URL', 'set_hero_image', s.hero_image) +
        f('Telegram link', 'set_telegram_link', s.telegram_link) +
        f('Announcement', 'set_announcement', s.announcement) +
        '<div class="form-row"><label class="form-label">Maintenance mode</label><select id="set_maintenance" class="input-box">' +
        '<option value="false"' + (s.maintenance !== 'true' ? ' selected' : '') + '>Off</option>' +
        '<option value="true"' + (s.maintenance === 'true' ? ' selected' : '') + '>On</option></select></div>' +
        '<div class="form-row"><label class="form-label">USD → INR rate (₹ per $1)</label><input id="set_usd_to_inr" class="input-box" type="number" step="0.01" value="' + esc(s.usd_to_inr || '84') + '"></div>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.settingsSave()">Save All Settings</button>' +
      '</div>' +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Admin Login</div>' +
        '<p style="font-size:11px;color:#94a3b8;margin-bottom:10px">Change admin email / password (takes effect next login)</p>' +
        '<div class="form-row"><label class="form-label">Current password *</label><input id="admCurPass" type="password" class="input-box"></div>' +
        '<div class="form-row"><label class="form-label">New email (leave empty to keep)</label><input id="admNewEmail" class="input-box" placeholder="new-admin@email.com"></div>' +
        '<div class="form-row"><label class="form-label">New password (leave empty to keep)</label><input id="admNewPass" type="password" class="input-box" placeholder="min 6 chars"></div>' +
        '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.saveAdminLogin()">Update Admin Login</button>' +
      '</div>' +
      '<div class="ent-card"><div class="ent-card-title">Google Login</div>' +
        '<p style="font-size:11px;color:#94a3b8">Google sign-in is controlled by the <b>GOOGLE_CLIENT_ID</b> environment variable on Render — set it there to enable the Google button on the login page.</p>' +
      '</div>';
  };

  A.settingsSave = async function () {
    const keys = ['logo_url', 'hero_title', 'hero_subtitle', 'hero_image', 'telegram_link', 'announcement', 'maintenance', 'usd_to_inr'];
    const body = {};
    keys.forEach(function (k) { const i = el('set_' + k); if (i) body[k] = i.value; });
    try { await window.apiFetch('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) }); toast('Settings saved', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.saveAdminLogin = async function () {
    const cur = el('admCurPass').value;
    const newEmail = el('admNewEmail').value.trim();
    const newPass = el('admNewPass').value;
    if (!cur) return toast('Current password required', 'err');
    try {
      const res = await window.apiFetch('/api/admin/change-login', { method: 'POST', body: JSON.stringify({ currentPassword: cur, newEmail: newEmail || undefined, newPassword: newPass || undefined }) });
      toast(res.message || 'Admin login updated', 'ok');
      setTimeout(function () { if (window.ALIF) window.ALIF.logout(); location.href = '/login.html'; }, 1200);
    } catch (e) { toast(e.message, 'err'); }
  };
})();
