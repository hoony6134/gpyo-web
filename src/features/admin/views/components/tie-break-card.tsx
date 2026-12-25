import { useState } from 'react';

import { Button, Card, ConfirmDialog, Notice, SectionTitle, Skeleton } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { useTallyPreview, useTieBreak } from '@/features/admin/viewmodels';
import {
  type ElectionJson,
  RankedResult,
  isRankedContest,
  rankedOrderOf,
  rankedReport,
} from '@/features/election';

/**
 * 순위 선택 문항의 개표 결과를 공표 전에 보여 준다.
 * 가장 적은 표가 같아 규칙만으로 탈락자를 정하지 못한 문항이 있으면,
 * 선거관리 기구가 정한 대로 탈락할 후보를 넣는다. 넣은 순서는 결과와 함께 공개된다.
 */
export function TieBreakCard({ id, election, published }: TieBreakCard.Props) {
  const preview = useTallyPreview(id, true);
  const decide = useTieBreak(id);
  const [asking, setAsking] = useState<{ contest: number; order: number[]; label: string } | null>(
    null,
  );

  return (
    <Card tone="admin" as="section" className="flex flex-col gap-4">
      <SectionTitle>순위 선택 개표 결과</SectionTitle>
      {preview.isPending && <Skeleton className="h-40 w-full rounded-[14px]" />}
      {preview.isError && <Notice tone="negative">{errorMessage(preview.error)}</Notice>}
      {decide.isError && <Notice tone="negative">{errorMessage(decide.error)}</Notice>}
      {preview.data &&
        election.contests.map((contest, k) => {
          if (!isRankedContest(contest)) return null;
          const order = rankedOrderOf(preview.data.outcome, k);
          const report = rankedReport(contest, preview.data.counts[k] ?? [], order);
          if (!report) return null;
          return (
            <div key={k} className="flex flex-col gap-4">
              {election.contests.length > 1 && (
                <span className="text-ink-2 text-[13px] leading-[18px] font-semibold">
                  {contest.title || `문항 ${k + 1}`}
                </span>
              )}
              {report.status === 'tie' && !published && (
                <div className="bg-warning-soft flex flex-col gap-3 rounded-[14px] p-4">
                  <span className="text-[15px] leading-[22px] font-semibold">
                    탈락할 후보를 정해 주세요
                  </span>
                  <span className="text-ink-soft text-[13px] leading-[18px]">
                    가장 적은 표를 얻은 후보가 여럿이에요. 선거관리 기구에서 정한 방법(추첨 등)으로
                    탈락할 후보를 정한 뒤 여기에서 골라 주세요. 고른 내용은 감사 기록에 남고 결과와
                    함께 공개돼요. 정하지 않고 공표하면 동률인 채로 공표돼요.
                  </span>
                  <div className="flex flex-wrap gap-2.5">
                    {report.tied.map((t) => (
                      <Button
                        key={t.option}
                        size="sm"
                        variant="secondary"
                        disabled={decide.isPending}
                        onClick={() =>
                          setAsking({
                            contest: k,
                            order: [...(order ?? []), t.option],
                            label: t.label,
                          })
                        }
                      >
                        {t.label} 탈락
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <RankedResult report={report} />
            </div>
          );
        })}
      <ConfirmDialog
        open={asking !== null}
        title={`${asking?.label ?? ''} 후보를 탈락으로 정할까요?`}
        description="선거관리 기구가 정한 결과를 넣는 거예요. 고른 내용은 감사 기록에 남고 결과와 함께 공개돼요."
        confirmLabel="탈락으로 정하기"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) decide.mutate({ contest: asking.contest, order: asking.order });
          setAsking(null);
        }}
      />
    </Card>
  );
}

export namespace TieBreakCard {
  export type Props = { id: string; election: ElectionJson; published: boolean };
}
