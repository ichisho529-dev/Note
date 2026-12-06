// 魔法のノート Service Worker
// - オフラインでも開けるように、アプリのファイルをキャッシュする
// - アプリ内で作った .ics（カレンダー追加用）を URL として配信する
const APP_CACHE = 'magicnote-app-v1';
const ICS_CACHE = 'magicnote-ics';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const cache = await caches.open(APP_CACHE);
      try {
        const res = await fetch(scope, { cache: 'reload' });
        await cache.put(scope, res.clone());
        const html = await res.text();
        const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((m) => new URL(m[1], scope).href)
          .filter((u) => u.startsWith(scope));
        await cache.addAll([...new Set(urls)]);
      } catch (e) {
        // オフラインでのインストールなどは次回に任せる
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('magicnote-app-') && key !== APP_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = self.registration.scope;

  // カレンダー追加用の .ics
  if (url.pathname.includes('/ics/') && url.pathname.endsWith('.ics')) {
    event.respondWith(
      caches.open(ICS_CACHE).then(async (c) => (await c.match(req)) ?? new Response('見つかりません', { status: 404 })),
    );
    return;
  }

  // ページ本体: ネット優先（新しい版を取りに行く）、だめならキャッシュ
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          const cache = await caches.open(APP_CACHE);
          await cache.put(scope, res.clone());
          return res;
        } catch {
          return (await caches.match(scope)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // JS/CSS/画像: キャッシュ優先（ファイル名に版が入っているので安全）
  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) (await caches.open(APP_CACHE)).put(req, res.clone());
      return res;
    })(),
  );
});
