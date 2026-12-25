import { cn } from '@/common/utils';
import { type Material, isAbstain } from '@/features/election/viewmodels';

import { MaterialLinks } from './material-links';

/**
 * 선택지 하나. 라디오 입력을 이름 줄 전체에 덮어 어디를 눌러도 골라진다.
 * 참고 자료 링크는 그 아래에 따로 둔다: 링크를 눌러도 선택이 바뀌지 않는다.
 */
export function OptionCard({
  name,
  value,
  label,
  number,
  checked,
  onChange,
  materials = [],
  disabled = false,
  hint,
}: OptionCard.Props) {
  const abstain = isAbstain(label);
  return (
    <div
      className={cn(
        'rounded-[18px] border-2',
        'has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-[3px]',
        checked ? 'border-accent bg-accent-tint' : 'border-line-strong',
        disabled && 'bg-bg',
      )}
    >
      <label className="relative flex items-center gap-3.5 p-[18px]">
        <input
          type="radio"
          name={name}
          value={value}
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          className="absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        {!abstain && number !== undefined && (
          <span
            className={cn(
              'bg-chip flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold',
              disabled && 'text-ink-2',
            )}
          >
            {number}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span
            className={cn(
              abstain || number === undefined ? 'text-[17px] font-semibold' : 'text-lg font-bold',
              disabled && 'text-ink-2',
            )}
          >
            {label}
          </span>
          {hint && <span className="text-ink-2 text-[13px] leading-[18px]">{hint}</span>}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'box-border size-6 shrink-0 rounded-full border-2',
            checked ? 'border-accent bg-accent shadow-[inset_0_0_0_5px_#fff]' : 'border-knob',
            disabled && 'opacity-40',
          )}
        />
      </label>
      <MaterialLinks materials={materials} className="-mt-1 px-[18px] pb-[18px]" />
    </div>
  );
}

export namespace OptionCard {
  export type Props = {
    name: string;
    value: number;
    label: string;
    /** 기호. 후보가 아닌 선택지(비워 두기 등)에는 주지 않는다 */
    number?: number;
    checked: boolean;
    onChange: () => void;
    /** 후보의 참고 자료 링크 */
    materials?: Material[];
    /** 고를 수 없는 선택지 */
    disabled?: boolean;
    /** 이름 아래에 붙이는 한 줄 설명 */
    hint?: string;
  };
}
