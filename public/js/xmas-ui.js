'use strict';
(function () {

  /* ======= 3D CHRISTMAS VILLAGE SCENE (ref #3 type: glowing tree + houses + mountains) ======= */
  function scene() {
    if (document.getElementById('xmasBg')) return;
    const bg = document.createElement('div');
    bg.id = 'xmasBg';
    bg.innerHTML =
      '<div class="sky"></div><div class="stars"></div><div class="moon"></div><div class="aurora"></div>' +

      /* FAR — blurred mountains */
      '<div class="layer far"><div class="plx" data-f="0.06" data-xf="0.012">' +
        '<svg viewBox="0 0 1440 420" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
          '<defs><linearGradient id="fm1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3f86"/><stop offset="1" stop-color="#141233"/></linearGradient>' +
          '<linearGradient id="fm2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3170"/><stop offset="1" stop-color="#0e0d28"/></linearGradient></defs>' +
          '<path d="M0 420 L0 250 L170 130 L330 220 L470 90 L640 210 L800 140 L980 230 L1130 120 L1290 220 L1440 160 L1440 420 Z" fill="url(#fm1)"/>' +
          '<path d="M470 90 L520 150 L420 150 Z M1130 120 L1180 180 L1080 180 Z" fill="#9a8fd0" opacity=".5"/>' +
          '<path d="M0 420 L0 320 L200 270 L420 330 L640 280 L900 340 L1160 290 L1440 330 L1440 420 Z" fill="url(#fm2)"/>' +
        '</svg>' +
      '</div></div>' +

      /* MID — village houses with warm windows */
      '<div class="layer mid"><div class="plx" data-f="0.12" data-xf="0.02">' +
        '<svg viewBox="0 0 1440 300" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
          '<g fill="#0d0b26">' +
            '<polygon points="110,260 140,160 170,260"/><polygon points="175,265 205,175 235,265"/>' +
            '<polygon points="760,265 792,150 824,265"/><polygon points="835,262 865,170 895,262"/>' +
            '<polygon points="1280,262 1312,158 1344,262"/><polygon points="1350,265 1380,178 1410,265"/>' +
          '</g>' +
          /* houses */
          '<g>' +
            '<rect x="470" y="196" width="96" height="64" fill="#161334"/><polygon points="452,196 518,146 584,196" fill="#261c44"/>' +
            '<rect x="492" y="214" width="20" height="24" fill="#ffb457"/><rect x="528" y="214" width="20" height="24" fill="#ffb457"/>' +
            '<circle cx="512" cy="226" r="34" fill="#ffb457" opacity=".14"/>' +
            '<rect x="640" y="206" width="72" height="54" fill="#131030"/><polygon points="626,206 676,166 726,206" fill="#1e1738"/>' +
            '<rect x="658" y="222" width="16" height="20" fill="#ffb457"/><circle cx="666" cy="232" r="26" fill="#ffb457" opacity=".12"/>' +
            '<rect x="960" y="200" width="86" height="60" fill="#161334"/><polygon points="944,200 1003,154 1062,200" fill="#261c44"/>' +
            '<rect x="980" y="216" width="18" height="22" fill="#ffb457"/><rect x="1012" y="216" width="18" height="22" fill="#ffb457"/>' +
            '<circle cx="1004" cy="228" r="32" fill="#ffb457" opacity=".13"/>' +
            '<rect x="1160" y="210" width="66" height="50" fill="#131030"/><polygon points="1148,210 1193,172 1238,210" fill="#1e1738"/>' +
            '<rect x="1180" y="226" width="15" height="18" fill="#ffb457"/><circle cx="1188" cy="236" r="24" fill="#ffb457" opacity=".11"/>' +
          '</g>' +
        '</svg>' +
      '</div></div>' +

      /* NEAR — snow hill + big glowing xmas tree (sharp focal plane) */
      '<div class="layer near"><div class="plx" data-f="0.22" data-xf="0.032">' +
        '<svg viewBox="0 0 1440 520" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
          '<defs>' +
            '<linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4594"/><stop offset="1" stop-color="#10163a"/></linearGradient>' +
            '<linearGradient id="tree1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14532d"/><stop offset="1" stop-color="#052e16"/></linearGradient>' +
          '</defs>' +
          /* hill */
          '<path d="M0 520 L0 372 Q280 318 560 372 Q820 424 1100 374 Q1310 344 1440 374 L1440 520 Z" fill="url(#hill)"/>' +
          '<path d="M0 520 L0 428 Q300 388 600 428 Q900 468 1200 422 Q1350 402 1440 422 L1440 520 Z" fill="#4a56a8" opacity=".55"/>' +
          /* big tree (left-center) */
          '<g transform="translate(300,36)">' +
            '<rect x="92" y="352" width="30" height="56" rx="6" fill="#2a1608"/>' +
            '<polygon points="107,0 182,118 32,118" fill="url(#tree1)"/>' +
            '<polygon points="107,76 212,218 2,218" fill="#0f4d2a"/>' +
            '<polygon points="107,168 244,350 -30,350" fill="#0a3a20"/>' +
            /* lights */
            '<circle cx="107" cy="60" r="6" fill="#ffe066"/><circle cx="70" cy="100" r="5" fill="#ff6b81"/><circle cx="145" cy="100" r="5" fill="#5ad1ff"/>' +
            '<circle cx="52" cy="190" r="6" fill="#ff6b81"/><circle cx="160" cy="190" r="6" fill="#ffe066"/><circle cx="107" cy="150" r="5" fill="#5ad1ff"/>' +
            '<circle cx="20" cy="300" r="6" fill="#5ad1ff"/><circle cx="95" cy="260" r="6" fill="#ff6b81"/><circle cx="175" cy="300" r="6" fill="#ffe066"/><circle cx="120" cy="325" r="5" fill="#ff6b81"/>' +
            /* star */
            '<polygon points="107,-42 116,-16 144,-16 122,2 130,28 107,12 84,28 92,2 70,-16 98,-16" fill="#ffe066"/>' +
            '<circle cx="107" cy="-8" r="46" fill="#ffe066" opacity=".18"/>' +
            /* warm glow at base */
            '<ellipse cx="107" cy="360" rx="170" ry="42" fill="#ffb457" opacity=".10"/>' +
          '</g>' +
          /* smaller tree right */
          '<g transform="translate(1040,220) scale(0.62)">' +
            '<rect x="92" y="352" width="30" height="56" rx="6" fill="#2a1608"/>' +
            '<polygon points="107,0 182,118 32,118" fill="url(#tree1)"/>' +
            '<polygon points="107,76 212,218 2,218" fill="#0f4d2a"/>' +
            '<polygon points="107,168 244,350 -30,350" fill="#0a3a20"/>' +
            '<circle cx="90" cy="120" r="7" fill="#ffe066"/><circle cx="130" cy="220" r="7" fill="#ff6b81"/><circle cx="60" cy="300" r="7" fill="#5ad1ff"/>' +
            '<polygon points="107,-40 116,-14 144,-14 122,4 130,30 107,14 84,30 92,4 70,-14 98,-14" fill="#ffe066"/>' +
            '<circle cx="107" cy="-6" r="40" fill="#ffe066" opacity=".16"/>' +
          '</g>' +
        '</svg>' +
      '</div></div>' +

      /* FG — blurred bokeh + pine branches (strong DOP foreground) */
      '<div class="layer fg"><div class="plx" data-f="0.34" data-xf="0.05">' +
        '<div class="bokeh"></div>' +
        '<svg class="branch l" viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg"><path d="M0 30 Q90 60 150 110 Q100 120 40 90 Q110 140 190 160 Q120 180 30 150 L0 200 Z" fill="#04070f"/></svg>' +
        '<svg class="branch r" viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg"><path d="M0 30 Q90 60 150 110 Q100 120 40 90 Q110 140 190 160 Q120 180 30 150 L0 200 Z" fill="#04070f"/></svg>' +
      '</div></div>' +

      /* snow: back small (slow) + front bokeh snow (fast, blurred = DOF) */
      '<div class="snow back"></div><div class="snow front"></div>' +

      /* sleigh far */
      '<svg class="sleigh" viewBox="0 0 140 70" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M12 44 Q34 34 62 39 L96 39 Q112 34 124 41 L118 48 L24 48 Z" fill="#0b1226"/>' +
        '<path d="M24 48 Q18 58 30 58 L108 58 Q118 58 114 50" stroke="#aab7d4" stroke-width="2.2" fill="none"/>' +
        '<circle cx="62" cy="27" r="8" fill="#d8a3a3"/><path d="M54 25 Q62 14 70 25 Z" fill="#8f1d1d"/><circle cx="70" cy="19" r="2.8" fill="#e2e8f0"/>' +
        '<path d="M100 34 Q118 22 130 32" stroke="#9aa7c4" stroke-width="2.2" fill="none"/>' +
      '</svg>' +
      '<div class="veil"></div>';

    document.body.appendChild(bg);
    parallax(bg);
  }

  /* depth parallax on scroll + pointer */
  function parallax(bg) {
    const items = [];
    bg.querySelectorAll('.plx').forEach(function (el) {
      items.push({ el: el, f: parseFloat(el.dataset.f || 0.1), xf: parseFloat(el.dataset.xf || 0.02) });
    });
    let sy = 0, mx = 0, my = 0, ticking = false;
    function apply() {
      items.forEach(function (it) {
        it.el.style.transform = 'translate3d(' + (mx * it.xf * 20).toFixed(2) + 'px,' + ((sy * it.f) + (my * it.xf * 14)).toFixed(2) + 'px,0)';
      });
      ticking = false;
    }
    function req() { if (!ticking) { ticking = true; requestAnimationFrame(apply); } }
    window.addEventListener('scroll', function () { sy = window.scrollY || 0; req(); }, { passive: true });
    window.addEventListener('pointermove', function (e) {
      mx = (e.clientX / window.innerWidth - 0.5) * 2;
      my = (e.clientY / window.innerHeight - 0.5) * 2;
      req();
    });
    apply();
  }

  /* ======= Game cascade (original games 3D ring) ======= */
  function svgCover(name, seed) {
    const pal = [['#5b21b6','#be185d'],['#0e7490','#15803d'],['#b45309','#b91c1c'],['#4338ca','#0284c7'],['#9d174d','#6d28d9']];
    const p = pal[(seed || 0) % pal.length];
    const t = String(name || 'Game').slice(0, 10).toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '"/></linearGradient></defs>' +
      '<rect width="240" height="300" fill="url(#g)"/>' +
      '<circle cx="190" cy="70" r="90" fill="rgba(255,255,255,.12)"/>' +
      '<circle cx="40" cy="250" r="90" fill="rgba(0,0,0,.2)"/>' +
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
      const x = Math.sin(a) * radius, z = Math.cos(a) * radius;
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
        const slug = encodeURIComponent(g.slug_resolved || g.slug || (g.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'));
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
