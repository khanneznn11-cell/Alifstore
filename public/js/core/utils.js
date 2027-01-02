'use strict';
(function () {
  window.FALLBACK_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a1224"/><stop offset="1" stop-color="#1a1140"/></linearGradient></defs>' +
      '<rect width="320" height="200" fill="url(#g)"/>' +
      '<text x="160" y="108" font-family="Inter,sans-serif" font-size="14" font-weight="800" fill="#38bdf8" text-anchor="middle" opacity=".6">ALIF.STORE</text>' +
    '</svg>'
  );

  window.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  window.money = function (v) {
    const n = Number(v || 0);
    return '$' + (Number.isInteger(n) ? n : n.toFixed(2));
  };
  window.imgTag = function (src, alt, cls) {
    const safe = src ? String(src) : window.FALLBACK_IMG;
    return '<img class="' + (cls || '') + '" src="' + window.esc(safe) + '" alt="' + window.esc(alt || '') + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + window.FALLBACK_IMG + '\'">';
  };
  window.toast = function (msg, type) {
    let wrap = document.querySelector('.toast-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = String(msg || '');
    wrap.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(function () { el.remove(); }, 220); }, 3200);
  };
  window.openModal = function (id) { const el = document.getElementById(id); if (el) el.classList.add('active'); document.body.style.overflow = 'hidden'; };
  window.closeModal = function (id) { const el = document.getElementById(id); if (el) el.classList.remove('active'); document.body.style.overflow = ''; };
  document.addEventListener('click', function (e) {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) { e.target.classList.remove('active'); document.body.style.overflow = ''; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { document.querySelectorAll('.modal-overlay.active').forEach(function (m) { m.classList.remove('active'); }); document.body.style.overflow = ''; }
  });

  window.skeletonCards = function (n) {
    let out = '';
    for (let i = 0; i < (n || 4); i++) out += '<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line"></div><div class="skel skel-line" style="width:40%"></div></div>';
    return out;
  };

  if (!window.toggleDrawer) window.toggleDrawer = function () { const s = document.getElementById('sidebar'), o = document.getElementById('sidebarOverlay'); if (s) s.classList.toggle('open'); if (o) o.classList.toggle('open'); };
  if (!window.openSearch) window.openSearch = function () { const o = document.getElementById('searchOverlay'); if (o) { o.classList.remove('hidden'); const i = document.getElementById('searchInput'); if (i) i.focus(); } };
  if (!window.closeSearch) window.closeSearch = function () { const o = document.getElementById('searchOverlay'); if (o) o.classList.add('hidden'); };

  window.loadCartBadge = async function () {
    const badge = document.getElementById('cartBadge'); if (!badge) return;
    if (!window.ALIF || !window.ALIF.isLoggedIn()) { badge.classList.add('hidden'); return; }
    try {
      const data = await window.apiFetch('/api/cart');
      const count = (data.items || []).reduce(function (s, it) { return s + Number(it.quantity || 0); }, 0);
      if (count > 0) { badge.textContent = String(count); badge.classList.remove('hidden'); } else badge.classList.add('hidden');
    } catch (e) { badge.classList.add('hidden'); }
  };

  window.validateSession = async function () {
    if (!window.ALIF || !window.ALIF.isLoggedIn()) return null;
    try { const me = await window.apiFetch('/api/me'); window.ALIF.setUser(Object.assign({}, window.ALIF.getUser() || {}, me)); return me; }
    catch (e) { window.ALIF.logout(); return null; }
  };

  // ============ THEME (light/dark) — auto injected on every page ============
  window.applyTheme = function () {
    try {
      const t = localStorage.getItem('alif_theme') || 'dark';
      document.documentElement.setAttribute('data-theme', t);
      document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
        b.innerHTML = t === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
        b.title = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      });
    } catch (e) {}
  };
  window.toggleTheme = function () {
    try {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('alif_theme', next);
      window.applyTheme();
    } catch (e) {}
  };

  window.ensureTheme = function () {
    if (!document.getElementById('alifThemeCss')) {
      const l = document.createElement('link');
      l.id = 'alifThemeCss'; l.rel = 'stylesheet';
      l.href = '/css/theme.css?v=10';
      document.head.appendChild(l);
    }
    document.querySelectorAll('.header-actions').forEach(function (ha) {
      if (ha.querySelector('[data-theme-toggle]')) return;
      const b = document.createElement('button');
      b.className = 'icon-btn';
      b.setAttribute('data-theme-toggle', '');
      b.setAttribute('aria-label', 'Theme');
      b.addEventListener('click', window.toggleTheme);
      ha.insertBefore(b, ha.firstChild);
    });
    window.applyTheme();
  };

  // ============ SITE INFO (auto logo) ============
  window.applySiteInfo = async function () {
    try {
      const c = await (await fetch('/api/site-info')).json();
      document.querySelectorAll('.brand').forEach(function (brand) {
        let img = brand.querySelector('#siteLogoImg');
        let tile = brand.querySelector('#siteLogoTile');
        if (!img && c.logo) {
          img = document.createElement('img');
          img.id = 'siteLogoImg'; img.className = 'brand-logo'; img.alt = 'logo';
          const wrap = brand.querySelector('.brand-logo-wrap');
          if (wrap) wrap.insertBefore(img, wrap.firstChild); else brand.insertBefore(img, brand.firstChild);
        }
        if (img && c.logo) { img.src = c.logo; img.classList.remove('hidden'); if (tile) tile.classList.add('hidden'); }
      });
      const hi = document.getElementById('heroImg');
      if (hi && c.hero_image) { hi.src = c.hero_image; hi.classList.remove('hidden'); }
      const tg = document.getElementById('heroTelegram');
      if (tg && c.telegram) tg.href = c.telegram;
      const mq = document.querySelector('.animate-marquee');
      if (mq && ((c.announcements && c.announcements.length) || c.announcement)) {
        const list = (c.announcements && c.announcements.length) ? c.announcements : [c.announcement];
        const html = list.map(a => '<span><i class="fa-solid fa-snowflake"></i> ' + window.esc(a) + '</span>').join('');
        mq.innerHTML = html + html;
      }
    } catch (e) {}
  };

  window.initHeaderAuth = async function () {
    window.ensureTheme();
    const loginBtn = document.getElementById('navLoginBtn');
    const profileBtn = document.getElementById('navProfileBtn');
    const adminBtn = document.getElementById('navAdminBtn');
    const avatarImg = document.getElementById('navAvatar');
    if (!window.ALIF) { window.applySiteInfo(); return; }
    let me = null;
    if (window.ALIF.isLoggedIn()) me = await window.validateSession();
    if (me) {
      if (loginBtn) loginBtn.classList.add('hidden');
      if (profileBtn) profileBtn.classList.remove('hidden');
      if (avatarImg) avatarImg.src = me.avatar || window.FALLBACK_IMG;
      if (adminBtn && (me.role === 'admin' || me.role === 'staff')) adminBtn.classList.remove('hidden');
      window.loadCartBadge();
    } else {
      if (loginBtn) loginBtn.classList.remove('hidden');
      if (profileBtn) profileBtn.classList.add('hidden');
      if (adminBtn) adminBtn.classList.add('hidden');
    }
    window.applySiteInfo();
  };

  window.initReveal = function () { document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); }); };

  // run theme + inject on any page that loads utils.js
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { window.ensureTheme(); window.applySiteInfo(); });
  else { window.ensureTheme(); window.applySiteInfo(); }
})();
