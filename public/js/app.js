/* ============ ALIFSTORE — app.js v10 ============ */

// ---- Apply saved theme ASAP (before paint when possible) ----
(function() {
  try {
    var saved = localStorage.getItem('alif_theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved;
    }
  } catch(e) {}
})();

const ALIF = {
  get token() { return localStorage.getItem('alif_token'); },
  get email() { return localStorage.getItem('alif_email'); },
  get role()  { return localStorage.getItem('alif_role'); },
  setAuth(t, e, r) {
    localStorage.setItem('alif_token', t);
    localStorage.setItem('alif_email', e);
    localStorage.setItem('alif_role', r);
  },
  clearAuth() {
    localStorage.removeItem('alif_token');
    localStorage.removeItem('alif_email');
    localStorage.removeItem('alif_role');
  },
  isLoggedIn() { return !!this.token; },
  isAdmin()    { return this.role === 'admin'; },
  logout()     { this.clearAuth(); location.href = '/login.html'; }
};

function uiAvatar(u) {
  var n = (u && (u.username || u.email)) || 'U';
  return 'https://ui-avatars.com/api/?name=' + encodeURIComponent(String(n)[0].toUpperCase()) + '&background=8b5cf6&color=fff';
}

async function apiFetch(p, o = {}) {
  var h = { ...(o.headers || {}) };
  if (ALIF.token) h['Authorization'] = 'Bearer ' + ALIF.token;
  if (o.body && !h['Content-Type']) h['Content-Type'] = 'application/json';
  var r = await fetch(p, { ...o, headers: h });
  var d = null;
  try { d = await r.json(); } catch(e) {}
  if (r.status === 401 || r.status === 403) {
    ALIF.clearAuth();
    if (!location.pathname.endsWith('/login.html')) location.href = '/login.html';
    throw new Error((d && d.error) || 'Unauthorized');
  }
  if (!r.ok) throw new Error((d && d.error) || ('Error ' + r.status));
  return d;
}

function openModal(id) { var el = document.getElementById(id); if (el) el.classList.add('active'); }
function closeModal(id) { var el = document.getElementById(id); if (el) el.classList.remove('active'); }

function toast(m, t) {
  t = t || 'ok';
  var w = document.querySelector('.toast-wrap');
  if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); }
  var el = document.createElement('div');
  el.className = 'toast ' + (t === 'err' ? 'err' : 'ok');
  el.textContent = m;
  w.appendChild(el);
  setTimeout(function() {
    el.style.opacity = '0';
    setTimeout(function() { el.remove(); }, 250);
  }, 2600);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function money(n) { return '$' + Number(n || 0).toFixed(2); }
const FALLBACK_IMG = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%231e293b'/%3E%3Ctext x='50' y='50' font-size='11' text-anchor='middle' dominant-baseline='middle' fill='%2364748b'%3ENo Image%3C/text%3E%3C/svg%3E";
function imgTag(s, a, c) {
  return '<img src="' + esc(s || FALLBACK_IMG) + '" alt="' + esc(a || '') + '" class="' + (c || 'w-full h-full object-cover') + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + FALLBACK_IMG + '\'">';
}

function updateHeaderAuth() {
  var l = document.getElementById('navLoginBtn');
  var p = document.getElementById('navProfileBtn');
  var a = document.getElementById('navAdminBtn');
  var av = document.getElementById('navAvatar');
  if (!l && !p) return;
  if (ALIF.isLoggedIn()) {
    if (l) l.classList.add('hidden');
    if (p) p.classList.remove('hidden');
    if (av) av.src = uiAvatar({ email: ALIF.email || 'U' });
    if (a && ALIF.isAdmin()) a.classList.remove('hidden');
  } else {
    if (l) l.classList.remove('hidden');
    if (p) p.classList.add('hidden');
    if (a) a.classList.add('hidden');
  }
}

