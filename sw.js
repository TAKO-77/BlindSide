// Offline cache for the BlindSide PWA.
// Bump VERSION whenever index.html or the icons change, so phones pick up the new files.
const VERSION = 'blindside-v76';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png',
  './supabase/functions/poker/blackjack.js',
  './supabase/functions/poker/banca.js',
  './supabase/functions/poker/roulette.js',
  './js/sound.js?v=1',
  './js/shop.js?v=30',
  './assets/shop/frame/electric.svg',
  './assets/shop/frame/electric-fx.svg',
  './assets/shop/frame/emerald.svg',
  './assets/shop/frame/emerald-fx.svg',
  './assets/shop/frame/fire.svg',
  './assets/shop/frame/fire-fx.svg',
  './assets/shop/frame/gold.svg',
  './assets/shop/frame/gold-fx.svg',
  './assets/shop/av/cyber.svg',
  './assets/shop/av/emerald.svg',
  './assets/shop/av/king.svg',
  './assets/shop/av/million.svg',
  './assets/shop/av/reaper.svg',
  './assets/shop/av/shadow.svg',
  './assets/shop/av/wolf.svg',
  './assets/shop/back/blood.svg',
  './assets/shop/back/cyber.svg',
  './assets/shop/back/diamond.svg',
  './assets/shop/back/emerald.svg',
  './assets/shop/back/fortune.svg',
  './assets/shop/back/royal.svg',
  './assets/shop/chips/diamond.svg',
  './assets/shop/chips/emerald.svg',
  './assets/shop/chips/galaxy.svg',
  './assets/shop/chips/neon.svg',
  './assets/shop/chips/royal.svg',
  './assets/shop/chips/skull.svg',
  './assets/shop/table/atlantis.svg',
  './assets/shop/table/cyber.svg',
  './assets/shop/table/emerald.svg',
  './assets/shop/table/inferno.svg',
  './assets/shop/table/royal.svg',
  './assets/shop/table/velvet.svg',
  './assets/shop/win/diamond.svg',
  './assets/shop/win/inferno.svg',
  './assets/shop/win/jackpot.svg',
  './assets/shop/win/king.svg',
  './assets/shop/win/mystic.svg',
  './assets/shop/win/thunder.svg',
  './assets/shop/icon/title-shark.svg',
  './assets/shop/icon/title-bluff.svg',
  './assets/shop/icon/title-gem.svg',
  './assets/shop/icon/title-roller.svg',
  './assets/shop/icon/title-netrunner.svg',
  './assets/shop/icon/title-reaper.svg',
  './assets/shop/icon/title-royalty.svg',
  './assets/shop/icon/title-highroller.svg',
  './assets/shop/icon/title-grandvip.svg',
  './assets/shop/icon/emote-classic.svg',
  './assets/shop/icon/emote-casino.svg',
  './assets/shop/icon/emote-cyber.svg',
  './assets/shop/icon/emote-underworld.svg',
  './assets/shop/icon/emote-royal.svg',
  './assets/shop/icon/bet-shock.svg',
  './assets/shop/icon/bet-bolt.svg',
  './assets/shop/icon/bet-burn.svg',
  './assets/shop/icon/bet-crown.svg',
  './assets/shop/icon/sound-velvet_lounge.svg',
  './assets/shop/icon/sound-smoky_blues.svg',
  './assets/shop/icon/sound-midnight_speakeasy.svg',
  './assets/shop/icon/sound-noir_sax.svg',
  './assets/shop/icon/sound-monte_carlo_vip.svg',
  './assets/shop/av/diamond.svg',
  './assets/shop/back/velvet.svg',
  './assets/shop/chips/velvet.svg',
  './assets/shop/table/platinum.svg',
  './assets/shop/win/emerald.svg',
  './assets/shop/frame/velvet.svg',
  './assets/shop/frame/velvet-fx.svg',
  './assets/shop/frame/diamond.svg',
  './assets/shop/frame/diamond-fx.svg'
];

self.addEventListener('install', e => {
  // Don't take over straight away: the page picks a safe moment (outside a running online hand, see index.html).
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)));
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Live game data (Supabase) must always come from the network.
  if (new URL(req.url).hostname.endsWith('supabase.co')) return;
  // Pages: try the network first so updates arrive, fall back to the cached copy offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  // Everything else (icons, Google Fonts): cache first, then network, storing what we fetch.
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});
