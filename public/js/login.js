'use strict';
// ALIF STORE — auth page (login / register / forgot / reset / google)
(function () {
  let resetToken = null;

  window.showTab = function (name) {
    document.querySelectorAll('.tab-btn[data-tab]').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === name));
    const panels = { login: 'loginForm', register: 'registerForm', forgot: 'forgotForm', reset: 'resetForm' };
    Object.values(panels).forEach(id => { const el = document.getElementById(id); if (el) el.classList.toggle('active', id === panels[name]); });
    const tabs = document.getElementById('authTabs');
    if (tabs) tabs.classList.toggle('hidden', name === 'forgot' || name === 'reset');
    const sub = document.getElementById('authSubtitle');
    if (sub) sub.textContent = { login: 'Sign in to your account', register: 'Create your ALIFSTORE account', forgot: 'Recover your password', reset: 'Choose a new password' }[name] || '';
  };

  window.togglePass = function (id) {
    const el = document.getElementById(id);
    if (el) el.type = el.type === 'password' ? 'text' : 'password';
  };

  function setLoading(btnId, loading, text) {
    const b = document.getElementById(btnId);
    if (!b) return;
    b.disabled = !!loading;
    if (loading) { b.dataset.orig = b.innerHTML; b.innerHTML = '<span class="spinner"></span> ' + (text || 'Please wait...'); }
    else if (b.dataset.orig) b.innerHTML = b.dataset.orig;
  }

  function saveAuth(res) {
    const u = Object.assign({}, res.user || {}, {
      email: res.email || (res.user && res.user.email) || '',
      role: res.role || (res.user && res.user.role) || 'user'
    });
    window.ALIF.login(res.token, u);
    return u;
  }

  function afterAuth(res) {
    const u = saveAuth(res);
    window.toast('Welcome back!', 'ok');
    const params = new URLSearchParams(location.search);
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) return location.href = next;
    if (u.role === 'admin' || u.role === 'staff') return location.href = '/admin.html';
    location.href = '/index.html';
  }

  window.handleLogin = async function (e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) return false;
    setLoading('loginBtn', true, 'Signing in...');
    try {
      const res = await window.apiFetch('/api/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      afterAuth(res);
    } catch (err) {
      window.toast(err.message || 'Login failed', 'err');
      setLoading('loginBtn', false);
    }
    return false;
  };

  window.handleRegister = async function (e) {
    e.preventDefault();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    const confirm = document.getElementById('regConfirm').value;
    if (password !== confirm) return window.toast('Passwords do not match', 'err'), false;
    setLoading('regBtn', true, 'Creating...');
    try {
      await window.apiFetch('/api/register', { method: 'POST', body: JSON.stringify({ email, password }) });
      window.toast('Account created! Signing in...', 'ok');
      const res = await window.apiFetch('/api/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      afterAuth(res);
    } catch (err) {
      window.toast(err.message || 'Registration failed', 'err');
      setLoading('regBtn', false);
    }
    return false;
  };

  window.handleForgot = async function (e) {
    e.preventDefault();
    const email = document.getElementById('forgotEmail').value.trim();
    if (!email) return false;
    setLoading('forgotBtn', true, 'Sending...');
    try {
      const res = await window.apiFetch('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
      window.toast(res.message || 'Reset link sent', 'ok');
      setLoading('forgotBtn', false);
      window.showTab('login');
    } catch (err) {
      window.toast(err.message || 'Failed', 'err');
      setLoading('forgotBtn', false);
    }
    return false;
  };

  window.handleReset = async function (e) {
    e.preventDefault();
    const newPass = document.getElementById('resetPass').value;
    const confirm = document.getElementById('resetConfirm').value;
    if (newPass !== confirm) return window.toast('Passwords do not match', 'err'), false;
    if (!resetToken) return window.toast('Invalid reset link', 'err'), false;
    setLoading('resetBtn', true, 'Resetting...');
    try {
      const res = await window.apiFetch('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token: resetToken, newPass }) });
      window.toast(res.message || 'Password reset — please login', 'ok');
      resetToken = null;
      history.replaceState(null, '', '/login.html');
      window.showTab('login');
      setLoading('resetBtn', false);
    } catch (err) {
      window.toast(err.message || 'Reset failed', 'err');
      setLoading('resetBtn', false);
    }
    return false;
  };

  window.handleGoogleCredential = async function (response) {
    try {
      const res = await window.apiFetch('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: response.credential }) });
      afterAuth(res);
    } catch (err) {
      window.toast(err.message || 'Google login failed', 'err');
    }
  };

  async function initGoogle() {
    try {
      const cfg = await (await fetch('/api/config')).json();
      if (!cfg || !cfg.googleClientId) return;
      const wrap = document.getElementById('googleWrap');
      if (wrap) wrap.classList.remove('hidden');
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true; script.defer = true;
      script.onload = function () {
        if (!window.google || !window.google.accounts) return;
        window.google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: window.handleGoogleCredential });
        window.google.accounts.id.renderButton(document.getElementById('googleBtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 320 });
      };
      document.head.appendChild(script);
    } catch (e) {}
  }

  async function hydrateRole() {
    try {
      const u = window.ALIF.getUser() || {};
      if (u.role) return u.role;
      const me = await window.apiFetch('/api/me');
      window.ALIF.setUser(Object.assign({}, u, me));
      return me.role || 'user';
    } catch (e) { return null; }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const params = new URLSearchParams(location.search);
    const rt = params.get('reset');
    if (rt) {
      resetToken = rt;
      window.showTab('reset');
      return;
    }
    if (window.ALIF && window.ALIF.isLoggedIn()) {
      const role = await hydrateRole();
      if (!role) { window.ALIF.logout(); window.showTab('login'); initGoogle(); return; }
      if (role === 'admin' || role === 'staff') return location.href = '/admin.html';
      return location.href = '/index.html';
    }
    window.showTab('login');
    initGoogle();
  });
})();
