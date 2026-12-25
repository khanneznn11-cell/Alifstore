// ALIF STORE — global click sound + mute toggle
(function () {
  'use strict';
  const STORAGE_KEY = 'alif_sound_enabled';
  let audioCtx = null;
  let lastPlay = 0;

  function isEnabled() {
    try { return localStorage.getItem(STORAGE_KEY) !== 'off'; }
    catch (e) { return true; }
  }
  function setEnabled(v) {
    try { localStorage.setItem(STORAGE_KEY, v ? 'on' : 'off'); } catch (e) {}
    if (v) document.documentElement.removeAttribute('data-sound-off');
    else   document.documentElement.setAttribute('data-sound-off', '');
  }

  if (!isEnabled()) document.documentElement.setAttribute('data-sound-off', '');

  function ensureCtx() {
    if (audioCtx) return audioCtx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    } catch (e) { return null; }
    return audioCtx;
  }

  function playClick() {
    if (!isEnabled()) return;
    const now = performance.now();
    if (now - lastPlay < 40) return;
    lastPlay = now;
    const ctx = ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1500, t);
    osc.frequency.exponentialRampToValueAtTime(950, t + 0.045);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  document.addEventListener('click', function (e) {
    const t = e.target.closest('button, .btn-primary, .btn-ghost, .btn-danger, .btn-ok, .btn-shine, a.nav-item, [data-sound]');
    if (!t) return;
    if (t.disabled || t.hasAttribute('data-no-sound') || t.classList.contains('disabled')) return;
    playClick();
  }, true);

  document.addEventListener('click', function (e) {
    const t = e.target.closest('[data-sound-toggle]');
    if (!t) return;
    e.preventDefault();
    setEnabled(!isEnabled());
    if (isEnabled()) playClick();
  });

  window.AlifSound = {
    on: () => setEnabled(true),
    off: () => setEnabled(false),
    toggle: () => setEnabled(!isEnabled()),
    isEnabled,
    play: playClick
  };
})();
