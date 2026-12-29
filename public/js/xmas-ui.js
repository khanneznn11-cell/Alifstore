'use strict';
(function () {
  function scene() {
    if (document.getElementById('xmasBg')) return;
    const bg = document.createElement('div');
    bg.id = 'xmasBg';
    bg.innerHTML =
      '<div class="aurora"></div><div class="stars"></div><div class="moon"></div>' +
      '<div class="mtn mtn1"><svg viewBox="0 0 1440 420" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><path d="M0 420 L0 260 L140 150 L260 230 L420 90 L560 210 L700 120 L840 240 L980 100 L1120 220 L1260 140 L1440 250 L1440 420 Z" fill="#1b2258"/><path d="M420 90 L470 150 L370 150 Z M980 100 L1030 160 L930 160 Z" fill="#a5b4fc" opacity=".7"/></svg></div>' +
      '<div class="mtn mtn2"><svg viewBox="0 0 1440 420" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><path d="M0 420 L0 300 L120 220 L260 300 L400 180 L540 290 L700 210 L860 300 L1020 190 L1180 290 L1320 220 L1440 300 L1440 420 Z" fill="#252e6e"/><path d="M400 180 L450 240 L350 240 Z M1020 190 L1070 250 L970 250 Z" fill="#c7d2fe" opacity=".8"/></svg></div>' +
      '<div class="mtn mtn3"><svg viewBox="0 0 1440 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><path d="M0 260 L0 140 Q180 90 320 150 Q480 70 640 150 Q800 80 960 150 Q1120 90 1280 150 Q1380 120 1440 140 L1440 260 Z" fill="#e0e7ff" opacity=".9"/></svg></div>' +
      '<div class="village"><svg viewBox="0 0 1440 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
        '<g fill="#0b1030">' +
        '<polygon points="120,200 150,120 180,200"/><polygon points="200,205 235,110 270,205"/><polygon points="1180,200 1215,120 1250,200"/><polygon points="1270,205 1310,115 1350,205"/>' +
        '<polygon points="70,210 100,150 130,210"/><polygon points="1320,210 1350,150 1380,210"/>' +
        '</g>' +
        '<rect x="640" y="150" width="120" height="70" fill="#3b2a1a"/><polygon points="620,150 700,100 780,150" fill="#7f1d1d"/>' +
        '<rect x="668" y="175" width="24" height="26" fill="#fde047"/><rect x="712" y="175" width="24" height="26" fill="#fde047"/>' +
        '<circle cx="700" cy="175" r="30" fill="#fde047" opacity=".12"/>' +
        '<g fill="#0f172a"><polygon points="560,220 590,150 620,220"/><polygon points="790,220 825,140 860,220"/></g>' +
        '</svg></div>' +
      '<div class="snow"></div>' +
      '<svg class="sleigh" viewBox="0 0 140 70" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M12 44 Q34 34 62 39 L96 39 Q112 34 124 41 L118 48 L24 48 Z" fill="#0f172a"/>' +
        '<path d="M24 48 Q18 58 30 58 L108 58 Q118 58 114 50" stroke="#e2e8f0" stroke-width="2.4" fill="none"/>' +
        '<circle cx="62" cy="27" r="8" fill="#fecaca"/><path d="M54 25 Q62 14 70 25 Z" fill="#dc2626"/><circle cx="70" cy="19" r="2.8" fill="#fff"/>' +
        '<path d="M100 34 Q118 22 130 32" stroke="#cbd5e1" stroke-width="2.2" fill="none"/>' +
        '<circle cx="36" cy="30" r="6" fill="#16a34a"/>' +
      '</svg>' +
      '<div class="veil"></div>';
    document.body.appendChild(bg);
  }

  function svgCover(name, seed) {
    const palette = [['#7c3aed','#ec4899'],['#0ea5e9','#22c55e'],['#f59e0b','#ef4444'],['#6366f1','#38bdf8'],['#ec4899','#8b5cf6']];
    const p = palette[(seed || 0) % palette.length];
    const t = String(name || 'Game').slice(0, 10).toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '"/></linearGradient></defs>' +
      '<rect width="240" height="300" fill="url(#g)"/>' +
      '<circle cx="190" cy="70" r="90" fill="rgba(255,255,255,.15)"/>' +
      '<circle cx="40" cy="250" r="90" fill="rgba(0,0,0,.18)"/>' +
      '<text x="120" y="165" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="900" fill="#fff" text-anchor="middle">' + t.replace(/[<>&]/g, '') + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function showcase() {
    if (document.getElementById('xmasShowcase')) return;
    const anchor = document.getElementById('gamesSection');
    if (!anchor) return;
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
    anchor.parentNode.insertBefore(sec, anchor);
  }

  let ringAngle = 0, ringVel = 0.0022, cards = [], dragging = false, lastX = 0, moved = 0, raf = null;

  function layout() {
    const n = cards.length; if (!n) return;
    const step = (Math.PI * 2) / n;
    const radius = Math.min(205, Math.max(145, window.innerWidth * 0.40));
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
    if (!dragging) { ringAngle += ringVel; ringVel += (0.0022 - ringVel) * 0.02; }
    layout();
    raf = requestAnimationFrame(tick);
  }

  function mount(games) {
    const ring = document.getElementById('cascadeRing'); if (!ring) return;
    cards = games.map(function (g, i) {
      const img = g.cover_resolved || g.cover || g.icon || svgCover(g.name, i);
      const el = document.createElement('div');
      el.className = 'cascade-card';
      el.innerHTML = '<img src="' + img + '" onerror="this.onerror=null;this.src=\'' + svgCover(g.name, i) + '\'">' +
        '<span class="cc-buy">BUY</span><div class="cc-name">' + (g.name || 'Game') + '</div>';
      el.addEventListener('click', function () {
        if (moved > 10) return;
        const slug = encodeURIComponent(g.slug || (g.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'));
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
    const stage = document.getElementById('cascadeStage'); if (!stage) return;
    function down(x) { dragging = true; lastX = x; moved = 0; ringVel = 0; }
    function move(x) { if (!dragging) return; const dx = x - lastX; lastX = x; moved += Math.abs(dx); ringAngle += dx * 0.011; ringVel = dx * 0.0012; }
    function up() { dragging = false; }
    stage.addEventListener('touchstart', e => down(e.touches[0].clientX), { passive: true });
    stage.addEventListener('touchmove', e => move(e.touches[0].clientX), { passive: true });
    stage.addEventListener('touchend', up);
    stage.addEventListener('mousedown', e => down(e.clientX));
    window.addEventListener('mousemove', e => move(e.clientX));
    window.addEventListener('mouseup', up);
  }
  window.__cascadeStep = function (dir) { ringVel = dir * 0.02; ringAngle += dir * 0.35; };

  async function loadGames() {
    let games = [];
    try { const r = await fetch('/api/games'); games = await r.json(); if (!Array.isArray(games)) games = []; } catch (e) {}
    if (!games.length) games = [{ name: 'PUBG Mobile' }, { name: 'Free Fire' }, { name: 'COD Mobile' }, { name: '8 Ball Pool' }];
    mount(games);
  }

  function boot() { scene(); showcase(); bindDrag(); loadGames(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
