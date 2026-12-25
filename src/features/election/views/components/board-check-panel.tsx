import { AlertBadge, Button, CheckBadge, Notice, Spinner } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { formatNumber } from '@/common/utils';
import { type ElectionJson, useBoardCheck } from '@/features/election/viewmodels';

/**
 * "결과 직접 검증하기". 투표함에서 게시판을 내려받아 이 브라우저에서 처음부터 다시 검증한다.
 */
export function BoardCheckPanel({
  election,
  boxUrl,
  buttonVariant = 'secondary',
  label,
}: BoardCheckPanel.Props) {
  const check = useBoardCheck(election.id, boxUrl);
  const report = check.data;

  return (
    <div className="flex flex-col gap-3">
      {report?.ok && (
        <ul className="m-0 flex list-none flex-col p-0">
          {[
            {
              title: '표가 지워지거나 바뀌지 않았어요',
              desc: `투표함 기록 ${formatNumber(report.entries)}건이 순서대로 이어져 있어요.`,
            },
            {
              title: '모든 표에 정당한 투표권이 있어요',
              desc: `서명 확인 ${formatNumber(report.entries)} / ${formatNumber(report.entries)}, 중복 없음`,
            },
            report.published
              ? {
                  title: '표 수가 선거인 수를 넘지 않아요',
                  desc: `표 ${formatNumber(report.counted)} ≤ 발급 ${formatNumber(report.published.issued)} ≤ 선거인 ${formatNumber(report.published.electorate)}`,
                }
              : null,
            report.counts
              ? {
                  title: report.published
                    ? '다시 집계한 결과가 발표와 같아요'
                    : '다시 집계한 결과가 게시판과 같아요',
                  desc: report.counts
                    .map((row, k) =>
                      row
                        .map((n, o) => `${election.contests[k]?.options[o] ?? o + 1} ${n}`)
                        .join(' · '),
                    )
                    .join(' / '),
                }
              : {
                  title: '아직 개표 전이에요',
                  desc: '득표는 개표가 끝난 뒤 다시 계산할 수 있어요.',
                },
          ]
            .filter((v) => v !== null)
            .map((row) => (
              <li
                key={row.title}
                className="border-line flex items-center gap-3 border-b py-3.5 last:border-b-0"
              >
                <CheckBadge />
                <div className="flex min-w-0 flex-col gap-[5px]">
                  <span className="text-[15px] font-semibold">{row.title}</span>
                  <span className="text-ink-2 text-[13px] leading-[18px]">{row.desc}</span>
                </div>
              </li>
            ))}
        </ul>
      )}
      {report && !report.ok && (
        <div
          role="alert"
          className="bg-negative-soft text-negative flex items-start gap-2.5 rounded-[14px] p-4"
        >
          <AlertBadge className="mt-0.5" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[15px] leading-[22px] font-semibold">
              검증을 통과하지 못했어요
            </span>
            <span className="text-[13px] leading-[18px]">{report.reason}</span>
          </div>
        </div>
      )}
      {check.isError && <Notice tone="negative">{errorMessage(check.error)}</Notice>}
      <Button
        block
        variant={buttonVariant}
        disabled={check.isPending || !boxUrl}
        onClick={() => check.mutate()}
      >
        {check.isPending ? (
          <span className="flex items-center gap-2.5">
            <Spinner className="size-5" /> 검증하는 중
          </span>
        ) : report ? (
          '다시 검증하기'
        ) : (
          (label ?? '결과 직접 검증하기')
        )}
      </Button>
    </div>
  );
}

export namespace BoardCheckPanel {
  export type Props = {
    election: ElectionJson;
    boxUrl: string | undefined;
    buttonVariant?: 'secondary' | 'surface' | 'primary';
    label?: string;
  };
}
