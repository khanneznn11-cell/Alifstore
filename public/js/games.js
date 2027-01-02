'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => (window.esc ? window.esc(s) : String(s == null ? '' : s));
  const money = v => (window.money ? window.money(v) : '$' + Number(v || 0));
  function param(k) { return new URLSearchParams(location.search).get(k); }

  function fallbackCover(name, seed) {
    const pal = [['#5b21b6','#be185d'],['#0e7490','#15803d'],['#b45309','#b91c1c'],['#4338ca','#0284c7']];
    const p = pal[(seed || 0) % pal.length];
    const label = String(name || 'Game').slice(0, 12).replace(/[<>&]/g, '');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><text x="160" y="110" font-family="Inter,Arial" font-size="24" font-weight="900" fill="#fff" text-anchor="middle">' + label + '</text></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  async function resolveGame() {
    const id = param('id');
    const slug = param('slug');
    if (!id && !slug) return null;

    // 1) direct endpoints
    if (id) {
      try { return await window.apiFetch('/api/game-by-id/' + encodeURIComponent(id)); } catch (e) {}
      try { return await window.apiFetch('/api/game/' + encodeURIComponent(id)); } catch (e) {}
    }
    if (slug) {
      try { return await window.apiFetch('/api/game/' + encodeURIComponent(slug)); } catch (e) {}
    }

    // 2) fallback: build from /api/games + /api/products
    try {
      const [gamesRaw, prodRaw] = await Promise.all([
        fetch('/api/games').then(r => r.json()).catch(() => []),
        fetch('/api/products?limit=100').then(r => r.json()).catch(() => null)
      ]);
      const games = Array.isArray(gamesRaw) ? gamesRaw : [];
      let products = [];
      if (Array.isArray(prodRaw)) products = prodRaw;
      else if (prodRaw && Array.isArray(prodRaw.products)) products = prodRaw.products;

      const key = String(id || slug || '').toLowerCase();
      const keySpaced = key.replace(/-/g, ' ');
      const g = games.find(function (x) {
        const s1 = (x.slug_resolved || x.slug || '').toLowerCase();
        const s2 = (x.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const n  = (x.name || '').toLowerCase();
        return String(x.id) === key || s1 === key || s2 === key || n === key || n === keySpaced;
      });
      if (!g) return null;
      const prods = products.filter(function (p) {
        return String(p.game_id) === String(g.id) ||
               (p.category || '').toLowerCase() === (g.name || '').toLowerCase();
      });
      return Object.assign({}, g, { products: prods });
    } catch (e) { return null; }
  }

  async function loadGame() {
    try {
      const g = await resolveGame();
      if (!g) { showError('Game not found'); return; }
      render(g);
      $('gLoading').classList.add('hidden');
      $('gContent').classList.remove('hidden');
    } catch (e) { showError(e.message || 'Game not found'); }
  }

  function showError(msg) {
    $('gLoading').classList.add('hidden');
    const c = $('gContent'); c.classList.remove('hidden');
    c.innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>' + esc(msg) +
      '<div style="margin-top:12px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><a href="/games.html" class="btn-primary btn-shine">Browse Games</a><a href="/index.html" class="btn-ghost">Home</a></div></div>';
  }

  function render(g) {
    const cover = g.cover_resolved || g.cover || g.icon || fallbackCover(g.name, g.id || 1);
    const products = g.products || [];

    const productsHtml = products.length ? products.map(function (p) {
      const plans = (p.plans || []).map(function (pl) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:rgba(0,0,0,.35);border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-top:6px">' +
          '<div><p style="font-size:12px;font-weight:800">' + esc(pl.name) + '</p>' +
          '<p style="font-size:11px;color:var(--yellow);font-weight:900">' + money(pl.price) + '</p></div>' +
          '<div style="display:flex;gap:6px">' +
            '<button class="btn-primary btn-shine" style="padding:7px 12px;font-size:11px" onclick="buyNow(' + pl.id + ')">Buy</button>' +
            '<button class="btn-ghost" style="padding:7px 10px;font-size:11px" onclick="addToCart(' + pl.id + ')">+Cart</button>' +
          '</div></div>';
      }).join('');
      const min = (p.plans && p.plans.length) ? Math.min.apply(null, p.plans.map(pl => Number(pl.price) || 0)) : 0;
      return '<div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:16px;padding:12px">' +
        '<div style="display:flex;gap:10px;margin-bottom:8px">' +
          '<img src="' + esc(p.img || fallbackCover(p.name, p.id)) + '" style="width:56px;height:56px;border-radius:12px;object-fit:cover;background:var(--bg-elev)" onerror="this.style.display=\'none\'">' +
          '<div style="flex:1;min-width:0">' +
            '<p style="font-size:13px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.name) + '</p>' +
            '<p style="font-size:11px;color:var(--text-muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(p.description || 'Premium cheat') + '</p>' +
            '<button style="font-size:10px;color:var(--accent);font-weight:800;margin-top:4px;background:none;border:0" onclick="location.href=\'/product-details.html?id=' + p.id + '\'">Details →</button>' +
          '</div>' +
          '<div style="text-align:right;font-size:11px;font-weight:800;color:var(--accent)">' + (min ? 'from ' + money(min) : '') + '</div>' +
        '</div>' + (plans || '<p style="font-size:11px;color:var(--text-dim)">No plans yet — add from admin.</p>') + '</div>';
    }).join('') : '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-box-open"></i>No products yet for this game</div>';

    $('gContent').innerHTML =
      '<section style="position:relative;border-radius:24px;overflow:hidden;margin-bottom:20px;height:220px;background:#0b1220">' +
        '<img src="' + esc(cover) + '" alt="' + esc(g.name) + '" style="width:100%;height:100%;object-fit:cover;opacity:.7" onerror="this.style.display=\'none\'">' +
        '<div style="position:absolute;inset:0;background:linear-gradient(to top, rgba(3,6,15,.96) 8%, rgba(3,6,15,.4) 60%, rgba(3,6,15,.7) 100%)"></div>' +
        '<div style="position:absolute;left:20px;right:20px;bottom:20px">' +
          '<span class="badge badge-green" style="margin-bottom:8px">● Undetected</span>' +
          '<h1 style="font-size:26px;font-weight:900;text-transform:uppercase;line-height:1.1;color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.8)">' + esc(g.name) + '</h1>' +
          '<p style="font-size:11px;color:#cbd5e1;margin-top:4px">' + products.length + ' product' + (products.length === 1 ? '' : 's') + ' available</p>' +
        '</div>' +
      '</section>' +
      (g.description ? '<section class="glass-strong" style="border-radius:16px;padding:16px;margin-bottom:20px"><p style="font-size:13px;color:var(--text-sec);line-height:1.6">' + esc(g.description) + '</p></section>' : '') +
      '<section style="margin-bottom:24px">' +
        '<h2 style="font-size:16px;font-weight:900;margin-bottom:12px">Available Products</h2>' +
        '<div style="display:grid;grid-template-columns:repeat(1,1fr);gap:12px">' + productsHtml + '</div>' +
      '</section>' +
      '<div style="text-align:center"><a href="/games.html" class="btn-ghost" style="padding:10px 18px"><i class="fa-solid fa-arrow-left"></i> All Games</a></div>';
  }

  window.buyNow = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); return; }
    try { await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) }); location.href = '/cart.html'; }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.addToCart = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try { await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) }); window.toast('Added to cart', 'ok'); window.loadCartBadge(); }
    catch (e) { window.toast(e.message, 'err'); }
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (window.initHeaderAuth) window.initHeaderAuth();
    loadGame();
  });
})();
