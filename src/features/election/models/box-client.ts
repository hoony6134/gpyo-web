import { type FetchLike, readJson } from '@/common/lib';

import {
  type BallotAccepted,
  type BallotSubmission,
  type BoardJson,
  type BoxElection,
  type ReceiptLookup,
  type ShareJson,
} from './types';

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
    board: (boxUrl: string, id: string) => send<BoardJson>(`${base(boxUrl, id)}/board`, 'GET'),
    aggregate: (boxUrl: string, id: string) =>
      send<{ count: number; chainHash: string }>(`${base(boxUrl, id)}/aggregate`, 'GET'),
    submitDecryptions: (boxUrl: string, id: string, trustee: number, shares: ShareJson[][]) =>
      send<unknown>(`${base(boxUrl, id)}/decryptions`, 'POST', { trustee, shares }),
  };
}

export type BoxClient = ReturnType<typeof createBoxClient>;
