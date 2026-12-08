/* 総監択一アプリ Service Worker（オフライン対応）
 * アプリ本体を更新したら CACHE_VERSION の数字を上げてください。
 */
const CACHE_VERSION = 'v2';
const CACHE = `sokan-${CACHE_VERSION}`;
const APP_SHELL = [
  './', './index.html', './style.css', './app.js', './manifest.json',
  './questions.json', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sokan-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 問題データ: ネット優先（最新を取得）→ 失敗したらキャッシュ
  if (url.pathname.endsWith('/questions.json')) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./questions.json', copy));
        return res;
      }).catch(() => caches.match('./questions.json'))
    );
    return;
  }

  // それ以外（本体・Chart.js・フォント）: キャッシュ優先＋裏で更新
  e.respondWith(
    caches.match(req, { ignoreSearch: url.origin === location.origin }).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
