'use strict';
module.exports = function registerChatRoutes(app, ctx) {
  const { run, get, all, wrap, auth, isAdmin } = ctx;

  run(`CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username TEXT,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`).catch(() => {});

  app.get('/api/chat/messages', wrap(async (req, res) => {
    const after = Number(req.query.after || 0);
    let rows;
    if (after > 0) rows = await all(`SELECT * FROM chat_messages WHERE id > ? ORDER BY id ASC LIMIT 200`, [after]);
    else rows = await all(`SELECT * FROM (SELECT * FROM chat_messages ORDER BY id DESC LIMIT 100) ORDER BY id ASC`);
    res.json(rows || []);
  }));

  app.post('/api/chat/messages', auth, wrap(async (req, res) => {
    const msg = String((req.body || {}).message || '').trim().slice(0, 500);
    if (msg.length < 1) return res.status(400).json({ error: 'Message required' });
    const u = await get(`SELECT id, username, email FROM users WHERE id=?`, [req.user.id]);
    const uname = (u && (u.username || (u.email || '').split('@')[0])) || 'User';
    const r = await run(`INSERT INTO chat_messages (user_id,username,message) VALUES (?,?,?)`, [req.user.id, uname, msg]);
    const row = await get(`SELECT * FROM chat_messages WHERE id=?`, [r.lastID]);
    res.json(row);
  }));

  app.delete('/api/chat/messages/:id', auth, isAdmin, wrap(async (req, res) => {
    await run(`DELETE FROM chat_messages WHERE id=?`, [req.params.id]);
    res.json({ message: 'Deleted' });
  }));
};
