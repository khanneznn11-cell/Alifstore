'use strict';
module.exports = async function initDb(ctx) {
  const { run, get, all, bcrypt, ADMIN_EMAIL, ADMIN_PASSWORD, TRC20_ADDRESS } = ctx;
  await run('PRAGMA journal_mode=WAL');
  await run('PRAGMA foreign_keys=ON');

  await run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password TEXT, username TEXT, avatar TEXT, email_verified INTEGER DEFAULT 0, role TEXT DEFAULT 'user', status TEXT DEFAULT 'active', balance REAL DEFAULT 0, auth_provider TEXT DEFAULT 'local', token_version INTEGER DEFAULT 0, notify_orders INTEGER DEFAULT 1, notify_updates INTEGER DEFAULT 1, notify_support INTEGER DEFAULT 1, last_login TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, slug TEXT UNIQUE, icon TEXT DEFAULT '', cover TEXT DEFAULT '', description TEXT DEFAULT '', platforms TEXT DEFAULT '["pc"]', featured INTEGER DEFAULT 0, original INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, slug TEXT UNIQUE, icon TEXT DEFAULT '', sort INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS brands (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, slug TEXT UNIQUE, logo TEXT DEFAULT '', description TEXT DEFAULT '', featured INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, brand_id INTEGER, category TEXT, name TEXT NOT NULL, slug TEXT UNIQUE, description TEXT DEFAULT '', img TEXT DEFAULT '', gallery TEXT DEFAULT '[]', video TEXT, platforms TEXT DEFAULT '["pc"]', tags TEXT DEFAULT '[]', version TEXT DEFAULT '', status TEXT DEFAULT 'active', featured INTEGER DEFAULT 0, trending INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, original_price REAL, sort INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS keys (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, key_string TEXT NOT NULL, status TEXT DEFAULT 'available', order_id INTEGER, delivered_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, total_amount REAL NOT NULL, subtotal REAL, discount REAL DEFAULT 0, coupon_code TEXT, txid TEXT, status TEXT DEFAULT 'Pending', payment_method TEXT DEFAULT 'usdt_trc20', delivered_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, plan_id INTEGER NOT NULL, price REAL NOT NULL, delivered_key TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plan_id INTEGER NOT NULL, quantity INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, plan_id))`);
  await run(`CREATE TABLE IF NOT EXISTS wishlist (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, product_id INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, product_id))`);
  await run(`CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, order_id INTEGER, rating INTEGER, comment TEXT, status TEXT DEFAULT 'approved', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS review_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, review_id INTEGER, reporter_id INTEGER, reason TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, type TEXT DEFAULT 'general', message TEXT, is_read INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, subject TEXT, category TEXT DEFAULT 'general', priority TEXT DEFAULT 'normal', status TEXT DEFAULT 'Open', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS ticket_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL, user_id INTEGER, is_admin INTEGER DEFAULT 0, message TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, type TEXT DEFAULT 'percent', value REAL NOT NULL, min_order REAL DEFAULT 0, max_uses INTEGER DEFAULT 100, used_count INTEGER DEFAULT 0, enabled INTEGER DEFAULT 1, expires_at INTEGER, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS banners (id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT NOT NULL, image_url TEXT, title TEXT, subtitle TEXT, link TEXT, active INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS updates (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, type TEXT DEFAULT 'update', title TEXT, note TEXT, img TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS faqs (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, answer TEXT NOT NULL, sort_order INTEGER DEFAULT 0)`);
  await run(`CREATE TABLE IF NOT EXISTS videos (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER, product_id INTEGER, title TEXT, subtitle TEXT, video_url TEXT, sort_order INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, user_agent TEXT, ip TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, last_seen DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS email_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, token_hash TEXT, type TEXT, expires_at INTEGER, used INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS payment_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT, icon TEXT DEFAULT '', type TEXT DEFAULT 'manual', address TEXT DEFAULT '', instructions TEXT DEFAULT '', enabled INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS wallet_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount REAL, method TEXT, reference TEXT, status TEXT DEFAULT 'Pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT, day TEXT, UNIQUE(ip, day))`);
  await run(`CREATE TABLE IF NOT EXISTS activity_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT NOT NULL, target TEXT, meta TEXT, ip TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS backups (id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT, size INTEGER, created_by INTEGER, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  const ensureCol = async (t, c, def) => {
    try { const cols = await all('PRAGMA table_info(' + t + ')'); if (cols.length && !cols.some(x => x.name === c)) await run('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + def); } catch (e) {}
  };
  await ensureCol('users','staff_role','TEXT'); await ensureCol('users','permissions','TEXT'); await ensureCol('users','suspended_reason','TEXT');
  await ensureCol('games','status',"TEXT DEFAULT 'active'"); await ensureCol('products','discount_price','REAL');
  await ensureCol('coupons','starts_at','INTEGER'); await ensureCol('coupons','product_ids',"TEXT DEFAULT '[]'");
  await ensureCol('coupons','category_ids',"TEXT DEFAULT '[]'"); await ensureCol('coupons','user_ids',"TEXT DEFAULT '[]'");
  await ensureCol('orders','refund_amount','REAL DEFAULT 0');

  const adm = await get(`SELECT id FROM users WHERE lower(email)=lower(?)`, [ADMIN_EMAIL]);
  if (!adm) {
    const h = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await run(`INSERT OR IGNORE INTO users (email,password,username,role,email_verified) VALUES (?,?,?,?,1)`, [ADMIN_EMAIL, h, 'Admin', 'admin']);
  } else {
    await run(`UPDATE users SET role='admin' WHERE id=?`, [adm.id]);
  }

  const defaults = { maintenance:'false', announcement:'Instant Delivery · 100% Undetected · Use ALIF10 for 10% OFF', logo_url:'', hero_title:'Undetected Cheats For Pro Players', hero_subtitle:'Instant delivery · Auto key system · 24/7 support', hero_image:'', telegram_link:'https://t.me/alifstore', theme_default:'dark', snow_enabled:'true', sound_enabled:'true', contact_email:'sayhxn.x@gmail.com' };
  for (const [k, v] of Object.entries(defaults)) await run(`INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)`, [k, v]);

  const annc = await get(`SELECT COUNT(*) as c FROM announcements`);
  if (annc.c === 0) {
    await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,1)`, ['Instant Auto-Delivery — USDT / UPI / Binance Pay']);
    await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,2)`, ['Use ALIF10 for 10% OFF on all products']);
    await run(`INSERT OR IGNORE INTO announcements (message, active, sort) VALUES (?,1,3)`, ['24/7 support · Telegram: @alifstore']);
  }

  const pmc = await get(`SELECT COUNT(*) as c FROM payment_methods`);
  if (pmc.c === 0) {
    await run(`INSERT OR IGNORE INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,1)`, ['usdt_trc20','USDT (TRC20)','fa-solid fa-coins','auto',TRC20_ADDRESS,'Send exact USDT TRC20 to this address, then paste the 64-character TXID.']);
    await run(`INSERT OR IGNORE INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,2)`, ['binance_pay','Binance Pay','fa-solid fa-coins','manual','1287203227','Open Binance → Pay → Send. Pay ID: 1287203227.']);
    await run(`INSERT OR IGNORE INTO payment_methods (code,name,icon,type,address,instructions,enabled,sort) VALUES (?,?,?,?,?,?,1,3)`, ['upi','UPI','fa-solid fa-indian-rupee-sign','manual','4reebkhan-2@okhdfcbank','Pay exact INR via UPI, then enter 12-digit UTR.']);
  }
};
