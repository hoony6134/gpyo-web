import { useEffect } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, isHttpError } from '@/common/lib';
import {
  type EligibilityRequestKind,
  REASON_MAX,
  eligibilityApi,
} from '@/features/election/models';

export {
  type EligibilityRequest,
  type EligibilityRequestKind,
  type EligibilityState,
} from '@/features/election/models';

const client = eligibilityApi(api);

export const REQUEST_REASON_MAX = REASON_MAX;

/** 신청할 때 고르는 상황 → 서버의 신청 유형 */
export const requestKinds: { kind: EligibilityRequestKind; label: string }[] = [
  { kind: 'NOT_ON_ROSTER', label: '명부에서 빠졌어요' },
  { kind: 'WRONG_CATEGORY', label: '소속이 달라요' },
  { kind: 'OTHER', label: '기타' },
];

/** 신청할 수 없는 이유를 화면 문구로. 폼을 보여 주는 경우(null)와 따로 다루는 경우는 뺀다. */
export function blockedMessage(code: string | null): string | null {
  switch (code) {
    case 'ELECTION_NOT_FROZEN':
      return '아직 선거인 명부가 확정되지 않았어요. 확정된 뒤에 다시 확인해 주세요.';
    case 'REQUESTS_CLOSED':
      return '투표가 끝나서 이의신청을 받지 않아요.';
    case 'REQUEST_LIMIT':
      return '이 선거에서 낼 수 있는 신청을 모두 썼어요. 선거관리위원회에 직접 알려 주세요.';
    case 'STUDENT_ID_REQUIRED':
      return '학번이 확인된 계정으로만 신청할 수 있어요.';
    case 'MARKED_INELIGIBLE':
      return '선거권이 없는 것으로 확인된 상태예요. 선거관리위원회에 문의해 주세요.';
    default:
      return null;
  }
}

/**
 * 내 이의신청 상태. 접수된 동안에는 30초마다 다시 묻고,
 * 승인되어 선거인이 되면 선거 목록과 상세를 새로 받게 한다.
 */
export function useEligibilityState(id: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['eligibility', id],
    queryFn: () => client.mine(id),
    retry: (count, e) => !(isHttpError(e) && e.status >= 400 && e.status < 500) && count < 2,
    refetchInterval: (q) => (q.state.data?.request?.status === 'PENDING' ? 30_000 : false),
  });
  const eligible = query.data?.eligible === true;
  useEffect(() => {
    if (!eligible) return;
    void qc.invalidateQueries({ queryKey: ['elections'] });
    void qc.invalidateQueries({ queryKey: ['election', id] });
  }, [eligible, id, qc]);
  return query;
}

export function useFileEligibilityRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string; kind: EligibilityRequestKind }) =>
      client.file(id, { reason: input.reason.trim(), kind: input.kind }),
    // 이미 접수돼 있었다는 응답(409)이어도 상태를 새로 받아 보여 준다
    onSettled: () => qc.invalidateQueries({ queryKey: ['eligibility', id] }),
  });
}
