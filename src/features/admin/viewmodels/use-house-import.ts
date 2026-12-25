import { useCallback, useEffect, useRef, useState } from 'react';

import {
  type HouseImport,
  connectHouse,
  fetchHouseResidents,
  houseConfig,
  oncePerKey,
  toHouseImport,
} from '@/features/admin/models';

import { type HouseStopReason, houseErrorMessage } from './house-import';

export type HouseImportState =
  | { step: 'idle' }
  /** 새 창에서 허용하기를 기다린다 */
  | { step: 'waiting' }
  | { step: 'stopped'; reason: HouseStopReason }
  | { step: 'fetching' }
  | { step: 'error'; message: string }
  | { step: 'ready'; data: HouseImport };

// 허용 한 번에 요청도 한 번이다. 화면이 두 번 그려져도 같은 허용으로 다시 부르지 않는다.
const fetchOnce = oncePerKey((token: string) => fetchHouseResidents(token));

/**
 * 하우스 사이트에서 거주자 명단을 받아 온다: 허용 창 열기 → 허용 기다리기 → 한 번 받아 오기.
 * 받은 확인 값은 이 함수 안의 변수로만 지나가고 상태나 저장소에 남지 않는다.
 */
export function useHouseImport() {
  const [state, setState] = useState<HouseImportState>({ step: 'idle' });
  // 지금 기다리는 창. 다시 시작하거나 그만두면 앞의 것은 버린다.
  const session = useRef<{ cancel: () => void } | null>(null);

  /** 누르는 순간에 불러야 한다. 창을 바로 연다. */
  const start = useCallback((onReady?: (data: HouseImport) => void) => {
    session.current?.cancel();
    const nonce = crypto.randomUUID();
    const opened = connectHouse(window, houseConfig, nonce);
    session.current = opened;
    const current = () => session.current === opened;
    setState({ step: 'waiting' });
    void opened.outcome
      .then(async (outcome) => {
        if (!current() || outcome.status === 'cancelled') return;
        if (outcome.status !== 'granted') {
          setState({ step: 'stopped', reason: outcome.status });
          return;
        }
        setState({ step: 'fetching' });
        const data = toHouseImport(await fetchOnce(nonce, outcome.token));
        if (!current()) return;
        setState({ step: 'ready', data });
        onReady?.(data);
      })
      .catch((e: unknown) => {
        if (current()) setState({ step: 'error', message: houseErrorMessage(e) });
      });
  }, []);

  /** 기다리던 것을 그만두고 받아 온 명단도 버린다. */
  const reset = useCallback(() => {
    session.current?.cancel();
    session.current = null;
    setState({ step: 'idle' });
  }, []);

  useEffect(
    () => () => {
      session.current?.cancel();
      session.current = null;
    },
    [],
  );

  return { state, start, reset };
}
