// ALIF STORE — homepage logic
(function () {
  'use strict';

  const state = {
    games: [],
    products: [],
    faqs: [],
    activeDevice: 'all',
    currentProduct: null
  };

  // ---------- helpers ----------
  function detectDevice(p) {
    const t = ((p.name || '') + ' ' + (p.description || '')).toLowerCase();
    if (t.indexOf('ios') > -1 || t.indexOf('iphone') > -1) return 'ios';
    if (t.indexOf('android') > -1 || t.indexOf('mod apk') > -1) return 'android';
    if (t.indexOf('pc') > -1 || t.indexOf('steam') > -1 || t.indexOf('windows') > -1) return 'pc';
    return 'all';
  }

  function productsOfGame(name) {
    return state.products.filter(function (p) {
      return (p.category || '').toLowerCase() === (name || '').toLowerCase();
    });
  }

  function minPriceOf(list) {
    const arr = [];
    list.forEach(function (p) {
      (p.plans || []).forEach(function (pl) { arr.push(Number(pl.price) || 0); });
    });
    return arr.length ? Math.min.apply(null, arr) : 0;
  }

  // ---------- load site info ----------
  async function loadSiteInfo() {
    try {
      const c = await (await fetch('/api/site-info')).json();
      if (c.logo) {
        const img = document.getElementById('siteLogoImg');
        const tile = document.getElementById('siteLogoTile');
        if (img && tile) { img.src = c.logo; img.classList.remove('hidden'); tile.classList.add('hidden'); }
      }
      if (c.hero_title) document.getElementById('heroTitle').innerHTML = window.esc(c.hero_title);
      if (c.hero_subtitle) document.getElementById('heroSub').textContent = c.hero_subtitle;
      if (c.hero_image) {
        const hi = document.getElementById('heroImg');
        if (hi) { hi.src = c.hero_image; hi.classList.remove('hidden'); }
      }
      if (c.telegram) {
        const tg = document.getElementById('heroTelegram');
        if (tg) tg.href = c.telegram;
      }
      // announcements
      const mq = document.querySelector('.animate-marquee');
      if (mq) {
        const list = (c.announcements && c.announcements.length)
          ? c.announcements
          : [c.announcement || 'Instant Delivery · 100% Undetected · Use ALIF10 for 10% OFF'];
        const html = list.map(function (a) {
          return '<span><i class="fa-solid fa-bolt"></i> ' + window.esc(a) + '</span>';
        }).join('');
        mq.innerHTML = html + html;
      }
    } catch (e) {}
  }

  // ---------- load games + products ----------
  async function loadAll() {
    document.getElementById('gameGrid').innerHTML =
      '<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line"></div></div>' +
      '<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line"></div></div>';
    document.getElementById('cheatList').innerHTML = window.skeletonCards(4);

    try {
      const [games, prodResp] = await Promise.all([
        fetch('/api/games').then(r => r.json()),
        fetch('/api/products?limit=100').then(r => r.json())
      ]);
      state.games    = Array.isArray(games) ? games : [];
      state.products = (prodResp && prodResp.products) ? prodResp.products : (Array.isArray(prodResp) ? prodResp : []);
      document.getElementById('statGames').textContent  = state.games.length || '—';
      document.getElementById('statCheats').textContent = state.products.length || '—';
      renderGames();
      renderFeatured();
      renderCheats();
    } catch (e) {
      document.getElementById('gameGrid').innerHTML =
        '<div class="glass" style="padding:16px;border-radius:14px;grid-column:1/-1;text-align:center">' +
        '<p style="font-size:12px;color:#fca5a5;margin-bottom:8px">Could not load</p>' +
        '<button class="btn-primary btn-shine" onclick="location.reload()">Retry</button>' +
        '</div>';
    }
  }

  // ---------- render games grid ----------
  function renderGames() {
    if (!state.games.length) {
      document.getElementById('gameGrid').innerHTML =
        '<p style="font-size:12px;color:var(--text-dim);grid-column:1/-1">No games yet.</p>';
      return;
    }
    document.getElementById('gameGrid').innerHTML = state.games.map(function (g, i) {
      const list = productsOfGame(g.name);
      const min  = minPriceOf(list);
      const cover = g.cover_resolved || g.cover || g.icon || ((list.find(function (p) { return p.img; }) || {}).img) || window.FALLBACK_IMG;
      return '<div class="game-tile" onclick="openGame(' + i + ')">' +
        '<img class="gt-bg" src="' + window.esc(cover) + '" alt="' + window.esc(g.name) + '" onerror="this.style.display=\'none\'">' +
        '<div class="gt-grad"></div>' +
        '<span class="gt-undet"><span class="d"></span> UNDETECTED</span>' +
        '<div class="gt-info">' +
          '<p class="gt-name">' + window.esc(g.name) + '</p>' +
          '<p class="gt-count">' + list.length + (list.length === 1 ? ' product' : ' products') + '</p>' +
          '<p class="gt-from">from <span class="gt-price">' + (min ? window.money(min) : '—') + '</span></p>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // ---------- render featured / trending / new rows ----------
  function renderFeatured() {
    const trending = state.products.filter(function (p) { return p.trending; }).slice(0, 8);
    const featured = state.products.filter(function (p) { return p.featured; }).slice(0, 8);
    const newest   = state.products.slice(0, 8);

    fillRow('trendingRow', trending.length ? trending : newest.slice(0, 6));
    fillRow('featuredRow', featured.length ? featured : state.products.slice(0, 6));
    fillRow('newRow', newest);
  }

  function fillRow(rowId, items) {
    const el = document.getElementById(rowId);
    if (!el) return;
    if (!items || !items.length) {
      el.parentElement.querySelector('.section').classList.add('hidden');
      return;
    }
    el.innerHTML = items.map(function (p) {
      const min = (p.plans && p.plans.length)
        ? Math.min.apply(null, p.plans.map(function (pl) { return Number(pl.price) || 0; }))
        : 0;
      return '<div class="cheat-card">' +
        '<div style="position:relative;cursor:pointer" onclick="openProduct(' + p.id + ')">' +
          window.imgTag(p.img, p.name, 'cc-img') +
        '</div>' +
        '<h4 class="cc-title">' + window.esc(p.name) + '</h4>' +
        '<p class="cc-sub">' + window.esc(p.category || '') + ' · <span style="color:#4ade80">●</span> Live</p>' +
        '<p class="cc-price">' + (min ? 'From ' + window.money(min) : 'Contact') + '</p>' +
        '<button class="btn-primary btn-shine" style="width:100%;margin-top:auto" onclick="openProduct(' + p.id + ')">Buy Now</button>' +
      '</div>';
    }).join('');
  }

  // ---------- cheats list with filters + search ----------
  window.renderCheats = function () {
    const searchInput = document.getElementById('searchInput');
    const search = (searchInput && searchInput.value || '').toLowerCase();

    const devs = [['All', 'all'], ['iOS', 'ios'], ['Android', 'android'], ['PC', 'pc']];
    document.getElementById('filterChips').innerHTML = devs.map(function (d) {
      return '<button class="chip-btn ' + (state.activeDevice === d[1] ? 'active' : '') +
        '" onclick="setDevice(\'' + d[1] + '\')">' + d[0] + '</button>';
    }).join('');

    const filtered = state.products.filter(function (p) {
      const devMatch = state.activeDevice === 'all' ||
                       detectDevice(p) === state.activeDevice ||
                       detectDevice(p) === 'all';
      const sMatch = !search ||
                     (p.name || '').toLowerCase().indexOf(search) > -1 ||
                     (p.category || '').toLowerCase().indexOf(search) > -1;
      return devMatch && sMatch;
    });

    document.getElementById('cheatsCount').textContent = filtered.length + ' cheats';
    document.getElementById('cheatList').innerHTML = filtered.map(function (p) {
      const min = (p.plans && p.plans.length)
        ? Math.min.apply(null, p.plans.map(function (pl) { return Number(pl.price) || 0; }))
        : 0;
      return '<div class="cheat-card">' +
        '<div style="position:relative;cursor:pointer" onclick="openProduct(' + p.id + ')">' +
          window.imgTag(p.img, p.name, 'cc-img') +
          '<button onclick="event.stopPropagation();toggleWishlist(' + p.id + ')" ' +
            'style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,.55);width:32px;height:32px;border-radius:50%;color:#f8fafc">' +
            '<i class="fa-solid fa-heart" style="font-size:12px"></i>' +
          '</button>' +
        '</div>' +
        '<h4 class="cc-title">' + window.esc(p.name) + '</h4>' +
        '<p class="cc-sub">' + window.esc(p.category || '') + ' · <span style="color:#4ade80">●</span> Live</p>' +
        '<p class="cc-price">' + (min ? 'From ' + window.money(min) : 'Contact') + '</p>' +
        '<button class="btn-primary btn-shine" style="width:100%;margin-top:auto" onclick="openProduct(' + p.id + ')">Buy Now</button>' +
      '</div>';
    }).join('') || '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-magnifying-glass"></i>No cheats found</div>';

    // search results
    const sr = document.getElementById('searchResults');
    if (sr) {
      sr.innerHTML = search ? filtered.slice(0, 6).map(function (p) {
        return '<div class="glass" style="padding:12px;border-radius:14px;display:flex;align-items:center;gap:10px;cursor:pointer" ' +
          'onclick="closeSearch();openProduct(' + p.id + ')">' +
          window.imgTag(p.img, p.name, 'w-10 h-10') +
          '<div style="flex:1;min-width:0"><p style="font-size:12px;font-weight:800">' + window.esc(p.name) + '</p>' +
          '<p style="font-size:10px;color:var(--text-dim)">' + window.esc(p.category || '') + '</p></div></div>';
      }).join('') : '';
    }
  };

  window.setDevice = function (d) { state.activeDevice = d; window.renderCheats(); };

  // ---------- open game modal ----------
  window.openGame = async function (i) {
    const g = state.games[i];
    if (!g) return;
    const list = productsOfGame(g.name);
    const cover = g.cover_resolved || g.cover || g.icon ||
                  ((list.find(function (p) { return p.img; }) || {}).img) ||
                  window.FALLBACK_IMG;

    const cv = document.getElementById('gmCover');
    cv.onerror = function () { cv.onerror = null; cv.src = window.FALLBACK_IMG; };
    cv.src = cover;

    document.getElementById('gmName').textContent = g.name;
    document.getElementById('gmCount').textContent = list.length;

    document.getElementById('gmCheats').innerHTML = list.length ? list.map(function (p) {
      const plans = (p.plans || []).map(function (pl) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;' +
          'background:rgba(0,0,0,.35);border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-top:6px">' +
          '<div><p style="font-size:12px;font-weight:800">' + window.esc(pl.name) + '</p>' +
          '<p style="font-size:11px;color:var(--yellow);font-weight:900">' + window.money(pl.price) + '</p></div>' +
          '<div style="display:flex;gap:6px">' +
            '<button class="btn-primary btn-shine" style="padding:7px 12px;font-size:11px" onclick="buyNow(' + pl.id + ')">Buy</button>' +
            '<button class="btn-ghost" style="padding:7px 10px;font-size:11px" onclick="addToCart(' + pl.id + ')">+Cart</button>' +
          '</div></div>';
      }).join('');
      return '<div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:14px;padding:10px">' +
        '<div style="display:flex;gap:8px;margin-bottom:8px">' +
          window.imgTag(p.img, p.name, '') +
          '<div style="flex:1;min-width:0">' +
            '<p style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(p.name) + '</p>' +
            '<p style="font-size:10px;color:var(--text-muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + window.esc(p.description || 'Premium cheat') + '</p>' +
            '<button style="font-size:10px;color:var(--accent);font-weight:800;margin-top:4px" onclick="closeModal(\'gameModal\');openProduct(' + p.id + ')">Details →</button>' +
          '</div>' +
        '</div>' + plans +
      '</div>';
    }).join('') : '<p style="font-size:12px;color:var(--text-dim)">No cheats in this game yet.</p>';

    document.getElementById('gmVideos').innerHTML = '';
    window.openModal('gameModal');

    try {
      const v = await (await fetch('/api/videos/' + encodeURIComponent(g.name))).json();
      if (v && v.length) {
        document.getElementById('gmVideos').innerHTML =
          '<h4 style="font-size:12px;font-weight:800;margin-bottom:8px">' +
          '<i class="fa-solid fa-video" style="color:var(--purple)"></i> ' + window.esc(g.name) + ' videos</h4>' +
          v.map(function (x, idx) {
            return '<div class="vid-card" id="vid_' + idx + '" style="background:var(--bg-glass);border:1px solid var(--border);border-radius:14px;overflow:hidden;margin-bottom:8px">' +
              '<div style="display:flex;align-items:center;gap:10px;padding:10px;cursor:pointer" onclick="toggleVid(' + idx + ')">' +
              '<div style="width:36px;height:36px;border-radius:10px;background:rgba(139,92,246,.18);display:flex;align-items:center;justify-content:center;color:#a78bfa"><i class="fa-solid fa-play"></i></div>' +
              '<div style="flex:1;min-width:0"><p style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(x.title) + '</p>' +
              '<p style="font-size:10px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(x.subtitle || 'Click to watch') + '</p></div>' +
              '<i class="fa-solid fa-chevron-down" style="color:var(--text-dim)"></i></div>' +
              '<div class="vid-body" style="display:none;padding:0 10px 10px"><video src="' + window.esc(x.video_url) + '" controls playsinline preload="none" style="width:100%;border-radius:10px;background:#000"></video></div>' +
            '</div>';
          }).join('');
      }
    } catch (e) {}
  };

  window.toggleVid = function (idx) {
    const all = document.querySelectorAll('#gmVideos .vid-card');
    all.forEach(function (c) {
      const body = c.querySelector('.vid-body');
      if (c.id !== 'vid_' + idx) body.style.display = 'none';
    });
    const el = document.getElementById('vid_' + idx);
    if (!el) return;
    const body = el.querySelector('.vid-body');
    body.style.display = body.style.display === 'none' ? 'block' : 'none';
  };

  // ---------- open product modal ----------
  window.openProduct = async function (id) {
    try {
      const p = await window.apiFetch('/api/product/' + id);
      state.currentProduct = p;

      document.getElementById('pmImg').src = p.img || window.FALLBACK_IMG;
      document.getElementById('pmName').textContent = p.name;
      document.getElementById('pmGame').textContent = p.category || '';
      document.getElementById('pmDesc').textContent = p.description || 'Premium undetected cheat with full features.';

      const avg = (p.reviews && p.reviews.length)
        ? (p.reviews.reduce(function (s, r) { return s + (r.rating || 0); }, 0) / p.reviews.length).toFixed(1)
        : '0.0';
      document.getElementById('pmRating').textContent =
        '⭐ ' + avg + ' / 5.0 (' + (p.reviews ? p.reviews.length : 0) + ' reviews)';

      const vw = document.getElementById('pmVideoWrap');
      if (p.video) {
        vw.classList.remove('hidden');
        document.getElementById('pmVideo').src = p.video;
      } else {
        vw.classList.add('hidden');
      }

      document.getElementById('pmPlans').innerHTML = (p.plans || []).map(function (pl) {
        return '<div style="background:rgba(30,41,59,.5);padding:12px;border-radius:14px;border:1px solid var(--border);margin-bottom:8px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
            '<span style="font-size:13px;font-weight:800">' + window.esc(pl.name) + '</span>' +
            '<span style="font-size:13px;color:var(--accent);font-weight:900">' + window.money(pl.price) + '</span>' +
          '</div>' +
          '<div style="display:flex;gap:8px">' +
            '<button class="btn-primary btn-shine" style="flex:1;padding:9px;font-size:12px" onclick="buyNow(' + pl.id + ')">Buy Now →</button>' +
            '<button class="btn-ghost" style="padding:9px 14px;font-size:12px" onclick="addToCart(' + pl.id + ')">+ Cart</button>' +
          '</div></div>';
      }).join('');

      document.getElementById('pmReviews').innerHTML = (p.reviews || []).map(function (r) {
        return '<div style="background:rgba(30,41,59,.5);padding:10px;border-radius:10px;border:1px solid var(--border);margin-bottom:6px">' +
          '<p style="font-size:10px;color:var(--text-muted)">' + window.esc(r.username || 'User') + ' · ' + '★'.repeat(r.rating || 5) + '</p>' +
          '<p style="font-size:12px;color:var(--text-sec)">' + window.esc(r.comment || '') + '</p></div>';
      }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No reviews yet.</p>';

      window.openModal('productModal');
    } catch (e) {
      window.toast(e.message, 'err');
    }
  };

  window.buyNow = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try {
      await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) });
      location.href = '/cart.html?plan=' + planId + '&buy=1';
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.addToCart = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try {
      await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) });
      window.toast('Added to cart', 'ok');
      window.loadCartBadge();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.toggleWishlist = async function (productId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    try {
      await window.apiFetch('/api/wishlist', { method: 'POST', body: JSON.stringify({ product_id: productId }) });
      window.toast('Wishlist updated', 'ok');
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.submitReview = async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    const c = document.getElementById('pmReviewText').value.trim();
    if (!c) return window.toast('Write a review', 'err');
    try {
      const r = await window.apiFetch('/api/review', {
        method: 'POST',
        body: JSON.stringify({ product_id: state.currentProduct.id, rating: 5, comment: c })
      });
      window.toast(r.message || 'Review posted', 'ok');
      document.getElementById('pmReviewText').value = '';
      window.openProduct(state.currentProduct.id);
    } catch (e) { window.toast(e.message, 'err'); }
  };

  // ---------- search ----------
  window.openSearch = function () {
    document.getElementById('searchOverlay').classList.remove('hidden');
    document.getElementById('searchInput').focus();
  };
  window.closeSearch = function () {
    document.getElementById('searchOverlay').classList.add('hidden');
  };

  // ---------- load updates ----------
  async function loadUpdates() {
    try {
      const list = await (await fetch('/api/updates')).json();
      document.getElementById('updatesPreview').innerHTML = (list || []).slice(0, 4).map(function (u) {
        const st  = u.type === 'new_product' ? 'badge-green' : u.type === 'promo' ? 'badge-yellow' : 'badge-blue';
        const lbl = u.type === 'new_product' ? 'NEW' : u.type === 'promo' ? 'PROMO' : 
        return '<div style="background:var(--bg-glass);border:1px solid var(--border);border-radius:14px;padding:10px 12px 10px 16px;display:flex;gap:12px;align-items:center;position:relative;overflow:hidden">' +
          '<div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--grad-primary)"></div>' +
          window.imgTag(u.img, u.title, 'upd-thumb') +
          '<div style="flex:1;min-width:0">' +
            '<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">' +
              '<span class="badge ' + st + '">' + lbl + '</span>' +
              '<span style="font-size:12px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(u.title || u.game) + '</span>' +
            '</div>' +
            '<p style="font-size:11px;color:var(--text-sec);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + window.esc(u.note || '') + '</p>' +
          '</div></div>';
      }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No updates yet.</p>';
    } catch (e) {}
  }

  // ---------- load faqs ----------
  async function loadFaqs() {
    try {
      const list = await (await fetch('/api/faqs')).json();
      document.getElementById('faqList').innerHTML = (list || []).slice(0, 6).map(function (f, i) {
        return '<div class="faq-item" id="faq_' + i + '" style="background:var(--bg-glass);border:1px solid var(--border);border-radius:14px;margin-bottom:10px;overflow:hidden">' +
          '<div style="display:flex;align-items:center;gap:10px;padding:14px;cursor:pointer;font-weight:700;font-size:13px" onclick="toggleFaq(' + i + ')">' +
            '<div style="width:32px;height:32px;border-radius:10px;background:rgba(56,189,248,.15);display:flex;align-items:center;justify-content:center;color:var(--accent);flex-shrink:0"><i class="fa-solid fa-question"></i></div>' +
            '<span style="flex:1">' + window.esc(f.question) + '</span>' +
            '<i class="fa-solid fa-chevron-down" style="color:var(--text-dim);font-size:12px"></i>' +
          '</div>' +
          '<div class="faq-body" style="display:none;padding:0 14px 14px;font-size:12px;color:var(--text-muted);line-height:1.6">' + window.esc(f.answer) + '</div>' +
        '</div>';
      }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No FAQs yet.</p>';
    } catch (e) {}
  }

  window.toggleFaq = function (i) {
    const el = document.getElementById('faq_' + i);
    if (!el) return;
    const body = el.querySelector('.faq-body');
    body.style.display = body.style.display === 'none' ? 'block' : 'none';
  };

  // ---------- drawer (mobile menu) ----------
  window.toggleDrawer = function () {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebarOverlay').classList.toggle('open');
  };

  // ---------- boot ----------
  document.addEventListener('DOMContentLoaded', function () {
    window.initHeaderAuth();
    loadSiteInfo();
    loadAll();
    loadUpdates();
    loadFaqs();
    window.initReveal();
  });
})();
