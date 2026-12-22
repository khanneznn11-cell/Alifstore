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
async function apiFetch(p,o={}){
  const h={...(o.headers||{})}; if(ALIF.token)h['Authorization']='Bearer '+ALIF.token;
  if(o.body&&!h['Content-Type'])h['Content-Type']='application/json';
  const r=await fetch(p,{...o,headers:h}); let d=null; try{d=await r.json();}catch(e){}
  if(r.status===401||r.status===403){ALIF.clearAuth();if(!location.pathname.endsWith('/login.html'))location.href='/login.html';throw new Error((d&&d.error)||'Unauthorized');}
  if(!r.ok)throw new Error((d&&d.error)||('Error '+r.status));
  return d;
}
function openModal(id){const el=document.getElementById(id);if(el)el.classList.add('active');}
function closeModal(id){const el=document.getElementById(id);if(el)el.classList.remove('active');}
function toast(m,t='ok'){let w=document.querySelector('.toast-wrap');if(!w){w=document.createElement('div');w.className='toast-wrap';document.body.appendChild(w);}
  const el=document.createElement('div');el.className='toast '+(t==='err'?'err':'ok');el.textContent=m;w.appendChild(el);
  setTimeout(()=>{el.style.opacity='0';setTimeout(()=>el.remove(),250);},2600);}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function money(n){return '$'+Number(n||0).toFixed(2);}
const FALLBACK_IMG="data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%231e293b'/%3E%3Ctext x='50' y='50' font-size='11' text-anchor='middle' dominant-baseline='middle' fill='%2364748b'%3ENo Image%3C/text%3E%3C/svg%3E";
function imgTag(s,a='',c='w-full h-full object-cover'){return `<img src="${esc(s||FALLBACK_IMG)}" alt="${esc(a)}" class="${c}" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_IMG}'">`;}
function updateHeaderAuth(){
  const l=document.getElementById('navLoginBtn'),p=document.getElementById('navProfileBtn'),a=document.getElementById('navAdminBtn'),av=document.getElementById('navAvatar');
  if(!l&&!p)return;
  if(ALIF.isLoggedIn()){
    if(l)l.classList.add('hidden'); if(p)p.classList.remove('hidden');
    if(av)av.src=uiAvatar({email:ALIF.email||'U'});
    if(a&&ALIF.isAdmin())a.classList.remove('hidden');
  }else{
    if(l)l.classList.remove('hidden'); if(p)p.classList.add('hidden'); if(a)a.classList.add('hidden');
  }
}
async function loadCartBadge(){
  const b=document.getElementById('cartBadge'); if(!b||!ALIF.isLoggedIn()){if(b)b.classList.add('hidden');return;}
  try{const i=await apiFetch('/api/cart');const c=i.reduce((s,x)=>s+x.quantity,0);if(c>0){b.textContent=c;b.classList.remove('hidden');}else b.classList.add('hidden');}catch(e){b.classList.add('hidden');}
}
function requireAuth(){if(!ALIF.isLoggedIn()){location.href='/login.html';return false;}return true;}
function requireAdmin(){if(!ALIF.isLoggedIn()){location.href='/login.html';return false;}if(!ALIF.isAdmin()){location.href='/index.html';return false;}return true;}
function skeletonCards(n=4){let o='';for(let i=0;i<n;i++)o+=`<div class="skel-card"><div class="skel skel-img"></div><div class="skel skel-line" style="width:70%"></div><div class="skel skel-line" style="width:45%"></div></div>`;return o;}
function withTimeout(p,ms=12000){return new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error('timeout')),ms);p.then(v=>{clearTimeout(t);ok(v);},e=>{clearTimeout(t);no(e);});});}
const ALIFReveal={io:null,scan(root=document){const els=root.querySelectorAll('.reveal:not(.in)');if(!els.length)return;if(!('IntersectionObserver' in window)){els.forEach(e=>e.classList.add('in'));return;}if(!this.io){this.io=new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting){en.target.classList.add('in');this.io.unobserve(en.target);}}),{threshold:.08});}els.forEach(e=>this.io.observe(e));}};
document.addEventListener('DOMContentLoaded',()=>{document.body.classList.add('page-enter');updateHeaderAuth();loadCartBadge();ALIFReveal.scan();});
