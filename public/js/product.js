// ALIF STORE — product details page
(function () {
  'use strict';

  const state = { product: null, gallery: [], activeImg: 0 };
  function el(id) { return document.getElementById(id); }
  function param(k) { return new URLSearchParams(location.search).get(k); }

  async function loadProduct() {
    const id = param('id');
    if (!id) { el('pdContent').innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>No product specified</div>'; el('pdLoading').classList.add('hidden'); el('pdContent').classList.remove('hidden'); return; }
    try {
      const p = await window.apiFetch('/api/product/' + id);
      state.product = p;
      // gallery
      let g = [];
      try { g = Array.isArray(p.gallery) ? p.gallery : JSON.parse(p.gallery || '[]'); } catch (e) {}
      if (p.img) g = [p.img, ...g.filter(function (x) { return x !== p.img; })];
      state.gallery = g.length ? g : [window.FALLBACK_IMG];
      state.activeImg = 0;
      renderProduct();
      el('pdLoading').classList.add('hidden');
      el('pdContent').classList.remove('hidden');
    } catch (e) {
      el('pdLoading').classList.add('hidden');
      el('pdContent').classList.remove('hidden');
      el('pdContent').innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>' + window.esc(e.message || 'Product not found') + '<div style="margin-top:12px"><a href="/index.html" class="btn-primary btn-shine">Back to Home</a></div></div>';
    }
  }

  function renderProduct() {
    const p = state.product;
    let platforms = [];
    try { platforms = Array.isArray(p.platforms) ? p.platforms : JSON.parse(p.platforms || '[]'); } catch (e) {}
    let tags = [];
    try { tags = Array.isArray(p.tags) ? p.tags : JSON.parse(p.tags || '[]'); } catch (e) {}

    const avg = (p.reviews && p.reviews.length)
      ? (p.reviews.reduce(function (s, r) { return s + (r.rating || 0); }, 0) / p.reviews.length).toFixed(1)
      : '0.0';

    const galleryHtml = state.gallery.length > 1
      ? '<div class="pd-gallery">' + state.gallery.map(function (src, i) {
          return '<img src="' + window.esc(src) + '" class="' + (i === state.activeImg ? 'active' : '') + '" onclick="swapImg(' + i + ')" onerror="this.style.display=\'none\'">';
        }).join('') + '</div>'
      : '';

    const plansHtml = (p.plans || []).map(function (pl) {
      const orig = pl.original_price && Number(pl.original_price) > Number(pl.price)
        ? '<span style="font-size:11px;color:var(--text-dim);text-decoration:line-through;margin-right:6px">' + window.money(pl.original_price) + '</span>'
        : '';
      return '<div class="pd-plan">' +
        '<div><p style="font-size:13px;font-weight:800">' + window.esc(pl.name) + '</p>' +
        '<p style="font-size:13px;font-weight:900;color:var(--accent);margin-top:2px">' + orig + window.money(pl.price) + '</p></div>' +
        '<div style="display:flex;gap:6px">' +
          '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="buyNow(' + pl.id + ')">Buy Now</button>' +
          '<button class="btn-ghost" style="padding:8px 12px;font-size:12px" onclick="addToCart(' + pl.id + ')">+ Cart</button>' +
        '</div>' +
      '</div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans available yet.</p>';

    const videoHtml = p.video
      ? '<div style="margin:16px 0"><video src="' + window.esc(p.video) + '" controls playsinline style="width:100%;border-radius:16px;background:#000;max-height:280px"></video></div>'
      : '';

    const tagsHtml = tags.length ? '<div style="margin-bottom:12px">' + tags.map(function (t) { return '<span class="pd-tag">' + window.esc(t) + '</span>'; }).join('') + '</div>' : '';

    const platformsHtml = platforms.length ? '<span><i class="fa-solid fa-desktop"></i> ' + platforms.map(function (x) { return String(x).toUpperCase(); }).join(' / ') + '</span>' : '';

    const reviewsHtml = (p.reviews || []).map(function (r) {
      return '<div class="review-item">' +
        '<p style="font-size:11px;color:var(--text-muted);margin-bottom:4px">' + window.esc(r.username || 'User') + ' · <span style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</span> · ' + window.esc((r.created_at || '').slice(0, 10)) + '</p>' +
        '<p style="font-size:12px;color:var(--text-sec)">' + window.esc(r.comment || '') + '</p>' +
      '</div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No reviews yet.</p>';

    const relatedHtml = (p.related || []).map(function (r) {
      const min = (r.plans && r.plans.length) ? Math.min.apply(null, r.plans.map(function (pl) { return Number(pl.price) || 0; })) : 0;
      return '<div class="cheat-card" onclick="location.href=\'/product-details.html?id=' + r.id + '\'" style="cursor:pointer">' +
        window.imgTag(r.img, r.name, 'cc-img') +
        '<h4 class="cc-title">' + window.esc(r.name) + '</h4>' +
        '<p class="cc-sub">' + window.esc(r.category || '') + '</p>' +
        '<p class="cc-price">' + (min ? 'From ' + window.money(min) : 'Contact') + '</p>' +
      '</div>';
    }).join('');

    el('pdContent').innerHTML =
      '<div class="pd-hero">' +
        '<div>' +
          '<img id="pdImg" class="pd-img" src="' + window.esc(state.gallery[0]) + '" alt="' + window.esc(p.name) + '" onerror="this.onerror=null;this.src=\'' + window.FALLBACK_IMG + '\'">' +
          galleryHtml +
          videoHtml +
        '</div>' +
        '<div>' +
          '<p style="font-size:11px;color:var(--accent);font-weight:800;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">' + window.esc(p.category || 'Product') + '</p>' +
          '<h1 style="font-size:22px;font-weight:900;line-height:1.2;margin-bottom:8px">' + window.esc(p.name) + '</h1>' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">' +
            '<span style="font-size:14px;color:var(--yellow)">⭐ ' + avg + '</span>' +
            '<span style="font-size:11px;color:var(--text-dim)">(' + ((p.reviews && p.reviews.length) || 0) + ' reviews)</span>' +
            '<span class="badge badge-green">● Undetected</span>' +
          '</div>' +
          '<p style="font-size:13px;color:var(--text-sec);line-height:1.6;margin-bottom:14px">' + window.esc(p.description || 'Premium undetected cheat with full features.') + '</p>' +
          '<div class="pd-meta">' +
            platformsHtml +
            (p.version ? '<span><i class="fa-solid fa-tag"></i> v' + window.esc(p.version) + '</span>' : '') +
            '<span><i class="fa-solid fa-bolt"></i> Instant delivery</span>' +
          '</div>' +
          tagsHtml +
          '<h3 style="font-size:14px;font-weight:800;margin-bottom:10px">Choose Plan</h3>' +
          plansHtml +
        '</div>' +
      '</div>' +

      '<section class="reveal" style="margin-top:24px">' +
        '<h3 style="font-size:15px;font-weight:900;margin-bottom:12px">Reviews</h3>' +
        '<div class="glass-strong" style="border-radius:16px;padding:14px;margin-bottom:12px">' +
          '<textarea id="revText" class="input-box" style="min-height:60px" placeholder="Share your experience..."></textarea>' +
          '<div style="display:flex;gap:8px;align-items:center">' +
            '<select id="revRating" class="input-box" style="margin-bottom:0;width:100px;flex-shrink:0">' +
              '<option value="5">5 ★</option><option value="4">4 ★</option><option value="3">3 ★</option><option value="2">2 ★</option><option value="1">1 ★</option>' +
            '</select>' +
            '<button class="btn-primary btn-shine" style="flex:1;padding:10px" onclick="submitReview()">Post Review</button>' +
          '</div>' +
        '</div>' +
        '<div>' + reviewsHtml + '</div>' +
      '</section>' +

      (relatedHtml ? '<section class="reveal" style="margin-top:24px">' +
        '<h3 style="font-size:15px;font-weight:900;margin-bottom:12px">Related Products</h3>' +
        '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px">' + relatedHtml + '</div>' +
      '</section>' : '') +

      '<div style="text-align:center;margin-top:24px"><a href="/index.html" class="btn-ghost" style="padding:10px 18px"><i class="fa-solid fa-arrow-left"></i> Back to Shop</a></div>';

    window.initReveal();
  }

  window.swapImg = function (i) {
    state.activeImg = i;
    const img = el('pdImg');
    if (img) img.src = state.gallery[i];
    document.querySelectorAll('.pd-gallery img').forEach(function (el, idx) {
      el.classList.toggle('active', idx === i);
    });
  };

  window.buyNow = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); return; }
    try {
      await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) });
      location.href = '/cart.html';
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.addToCart = async function (planId) {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); return; }
    try {
      await window.apiFetch('/api/cart', { method: 'POST', body: JSON.stringify({ plan_id: planId }) });
      window.toast('Added to cart', 'ok');
      window.loadCartBadge();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  window.submitReview = async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    const comment = el('revText').value.trim();
    const rating = Number(el('revRating').value);
    if (!comment) return window.toast('Write a review', 'err');
    try {
      const res = await window.apiFetch('/api/review', {
        method: 'POST',
        body: JSON.stringify({ product_id: state.product.id, rating, comment })
      });
      window.toast(res.message || 'Review posted', 'ok');
      el('revText').value = '';
      await loadProduct();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  document.addEventListener('DOMContentLoaded', function () {
    window.initHeaderAuth();
    loadProduct();
  });
})();
