import { useCallback, useEffect, useRef, useState } from 'react';

import { registerSW } from 'virtual:pwa-register';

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
  }, []);

  const apply = useCallback(() => void update.current?.(true), []);
  const dismiss = useCallback(() => setReady(false), []);
  return { ready, apply, dismiss };
}
