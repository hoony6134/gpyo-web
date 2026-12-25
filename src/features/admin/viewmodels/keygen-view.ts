import { type AdminStatus } from '@/features/admin/models';

/** 문턱 방식의 키 절차 세 단계를 부르는 이름 */
export const KEYGEN_STAGE_LABEL = {
  keys: '키 내기',
  deals: '조각 나누기',
  confirms: '확인',
} as const;

/** 위원 한 명이 키 절차의 세 단계 가운데 몇 단계를 마쳤는지 */
export function keygenStepsDone(status: Pick<AdminStatus, 'keygen'>, index: number): number {
  const s = status.keygen?.submitted;
  if (!s) return 0;
  return [s.keys, s.deals, s.confirms].filter((part) => part[index] === true).length;
}

/**
 * 개표에 필요한 부분 복호화 수와 지금까지 모인 수.
 * 전원 방식은 위원 전원, 문턱 방식은 정한 수다. 옛 서버가 필요한 수를 주지 않으면 전원으로 본다.
 */
export function decryptionProgress(
  status: Pick<AdminStatus, 'trustees' | 'decryptionsRequired' | 'keyMode'>,
): { submitted: number; required: number; total: number; threshold: boolean; ready: boolean } {
  const total = status.trustees.length;
  const submitted = status.trustees.filter((t) => t.decryptionSubmitted).length;
  const threshold = status.keyMode?.mode === 'THRESHOLD';
  const required = Math.min(total, status.decryptionsRequired ?? total);
  return { submitted, required, total, threshold, ready: total > 0 && submitted >= required };
}
