const ALIF = {
  get token(){ return localStorage.getItem('alif_token'); },
  get email(){ return localStorage.getItem('alif_email'); },
  get role(){ return localStorage.getItem('alif_role'); },
  setAuth(t,e,r){ localStorage.setItem('alif_token',t); localStorage.setItem('alif_email',e); localStorage.setItem('alif_role',r); },
  clearAuth(){ localStorage.removeItem('alif_token'); localStorage.removeItem('alif_email'); localStorage.removeItem('alif_role'); },
  isLoggedIn(){ return !!this.token; },
  isAdmin(){ return this.role === 'admin'; },
  logout(){ this.clearAuth(); location.href = '/login.html'; }
};
function uiAvatar(u){ const n=(u&&(u.username||u.email))||'U'; return 'https://ui-avatars.com/api/?name='+encodeURIComponent(String(n)[0].toUpperCase())+'&background=8b5cf6&color=fff'; }
async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (ALIF.token) headers['Authorization'] = 'Bearer ' + ALIF.token;
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...options, headers });
  let data = null; try { data = await res.json(); } catch(e){}
  if (res.status === 401 || res.status === 403) { ALIF.clearAuth(); if (!location.pathname.endsWith('/login.html')) location.href='/login.html'; throw new Error((data&&data.error)||'Unauthorized'); }
  if (!res.ok) throw new Error((data&&data.error)||('Error '+res.status));
  return data;
}
function openModal(id){ const el=document.getElementById(id); if(el) el.classList.add('active'); }
function closeModal(id){ const el=document.getElementById(id); if(el) el.classList.remove('active'); }
function toast(msg, type='ok'){
  let wrap=document.querySelector('.toast-wrap'); if(!wrap){ wrap=document.createElement('div'); wrap.className='toast-wrap'; document.body.appendChild(wrap); }
  const el=document.createElement('div'); el.className='toast '+(type==='err'?'err':'ok'); el.textContent=msg; wrap.appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; setTimeout(()=>el.remove(),250); }, 2600);
}
function esc(s){ return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function money(n){ return '$'+Number(n||0).toFixed(2); }
const FALLBACK_IMG="data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%231e293b'/%3E%3Ctext x='50' y='50' font-size='11' text-anchor='middle' dominant-baseline='middle' fill='%2364748b'%3ENo Image%3C/text%3E%3C/svg%3E";
function imgTag(src, alt='', cls='w-full h-full object-cover'){ return `<img src="${esc(src||FALLBACK_IMG)}" alt="${esc(alt)}" class="${cls}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">`; }
function updateHeaderAuth(){
  const loginBtn=document.getElementById('navLoginBtn'), profBtn=document.getElementById('navProfileBtn'), adminBtn=document.getElementById('navAdminBtn'), avatar=document.getElementById('navAvatar');
  if (!loginBtn && !profBtn) return;
  if (ALIF.isLoggedIn()) {
    if (loginBtn) loginBtn.classList.add('hidden');
    if (profBtn) profBtn.classList.remove('hidden');
    if (avatar) avatar.src = uiAvatar({ email: ALIF.email||'U' });
    if (adminBtn && ALIF.isAdmin()) adminBtn.classList.remove('hidden');
  } else {
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (profBtn) profBtn.classList.add('hidden');
    if (adminBtn) adminBtn.classList.add('hidden');
  }
}
async function loadCartBadge(){
  const badge=document.getElementById('cartBadge'); if(!badge || !ALIF.isLoggedIn()){ if(badge) badge.classList.add('hidden'); return; }
  try { const items=await apiFetch('/api/cart'); const count=items.reduce((s,i)=>s+i.quantity,0); if(count>0){ badge.textContent=count; badge.classList.remove('hidden'); } else badge.classList.add('hidden'); } catch(e){ badge.classList.add('hidden'); }
}
function requireAuth(){ if(!ALIF.isLoggedIn()){ location.href='/login.html'; return false; } return true; }
function requireAdmin(){ if(!ALIF.isLoggedIn()){ location.href='/login.html'; return false; } if(!ALIF.isAdmin()){ location.href='/index.html'; return false; } return true; }
const ALIFReveal = { io:null, scan(root=document){ const els=root.querySelectorAll('.reveal:not(.in)'); if(!els.length) return; if(!('IntersectionObserver' in window)){ els.forEach(e=>e.classList.add('in')); return; } if(!this.io){ this.io=new IntersectionObserver(es=>es.forEach(en=>{ if(en.isIntersecting){ en.target.classList.add('in'); this.io.unobserve(en.target); } }),{threshold:.08}); } els.forEach(e=>this.io.observe(e)); } };
function skeletonCards(n=4){ let out=''; for(let i=0;i<n;i++) out+=`<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line" style="width:70%"></div><div class="skel skel-line" style="width:45%"></div></div>`; return out; }
function withTimeout(promise, ms=12000){ return new Promise((resolve,reject)=>{ const t=setTimeout(()=>reject(new Error('timeout')),ms); promise.then(v=>{clearTimeout(t);resolve(v);},e=>{clearTimeout(t);reject(e);}); }); }
document.addEventListener('DOMContentLoaded',()=>{ document.body.classList.add('page-enter'); updateHeaderAuth(); loadCartBadge(); ALIFReveal.scan(); });
