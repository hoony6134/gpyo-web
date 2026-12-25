import { Button, TextField } from '@/common/components';
import {
  MATERIAL_KINDS,
  MATERIAL_KIND_LABEL,
  MAX_MATERIALS,
  type MaterialKind,
} from '@/common/utils';
import { type MaterialDraft, emptyMaterial, materialIssue } from '@/features/admin/viewmodels';

import { ChipSelect } from './setting-row';

/** 후보 한 명의 참고 자료(링크) 목록을 고친다. 한 줄이 자료 하나다. */
export function MaterialsEditor({
  candidate,
  number,
  value,
  onChange,
  showAllIssues,
}: MaterialsEditor.Props) {
  const patch = (i: number, next: Partial<MaterialDraft>) =>
    onChange(value.map((m, j) => (j === i ? { ...m, ...next } : m)));

  return (
    <div className="border-line flex flex-col gap-2.5 border-b py-4 first:pt-1 last:border-b-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        {number !== undefined && (
          <span className="bg-chip flex size-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold">
            {number}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{candidate}</span>
        <Button
          variant="secondary"
          size="sm"
          className="h-9 px-3 text-[13px]"
          disabled={value.length >= MAX_MATERIALS}
          aria-label={`${candidate} 자료 추가`}
          onClick={() => onChange([...value, emptyMaterial()])}
        >
          자료 추가
        </Button>
      </div>
      {value.map((m, i) => {
        const issue = materialIssue(m);
        // 적는 중에는 이미 적은 칸의 잘못만 알려 주고, 저장을 누른 뒤에는 빠진 칸도 알려 준다
        const shown =
          issue && (showAllIssues || (issue.field === 'url' ? m.url.trim() : m.title.trim()))
            ? issue
            : null;
        const name = `${candidate} 자료 ${i + 1}`;
        return (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[132px_minmax(0,1fr)_minmax(0,1.5fr)_auto] gap-2 max-[900px]:grid-cols-[minmax(0,1fr)_auto]">
              <ChipSelect
                aria-label={`${name} 종류`}
                value={m.kind}
                onChange={(e) => patch(i, { kind: e.target.value as MaterialKind })}
                className="h-12 w-full"
              >
                {MATERIAL_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {MATERIAL_KIND_LABEL[kind]}
                  </option>
                ))}
              </ChipSelect>
              <TextField
                aria-label={`${name} 제목`}
                aria-invalid={shown?.field === 'title' || undefined}
                value={m.title}
                onChange={(e) => patch(i, { title: e.target.value })}
                placeholder="제목"
                className="max-[900px]:col-span-2 max-[900px]:row-start-2"
              />
              <TextField
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={`${name} 주소`}
                aria-invalid={shown?.field === 'url' || undefined}
                value={m.url}
                onChange={(e) => patch(i, { url: e.target.value })}
                placeholder="https://"
                className="max-[900px]:col-span-2 max-[900px]:row-start-3"
              />
              <Button
                variant="secondary"
                size="sm"
                className="h-12 px-3.5 max-[900px]:col-start-2 max-[900px]:row-start-1"
                aria-label={`${name} 삭제`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                삭제
              </Button>
            </div>
            {shown && (
              <span role="alert" className="text-negative text-[13px] leading-[18px]">
                {shown.message}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export namespace MaterialsEditor {
  export type Props = {
    candidate: string;
    /** 기호. 찬반 선택지에는 없다. */
    number?: number;
    value: MaterialDraft[];
    onChange: (next: MaterialDraft[]) => void;
    /** 저장을 누른 뒤에는 빠진 칸도 알려 준다 */
    showAllIssues: boolean;
  };
}
