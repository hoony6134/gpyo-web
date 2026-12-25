import { useCallback, useEffect, useRef, useState } from 'react';

import { registerSW } from 'virtual:pwa-register';

const READY_EVENT = 'gpyo:update-ready';

/**
 * 새 버전이 있는지 지금 확인한다. 있으면 화면 아래 안내가 뜬다.
 * `found` 새 버전이 있음, `latest` 최신임, `unavailable` 이 브라우저나 개발 환경에서는 확인할 수 없음.
 */
export async function checkForUpdate(): Promise<'found' | 'latest' | 'unavailable'> {
  if (!('serviceWorker' in navigator)) return 'unavailable';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 'unavailable';
  await reg.update();
  if (reg.waiting) {
    window.dispatchEvent(new Event(READY_EVENT));
    return 'found';
  }
  const installing = reg.installing;
  if (!installing) return 'latest';
  // 내려받는 중이면 끝날 때까지 기다린다. 끝나면 등록할 때 건 안내가 스스로 뜬다.
  await new Promise<void>((resolve) => {
    const done = () => {
      if (installing.state === 'installed' || installing.state === 'redundant') resolve();
    };
    installing.addEventListener('statechange', done);
    done();
  });
  if (reg.waiting) window.dispatchEvent(new Event(READY_EVENT));
  return reg.waiting ? 'found' : 'latest';
}

/**
 * 서비스 워커를 등록하고, 새 버전이 준비되면 알려 준다.
 * 새 버전은 `apply()` 를 불러야 적용된다. 투표 도중에 화면이 저절로 바뀌지 않게 하려는 것이다.
 */
export function usePwaUpdate() {
  const [ready, setReady] = useState(false);
  const update = useRef<((reload?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    update.current = registerSW({
      immediate: true,
      onNeedRefresh: () => setReady(true),
    });
    // 손으로 확인했을 때 이미 받아 둔 새 버전이 있으면 안내를 다시 띄운다.
    const show = () => setReady(true);
    window.addEventListener(READY_EVENT, show);
    return () => window.removeEventListener(READY_EVENT, show);
  }, []);

  const apply = useCallback(() => void update.current?.(true), []);
  const dismiss = useCallback(() => setReady(false), []);
  return { ready, apply, dismiss };
}
