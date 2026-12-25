import { Pill, ProgressBar } from '@/common/components';
import { cn, formatNumber, formatPct } from '@/common/utils';
import {
  type RankedReport,
  denominatorLabel,
  rankedHeadline,
  rankingLabel,
  roundSentences,
} from '@/features/election/viewmodels';

/**
 * 순위 선택 문항의 결과. 누가 당선됐는지(또는 동률인지)를 먼저 보이고,
 * 단계마다 누가 몇 표였는지, 누가 탈락했고 그 표가 어디로 갔는지를 문장으로 적는다.
 * 공개된 원자료(1순위와 2순위 조합별 표 수)는 접어 둔다.
 */
export function RankedResult({ report }: RankedResult.Props) {
  const tone =
    report.status === 'elected' ? 'positive' : report.status === 'tie' ? 'warning' : 'neutral';
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone}>순위 선택</Pill>
          <span className="text-ink-2 text-[13px] leading-[18px]">
            유효 {formatNumber(report.valid)}표
            {report.blank > 0 && `, 기권 ${formatNumber(report.blank)}표`}
          </span>
        </div>
        <span className="text-[22px] leading-7 font-bold tracking-[-0.3px]">
          {rankedHeadline(report)}
        </span>
        {report.order && (
          <span className="text-ink-2 text-[13px] leading-[18px]">
            가장 적은 표가 같았던 단계에서는 선거관리 기구가 정한 순서를 따랐어요.
          </span>
        )}
      </div>

      <ol className="m-0 flex list-none flex-col gap-5 p-0">
        {report.rounds.map((round) => (
          <li key={round.round} className="border-line flex flex-col gap-3 border-t pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="m-0 text-[15px] leading-[22px] font-bold">{round.round}단계</h3>
              <span className="text-ink-2 text-[13px] leading-[18px]">
                {formatNumber(round.denominator)}표 가운데 {formatNumber(round.needed)}표 이상이면
                과반
              </span>
            </div>
            {round.rows.map((row) => {
              const out = round.eliminated?.option === row.option;
              const won = report.status === 'elected' && report.winner?.option === row.option;
              const lead = won && round.round === report.rounds.length;
              return (
                <div key={row.option} className="flex flex-col gap-2">
                  <div
                    className={cn(
                      'flex justify-between gap-3 text-[15px]',
                      lead ? 'font-bold' : 'font-semibold',
                      out && 'text-ink-2',
                    )}
                  >
                    <span className="min-w-0">
                      {row.label}
                      {out && ' (탈락)'}
                    </span>
                    <span className="shrink-0">
                      {formatNumber(row.votes)}표
                      {row.gained > 0 && ` (+${formatNumber(row.gained)})`}, {formatPct(row.share)}
                    </span>
                  </div>
                  <ProgressBar
                    value={row.share}
                    tone={lead ? 'accent' : 'muted'}
                    size="md"
                    label={`${round.round}단계 ${row.label} 득표율`}
                  />
                </div>
              );
            })}
            {round.exhausted > 0 && (
              <span className="text-ink-2 text-[13px] leading-[18px]">
                더 세지 않는 표 {formatNumber(round.exhausted)}표
              </span>
            )}
            <ul className="text-ink-soft m-0 flex list-none flex-col gap-1.5 p-0 text-[14px] leading-[21px]">
              {roundSentences(report, round).map((sentence) => (
                <li key={sentence}>{sentence}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <details className="bg-bg rounded-[14px] px-4 py-3">
        <summary className="cursor-pointer text-[15px] leading-[22px] font-semibold">
          순위 조합별 표 수 보기
        </summary>
        <p className="text-ink-2 m-0 mt-2 text-[13px] leading-[18px]">
          개표로 공개되는 값은 이 표 수뿐이에요. 위 단계는 모두 이 값에서 계산한 것이고, 과반은{' '}
          {denominatorLabel(report)}를 기준으로 따져요.
        </p>
        <table className="mt-3 w-full border-collapse text-[14px] leading-[21px]">
          <thead>
            <tr className="text-ink-2 text-left text-[13px]">
              <th scope="col" className="py-1.5 pr-3 font-semibold">
                적은 순위
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                표 수
              </th>
            </tr>
          </thead>
          <tbody>
            {report.tuples.map((t) => (
              <tr key={t.ranking.join('-')} className="border-line border-t">
                <td className="py-1.5 pr-3">{rankingLabel(t.labels)}</td>
                <td className="py-1.5 text-right font-semibold tabular-nums">
                  {formatNumber(t.count)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export namespace RankedResult {
  export type Props = { report: RankedReport };
}
