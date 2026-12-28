// ALIF STORE — Christmas tree + colorful game categories (miskit style)
(function () {
  function injectTree() {
    if (document.getElementById('xmasInject')) return;
    const gamesSec = document.getElementById('gamesSection');
    if (!gamesSec) return;

    const wrap = document.createElement('div');
    wrap.id = 'xmasInject';
    wrap.className = 'xmas-tree-wrap';
    wrap.innerHTML =
      '<svg class="xmas-tree-svg" viewBox="0 0 160 200" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
          '<linearGradient id="trG1" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#22c55e"/><stop offset="1" stop-color="#15803d"/></linearGradient>' +
          '<linearGradient id="trG2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#16a34a"/><stop offset="1" stop-color="#166534"/></linearGradient>' +
          '<radialGradient id="trStar" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fef9c3"/><stop offset="1" stop-color="#facc15"/></radialGradient>' +
        '</defs>' +
        '<polygon points="80,10 145,105 15,105" fill="url(#trG1)"/>' +
        '<polygon points="80,48 155,142 5,142" fill="url(#trG2)"/>' +
        '<polygon points="80,88 162,175 0,175" fill="#166534"/>' +
        '<rect x="70" y="170" width="20" height="22" rx="4" fill="#7c4a21"/>' +
        '<polygon points="80,0 87,14 80,24 73,14" fill="url(#trStar)"/>' +
        '<circle cx="55" cy="72" r="5" fill="#ef4444"/>' +
        '<circle cx="100" cy="92" r="5" fill="#38bdf8"/>' +
        '<circle cx="70" cy="122" r="5" fill="#facc15"/>' +
        '<circle cx="112" cy="142" r="5" fill="#ec4899"/>' +
        '<circle cx="45" cy="152" r="5" fill="#a855f7"/>' +
        '<circle cx="86" cy="162" r="4" fill="#f97316"/>' +
        '<circle cx="66" cy="92" r="3" fill="#22d3ee"/>' +
      '</svg>' +
      '<div class="xmas-cats" id="xmasCats"></div>';

    gamesSec.parentNode.insertBefore(wrap, gamesSec);
    fillCats();
  }

  function fillCats() {
    const box = document.getElementById('xmasCats');
    if (!box || box.dataset.filled) return;

    const cats = [
      { name: 'All Games',  cnt: '128 items', emoji: '🎮', cls: '',   href: '/games.html' },
      { name: 'PUBG Mobile', cnt: '28 items', emoji: '🪖', cls: 'c1', href: '/games.html' },
      { name: 'Free Fire',  cnt: '24 items', emoji: '🔥', cls: 'c2', href: '/games.html' },
      { name: 'COD Mobile', cnt: '14 items', emoji: '🎯', cls: 'c3', href: '/games.html' },
      { name: 'New Cheats', cnt: '⚡ fresh', emoji: '💎', cls: 'c4', href: '/updates.html' }
    ];

    box.innerHTML = cats.map(function (c) {
      return '<a class="xmas-cat ' + c.cls + '" href="' + c.href + '">' +
        '<div class="ico">' + c.emoji + '</div>' +
        '<div class="name">' + c.name + '</div>' +
        '<div class="cnt">' + c.cnt + '</div>' +
      '</a>';
    }).join('');
    box.dataset.filled = '1';
  }

  document.addEventListener('DOMContentLoaded', function () {
    injectTree();
  });
  setTimeout(injectTree, 600);
})();
