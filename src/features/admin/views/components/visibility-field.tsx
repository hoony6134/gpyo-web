import { Notice } from '@/common/components';
import { cn } from '@/common/utils';
import { type ElectionVisibility } from '@/features/admin/viewmodels';
import {
  ELECTORATE_REQUEST_NOTE,
  OPEN_ELECTORATE_VISIBILITY_NOTE,
  VISIBILITY_CHOICES,
  visibilityCaveat,
} from '@/features/election';

/**
 * 공개 범위를 고르는 칸. 세 가지를 한 줄 설명과 함께 세로로 늘어놓고,
 * 좁은 범위를 고르면 바깥 사람이 결과를 스스로 확인할 수 없다는 것을 바로 아래에 알린다.
 */
export function VisibilityField({
  value,
  onChange,
  openElectorate = false,
  disabled = [],
  className,
}: VisibilityField.Props) {
  const caveat = visibilityCaveat(value);
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div role="radiogroup" aria-label="공개 범위" className="flex flex-col gap-2">
        {VISIBILITY_CHOICES.map((c) => {
          const on = c.value === value;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled.includes(c.value)}
              onClick={() => onChange(c.value)}
              className={cn(
                'flex w-full items-start gap-3 rounded-[14px] border-0 px-4 py-3.5 text-left disabled:opacity-45',
                on ? 'bg-accent-soft' : 'bg-bg',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'mt-[3px] box-border size-4 shrink-0 rounded-full border-solid bg-white',
                  on ? 'border-accent border-[5px]' : 'border-ink-3 border-2',
                )}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  data-choice
                  className={cn('text-[15px] font-semibold', on && 'text-accent-strong')}
                >
                  {c.label}
                </span>
                <span className="text-ink-2 text-[13px] leading-[18px] break-words">
                  {c.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {caveat && (
        <Notice tone="warning" className="text-sm leading-[21px] font-medium break-words">
          {caveat}
          {value === 'ELECTORATE' && (
            <>
              <br />
              {openElectorate ? OPEN_ELECTORATE_VISIBILITY_NOTE : ELECTORATE_REQUEST_NOTE}
            </>
          )}
        </Notice>
      )}
    </div>
  );
}

export namespace VisibilityField {
  export type Props = {
    value: ElectionVisibility;
    onChange: (next: ElectionVisibility) => void;
    /** 명부 없는 선거: 가장 좁은 범위도 로그인한 학생 모두가 본다 */
    openElectorate?: boolean;
    /** 지금은 고를 수 없는 값 */
    disabled?: ElectionVisibility[];
    className?: string;
  };
}
