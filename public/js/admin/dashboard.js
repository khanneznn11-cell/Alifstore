'use strict';
(function () {
  const A = window.ADM;
  const esc = A.esc, money = A.money;

  A.renderers.dashboard = async function () {
    let d = {};
    try { d = await window.apiFetch('/api/admin/dashboard'); }
    catch (e) { try { d = await window.apiFetch('/api/admin2/dashboard?range=7d'); } catch (e2) {} }
    const c = d.cards || d || {};
    const kpi = function (l, v, col) {
      return '<div class="ent-kpi"><div class="kpi-lbl">' + l + '</div><div class="kpi-val" style="' + (col ? 'color:' + col : '') + '">' + v + '</div></div>';
    };
    const rows = (d.recentOrders || []).map(function (o) {
      return '<tr><td>#' + o.id + '</td><td>' + esc(o.email) + '</td><td>' + money(o.total_amount) + '</td><td>' + A.badge(o.status) + '</td></tr>';
    });
    A.el('admPanel').innerHTML = A.head('Dashboard') +
      '<div class="ent-kpis">' +
        kpi('Total Revenue', money(c.totalRevenue || 0), '#4ade80') +
        kpi('Orders', c.totalOrders || 0, '#38bdf8') +
        kpi('Users', c.totalUsers || 0, '#a78bfa') +
        kpi('Pending Orders', c.pendingOrders || 0, '#facc15') +
        kpi('Pending Top-ups', c.pendingTopups || c.pendingPayments || 0, '#facc15') +
        kpi('Available Keys', c.availableInventory || 0, '#4ade80') +
        kpi('Open Tickets', c.openTickets || 0, '#f87171') +
        kpi('Visits Today', c.todayVisits || 0, '#38bdf8') +
      '</div>' +
      '<div class="ent-card" style="margin-top:14px"><div class="ent-card-title">Recent Orders</div>' +
      A.table(['ID', 'User', 'Amount', 'Status'], rows) + '</div>';
  };
})();
