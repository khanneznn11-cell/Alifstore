'use strict';
(function () {
  const state = { games: [], products: [], faqs: [], activeDevice: 'all', currentProduct: null, rate: 84 };
  const $ = id => document.getElementById(id);
  const esc = s => (window.esc ? window.esc(s) : String(s == null ? '' : s));
  const money = v => (window.money ? window.money(v) : '$' + Number(v || 0));
  const inr = v => '≈₹' + Math.round(Number(v || 0) * state.rate);

  function svgCover(name, seed) {
    const pal = [['#5b21b6','#be185d'],['#0e7490','#15803d'],['#b45309','#b91c1c'],['#4338ca','#0284c7'],['#9d174d','#6d28d9']];
    const p = pal[(seed || 0) % pal.length];
    const t = String(name || 'Game').slice(0, 10).toUpperCase().replace(/[<>&]/g, '');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p[0] + '"/><stop offset="1" stop-color="' + p[1] + '"/></linearGradient></defs>' +
      '<rect width="320" height="200" fill="url(#g)"/>' +
      '<circle cx="260" cy="40" r="60" fill="rgba(255,255,255,.14)"/>' +
      '<text x="160" y="112" font-family="Inter,Arial" font-size="24" font-weight="900" fill="#fff" text-anchor="middle">' + t + '</text></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  function coverOf(g, i) { return g.cover_resolved || g.cover || g.icon || svgCover(g.name, i); }

  function deviceOf(p) {
    const t = ((p.name || '') + ' ' + (p.description || '')).toLowerCase();
    if (t.includes('ios') || t.includes('iphone')) return 'ios';
    if (t.includes('android') || t.includes('apk')) return 'android';
    if (t.includes('pc') || t.includes('steam') || t.includes('windows')) return 'pc';
    return 'all';
  }
  function minPriceOf(list) {
    const arr = [];
    list.forEach(p => (p.plans || []).forEach(pl => arr.push(Number(pl.price) || 0)));
    return arr.length ? Math.min.apply(null, arr) : 0;
  }

  function planPills(p) {
    if (!p.plans || !p.plans.length) return '';
    return '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">' +
      p.plans.slice(0, 4).map(pl =>
        '<span style="font-size:9px;padding:2px 7px;border-radius:999px;background:rgba(56,189,248,.12);border:1px solid rgba(56,189,248,.3);color:#7dd3fc;font-weight:700">' +
        esc(pl.name) + ' ' + money(pl.price) + '</span>'
      ).join('') + '</div>';
  }

  async function loadSiteInfo() {
    try {
      const c = await (await fetch('/api/site-info')).json();
      if (c.logo) {
        const img = $('siteLogoImg'), tile = $('siteLogoTile');
        if (img && tile) { img.src = c.logo; img.classList.remove('hidden'); tile.classList.add('hidden'); }
      }
      if (c.hero_title && $('heroTitle')) $('heroTitle').innerHTML = esc(c.hero_title);
      if (c.hero_subtitle && $('heroSub')) $('heroSub').textContent = c.hero_subtitle;
      if (c.hero_image && $('heroImg')) { $('heroImg').src = c.hero_image; $('heroImg').classList.remove('hidden'); }
      if (c.telegram && $('heroTelegram')) $('heroTelegram').href = c.telegram;
      const mq = document.querySelector('.animate-marquee');
      if (mq) {
        const list = (c.announcements && c.announcements.length) ? c.announcements : [c.announcement || 'Instant Delivery · 100% Undetected · Use ALIF10 for 10% OFF'];
        const html = list.map(a => '<span><i class="fa-solid fa-snowflake"></i> ' + esc(a) + '</span>').join('');
        mq.innerHTML = html + html;
      }
    } catch (e) {}
  }

  async function loadAll() {
    let games = [], products = [];
    try { games = await (await fetch('/api/games')).json(); } catch (e) {}
    if (!Array.isArray(games)) games = [];
    try {
      const pr = await (await fetch('/api/products?limit=100')).json();
      if (Array.isArray(pr)) products = pr;
      else if (pr && Array.isArray(pr.products)) products = pr.products;
    } catch (e) {}
    try { const c = await (await fetch('/api/currency')).json(); state.rate = Number(c.usd_to_inr) || 84; } catch (e) {}
    state.games = games;
    state.products = products;
    if ($('statGames')) $('statGames').textContent = games.length;
    if ($('statCheats')) $('statCheats').textContent = products.length;
    renderGames();
    renderCheats();
  }

  function renderGames() {
    const grid = $('gameGrid'); if (!grid) return;
    if (!state.games.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-gamepad"></i>No games yet — add from Admin</div>';
      return;
    }
    grid.innerHTML = state.games.map(function (g, i) {
      const list = state.products.filter(p => (p.category || '').toLowerCase() === (g.name || '').toLowerCase() || p.game_id === g.id);
      const min = minPriceOf(list);
      const cover = coverOf(g, i);
      const slug = g.slug || (g.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return '<div class="game-tile" onclick="location.href=\'/game.html?slug=' + encodeURIComponent(slug) + '\'">' +
        '<img class="gt-bg" src="' + esc(cover) + '" alt="' + esc(g.name) + '" onerror="this.style.display=\'none\'">' +
        '<div class="gt-grad"></div>' +
        '<span class="gt-undet"><span class="d"></span> UNDETECTED</span>' +
        '<div class="gt-info">' +
          '<p class="gt-name">' + esc(g.name) + '</p>' +
          '<p class="gt-count">' + list.length + (list.length === 1 ? ' product' : ' products') + '</p>' +
          '<p class="gt-from">from <span class="gt-price">' + (min ? money(min) : '—') + '</span></p>' +
        '</div></div>';
    }).join('');
  }

  window.renderCheats = function () {
    const inp = $('searchInput');
    const q = (inp ? inp.value : '').toLowerCase().trim();
    const chips = $('filterChips');
    if (chips) {
      const devs = [['All','all'],['iOS','ios'],['Android','android'],['PC','pc']];
      chips.innerHTML = devs.map(d => '<button class="chip-btn ' + (state.activeDevice === d[1] ? 'active' : '') + '" onclick="setDevice(\'' + d[1] + '\')">' + d[0] + '</button>').join('');
    }
    const filtered = state.products.filter(p => {
      const devOk = state.activeDevice === 'all' || deviceOf(p) === state.activeDevice || deviceOf(p) === 'all';
      const sOk = !q || (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q);
      return devOk && sOk;
    });
    if ($('cheatsCount')) $('cheatsCount').textContent = filtered.length + ' cheats';
    const listEl = $('cheatList');
    if (listEl) {
      listEl.innerHTML = filtered.map(function (p) {
        const min = (p.plans && p.plans.length) ? Math.min.apply(null, p.plans.map(pl => Number(pl.price) || 0)) : 0;
        return '<div class="cheat-card">' +
          '<div style="position:relative;cursor:pointer" onclick="openProduct(' + p.id + ')">' +
          '<img class="cc-img" src="' + esc(p.img || svgCover(p.name, p.id)) + '" onerror="this.onerror=null;this.src=\'' + svgCover(p.name, p.id) + '\'">' +
          '</div>' +
          '<h4 class="cc-title">' + esc(p.name) + '</h4>' +
          '<p class="cc-sub">' + esc(p.category || '') + ' · <span style="color:#4ade80">●</span> Live</p>' +
          '<p class="cc-price">' + (min ? 'From ' + money(min) + ' <span style="font-size:10px;color:var(--text-muted);font-weight:600">' + inr(min) + '</span>' : 'Plans soon') + '</p>' +
          planPills(p) +
          '<button class="btn-primary btn-shine" style="width:100%;margin-top:auto" onclick="openProduct(' + p.id + ')">Buy Now</button>' +
        '</div>';
      }).join('') || '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-magnifying-glass"></i>No cheats found</div>';
    }
    const sr = $('searchResults');
    if (sr) sr.innerHTML = q ? filtered.slice(0, 6).map(p => '<div class="glass" style="padding:12px;border-radius:14px;display:flex;align-items:center;gap:10px;cursor:pointer" onclick="closeSearch();openProduct(' + p.id + ')"><img src="' + esc(p.img || svgCover(p.name, p.id)) + '" style="width:40px;height:40px;border-radius:8px;object-fit:cover"><div style="flex:1;min-width:0"><p style="font-size:12px;font-weight:800">' + esc(p.name) + '</p><p style="font-size:10px;color:var(--text-dim)">' + esc(p.category || '') + '</p></div></div>').join('') : '';
  };
  window.setDevice = d => { state.activeDevice = d; window.renderCheats(); };

  window.openProduct = async function (id) {
    try {
      const p = await window.apiFetch('/api/product/' + id);
      state.currentProduct = p;
      if ($('pmImg')) { $('pmImg').src = p.img || svgCover(p.name, p.id); }
      if ($('pmName')) $('pmName').textContent = p.name;
      if ($('pmGame')) $('pmGame').textContent = p.category || '';
      if ($('pmDesc')) $('pmDesc').textContent = p.description || 'Premium undetected cheat.';
      const rev = p.reviews || [];
      const avg = rev.length ? (rev.reduce((s, r) => s + (r.rating || 0), 0) / rev.length).toFixed(1) : '0.0';
      if ($('pmRating')) $('pmRating').textContent = '⭐ ' + avg + ' / 5.0 (' + rev.length + ' reviews)';
      if ($('pmVideoWrap')) {
        if (p.video) { $('pmVideoWrap').classList.remove('hidden'); $('pmVideo').src = p.video; }
        else $('pmVideoWrap').classList.add('hidden');
      }
      if ($('pmPlans')) {
        $('pmPlans').innerHTML = (p.plans || []).map(pl =>
          '<div style="background:rgba(30,41,59,.5);padding:12px;border-radius:14px;border:1px solid var(--border);margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:13px;font-weight:800">' + esc(pl.name) + '</span><span style="font-size:13px;color:var(--accent);font-weight:900">' + money(pl.price) + ' <span style="font-size:10px;color:var(--text-muted)">' + inr(pl.price) + '</span></span></div>' +
          '<div style="display:flex;gap:8px"><button class="btn-primary btn-shine" style="flex:1;padding:9px;font-size:12px" onclick="buyNow(' + pl.id + ')">Buy Now →</button>' +
          '<button class="btn-ghost" style="padding:9px 14px;font-size:12px" onclick="addToCart(' + pl.id + ')">+ Cart</button></div></div>').join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans yet — add from admin.</p>';
      }
      if ($('pmReviews')) {
        $('pmReviews').innerHTML = rev.map(function (r) {
          const who = r.username || (r.email ? r.email.split('@')[0] : 'User');
          const verified = r.order_id ? ' <span class="badge badge-green" style="font-size:8px;padding:1px 6px">✓</span>' : '';
          return '<div style="background:rgba(30,41,59,.5);padding:10px;border-radius:10px;border:1px solid var(--border);margin-bottom:6px"><p style="font-size:10px;color:var(--text-muted)">' + esc(who) + verified + ' · ' + '★'.repeat(r.rating || 5) + '</p><p style="font-size:12px">' + esc(r.comment || '') + '</p></div>';
        }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No reviews yet.</p>';
      }
      window.openModal('productModal');
    } catch (e) { window.toast(e.message || 'Failed', 'err'); }
  };

  window.buyNow = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try { await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) }); location.href = '/cart.html'; }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.addToCart = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try { await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) }); window.toast('Added to cart', 'ok'); window.loadCartBadge(); }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.toggleWishlist = async function (productId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try { await window.apiFetch('/api/wishlist', { method: 'POST', body: JSON.stringify({ product_id: productId }) }); window.toast('Wishlist updated', 'ok'); }
    catch (e) { window.toast(e.message, 'err'); }
  };
  window.submitReview = async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    const c = $('pmReviewText') ? $('pmReviewText').value.trim() : '';
    if (!c) return window.toast('Write a review', 'err');
    try {
      const r = await window.apiFetch('/api/review', { method: 'POST', body: JSON.stringify({ product_id: state.currentProduct.id, rating: 5, comment: c }) });
      window.toast(r.message || 'Review posted', 'ok');
      if ($('pmReviewText')) $('pmReviewText').value = '';
      window.openProduct(state.currentProduct.id);
    } catch (e) { window.toast(e.message, 'err'); }
  };
  window.openSearch = function () { const o = $('searchOverlay'); if (o) { o.classList.remove('hidden'); const i = $('searchInput'); if (i) i.focus(); } };
  window.closeSearch = function () { const o = $('searchOverlay'); if (o) o.classList.add('hidden'); };
  window.toggleDrawer = window.toggleDrawer || function () {
    const s = $('sidebar'), o = $('sidebarOverlay');
    if (s) s.classList.toggle('open'); if (o) o.classList.toggle('open');
  };

  async function loadUpdates() {
    try {
      const list = await (await fetch('/api/updates')).json();
      const el = $('updatesPreview'); if (!el) return;
      el.innerHTML = (list || []).slice(0, 4).map(u => {
        const st = u.type === 'new_product' ? 'badge-green' : u.type === 'promo' ? 'badge-yellow' : 'badge-blue';
        const lbl = u.type === 'new_product' ? 'NEW' : u.type === 'promo' ? 'PROMO' : 'UPDATE';
        return '<div style="background:var(--bg-glass);border:1px solid var(--border);border-radius:14px;padding:10px 12px 10px 16px;display:flex;gap:12px;align-items:center;position:relative;overflow:hidden">' +
          '<div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--grad-primary)"></div>' +
          '<img src="' + esc(u.img || svgCover(u.title || 'ALIF', 1)) + '" style="width:52px;height:52px;border-radius:12px;object-fit:cover;background:var(--bg-elev)" onerror="this.style.display=\'none\'">' +
          '<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><span class="badge ' + st + '">' + lbl + '</span><span style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(u.title || u.game || '') + '</span></div>' +
          '<p style="font-size:11px;color:var(--text-sec);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(u.note || '') + '</p></div></div>';
      }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No updates yet.</p>';
    } catch (e) {}
  }

  async function loadFaqs() {
    try {
      const list = await (await fetch('/api/faqs')).json();
      const el = $('faqList'); if (!el) return;
      el.innerHTML = (list || []).slice(0, 6).map(function (f) {
        return '<div style="background:var(--bg-glass);border:1px solid var(--border);border-radius:14px;margin-bottom:10px;overflow:hidden">' +
          '<div style="display:flex;align-items:center;gap:10px;padding:14px;cursor:pointer;font-weight:700;font-size:13px" onclick="var b=this.nextElementSibling;b.style.display=b.style.display===\'none\'?\'block\':\'none\'">' +
          '<div style="width:32px;height:32px;border-radius:10px;background:rgba(56,189,248,.15);display:flex;align-items:center;justify-content:center;color:var(--accent);flex-shrink:0"><i class="fa-solid fa-question"></i></div>' +
          '<span style="flex:1">' + esc(f.question) + '</span><i class="fa-solid fa-chevron-down" style="color:var(--text-dim);font-size:12px"></i></div>' +
          '<div style="display:none;padding:0 14px 14px;font-size:12px;color:var(--text-muted);line-height:1.6">' + esc(f.answer) + '</div></div>';
      }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No FAQs yet.</p>';
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (window.initHeaderAuth) window.initHeaderAuth();
    loadSiteInfo();
    loadAll();
    loadUpdates();
    loadFaqs();
  });
})();
