import { type ApiClient } from '@/common/lib';

import {
  type ClosingInfo,
  type ElectionInfo,
  type ElectionResult,
  type ElectionSummary,
  type MyOpenBallot,
  type ParticipantSummary,
  type Turnout,
} from './types';

const enc = encodeURIComponent;

/** gpyo-api 의 유권자용 호출. 모두 세션 JWT 가 붙는다(투표율만 예외). */
export const electionApi = (api: ApiClient) => ({
  list: () => api.get<ElectionSummary[]>('/elections'),
  get: (id: string) => api.get<ElectionInfo>(`/elections/${enc(id)}`),
  /** 가려진 값만 보낸다. 서버는 무엇에 서명하는지 알 수 없다. */
  issueToken: (id: string, blinded: string) =>
    api.post<{ blindSig: string }>(`/elections/${enc(id)}/token`, { blinded }),
  /** 선거와 투표율 페이지의 공개 범위가 모두 PUBLIC 이면 로그인 없이도 열린다. 세션이 있으면 붙여 보낸다. */
  turnout: (id: string) => api.get<Turnout>(`/elections/${enc(id)}/turnout`, { auth: 'optional' }),
  /** 기명투표의 표. 누가 무엇을 골랐는지 서버에 그대로 기록된다. */
  castOpenBallot: (id: string, choices: number[]) =>
    api.post<MyOpenBallot>(`/elections/${enc(id)}/open-ballot`, { choices }),
  myOpenBallot: (id: string) => api.get<MyOpenBallot>(`/elections/${enc(id)}/open-ballot/me`),
  /** 개표 기준 확인. 충족했으면 투표함이 부분 복호화를 받기 시작한다. */
  releaseTally: (id: string) =>
    api.post<{ id: string; status: string; released: boolean }>(
      `/elections/${enc(id)}/tally/release`,
    ),
  /** 키 방식, 선거 공개키, 마감 공고. 볼 수 있는 사람에게는 누구에게나 같은 값이다 */
  closing: (id: string) =>
    api.get<ClosingInfo>(`/elections/${enc(id)}/closing`, { auth: 'optional' }),
  result: (id: string) => api.get<ElectionResult>(`/elections/${enc(id)}/result`),
  /** 명부 없는 선거의 참여 수. 공표한 뒤에는 로그인 없이 열린다. */
  participantSummary: (id: string) =>
    api.get<ParticipantSummary>(`/elections/${enc(id)}/participants/summary`, {
      auth: 'optional',
    }),
});

export type ElectionApi = ReturnType<typeof electionApi>;