async function loadCartBadge() {
  var b = document.getElementById('cartBadge');
  if (!b || !ALIF.isLoggedIn()) { if (b) b.classList.add('hidden'); return; }
  try {
    var i = await apiFetch('/api/cart');
    var c = i.reduce(function(s, x) { return s + x.quantity; }, 0);
    if (c > 0) { b.textContent = c; b.classList.remove('hidden'); } else b.classList.add('hidden');
  } catch(e) { b.classList.add('hidden'); }
}

function requireAuth() { if (!ALIF.isLoggedIn()) { location.href = '/login.html'; return false; } return true; }
function requireAdmin() {
  if (!ALIF.isLoggedIn()) { location.href = '/login.html'; return false; }
  if (!ALIF.isAdmin()) { location.href = '/index.html'; return false; }
  return true;
}

function skeletonCards(n) {
  n = n || 4;
  var o = '';
  for (var i = 0; i < n; i++) {
    o += '<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line" style="width:70%"></div><div class="skel skel-line" style="width:45%"></div></div>';
  }
  return o;
}

function withTimeout(p, ms) {
  ms = ms || 12000;
  return new Promise(function(ok, no) {
    var t = setTimeout(function() { no(new Error('timeout')); }, ms);
    p.then(function(v) { clearTimeout(t); ok(v); }, function(e) { clearTimeout(t); no(e); });
  });
}

const ALIFReveal = {
  io: null,
  scan: function(root) {
    root = root || document;
    var els = root.querySelectorAll('.reveal:not(.in)');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) { els.forEach(function(e) { e.classList.add('in'); }); return; }
    if (!this.io) {
      this.io = new IntersectionObserver(function(es) {
        es.forEach(function(en) {
          if (en.isIntersecting) { en.target.classList.add('in'); ALIFReveal.io.unobserve(en.target); }
        });
      }, { threshold: 0.08 });
    }
    els.forEach(function(e) { ALIFReveal.io.observe(e); });
  }
};

/* ============ THEME ============ */
function updateThemeIcon() {
  var btn = document.getElementById('alifThemeBtn');
  if (!btn) return;
  var theme = document.documentElement.dataset.theme || 'dark';
  btn.innerHTML = theme === 'light'
    ? '<i class="fa-solid fa-moon"></i>'
    : '<i class="fa-solid fa-sun"></i>';
  btn.title = theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('alif_theme', theme); } catch(e) {}
  updateThemeIcon();
  // update snow color
  if (window.__alifSnow) window.__alifSnow.updateColor();
}

function toggleTheme() {
  var cur = document.documentElement.dataset.theme || 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}

function initTheme() {
  var saved = null;
  try { saved = localStorage.getItem('alif_theme'); } catch(e) {}
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
    updateThemeIcon();
    return;
  }
  fetch('/api/site-info').then(function(r) { return r.json(); }).then(function(c) {
    var t = (c && c.theme_default) || 'dark';
    document.documentElement.dataset.theme = t;
    updateThemeIcon();
  }).catch(function() {
    document.documentElement.dataset.theme = 'dark';
    updateThemeIcon();
  });
}

