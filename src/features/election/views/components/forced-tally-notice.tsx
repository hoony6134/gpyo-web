import { Notice } from '@/common/components';
import {
  type ElectionStatus,
  type ForcedTally,
  forcedTallyLine,
} from '@/features/election/viewmodels';

/** 개표 기준에 못 미쳤는데도 표를 열기로 한 선거라는 사실과 그 이유. 관리 화면과 결과 화면이 같은 말을 쓴다. */
export function ForcedTallyNotice({
  forced,
  status,
  quorumPct,
  className,
}: ForcedTallyNotice.Props) {
  if (!forced) return null;
  return (
    <Notice tone="warning" className={className}>
      {forcedTallyLine(status, quorumPct)}
      <span className="mt-1.5 block font-medium break-words whitespace-pre-wrap">
        이유: {forced.reason}
      </span>
    </Notice>
  );
}

export namespace ForcedTallyNotice {
  export type Props = {
    /** 없으면 아무것도 그리지 않는다 */
    forced: ForcedTally | null | undefined;
    status: ElectionStatus | string;
    quorumPct: number | null;
    className?: string;
  };
}
