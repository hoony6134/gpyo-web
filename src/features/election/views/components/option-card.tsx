import { cn } from '@/common/utils';
import { isAbstain } from '@/features/election/viewmodels';

/** 선택지 하나. 라디오 입력을 카드 전체에 덮어 어디를 눌러도 골라진다. */
export function OptionCard({ name, value, label, number, checked, onChange }: OptionCard.Props) {
  const abstain = isAbstain(label);
  return (
    <label
      className={cn(
        'relative flex items-center gap-3.5 rounded-[18px] border-2 p-[18px]',
        'has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-[3px]',
        checked ? 'border-accent bg-accent-tint' : 'border-line-strong',
      )}
    >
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
  };
}
