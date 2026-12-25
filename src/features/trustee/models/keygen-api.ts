import { api } from '@/common/lib';

import { type ComplaintVerdict, type KeygenJson } from './ceremony';

/** GET /elections/:id/keygen. 기록에는 비밀이 없다(조각은 받는 위원만 풀 수 있는 암호문이다). */
export type KeygenView = {
  id: string;
  status: string;
  mode: 'ALL' | 'THRESHOLD';
  /** 개표에 필요한 위원 수 */
  threshold: number | null;
  /** 내 위원 번호. 위원이 아니면 null */
  me: number | null;
  trustees: { index: number; name: string }[];
  /** 지금까지의 기록. 절차를 시작할 수 없는 설정이면 null */
  keygen: KeygenJson | null;
  // 아래는 서버가 계산해 준 값이다. 위원의 화면은 이 값을 쓰지 않고 기록에서 다시 계산한다.
  stage: string | null;
  waiting: number[];
  verdicts: ComplaintVerdict[];
  publicKey: string | null;
  startedAt: string | null;
};

export type KeygenPost = {
  /** 기록을 만들 때 본 절차의 이름. 그사이 다시 시작됐으면 서버가 받지 않는다 */
  ceremony: string;
  kind: 'key' | 'deal' | 'confirm' | 'complaint';
  record: unknown;
  /** kind 가 key 일 때: 보관소에 맡긴 비밀의 식별값 */
  keyId?: string;
};

const enc = encodeURIComponent;

export const keygenApi = {
  get: (id: string) => api.get<KeygenView>(`/elections/${enc(id)}/keygen`),
  post: (id: string, body: KeygenPost) =>
    api.post<KeygenView>(`/elections/${enc(id)}/keygen`, body),
  /** 관리자: 새 이름으로 처음부터 다시 시작한다 */
  restart: (id: string) => api.post<KeygenView>(`/elections/${enc(id)}/keygen/restart`),
};

export type KeygenApi = typeof keygenApi;
