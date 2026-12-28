// ALIF STORE — auth state + fetch wrapper
(function () {
  'use strict';

  const TOKEN_KEY = 'alif_token';
  const USER_KEY  = 'alif_user';

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  }
  function setToken(t) {
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {}
  }
  function clearToken() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (e) {}
  }
  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function setUser(u) {
    try { localStorage.setItem(USER_KEY, JSON.stringify(u)); } catch (e) {}
  }

  function isLoggedIn() { return !!getToken(); }

  function isAdmin() {
    const u = getUser();
    return !!(u && (u.role === 'admin' || u.role === 'staff'));
  }

  async function apiFetch(path, opts = {}) {
    const token = getToken();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (token) headers['Authorization'] = 'Bearer ' + token;

    let res;
    try {
      res = await fetch(path, Object.assign({}, opts, { headers }));
    } catch (netErr) {
      const e = new Error('Network error');
      e.status = 0;
      throw e;
    }

    let data = null;
    try { data = await res.json(); } catch (e) {}

    if (!res.ok) {
      const err = new Error((data && data.error) || ('HTTP ' + res.status));
      err.status = res.status;
      if (res.status === 401) clearToken();
      throw err;
    }
    return data;
  }

  // FIX: role hamesha user object me preserve hota hai (login response top-level `role` + `user`)
  function login(token, user, role) {
    setToken(token);
    if (user) {
      const merged = Object.assign({}, user, {
        role: (user && user.role) || role || 'user'
      });
      setUser(merged);
    } else if (role) {
      setUser({ role: role });
    }
  }

  function logout() { clearToken(); }

  window.ALIF = {
    getToken, setToken, clearToken,
    getUser, setUser,
    isLoggedIn, isAdmin,
    apiFetch, login, logout
  };
  window.apiFetch = apiFetch;
})();
