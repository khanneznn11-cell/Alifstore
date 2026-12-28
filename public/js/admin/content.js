'use strict';
(function () {
  const A = window.ADM;
  const el = A.el, esc = A.esc, toast = A.toast;

  A.regCrud('updates', { title: 'Updates', columns: [
    { key: 'id', label: 'ID' }, { key: 'type', label: 'Type' }, { key: 'game', label: 'Game' }, { key: 'title', label: 'Title' }
  ], fields: [
    { name: 'type', label: 'Type', type: 'select', options: [{ value: 'update', label: 'Update' }, { value: 'new_product', label: 'New Product' }, { value: 'promo', label: 'Promo' }] },
    { name: 'game', label: 'Game' }, { name: 'title', label: 'Title' },
    { name: 'note', label: 'Note', type: 'textarea' }, { name: 'img', label: 'Thumbnail URL' }
  ]});

  A.regCrud('faqs', { title: 'FAQs', columns: [
    { key: 'id', label: 'ID' }, { key: 'question', label: 'Question' }, { key: 'sort_order', label: 'Sort' }
  ], fields: [
    { name: 'question', label: 'Question' }, { name: 'answer', label: 'Answer', type: 'textarea' }, { name: 'sort_order', label: 'Sort', type: 'number' }
  ]});

  A.regCrud('banners', { title: 'Banners', columns: [
    { key: 'id', label: 'ID' }, { key: 'slot', label: 'Slot' }, { key: 'title', label: 'Title' }, { key: 'active', label: 'Active' }
  ], fields: [
    { name: 'slot', label: 'Slot' }, { name: 'image_url', label: 'Image URL' }, { name: 'title', label: 'Title' },
    { name: 'subtitle', label: 'Subtitle' }, { name: 'link', label: 'Link' }, { name: 'active', label: 'Active', type: 'checkbox' }
  ]});

  A.regCrud('announcements', { title: 'Announcements', columns: [
    { key: 'id', label: 'ID' }, { key: 'message', label: 'Message' }, { key: 'active', label: 'Active' }, { key: 'sort', label: 'Sort' }
  ], fields: [
    { name: 'message', label: 'Message' }, { name: 'active', label: 'Active', type: 'checkbox' }, { name: 'sort', label: 'Sort', type: 'number' }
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
      A.table(['ID', 'Audience', 'Sent', 'Message', 'When'], (list || []).map(function (c) {
        return '<tr><td>#' + c.id + '</td><td>' + esc(c.audience) + '</td><td>' + c.sent_count + '</td>' +
          '<td style="font-size:11px">' + esc((c.message || '').slice(0, 80)) + '</td>' +
          '<td>' + esc((c.created_at || '').slice(0, 16)) + '</td></tr>';
      }));
  };
  A.notifSend = async function () {
    const message = el('ncMsg').value.trim(), audience = el('ncAud').value, type = el('ncType').value;
    if (message.length < 3) return toast('Message required', 'err');
    const user_ids = audience === 'selected' ? el('ncIds').value.split(',').map(function (s) { return Number(s.trim()); }).filter(Boolean) : undefined;
    try {
      const res = await window.apiFetch('/api/admin2/notifications/campaign', { method: 'POST', body: JSON.stringify({ message: message, audience: audience, type: type, user_ids: user_ids }) });
      toast(res.message || 'Sent', 'ok'); A.renderers.notifications();
    } catch (e) { toast(e.message, 'err'); }
  };

  A.renderers['email-templates'] = async function () {
    let list = [];
    try { list = await window.apiFetch('/api/admin2/email-templates'); } catch (e) {}
    el('admPanel').innerHTML = A.head('Email Templates') +
      A.table(['Key', 'Subject', 'Body', 'Actions'], (list || []).map(function (t) {
        return '<tr><td><b>' + esc(t.key) + '</b></td><td style="font-size:11px">' + esc(t.subject) + '</td>' +
          '<td style="max-width:220px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.body) + '</td>' +
          '<td><button class="ent-pill" style="padding:4px 8px;font-size:10px" onclick="ADM.emailEdit(\'' + esc(t.key) + '\')">Edit</button></td></tr>';
      }));
  };
  A.emailEdit = async function (key) {
    const list = await window.apiFetch('/api/admin2/email-templates');
    const t = (list || []).find(function (x) { return x.key === key; });
    if (!t) return;
    A.openEdit({ title: 'Edit ' + key, fields: [
      { name: 'subject', label: 'Subject', value: t.subject },
      { name: 'body', label: 'Body', type: 'textarea', value: t.body }
    ], onSave: async function (d) {
      await window.apiFetch('/api/admin2/email-templates/' + key, { method: 'PUT', body: JSON.stringify(d) });
      toast('Updated', 'ok'); A.renderers['email-templates']();
    }});
  };
})();
