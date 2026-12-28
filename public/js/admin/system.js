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
    const s = {};
    (rows || []).forEach(function (r) { s[r.key] = r.value; });
    const f = function (label, id, val) {
      return '<div class="form-row"><label class="form-label">' + label + '</label><input id="' + id + '" class="input-box" value="' + esc(val || '') + '"></div>';
    };
    el('admPanel').innerHTML = A.head('Settings') +
      '<div class="ent-card" style="margin-bottom:14px"><div class="ent-card-title">Branding</div>' +
      f('Logo URL', 'set_logo_url', s.logo_url) +
      f('Hero title', 'set_hero_title', s.hero_title) +
      f('Hero subtitle', 'set_hero_subtitle', s.hero_subtitle) +
      f('Hero image URL', 'set_hero_image', s.hero_image) +
      f('Telegram link', 'set_telegram_link', s.telegram_link) +
      f('Announcement', 'set_announcement', s.announcement) +
      '<div class="form-row"><label class="form-label">Maintenance mode</label><select id="set_maintenance" class="input-box">' +
      '<option value="false"' + (s.maintenance !== 'true' ? ' selected' : '') + '>Off</option>' +
      '<option value="true"' + (s.maintenance === 'true' ? ' selected' : '') + '>On</option></select></div>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:11px" onclick="ADM.settingsSave()">Save All Settings</button></div>';
  };
  A.settingsSave = async function () {
    const keys = ['logo_url', 'hero_title', 'hero_subtitle', 'hero_image', 'telegram_link', 'announcement', 'maintenance'];
    const body = {};
    keys.forEach(function (k) { const i = el('set_' + k); if (i) body[k] = i.value; });
    try { await window.apiFetch('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) }); toast('Settings saved', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };
})();
