'use strict';
module.exports = function registerAuthRoutes(app, ctx) {
  const { run, get, all, wrap, auth, logActivity, issueSession, sha256, bcrypt, crypto, fs, path, UPLOAD_DIR, TRC20_ADDRESS, USDT_CONTRACT, USDT_DECIMALS } = ctx;

  async function verifyBinanceDeposit(txid, amt) {
    try {
      const k = process.env.BINANCE_API_KEY, s = process.env.BINANCE_SECRET_KEY;
      if (!k || !s) return null;
      const ts = Date.now();
      const q = 'coin=USDT&startTime=' + (ts - 86400000) + '&timestamp=' + ts;
      const sig = crypto.createHmac('sha256', s).update(q).digest('hex');
      const r = await fetch('https://api.binance.com/sapi/v1/capital/deposit/hisrec?' + q + '&signature=' + sig, { headers: { 'X-MBX-APIKEY': k }, signal: AbortSignal.timeout(12000) });
      const d = await r.json();
      if (!Array.isArray(d)) return null;
      const t = String(txid || '').toLowerCase();
      return d.find(x => String(x.txId || '').toLowerCase() === t && Number(x.status) === 1 && Number(x.amount) >= Number(amt)) || null;
    } catch (e) { return null; }
  }
  async function verifyTronScan(txid, amt) {
    try {
      const r = await fetch('https://apilist.tronscanapi.com/api/transaction-info?hash=' + txid, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      const d = await r.json();
      if (!d || !d.hash || d.contractRet !== 'SUCCESS' || d.revert === true || d.confirmed !== true) return null;
      if (!d.timestamp || Date.now() - Number(d.timestamp) > 86400000) return null;
      const pays = (d.trc20TransferInfo || []).filter(t => t.contract_address === USDT_CONTRACT && t.to_address === TRC20_ADDRESS && /^\d+$/.test(String(t.amount_str)));
      if (!pays.length) return null;
      const rec = pays.reduce((s, t) => s + BigInt(t.amount_str), 0n);
      const req = BigInt(Math.round(Number(amt) * 10 ** USDT_DECIMALS));
      return rec >= req ? { ok: true } : null;
    } catch (e) { return null; }
  }
  async function verifyUsdt(txid, amt) {
    if (!/^[0-9a-f]{64}$/i.test(String(txid || ''))) return false;
    if (await verifyBinanceDeposit(txid, amt)) return true;
    if (await verifyTronScan(txid, amt)) return true;
    return false;
  }
  ctx.verifyUsdt = verifyUsdt;

  app.get('/api/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' }));

  app.get('/api/site-info', wrap(async (req, res) => {
    try {
      const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      const ip = String(req.ip || '0').slice(0, 80);
      await run(`INSERT OR IGNORE INTO visits (ip,day) VALUES (?,?)`, [ip, day]);
    } catch (e) {}
    const s = {};
    const rows = await all(`SELECT key,value FROM settings`);
    rows.forEach(r => { s[r.key] = r.value; });
    const ann = await all(`SELECT message FROM announcements WHERE active=1 ORDER BY sort ASC, id ASC`);
    res.json({ logo: s.logo_url || '', announcement: s.announcement || '', announcements: ann.map(a => a.message), maintenance: s.maintenance === 'true', hero_title: s.hero_title || 'Undetected Cheats For Pro Players', hero_subtitle: s.hero_subtitle || 'Instant delivery · Auto key system · 24/7 support', hero_image: s.hero_image || '', telegram: s.telegram_link || '', theme_default: s.theme_default || 'dark', snow_enabled: s.snow_enabled === 'true', sound_enabled: s.sound_enabled !== 'false', contact_email: s.contact_email || '' });
  }));

  app.post('/api/register', wrap(async (req, res) => {
    const email = String((req.body || {}).email || '').toLowerCase().trim();
    const password = String((req.body || {}).password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
    if (password.length < 6) return res.status(400).json({ error: 'Password min 6 chars' });
    if (await get(`SELECT id FROM users WHERE email=?`, [email])) return res.status(400).json({ error: 'Email already registered' });
    const h = await bcrypt.hash(password, 10);
    const un = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30) || 'user';
    await run(`INSERT INTO users (email,password,username) VALUES (?,?,?)`, [email, h, un]);
    await logActivity(null, 'register', email, null, req.ip);
    res.json({ message: 'Registered successfully' });
  }));

  app.post('/api/login', wrap(async (req, res) => {
    const email = String((req.body || {}).email || '').toLowerCase().trim();
    const password = String((req.body || {}).password || '');
    const u = await get(`SELECT * FROM users WHERE email=?`, [email]);
    if (!u || !u.password || !(await bcrypt.compare(password, u.password))) {
      await logActivity(u ? u.id : null, 'login_fail', email, null, req.ip);
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
    res.json(await issueSession(u, req));
  }));

  app.post('/api/auth/google', wrap(async (req, res) => {
    const cred = String((req.body || {}).credential || '');
    if (!cred) return res.status(400).json({ error: 'Missing Google credential' });
    try {
      const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred), { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return res.status(401).json({ error: 'Google token invalid' });
      const info = await r.json();
      if (String(info.email_verified) !== 'true') return res.status(401).json({ error: 'Google email not verified' });
      if (process.env.GOOGLE_CLIENT_ID && info.aud !== process.env.GOOGLE_CLIENT_ID) return res.status(401).json({ error: 'Google audience mismatch' });
      const email = String(info.email || '').toLowerCase();
      let u = await get(`SELECT * FROM users WHERE email=?`, [email]);
      if (!u) {
        const un = (info.name || email.split('@')[0]).replace(/[^a-zA-Z0-9_. -]/g, '').slice(0, 30) || 'user';
        await run(`INSERT INTO users (email,username,email_verified,auth_provider) VALUES (?,?,1,'google')`, [email, un]);
        u = await get(`SELECT * FROM users WHERE email=?`, [email]);
        await run(`INSERT INTO notifications (user_id,type,message) VALUES (?,?,?)`, [u.id, 'welcome', 'Welcome to ALIF STORE — Google login successful']);
      }
      if (u.status === 'blocked') return res.status(403).json({ error: 'Account blocked' });
      res.json(await issueSession(u, req));
    } catch (e) { res.status(502).json({ error: 'Google verification failed' }); }
  }));

  app.post('/api/logout', auth, wrap(async (req, res) => {
    if (req.user.jti) await run(`DELETE FROM sessions WHERE id=? AND user_id=?`, [req.user.jti, req.user.id]);
    await logActivity(req.user.id, 'logout', null, null, req.ip);
    res.json({ message: 'Logged out' });
  }));

  app.post('/api/logout-all', auth, wrap(async (req, res) => {
    await run(`DELETE FROM sessions WHERE user_id=?`, [req.user.id]);
    await run(`UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?`, [req.user.id]);
    await logActivity(req.user.id, 'logout_all', null, null, req.ip);
    res.json({ message: 'Logged out all devices' });
  }));

  app.get('/api/me', auth, wrap(async (req, res) => {
    const u = await get(`SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,notify_orders,notify_updates,notify_support,last_login,created_at FROM users WHERE id=?`, [req.user.id]);
    if (!u) return res.status(404).json({ error: 'Not found' });
    res.json(u);
  }));

  app.patch('/api/profile', auth, wrap(async (req, res) => {
    const { username, avatar, notify_orders, notify_updates, notify_support } = req.body || {};
    if (username !== undefined) {
      const un = String(username).trim();
      if (!/^[a-zA-Z0-9_. -]{2,30}$/.test(un)) return res.status(400).json({ error: 'Username 2-30 chars' });
      await run(`UPDATE users SET username=? WHERE id=?`, [un, req.user.id]);
    }
    if (avatar !== undefined) {
      const av = String(avatar);
      if (av && !/^https?:\/\//.test(av) && !av.startsWith('/uploads/')) return res.status(400).json({ error: 'Invalid avatar' });
      await run(`UPDATE users SET avatar=? WHERE id=?`, [av, req.user.id]);
    }
    if (notify_orders !== undefined) await run(`UPDATE users SET notify_orders=? WHERE id=?`, [notify_orders ? 1 : 0, req.user.id]);
    if (notify_updates !== undefined) await run(`UPDATE users SET notify_updates=? WHERE id=?`, [notify_updates ? 1 : 0, req.user.id]);
    if (notify_support !== undefined) await run(`UPDATE users SET notify_support=? WHERE id=?`, [notify_support ? 1 : 0, req.user.id]);
    res.json(await get(`SELECT id,email,role,status,username,avatar,email_verified,balance,auth_provider,notify_orders,notify_updates,notify_support,last_login,created_at FROM users WHERE id=?`, [req.user.id]));
  }));

  app.post('/api/change-password', auth, wrap(async (req, res) => {
    const { oldPass, newPass } = req.body || {};
    if (!newPass || String(newPass).length < 6) return res.status(400).json({ error: 'New password min 6' });
    const u = await get(`SELECT password FROM users WHERE id=?`, [req.user.id]);
    if (!(await bcrypt.compare(String(oldPass || ''), u.password || ''))) return res.status(400).json({ error: 'Wrong current password' });
    const h = await bcrypt.hash(String(newPass), 10);
    await run(`UPDATE users SET password=? WHERE id=?`, [h, req.user.id]);
    await logActivity(req.user.id, 'password_change', null, null, req.ip);
    res.json({ message: 'Password updated' });
  }));

  app.post('/api/auth/forgot', wrap(async (req, res) => {
    const email = String((req.body || {}).email || '').toLowerCase().trim();
    if (!email) return res.status(400).json({ error: 'Email required' });
    const u = await get(`SELECT id FROM users WHERE email=?`, [email]);
    if (u) {
      const token = crypto.randomBytes(32).toString('hex');
      await run(`INSERT INTO email_tokens (user_id,token_hash,type,expires_at) VALUES (?,?,?,?)`, [u.id, sha256(token), 'reset', Date.now() + 3600000]);
      const base = process.env.APP_URL || (req.protocol + '://' + req.get('host'));
      const link = base + '/login.html?reset=' + token;
      try {
        if (process.env.SMTP_HOST && process.env.SMTP_USER) {
          const nodemailer = require('nodemailer');
          const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
          await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: email, subject: 'ALIF STORE — password reset', text: 'Reset link (valid 1 hour): ' + link });
        } else {
          console.log('[forgot] ' + email + ' -> ' + link);
        }
      } catch (e) { console.error('[forgot] mail fail', e.message); }
    }
    res.json({ message: 'If an account exists, a reset link has been sent.' });
  }));

  app.post('/api/auth/reset', wrap(async (req, res) => {
    const { token, newPass } = req.body || {};
    if (!token || !newPass || String(newPass).length < 6) return res.status(400).json({ error: 'Invalid token or password' });
    const row = await get(`SELECT * FROM email_tokens WHERE token_hash=? AND type='reset' AND used=0 ORDER BY id DESC LIMIT 1`, [sha256(token)]);
    if (!row || row.expires_at < Date.now()) return res.status(400).json({ error: 'Invalid or expired reset link' });
    const nh = await bcrypt.hash(String(newPass), 10);
    await run(`UPDATE users SET password=?,token_version=COALESCE(token_version,0)+1 WHERE id=?`, [nh, row.user_id]);
    await run(`UPDATE email_tokens SET used=1 WHERE id=?`, [row.id]);
    await run(`DELETE FROM sessions WHERE user_id=?`, [row.user_id]);
    await logActivity(row.user_id, 'password_reset', null, null, req.ip);
    res.json({ message: 'Password reset — please login' });
  }));

  app.post('/api/upload', auth, wrap(async (req, res) => {
    const { filename, type, data } = req.body || {};
    if (!data) return res.status(400).json({ error: 'No file data' });
    const mime = String(type || '');
    const isImage = mime.startsWith('image/'), isVideo = mime.startsWith('video/');
    if (!isImage && !isVideo) return res.status(400).json({ error: 'Only image/video allowed' });
    const maxBytes = isVideo ? 70 * 1024 * 1024 : (req.user.role === 'admin' ? 15 * 1024 * 1024 : 6 * 1024 * 1024);
    const buf = Buffer.from(String(data).replace(/^data:.*;base64,/, ''), 'base64');
    if (buf.length > maxBytes) return res.status(400).json({ error: 'File too large' });
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME, preset = process.env.CLOUDINARY_UPLOAD_PRESET;
    if (cloudName && preset) {
      try {
        const safe = String(filename || ('f_' + Date.now())).replace(/[^a-zA-Z0-9._-]/g, '_');
        const fd = new FormData();
        fd.append('file', new Blob([buf], { type: mime }), safe);
        fd.append('upload_preset', isVideo ? (process.env.CLOUDINARY_VIDEO_PRESET || preset) : preset);
        const r = await fetch('https://api.cloudinary.com/v1_1/' + cloudName + '/auto/upload', { method: 'POST', body: fd, signal: AbortSignal.timeout(120000) });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.secure_url) return res.json({ url: j.secure_url });
      } catch (e) {}
    }
    let ext = '.jpg';
    if (mime.includes('png')) ext = '.png'; else if (mime.includes('webp')) ext = '.webp'; else if (mime.includes('gif')) ext = '.gif'; else if (mime.includes('mp4')) ext = '.mp4'; else if (mime.includes('webm')) ext = '.webm';
    const name = 'u_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + ext;
    try { fs.writeFileSync(path.join(UPLOAD_DIR, name), buf); return res.json({ url: '/uploads/' + name }); }
    catch (e) { return res.status(500).json({ error: 'Upload save failed' }); }
  }));
};
