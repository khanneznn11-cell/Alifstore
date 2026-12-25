// ALIF STORE — shared helpers
(function () {
  'use strict';

  window.FALLBACK_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#0a1224"/><stop offset="1" stop-color="#111c33"/>' +
      '</linearGradient></defs>' +
      '<rect width="320" height="200" fill="url(#g)"/>' +
      '<text x="160" y="108" font-family="Inter,sans-serif" font-size="14" font-weight="800" fill="#38bdf8" text-anchor="middle" opacity=".6">ALIF STORE</text>' +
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
    return '<img class="' + (cls || '') + '" src="' + window.esc(safe) +
      '" alt="' + window.esc(alt || '') + '" loading="lazy" ' +
      'onerror="this.onerror=null;this.src=\'' + window.FALLBACK_IMG + '\'">';
  };

  // toast
  window.toast = function (msg, type) {
    let wrap = document.querySelector('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = String(msg || '');
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity .2s';
      setTimeout(function () { el.remove(); }, 220);
    }, 3200);
  };

  // modal
  window.openModal = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
    document.body.style.overflow = 'hidden';
  };
  window.closeModal = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
    document.body.style.overflow = '';
  };
  document.addEventListener('click', function (e) {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) {
      e.target.classList.remove('active');
      document.body.style.overflow = '';
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.active').forEach(function (m) {
        m.classList.remove('active');
      });
      document.body.style.overflow = '';
    }
  });

  window.skeletonCards = function (n) {
    let out = '';
    for (let i = 0; i < (n || 4); i++) {
      out += '<div class="skel-card">' +
        '<div class="skel skel-img"></div>' +
        '<div class="skel skel-line"></div>' +
        '<div class="skel skel-line" style="width:40%"></div>' +
      '</div>';
    }
    return out;
  };

  // cart badge
  window.loadCartBadge = async function () {
    const badge = document.getElementById('cartBadge');
    if (!badge) return;
    if (!window.ALIF || !window.ALIF.isLoggedIn()) {
      badge.classList.add('hidden');
      return;
    }
    try {
      const data = await window.apiFetch('/api/cart');
      const count = (data.items || []).reduce(function (s, it) { return s + Number(it.quantity || 0); }, 0);
      if (count > 0) {
        badge.textContent = String(count);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    } catch (e) { badge.classList.add('hidden'); }
  };

  // header auth sync
  window.initHeaderAuth = function () {
    const loginBtn   = document.getElementById('navLoginBtn');
    const profileBtn = document.getElementById('navProfileBtn');
    const adminBtn   = document.getElementById('navAdminBtn');
    const avatarImg  = document.getElementById('navAvatar');

    if (!window.ALIF) return;
    if (window.ALIF.isLoggedIn()) {
      const u = window.ALIF.getUser() || {};
      if (loginBtn)   loginBtn.classList.add('hidden');
      if (profileBtn) profileBtn.classList.remove('hidden');
      if (avatarImg)  avatarImg.src = u.avatar || window.FALLBACK_IMG;
      if (adminBtn && window.ALIF.isAdmin()) adminBtn.classList.remove('hidden');
    } else {
      if (loginBtn)   loginBtn.classList.remove('hidden');
      if (profileBtn) profileBtn.classList.add('hidden');
      if (adminBtn)   adminBtn.classList.add('hidden');
    }
    window.loadCartBadge();
  };

  // reveal on scroll
  window.initReveal = function () {
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
      return;
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.08 });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  };
})();
