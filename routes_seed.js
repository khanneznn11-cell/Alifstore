'use strict';
module.exports = function registerSeedRoutes(app, ctx) {
  const { run, get, all, wrap, auth, isAdmin } = ctx;

  function makeSlug(s) {
    return String(s || '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
  const DWM = (d, w, m) => [{ name: 'Day', price: d }, { name: 'Week', price: w }, { name: 'Month', price: m }];
  const DW  = (d, w) => [{ name: 'Day', price: d }, { name: 'Week', price: w }];

  const CATALOG = [
    { game: 'Last Day Rules: Survival', products: [
      { name: 'Ryzo Core', description: 'Premium LDR cheat', plans: [
        { name: '1 Day', price: 3 }, { name: '10 Days', price: 10 }, { name: '30 Days', price: 25 }
      ]}
    ]},
    { game: 'Oxide: Survival Island', products: [
      { name: 'TRACEX (OXIDE)', description: 'Premium Oxide cheat', plans: DWM(5, 15, 30) },
      { name: 'SAPPHIRE (OXIDE)', description: 'Premium Oxide cheat', plans: DWM(5, 15, 30) },
      { name: 'JARVIS OXIDE IOS', description: 'iOS Oxide cheat', plans: DWM(2, 6, 12) },
      { name: 'ULTIMA IOS OXIDE', description: 'iOS Oxide cheat', plans: DWM(2, 6, 12) },
      { name: 'JARVIS OXIDE ANDROID', description: 'Android Oxide cheat', plans: DWM(2, 6, 12) },
      { name: 'VIETO OXIDE ANDROID', description: 'Android Oxide cheat', plans: DW(3, 9) },
      { name: 'AQ OXIDE IOS (LIOS ESP)', description: 'iOS Oxide ESP cheat', plans: DWM(1.5, 4.5, 9) },
      { name: 'LEBROCHEAT (OXIDE)', description: 'Oxide cheat', plans: DWM(1, 3, 6) },
      { name: 'CRY4ME OXIDE ANDROID', description: 'Android Oxide cheat', plans: DWM(2, 6, 12) },
      { name: 'OXIDE MAGIC', description: 'Oxide cheat', plans: DWM(3, 9, 18) }
    ]},
    { game: 'Call of Duty: Mobile', products: [
      { name: 'CLOUD COD MOBILE', description: 'COD Mobile cheat', plans: DWM(5, 15, 30) },
      { name: 'GBD CALL OF DUTY ANDROID', description: 'Android COD cheat', plans: DWM(7, 16, 30) },
      { name: 'TRACEX (IOS CALL OF DUTY)', description: 'iOS COD cheat', plans: DWM(5, 15, 30) }
    ]},
    { game: 'Mobile Legends: Bang Bang', products: [
      { name: 'THE BEST MLBB', description: 'MLBB cheat', plans: DWM(5, 15, 30) },
      { name: 'THE BEST MLBB ROOT', description: 'MLBB root cheat', plans: DWM(5, 15, 30) }
    ]},
    { game: '8 Ball Pool', products: [
      { name: 'AIM-X 8BALL POOL', description: '8 Ball Pool aim assist', plans: DWM(5, 15, 30) },
      { name: 'WIZARD IOS 8BALL POOL', description: 'iOS 8 Ball Pool cheat', plans: DWM(5, 15, 30) }
    ]},
    { game: 'Arena Breakout', products: [
      { name: 'TRACEX (ARENA BREAKOUT)', description: 'Arena Breakout cheat', plans: DWM(5, 15, 25) }
    ]},
    { game: 'Counter-Strike 2', products: [
      { name: 'SAPPHIRE (COUNTERFLAME CS2)', description: 'CS2 cheat', plans: DWM(5, 15, 30) }
    ]},
    { game: 'Free Fire', products: [
      { name: 'Drip Client Free Fire ModApk', description: 'FF ModApk cheat', plans: DWM(5, 15, 30) },
      { name: 'Drip Client Free Fire Wire', description: 'FF Wire cheat', plans: DW(1, 3) }
    ]},
    { game: 'League of Legends: Wild Rift', products: [
      { name: 'TRYN LOL WILDRIFT', description: 'Wild Rift cheat', plans: DWM(3, 9, 18) },
      { name: 'TRYN LOL WILDRIFT IOS', description: 'iOS Wild Rift cheat', plans: DWM(3, 9, 18) }
    ]},
    { game: 'Miscellaneous', products: [
      { name: 'KERNEL CHEAT PRO', description: 'Kernel level cheat', plans: DWM(10, 20, 40) },
      { name: 'KERNEL CHEAT', description: 'Kernel cheat', plans: DWM(5, 15, 30) },
      { name: 'H-KERNEL', description: 'Kernel cheat', plans: DWM(5, 15, 30) },
      { name: 'ZOLOCHEATS', description: 'Cheat pack', plans: DWM(5, 15, 30) },
      { name: 'SHIELD ZERO TRACE', description: 'Bypass cheat', plans: DWM(5, 15, 30) },
      { name: 'CONTRAHAX IOS', description: 'iOS cheat', plans: DWM(5, 15, 30) },
      { name: 'CONTRAHAX ANDROID', description: 'Android cheat', plans: DWM(5, 15, 30) },
      { name: 'KINGMOD ANDROID', description: 'Android mod', plans: DWM(5, 15, 30) },
      { name: 'OASIS IOS', description: 'iOS cheat', plans: DWM(5, 15, 30) },
      { name: 'VNHAX IOS', description: 'iOS cheat', plans: DWM(5, 15, 30) },
      { name: 'ETACHEAT', description: 'Cheat', plans: DWM(2, 6, 12) },
      { name: 'DOLPHIN IOS', description: 'iOS cheat', plans: DWM(1, 3, 6) },
      { name: 'KING IOS', description: 'iOS cheat', plans: DWM(2, 6, 12) },
      { name: 'STAR IOS', description: 'iOS cheat', plans: DWM(1, 3, 6) },
      { name: 'OBSIDIAN BYPASS', description: 'Bypass cheat', plans: DWM(1.5, 4.5, 9) },
      { name: 'ROYALCHEATS', description: 'Cheat', plans: DWM(1, 3, 6) }
    ]},
    { game: 'Certificates & Accounts', products: [
      { name: 'GBOX/ESIGN CERTIFICATE', description: 'iOS signing certificate', plans: [{ name: 'One-time', price: 3 }] },
      { name: 'PUBG RANDOM ACCOUNT +30', description: 'PUBG account with +30 items', plans: [{ name: 'One-time', price: 1 }] },
      { name: 'PUBG RANDOM ACCOUNT +40', description: 'PUBG account with +40 items', plans: [{ name: 'One-time', price: 2 }] }
    ]}
  ];

  app.post('/api/admin/seed-catalog', auth, isAdmin, wrap(async (req, res) => {
    // 1. normalise existing game slugs (fixes "Oxide: Survival Island" not found)
    const existingGames = await all(`SELECT id, name, slug FROM games`);
    let fixedSlugs = 0;
    for (const g of existingGames) {
      const slug = makeSlug(g.name);
      if (slug && slug !== g.slug) {
        try { await run(`UPDATE games SET slug=? WHERE id=?`, [slug, g.id]); fixedSlugs++; } catch (e) {}
      }
    }

    // 2. relink orphan products (game_id null but category matches a game name)
    let relinked = 0;
    const orphans = await all(`SELECT id, category FROM products WHERE game_id IS NULL AND category IS NOT NULL`);
    for (const p of orphans) {
      const g = await get(`SELECT id FROM games WHERE lower(name)=lower(?)`, [p.category]);
      if (g) { await run(`UPDATE products SET game_id=? WHERE id=?`, [g.id, p.id]); relinked++; }
    }

    // 3. seed catalog
    const added = { games: 0, products: 0, plans: 0 };
    for (const entry of CATALOG) {
      let game = await get(`SELECT * FROM games WHERE lower(name)=lower(?)`, [entry.game]);
      if (!game) {
        const slug = makeSlug(entry.game);
        const r = await run(`INSERT INTO games (name,slug,icon,original,status) VALUES (?,?,?,1,'active')`, [entry.game, slug, '']);
        game = await get(`SELECT * FROM games WHERE id=?`, [r.lastID]);
        added.games++;
      } else if (!game.slug) {
        await run(`UPDATE games SET slug=? WHERE id=?`, [makeSlug(entry.game), game.id]);
      }

      for (const p of entry.products) {
        let prod = await get(`SELECT * FROM products WHERE lower(name)=lower(?) AND category=?`, [p.name, entry.game]);
        if (!prod) {
          const pslug = makeSlug(p.name) + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
          const r = await run(
            `INSERT INTO products (game_id,category,name,slug,description,img,platforms,tags,status,trending) VALUES (?,?,?,?,?,?,?,?,?,1)`,
            [game.id, entry.game, p.name, pslug, p.description || '', '', JSON.stringify(['pc']), JSON.stringify([]), 'active']
          );
          prod = await get(`SELECT * FROM products WHERE id=?`, [r.lastID]);
          added.products++;
        }
        for (const pl of p.plans) {
          const ex = await get(`SELECT id FROM plans WHERE product_id=? AND lower(name)=lower(?)`, [prod.id, pl.name]);
          if (!ex) {
            await run(`INSERT INTO plans (product_id,name,price) VALUES (?,?,?)`, [prod.id, pl.name, pl.price]);
            added.plans++;
          }
        }
      }
    }

    // 4. ensure USD→INR rate set to 85 to match your annotations
    try { await run(`INSERT INTO settings (key,value) VALUES ('usd_to_inr','85') ON CONFLICT(key) DO UPDATE SET value='85'`); } catch (e) {}

    res.json({ message: 'Catalog seeded', added, fixedSlugs, relinked, totalGames: CATALOG.length });
  }));
};
