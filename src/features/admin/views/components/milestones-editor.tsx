import { Button, TextField } from '@/common/components';
import { MAX_MILESTONES, type MilestoneDraft, milestoneIssue } from '@/features/admin/viewmodels';

/**
 * 투표율 마일스톤을 적는 칸. 한 줄에 투표율과 이름(선택)을 적고, 다섯 개까지 둘 수 있다.
 * 마일스톤은 투표율 막대에 눈금으로만 보이고 개표를 막지 않는다.
 */
export function MilestonesEditor({ value, onChange, showAllIssues }: MilestonesEditor.Props) {
  const patch = (i: number, next: Partial<MilestoneDraft>) =>
    onChange(value.map((m, j) => (j === i ? { ...m, ...next } : m)));
  return (
    <div className="flex flex-col gap-2.5 pb-5">
      {value.map((m, i) => {
        const issue = milestoneIssue(m, value);
        // 적는 중에는 이미 적은 칸의 잘못만 알려 주고, 저장을 누른 뒤에는 빈 칸도 알려 준다
        const shown = issue && (showAllIssues || m.percent.trim()) ? issue : null;
        const name = `마일스톤 ${i + 1}`;
        return (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[120px_minmax(0,1fr)_auto] gap-2 max-[520px]:grid-cols-[minmax(0,1fr)_auto]">
              <label className="relative block">
                <TextField
                  inputMode="decimal"
                  aria-label={`${name} 투표율`}
                  aria-invalid={shown ? true : undefined}
                  value={m.percent}
                  onChange={(e) => patch(i, { percent: e.target.value })}
                  placeholder="50"
                  className="w-full pr-9"
                />
                <span className="text-ink-2 pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm font-semibold">
                  %
                </span>
              </label>
              <TextField
                aria-label={`${name} 이름`}
                value={m.label}
                onChange={(e) => patch(i, { label: e.target.value })}
                placeholder="이름 (선택, 예: 목표)"
                className="max-[520px]:col-span-2 max-[520px]:row-start-2"
              />
              <Button
                variant="secondary"
                size="sm"
                className="h-12 px-3.5 max-[520px]:col-start-2 max-[520px]:row-start-1"
                aria-label={`${name} 삭제`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                삭제
              </Button>
            </div>
            {shown && (
              <span role="alert" className="text-negative text-[13px] leading-[18px]">
                {shown}
              </span>
            )}
          </div>
        );
      })}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={value.length >= MAX_MILESTONES}
        onClick={() => onChange([...value, { percent: '', label: '' }])}
      >
        마일스톤 추가
      </Button>
    </div>
  );
}

export namespace MilestonesEditor {
  export type Props = {
    value: MilestoneDraft[];
    onChange: (next: MilestoneDraft[]) => void;
    /** 저장을 누른 뒤에는 빈 칸도 알려 준다 */
    showAllIssues: boolean;
  };
}
