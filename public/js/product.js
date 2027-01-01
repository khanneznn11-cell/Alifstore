'use strict';
(function () {
  const state = { product: null, gallery: [], activeImg: 0, rate: 84 };
  const $ = id => document.getElementById(id);
  const esc = s => (window.esc ? window.esc(s) : String(s == null ? '' : s));
  const usd = v => '$' + Number(v || 0);
  const inr = v => '≈ ₹' + Math.round(Number(v || 0) * state.rate);

  function param(k) { return new URLSearchParams(location.search).get(k); }

  async function loadProduct() {
    const id = param('id');
    if (!id) { showError('No product specified'); return; }
    try {
      const [p, c] = await Promise.all([
        window.apiFetch('/api/product/' + id),
        fetch('/api/currency').then(r => r.json()).catch(() => ({ usd_to_inr: 84 }))
      ]);
      state.rate = Number(c.usd_to_inr) || 84;
      state.product = p;
      let g = [];
      try { g = Array.isArray(p.gallery) ? p.gallery : JSON.parse(p.gallery || '[]'); } catch (e) {}
      if (p.img) g = [p.img].concat(g.filter(x => x !== p.img));
      state.gallery = g.length ? g : [window.FALLBACK_IMG || ''];
      state.activeImg = 0;
      render();
      $('pdLoading').classList.add('hidden');
      $('pdContent').classList.remove('hidden');
      if (location.hash === '#review') {
        setTimeout(function () {
          const el = $('reviewSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 200);
      }
    } catch (e) { showError(e.message || 'Product not found'); }
  }

  function showError(msg) {
    $('pdLoading').classList.add('hidden');
    const c = $('pdContent'); c.classList.remove('hidden');
    c.innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>' + esc(msg) +
      '<div style="margin-top:12px"><a href="/index.html" class="btn-primary btn-shine">Back to Home</a></div></div>';
  }

  function render() {
    const p = state.product;
    let platforms = [];
    try { platforms = Array.isArray(p.platforms) ? p.platforms : JSON.parse(p.platforms || '[]'); } catch (e) {}
    let tags = [];
    try { tags = Array.isArray(p.tags) ? p.tags : JSON.parse(p.tags || '[]'); } catch (e) {}
    const rev = p.reviews || [];
    const avg = rev.length ? (rev.reduce((s, r) => s + (r.rating || 0), 0) / rev.length).toFixed(1) : '0.0';

    const galleryHtml = state.gallery.length > 1
      ? '<div class="pd-gallery">' + state.gallery.map((src, i) =>
          '<img src="' + esc(src) + '" class="' + (i === state.activeImg ? 'active' : '') + '" onclick="swapImg(' + i + ')" onerror="this.style.display=\'none\'">'
        ).join('') + '</div>'
      : '';

    const plansHtml = (p.plans || []).map(function (pl) {
      const orig = pl.original_price && Number(pl.original_price) > Number(pl.price)
        ? '<span style="font-size:11px;color:var(--text-dim);text-decoration:line-through;margin-right:6px">' + usd(pl.original_price) + '</span>' : '';
      return '<div class="pd-plan">' +
        '<div><p style="font-size:13px;font-weight:800">' + esc(pl.name) + '</p>' +
        '<p style="font-size:13px;font-weight:900;color:var(--accent);margin-top:2px">' + orig + usd(pl.price) +
        ' <span style="font-size:11px;color:var(--text-muted);font-weight:700">' + inr(pl.price) + '</span></p></div>' +
        '<div style="display:flex;gap:6px">' +
          '<button class="btn-primary btn-shine" style="padding:8px 14px;font-size:12px" onclick="buyNow(' + pl.id + ')">Buy Now</button>' +
          '<button class="btn-ghost" style="padding:8px 12px;font-size:12px" onclick="addToCart(' + pl.id + ')">+ Cart</button>' +
        '</div></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No plans available yet — check back soon.</p>';

    const videoHtml = p.video ? '<div style="margin:16px 0"><video src="' + esc(p.video) + '" controls playsinline style="width:100%;border-radius:16px;background:#000;max-height:280px"></video></div>' : '';
    const tagsHtml = tags.length ? '<div style="margin-bottom:12px">' + tags.map(t => '<span class="pd-tag">' + esc(t) + '</span>').join('') + '</div>' : '';
    const platformsHtml = platforms.length ? '<span><i class="fa-solid fa-desktop"></i> ' + platforms.map(x => String(x).toUpperCase()).join(' / ') + '</span>' : '';

    const reviewsHtml = rev.map(function (r) {
      const who = r.username || (r.email ? r.email.split('@')[0] : 'User');
      const verified = r.order_id ? ' <span class="badge badge-green" style="font-size:8px;padding:1px 6px">✓ Verified</span>' : '';
      return '<div class="review-item"><p style="font-size:11px;color:var(--text-muted);margin-bottom:4px">' + esc(who) + verified +
        ' · <span style="color:var(--yellow)">' + '★'.repeat(r.rating || 5) + '</span> · ' + esc((r.created_at || '').slice(0, 10)) + '</p>' +
        '<p style="font-size:12px;color:var(--text-sec)">' + esc(r.comment || '') + '</p></div>';
    }).join('') || '<p style="font-size:12px;color:var(--text-dim)">No reviews yet — be the first!</p>';

    const relatedHtml = (p.related || []).map(function (r) {
      const min = (r.plans && r.plans.length) ? Math.min.apply(null, r.plans.map(pl => Number(pl.price) || 0)) : 0;
      return '<div class="cheat-card" onclick="location.href=\'/product-details.html?id=' + r.id + '\'" style="cursor:pointer">' +
        window.imgTag(r.img, r.name, 'cc-img') +
        '<h4 class="cc-title">' + esc(r.name) + '</h4>' +
        '<p class="cc-sub">' + esc(r.category || '') + '</p>' +
        '<p class="cc-price">' + (min ? 'From ' + usd(min) + ' ' + inr(min) : 'Plans soon') + '</p></div>';
    }).join('');

    $('pdContent').innerHTML =
      '<div class="pd-hero"><div>' +
        '<img id="pdImg" class="pd-img" src="' + esc(state.gallery[0]) + '" alt="' + esc(p.name) + '" onerror="this.onerror=null;this.src=\'' + (window.FALLBACK_IMG || '') + '\'">' +
        galleryHtml + videoHtml + '</div>' +
        '<div>' +
          '<p style="font-size:11px;color:var(--accent);font-weight:800;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">' + esc(p.category || 'Product') + '</p>' +
          '<h1 style="font-size:22px;font-weight:900;line-height:1.2;margin-bottom:8px">' + esc(p.name) + '</h1>' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">' +
            '<span style="font-size:14px;color:var(--yellow)">⭐ ' + avg + '</span>' +
            '<span style="font-size:11px;color:var(--text-dim)">(' + rev.length + ' reviews)</span>' +
            '<span class="badge badge-green">● Undetected</span></div>' +
          '<p style="font-size:13px;color:var(--text-sec);line-height:1.6;margin-bottom:14px">' + esc(p.description || 'Premium undetected cheat.') + '</p>' +
          '<div class="pd-meta">' + platformsHtml + (p.version ? '<span><i class="fa-solid fa-tag"></i> v' + esc(p.version) + '</span>' : '') +
            '<span><i class="fa-solid fa-bolt"></i> Instant delivery after approval</span></div>' + tagsHtml +
          '<h3 style="font-size:14px;font-weight:800;margin-bottom:10px">Choose Plan</h3>' + plansHtml +
        '</div></div>' +
      '<section id="reviewSection" style="margin-top:24px">' +
        '<h3 style="font-size:15px;font-weight:900;margin-bottom:12px"><i class="fa-solid fa-star" style="color:#facc15"></i> Reviews</h3>' +
        '<div class="glass-strong" style="border-radius:16px;padding:14px;margin-bottom:12px">' +
        '<textarea id="revText" class="input-box" style="min-height:60px" placeholder="Share your experience — 5★ helps others!"></textarea>' +
        '<div style="display:flex;gap:8px;align-items:center">' +
        '<select id="revRating" class="input-box" style="margin-bottom:0;width:100px;flex-shrink:0">' +
        '<option value="5">5 ★</option><option value="4">4 ★</option><option value="3">3 ★</option><option value="2">2 ★</option><option value="1">1 ★</option></select>' +
        '<button class="btn-primary btn-shine" style="flex:1;padding:10px" onclick="submitReview()">Post Review</button></div></div>' +
        '<div>' + reviewsHtml + '</div></section>' +
      (relatedHtml ? '<section style="margin-top:24px"><h3 style="font-size:15px;font-weight:900;margin-bottom:12px">Related Products</h3>' +
        '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px">' + relatedHtml + '</div></section>' : '') +
      '<div style="text-align:center;margin-top:24px"><a href="/index.html" class="btn-ghost" style="padding:10px 18px"><i class="fa-solid fa-arrow-left"></i> Back to Shop</a></div>';
  }

  window.swapImg = function (i) {
    state.activeImg = i;
    const img = $('pdImg'); if (img) img.src = state.gallery[i];
    document.querySelectorAll('.pd-gallery img').forEach(function (el, idx) { el.classList.toggle('active', idx === i); });
  };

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

  window.submitReview = async function () {
    if (!window.ALIF.isLoggedIn()) { location.href = '/login.html'; return; }
    const comment = $('revText').value.trim();
    const rating = Number($('revRating').value);
    if (!comment) return window.toast('Write a review', 'err');
    try {
      const res = await window.apiFetch('/api/review', { method: 'POST', body: JSON.stringify({ product_id: state.product.id, rating, comment }) });
      window.toast(res.message || 'Review posted', 'ok');
      $('revText').value = '';
      await loadProduct();
    } catch (e) { window.toast(e.message, 'err'); }
  };

  document.addEventListener('DOMContentLoaded', async function () {
    if (window.initHeaderAuth) window.initHeaderAuth();
    loadProduct();
  });
})();
