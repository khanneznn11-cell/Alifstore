'use strict';
(function () {
  function injectCss() {
    if (document.getElementById('xmasBgCss')) return;
    const l = document.createElement('link');
    l.id = 'xmasBgCss'; l.rel = 'stylesheet';
    l.href = '/css/xmas-bg.css?v=7';
    document.head.appendChild(l);
  }

  function injectBg() {
    if (document.getElementById('xmasBg')) return;
    const bg = document.createElement('div');
    bg.id = 'xmasBg';
    bg.innerHTML =
      '<div class="layer l1"></div><div class="layer l2"></div><div class="layer l3"></div>' +
      '<div class="veil"></div><div class="snow"></div>' +
      '<svg class="sleigh" viewBox="0 0 120 60" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M10 38 Q30 30 55 34 L85 34 Q98 30 108 36 L104 42 L20 42 Z" fill="#0f172a"/>' +
        '<path d="M20 42 Q16 50 26 50 L96 50 Q104 50 102 44" stroke="#e2e8f0" stroke-width="2" fill="none"/>' +
        '<circle cx="55" cy="24" r="7" fill="#fca5a5"/>' +
        '<path d="M48 22 Q55 12 62 22 Z" fill="#dc2626"/><circle cx="62" cy="16" r="2.5" fill="#fff"/>' +
        '<path d="M88 30 Q102 20 112 28" stroke="#94a3b8" stroke-width="2" fill="none"/>' +
      '</svg>';
    document.body.appendChild(bg);
  }

  function buildShowcase() {
    if (document.getElementById('xmasShowcase')) return;
    const gamesSec = document.getElementById('gamesSection');
    if (!gamesSec) return;
    const sec = document.createElement('section');
    sec.id = 'xmasShowcase';
    sec.innerHTML =
      '<div class="sc-head">🎄 Christmas Drop</div>' +
      '<div class="sc-title">Choose Your <span>Game</span></div>' +
      '<div class="sc-sub">Drag to spin · Tap a card to buy</div>' +
      '<div class="cascade-stage" id="cascadeStage">' +
        '<div class="cascade-ring" id="cascadeRing"></div>' +
        '<button class="cascade-arrow prev" onclick="window.__cascadeStep(-1)">‹</button>' +
        '<button class="cascade-arrow next" onclick="window.__cascadeStep(1)">›</button>' +
      '</div>' +
      '<div class="cascade-hint">Instant key delivery · Undetected builds</div>';
    gamesSec.parentNode.insertBefore(sec, gamesSec);
  }

  let ringAngle = 0, ringVel = 0.0022, cards = [], dragging = false, startX = 0, lastX = 0, moved = 0, raf = null;

  function layout() {
    const n = cards.length; if (!n) return;
    const step = (Math.PI * 2) / n;
    const radius = Math.min(210, Math.max(150, window.innerWidth * 0.42));
    cards.forEach(function (c, i) {
      const a = ringAngle + i * step;
      const x = Math.sin(a) * radius;
      const z = Math.cos(a) * radius;
      const depth = (z / radius + 1) / 2;
      const scale = 0.62 + depth * 0.42;
      c.el.style.transform = 'translateX(' + x.toFixed(1) + 'px) translateZ(' + z.toFixed(1) + 'px) rotateY(' + (-a * 34).toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
      c.el.style.opacity = (0.35 + depth * 0.65).toFixed(2);
      c.el.style.zIndex = String(Math.round(z + 500));
    });
  }

  function tick() {
    if (!dragging) {
      ringAngle += ringVel;
      ringVel += (0.0022 - ringVel) * 0.02;
    }
    layout();
    raf = requestAnimationFrame(tick);
  }

  function mountCards(games) {
    const ring = document.getElementById('cascadeRing');
    if (!ring) return;
    const FALLBACK = window.FALLBACK_IMG || '';
    cards = games.map(function (g) {
      const img = g.cover_resolved || g.cover || g.icon || FALLBACK;
      const el = document.createElement('div');
      el.className = 'cascade-card';
      el.innerHTML =
        '<img src="' + img + '" onerror="this.style.display=\'none\'">' +
        '<span class="cc-buy">BUY</span>' +
        '<div class="cc-name">' + (g.name || 'Game') + '</div>';
      el.addEventListener('click', function () {
        if (moved > 10) return;
        const slug = encodeURIComponent(g.slug || g.name || '');
        location.href = '/game.html?slug=' + slug;
      });
      ring.appendChild(el);
      return { el: el, game: g };
    });
    layout();
    if (raf) cancelAnimationFrame(raf);
    tick();
  }

  function bindDrag() {
    const stage = document.getElementById('cascadeStage');
    if (!stage) return;
    function down(x) { dragging = true; startX = x; lastX = x; moved = 0; ringVel = 0; }
    function move(x) {
      if (!dragging) return;
      const dx = x - lastX; lastX = x; moved += Math.abs(dx);
      ringAngle += dx * 0.011;
      ringVel = dx * 0.0012;
    }
    function up() { dragging = false; }
    stage.addEventListener('touchstart', function (e) { down(e.touches[0].clientX); }, { passive: true });
    stage.addEventListener('touchmove', function (e) { move(e.touches[0].clientX); }, { passive: true });
    stage.addEventListener('touchend', up);
    stage.addEventListener('mousedown', function (e) { down(e.clientX); });
    window.addEventListener('mousemove', function (e) { move(e.clientX); });
    window.addEventListener('mouseup', up);
  }

  window.__cascadeStep = function (dir) { ringVel = dir * 0.02; ringAngle += dir * 0.35; };

  async function loadGames() {
    let games = [];
    try {
      const r = await fetch('/api/games');
      games = await r.json();
      if (!Array.isArray(games)) games = [];
    } catch (e) {}
    if (!games.length) {
      games = [
        { name: 'PUBG Mobile', icon: '' }, { name: 'Free Fire', icon: '' },
        { name: 'COD Mobile', icon: '' }, { name: '8 Ball Pool', icon: '' },
        { name: 'Add Games in Admin', icon: '' }
      ];
    }
    mountCards(games);
  }

  function boot() {
    injectCss();
    injectBg();
    buildShowcase();
    bindDrag();
    loadGames();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
