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
}: OptionCard.Props) {
  const abstain = isAbstain(label);
  return (
    <div
      className={cn(
        'rounded-[18px] border-2',
        'has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-[3px]',
        checked ? 'border-accent bg-accent-tint' : 'border-line-strong',
      )}
    >
      <label className="relative flex items-center gap-3.5 p-[18px]">
        <input
          type="radio"
          name={name}
          value={value}
          checked={checked}
          onChange={onChange}
          className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
        />
        {!abstain && (
          <span className="bg-chip flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
            {number}
          </span>
        )}
        <span
          className={cn(
            'min-w-0 flex-1',
            abstain ? 'text-[17px] font-semibold' : 'text-lg font-bold',
          )}
        >
          {label}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'box-border size-6 shrink-0 rounded-full border-2',
            checked ? 'border-accent bg-accent shadow-[inset_0_0_0_5px_#fff]' : 'border-knob',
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
    number: number;
    checked: boolean;
    onChange: () => void;
    /** 후보의 참고 자료 링크 */
    materials?: Material[];
  };
}
