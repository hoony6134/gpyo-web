/// <reference lib="webworker" />
// 앱 셸만 미리 담아 두는 서비스 워커.
//
// 지키는 것:
// - 같은 출처의 GET 만 다룬다. gpyo-api, gpyo-box, IdP 로 가는 요청은 건드리지 않는다(respondWith 를 부르지 않는다).
// - 캐시에 넣는 것은 빌드가 만든 정적 파일뿐이다. 투표권, 표, 응답 본문은 넣지 않는다.
// - 새 버전은 사용자가 "새로 고침"을 눌러야 적용된다(투표 도중에 화면이 바뀌지 않게).
export {};

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string | null }[];
};

// 빌드가 같은 파일을 두 번 적어 주기도 한다(매니페스트 아이콘). 겹치면 cache.addAll 이 실패하므로 한 번씩만 남긴다.
const entries = [...new Map(self.__WB_MANIFEST.map((e) => [e.url, e])).values()];
const version = entries
  .map((e) => `${e.url}:${e.revision ?? ''}`)
  .join('|')
  .split('')
  .reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7)
  .toString(16);
const SHELL = `gpyo-shell-${version}`;
const STATIC = 'gpyo-static';
const shellUrls = new Set(entries.map((e) => new URL(e.url, self.location.origin).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) =>
        cache.addAll(
          entries.map((e) => new Request(e.url, { cache: 'reload', credentials: 'omit' })),
        ),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL && k !== STATIC).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html', { cacheName: SHELL }).then((hit) => hit ?? fetch(req)),
    );
    return;
  }
  if (shellUrls.has(url.pathname)) {
    event.respondWith(
      caches.match(url.pathname, { cacheName: SHELL }).then((hit) => hit ?? fetch(req)),
    );
    return;
  }
  // 해시가 붙은 정적 파일(글꼴 조각 등)은 처음 쓸 때 담는다.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') void cache.put(req, res.clone());
        return res;
      }),
    );
  }
});
