/* ===== FILE: public/js/app.js ===== */
const ALIF = {
  tokenKey: 'alif_token',
  emailKey: 'alif_email',
  roleKey: 'alif_role',
  get token(){ return localStorage.getItem(this.tokenKey); },
  get email(){ return localStorage.getItem(this.emailKey); },
  get role(){ return localStorage.getItem(this.roleKey); },
  setAuth(token,email,role){ localStorage.setItem(this.tokenKey,token); localStorage.setItem(this.emailKey,email); localStorage.setItem(this.roleKey,role); },
  clearAuth(){ localStorage.removeItem(this.tokenKey); localStorage.removeItem(this.emailKey); localStorage.removeItem(this.roleKey); },
  isLoggedIn(){ return !!this.token; },
  isAdmin(){ return this.role === 'admin'; },
  logout(){ this.clearAuth(); location.href = '/index.html'; }
};

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (ALIF.token) headers['Authorization'] = 'Bearer ' + ALIF.token;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch(e){}
  if (res.status === 401 || res.status === 403) {
    ALIF.clearAuth();
    if (!location.pathname.endsWith('/login.html')) location.href = '/login.html';
    throw new Error(data?.error || 'Unauthorized');
  }
  if (!res.ok) throw new Error(data?.error || ('Request failed (' + res.status + ')'));
  return data;
}

function openModal(id){ const el = document.getElementById(id); if (el) el.classList.add('active'); }
function closeModal(id){ const el = document.getElementById(id); if (el) el.classList.remove('active'); }

function toast(msg, type='ok'){
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) { wrap = document.createElement('div'); wrap.className='toast-wrap'; document.body.appendChild(wrap); }
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'err' ? 'err' : 'ok');
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transform='translateY(-8px)'; el.style.transition='.25s'; setTimeout(()=>el.remove(), 260); }, 2600);
}

function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function money(n){ return '$' + Number(n || 0).toFixed(2); }
const FALLBACK_IMG = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%231e293b'/%3E%3Ctext x='50' y='50' font-size='11' text-anchor='middle' dominant-baseline='middle' fill='%2364748b'%3ENo Image%3C/text%3E%3C/svg%3E";

function imgTag(src, alt='', cls='w-full h-full object-cover'){
  return `<img src="${esc(src || FALLBACK_IMG)}" alt="${esc(alt)}" class="${cls}" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">`;
}

function updateHeaderAuth(){
  const loginBtn = document.getElementById('navLoginBtn');
  const profBtn = document.getElementById('navProfileBtn');
  const adminBtn = document.getElementById('navAdminBtn');
  const avatar = document.getElementById('navAvatar');
  if (!loginBtn && !profBtn) return;
  if (ALIF.isLoggedIn()) {
    if (loginBtn) loginBtn.classList.add('hidden');
    if (profBtn) profBtn.classList.remove('hidden');
    if (avatar) avatar.src = 'https://ui-avatars.com/api/?name=' + encodeURIComponent((ALIF.email||'U')[0]) + '&background=8b5cf6&color=fff';
    if (adminBtn && ALIF.isAdmin()) adminBtn.classList.remove('hidden');
  } else {
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (profBtn) profBtn.classList.add('hidden');
    if (adminBtn) adminBtn.classList.add('hidden');
  }
}

async function loadCartBadge(){
  const badge = document.getElementById('cartBadge');
  if (!badge || !ALIF.isLoggedIn()) { if(badge) badge.classList.add('hidden'); return; }
  try {
    const items = await apiFetch('/api/cart');
    const count = items.reduce((s,i)=>s+i.quantity,0);
    if (count > 0) { badge.textContent = count; badge.classList.remove('hidden'); } else badge.classList.add('hidden');
  } catch(e) { badge.classList.add('hidden'); }
}

function requireAuth(){ if (!ALIF.isLoggedIn()) { location.href='/login.html'; return false; } return true; }
function requireAdmin(){ if (!ALIF.isLoggedIn()) { location.href='/login.html'; return false; } if (!ALIF.isAdmin()) { location.href='/index.html'; return false; } return true; }

document.addEventListener('DOMContentLoaded', () => {
  updateHeaderAuth();
  loadCartBadge();
});