/* ============ SNOW ============ */
window.__alifSnow = {
  canvas: null,
  ctx: null,
  particles: [],
  running: false,
  raf: null,

  init: function() {
    if (this.canvas) return;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'alifSnow';
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', function() { if (window.__alifSnow.canvas) window.__alifSnow.resize(); });
  },

  resize: function() {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    if (this.particles.length) {
      for (var i = 0; i < this.particles.length; i++) {
        if (this.particles[i].x > this.canvas.width) this.particles[i].x = Math.random() * this.canvas.width;
        if (this.particles[i].y > this.canvas.height) this.particles[i].y = Math.random() * this.canvas.height;
      }
    }
  },

  spawn: function() {
    var count = Math.min(70, Math.floor(window.innerWidth / 12));
    this.particles = [];
    for (var i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * (this.canvas ? this.canvas.width : window.innerWidth),
        y: Math.random() * (this.canvas ? this.canvas.height : window.innerHeight),
        r: Math.random() * 2 + 0.8,
        speed: Math.random() * 0.7 + 0.25,
        drift: Math.random() * 0.6 - 0.3,
        opacity: Math.random() * 0.45 + 0.35
      });
    }
  },

  updateColor: function() {
    // color is read on each frame in loop()
  },

  start: function() {
    this.init();
    if (this.running) return;
    if (!this.particles.length) this.spawn();
    this.running = true;
    this.canvas.classList.add('active');
    this.loop();
  },

  stop: function() {
    this.running = false;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    if (this.canvas) this.canvas.classList.remove('active');
  },

  loop: function() {
    if (!this.running) return;
    var self = this;
    var c = this.canvas;
    var ctx = this.ctx;
    ctx.clearRect(0, 0, c.width, c.height);
    var light = document.documentElement.dataset.theme === 'light';
    var rgb = light ? '148,163,184' : '255,255,255';

    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      p.y += p.speed;
      p.x += p.drift;
      if (p.y > c.height + 5) { p.y = -5; p.x = Math.random() * c.width; }
      if (p.x < -5) p.x = c.width + 5;
      if (p.x > c.width + 5) p.x = -5;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + rgb + ',' + p.opacity + ')';
      ctx.fill();
    }
    this.raf = requestAnimationFrame(function() { self.loop(); });
  }
};

function updateSnowIcon() {
  var btn = document.getElementById('alifSnowBtn');
  if (!btn) return;
  var on = window.__alifSnow && window.__alifSnow.running;
  btn.classList.toggle('active', !!on);
  btn.title = on ? 'Turn snow off' : 'Turn snow on';
}

function toggleSnow() {
  if (!window.__alifSnow) return;
  if (window.__alifSnow.running) {
    window.__alifSnow.stop();
    try { localStorage.setItem('alif_snow', 'false'); } catch(e) {}
  } else {
    window.__alifSnow.start();
    try { localStorage.setItem('alif_snow', 'true'); } catch(e) {}
  }
  updateSnowIcon();
}

function initSnow() {
  var saved = null;
  try { saved = localStorage.getItem('alif_snow'); } catch(e) {}
  if (saved === 'true') {
    setTimeout(function() { window.__alifSnow.start(); updateSnowIcon(); }, 300);
    return;
  }
  if (saved === 'false') { updateSnowIcon(); return; }
  // no saved preference: fall back to server default
  fetch('/api/site-info').then(function(r) { return r.json(); }).then(function(c) {
    if (c && c.snow_enabled) {
      setTimeout(function() { window.__alifSnow.start(); updateSnowIcon(); }, 300);
    }
  }).catch(function() {});
}

/* ============ INJECT TOGGLE BUTTONS ============ */
function injectToggleStack() {
  if (document.getElementById('alifToggleStack')) return;
  var stack = document.createElement('div');
  stack.id = 'alifToggleStack';
  stack.className = 'alif-toggle-stack';
  stack.innerHTML =
    '<button class="alif-toggle-btn" id="alifThemeBtn" aria-label="Toggle theme" title="Toggle theme"><i class="fa-solid fa-sun"></i></button>' +
    '<button class="alif-toggle-btn" id="alifSnowBtn" aria-label="Toggle snow" title="Toggle snow"><i class="fa-regular fa-snowflake"></i></button>';
  document.body.appendChild(stack);

  document.getElementById('alifThemeBtn').addEventListener('click', toggleTheme);
  document.getElementById('alifSnowBtn').addEventListener('click', toggleSnow);

  updateThemeIcon();
  updateSnowIcon();
}

/* ============ BOOT ============ */
document.addEventListener('DOMContentLoaded', function() {
  document.body.classList.add('page-enter');
  initTheme();
  injectToggleStack();
  initSnow();
  updateHeaderAuth();
  loadCartBadge();
  ALIFReveal.scan();
});
