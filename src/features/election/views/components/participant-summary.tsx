import { InfoRow, Notice } from '@/common/components';
import { cn, formatNumber, formatPct } from '@/common/utils';
import {
  LOGIN_GATE_NOTE,
  type ParticipantSummary,
  impactText,
  invalidBallotNote,
} from '@/features/election/viewmodels';

/**
 * 명부 없는 선거의 참여 수: 참여, 무효 처리, 유효 참여, 전체 학생 수에 견준 비율, 개표 기준.
 * 개표한 뒤에는 무효 처리한 참여자의 표가 결과를 바꿀 수 있는 범위인지도 문항마다 알린다.
 * 숫자만 보여 주고 이름은 어디에도 없다.
 */
export function ParticipantSummaryView({
  summary,
  contests,
  className,
}: ParticipantSummaryView.Props) {
  const s = summary;
  const impacts = s.contests ?? [];
  const note = invalidBallotNote(s.ballotType === 'OPEN');
  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      <InfoRow label="참여">{formatNumber(s.participants)}명</InfoRow>
      <InfoRow label="무효 처리">{formatNumber(s.invalid)}명</InfoRow>
      <InfoRow label="유효 참여">{formatNumber(s.valid)}명</InfoRow>
      <InfoRow label="전체 학생">
        {formatNumber(s.total)}명 가운데 {formatPct(s.pct)}
      </InfoRow>
      {s.quorumPct !== null && (
        <InfoRow label="개표 기준">
          <span className={s.quorumMet ? 'text-positive' : 'text-warning'}>
            {formatPct(s.quorumPct)} 이상
            {s.quorumNeeded !== null ? ` (${formatNumber(s.quorumNeeded)}명)` : ''},{' '}
            {s.quorumMet ? '충족' : '미달'}
          </span>
        </InfoRow>
      )}
      <p className="text-ink-2 m-0 text-[13px] leading-[18px] break-words">
        명부 없이 로그인한 모든 사용자가 참여한 투표예요. {LOGIN_GATE_NOTE}
        {s.note ? ` 전체 학생 수의 출처: ${s.note}` : ''}
      </p>
      {s.invalid > 0 && (
        <p className="text-ink-2 m-0 text-[13px] leading-[18px]">
          투표율과 개표 기준은 무효 처리한 사람을 뺀 유효 참여 수로 계산해요.
        </p>
      )}

      {s.invalid > 0 && impacts.length > 0 && (
        <>
          {s.atRisk ? (
            <Notice tone="warning" icon={false}>
              무효 처리된 참여자의 표가 결과를 바꿀 수 있는 범위예요. {note} 이 결과를 그대로
              받아들일지, 다시 투표할지는 선거관리 기구가 정해야 해요.
            </Notice>
          ) : (
            <Notice tone="neutral" icon={false}>
              무효 처리된 참여자의 표를 가장 불리하게 가정해도 결과는 바뀌지 않아요. {note}
            </Notice>
          )}
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {impacts.map((c, k) => (
              <li key={k} className="flex flex-col gap-1 text-[13px] leading-[18px]">
                {impacts.length > 1 && (
                  <span className="font-semibold break-words">{c.title || `문항 ${k + 1}`}</span>
                )}
                <span className={cn('break-words', c.atRisk ? 'text-warning-ink' : 'text-ink-2')}>
                  표 차이는 {formatNumber(c.margin)}표예요.{' '}
                  {impactText(c, s.invalid, contests[k] ?? [])}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export namespace ParticipantSummaryView {
  export type Props = {
    summary: ParticipantSummary;
    /** 문항별 선택지 이름. 가장 불리한 가정에서 당선자가 바뀔 때 이름을 적는 데 쓴다 */
    contests: string[][];
    className?: string;
  };
}
