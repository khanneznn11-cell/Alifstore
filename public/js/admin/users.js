
'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, money = A.money, toast = A.toast;

  A.renderers.users = async function () {
    const list = await window.apiFetch('/api/admin/users-full');
    A.cache.users = list || [];
    el('admPanel').innerHTML = A.head('Users') +
      A.table(['ID', 'Email', 'Username', 'Balance', 'Orders', 'Role', 'Status', 'Actions'], (list || []).map(function (u) {
        return '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.username || '') + '</td>' +
          '<td>' + money(u.balance || 0) + '</td><td>' + (u.orders_count || 0) + '</td>' +
          '<td>' + A.badge(u.role) + '</td><td>' + A.badge(u.status) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userBal(' + u.id + ')">$</button> ' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userStatus(' + u.id + ',\'' + (u.status === 'active' ? 'blocked' : 'active') + '\')">' + (u.status === 'active' ? 'Block' : 'Unblock') + '</button> ' +
            '<button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.userPass(' + u.id + ')">Reset PW</button>' +
          '</td></tr>';
      }));
  };

  A.userBal = function (id) {
    const u = (A.cache.users || []).find(function (x) { return x.id === id; });
    if (!u) return;
    A.openEdit({ title: 'Balance — ' + u.email, fields: [
      { name: 'amount', label: 'Amount (negative to subtract)', type: 'number', step: '0.01' },
      { name: 'mode', label: 'Mode', type: 'select', options: [{ value: 'add', label: 'Add' }, { value: 'set', label: 'Set' }] }
    ], onSave: async function (d) {
      await window.apiFetch('/api/admin/user-balance', { method: 'POST', body: JSON.stringify({ userId: id, amount: Number(d.amount), mode: d.mode }) });
      toast('Balance updated', 'ok'); A.renderers.users();
    }});
  };

  A.userStatus = function (id, status) {
    A.askConfirm((status === 'blocked' ? 'Block' : 'Unblock') + ' user #' + id + '?', async function () {
      try { await window.apiFetch('/api/admin/user-status', { method: 'POST', body: JSON.stringify({ userId: id, status: status }) }); toast('Updated', 'ok'); A.renderers.users(); }
      catch (e) { toast(e.message, 'err'); }
    });
  };

  A.userPass = function (id) {
    A.openEdit({ title: 'Reset password #' + id, fields: [{ name: 'newPass', label: 'New password (min 6)' }],
      onSave: async function (d) {
        if (!d.newPass || d.newPass.length < 6) throw new Error('Min 6');
        await window.apiFetch('/api/admin/reset-password', { method: 'POST', body: JSON.stringify({ userId: id, newPass: d.newPass }) });
        toast('Password reset', 'ok');
      }});
  };

  A.renderers.reviews = async function () {
    const list = await window.apiFetch('/api/admin/reviews');
    el('admPanel').innerHTML = A.head('Reviews') +
      A.table(['ID', 'User', 'Product', 'Rating', 'Comment', 'Status', 'Actions'], (list || []).map(function (r) {
        return '<tr><td>#' + r.id + '</td><td>' + esc(r.email || '') + '</td><td>' + esc(r.product_name || '') + '</td>' +
          '<td style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</td>' +
          '<td style="max-width:220px;font-size:11px">' + esc((r.comment || '').slice(0, 80)) + '</td>' +
          '<td>' + A.badge(r.status) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn-ok" style="padding:4px 7px;font-size:9px" onclick="ADM.revMod(' + r.id + ',\'approved\')">✓</button> ' +
            '<button class="btn-danger" style="padding:4px 7px;font-size:9px" onclick="ADM.revMod(' + r.id + ',\'rejected\')">✕</button> ' +
            '<button class="ent-pill" style="padding:4px 7px;font-size:9px" onclick="ADM.revDel(' + r.id + ')">Del</button>' +
          '</td></tr>';
      }));
  };
  A.revMod = async function (id, status) {
    try { await window.apiFetch('/api/admin/reviews/' + id, { method: 'PATCH', body: JSON.stringify({ status: status }) }); toast('Review ' + status, 'ok'); A.renderers.reviews(); }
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
      A.table(['ID', 'User', 'Subject', 'Category', 'Status', 'Actions'], (list || []).map(function (t) {
        return '<tr><td>#' + t.id + '</td><td>' + esc(t.email || '') + '</td><td>' + esc(t.subject || '') + '</td>' +
          '<td>' + esc(t.category || '') + '</td><td>' + A.badge(t.status) + '</td>' +
          '<td><button class="btn-primary btn-shine" style="padding:5px 10px;font-size:10px" onclick="ADM.ticketOpen(' + t.id + ')">Open</button></td></tr>';
      }));
  };
  A.ticketOpen = function (id) {
    const t = (A.cache.tickets || []).find(function (x) { return x.id === id; });
    if (!t) return;
    const msgs = (t.messages || []).map(function (m) {
      return '<div style="padding:8px 10px;border-radius:10px;margin-bottom:6px;background:' + (m.is_admin ? 'rgba(56,189,248,.10)' : 'var(--stat-bg)') + '">' +
        '<p style="font-size:10px;color:var(--text-dim)">' + (m.is_admin ? 'Admin' : 'User') + ' · ' + esc((m.created_at || '').slice(0, 16)) + '</p>' +
        '<p style="font-size:12px">' + esc(m.message) + '</p></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No messages</p>';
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
    try { await window.apiFetch('/api/admin/reply-ticket', { method: 'POST', body: JSON.stringify({ ticketId: id, message: message, status: status }) }); toast('Replied', 'ok'); A.closeM('editModal'); A.renderers.tickets(); }
    catch (e) { toast(e.message, 'err'); }
  };

  A.renderers.staff = async function () {
    let list;
    try { list = await window.apiFetch('/api/admin2/staff'); } catch (e) { list = await window.apiFetch('/api/admin/staff'); }
    el('admPanel').innerHTML = A.head('Staff') +
      '<div class="ent-form"><h3>Add Staff</h3>' +
      '<input id="nsEmail" class="input-box" placeholder="Email">' +
      '<input id="nsPass" class="input-box" placeholder="Password (min 6)">' +
      '<select id="nsRole" class="input-box"><option value="staff">Staff</option><option value="admin">Admin</option></select>' +
      '<button class="btn-primary btn-shine" style="width:100%;padding:10px" onclick="ADM.staffAdd()">Create Staff</button></div>' +
      A.table(['ID', 'Email', 'Role', 'Status', 'Actions'], (list || []).map(function (u) {
        return '<tr><td>#' + u.id + '</td><td>' + esc(u.email) + '</td><td>' + A.badge(u.role) + '</td>' +
          '<td>' + A.badge(u.status) + '</td>' +
          '<td>' + (u.role !== 'admin' ? '<button class="btn-danger" style="padding:4px 8px;font-size:10px" onclick="ADM.staffDel(' + u.id + ')">Remove</button>' : '—') + '</td></tr>';
      }));
  };
  A.staffAdd = async function () {
    const email = el('nsEmail').value.trim(), password = el('nsPass').value, role = el('nsRole').value;
    if (!email || !password || password.length < 6) return toast('Email + password (6+) required', 'err');
    try {
      try { await window.apiFetch('/api/admin2/staff', { method: 'POST', body: JSON.stringify({ email: email, password: password, role: role, staff_role: role === 'admin' ? 'admin' : 'support_agent' }) }); }
      catch (e) { await window.apiFetch('/api/admin/staff', { method: 'POST', body: JSON.stringify({ email: email, password: password, role: role }) }); }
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
