import { type FetchLike, readJson } from '@/common/lib';

import {
  type BallotAccepted,
  type BallotSubmission,
  type BoardJson,
  type BoxElection,
  type ReceiptLookup,
  type ShareJson,
} from './types';

/** GET /elections/:id/board?from= 의 응답. 옛 투표함은 `page` 없이 전체를 한 번에 준다. */
type BoardPage = BoardJson & { page?: { from: number; next: number | null } };

const enc = encodeURIComponent;

/**
 * api 가 알려 준 투표함 주소가 빌드에 넣은 투표함 출처와 같은지 확인한다.
 * 다르면 표를 보내지 않는다(다른 곳으로 표가 새지 않게).
 */
export function resolveBoxUrl(boxUrl: string, expectedBase: string): string {
  const url = new URL(boxUrl);
  if (expectedBase && url.origin !== new URL(expectedBase).origin)
    throw new Error('투표함 주소가 이 앱에 설정된 주소와 달라요. 제출하지 않았어요.');
  // api 는 투표함의 주소만 알려 준다 (예: https://box.example). 경로 접두 /v1 은 여기서 붙인다.
  const base = boxUrl.replace(/\/+$/, '');
  return /\/v1$/.test(base) ? base : `${base}/v1`;
}

/**
 * gpyo-box 클라이언트.
 *
 * 투표함에는 누구인지 알릴 만한 것을 보내지 않는다:
 * Authorization 헤더 없음, 쿠키 없음(credentials: 'omit'), Referer 없음.
 * 이 파일은 세션 저장소를 import 하지 않는다.
 */
export function createBoxClient(fetchImpl?: FetchLike) {
  const send = async <T>(url: string, method: 'GET' | 'POST', body?: unknown): Promise<T> => {
    const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    const res = await doFetch(url, {
      method,
      headers:
        body === undefined
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      mode: 'cors',
    });
    return readJson<T>(res);
  };
  const base = (boxUrl: string, id: string) => `${boxUrl}/elections/${enc(id)}`;
  return {
    election: (boxUrl: string, id: string) => send<BoxElection>(base(boxUrl, id), 'GET'),
    submitBallot: (boxUrl: string, id: string, body: BallotSubmission) =>
      send<BallotAccepted>(`${base(boxUrl, id)}/ballots`, 'POST', body),
    findReceipt: (boxUrl: string, id: string, receipt: string) =>
      send<ReceiptLookup>(`${base(boxUrl, id)}/receipts/${enc(receipt)}`, 'GET'),
    /**
     * 게시판 전체. 투표함이 쪽으로 나눠 주는 것을 차례로 받아 이어 붙인다
     * (표가 많으면 한 응답에 다 담기지 않는다). 이어 붙인 기록이 맞는지는 받은 쪽이 체인으로 검증한다.
     */
    board: async (boxUrl: string, id: string): Promise<BoardJson> => {
      const entries: BoardJson['entries'] = [];
      for (let from = 0, pages = 0; ; pages++) {
        const part = await send<BoardPage>(`${base(boxUrl, id)}/board?from=${from}`, 'GET');
        if (!Array.isArray(part?.entries)) throw new Error('투표함이 게시판을 주지 않았어요.');
        entries.push(...part.entries);
        const next = part.page?.next ?? null;
        if (next === null)
          return { format: part.format, election: part.election, entries, tally: part.tally };
        // 다음 쪽은 지금까지 받은 기록 바로 뒤에서 시작해야 한다
        if (next !== entries.length || part.entries.length === 0 || pages > 10_000)
          throw new Error('투표함이 준 게시판의 쪽이 이어지지 않아요.');
        from = next;
      }
    },
    aggregate: (boxUrl: string, id: string) =>
      send<{ count: number; chainHash: string }>(`${base(boxUrl, id)}/aggregate`, 'GET'),
    submitDecryptions: (boxUrl: string, id: string, trustee: number, shares: ShareJson[][]) =>
      send<unknown>(`${base(boxUrl, id)}/decryptions`, 'POST', { trustee, shares }),
  };
}

export type BoxClient = ReturnType<typeof createBoxClient>;
