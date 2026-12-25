import { type ReactNode, type SelectHTMLAttributes } from 'react';

import { cn } from '@/common/utils';

/** 설정 한 줄: 이름·설명 왼쪽, 값과 스위치 오른쪽. 좁으면 아래로 접힌다. */
export function SettingRow({ title, description, children }: SettingRow.Props) {
  return (
    <div className="border-line flex flex-wrap items-center gap-x-5 gap-y-3 border-b py-5 last:border-b-0">
      <div className="flex min-w-[180px] flex-1 flex-col gap-[5px]">
        <span className="text-[15px] font-semibold">{title}</span>
        {description && (
          <span className="text-ink-2 text-[13px] leading-[18px]">{description}</span>
        )}
      </div>
      {children}
    </div>
  );
}

export namespace SettingRow {
  export type Props = { title: string; description?: string; children?: ReactNode };
}

const chip =
  'bg-bg text-ink h-9 rounded-[10px] border-0 px-3 text-sm font-semibold whitespace-nowrap disabled:opacity-45';

export function ChipSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(chip, 'select-chevron', className)} {...props} />;
}

/** "33 %" 처럼 숫자 하나를 받는 작은 입력 */
export function ChipNumber({
  value,
  onChange,
  suffix,
  label,
  min = 0,
  max,
  disabled,
}: ChipNumber.Props) {
  return (
    <label className={cn(chip, 'inline-flex items-center gap-1', disabled && 'opacity-45')}>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-11 border-0 bg-transparent text-right text-sm font-semibold"
      />
      {suffix}
    </label>
  );
}

export namespace ChipNumber {
  export type Props = {
    value: number;
    onChange: (next: number) => void;
    suffix: string;
    label: string;
    min?: number;
    max?: number;
    disabled?: boolean;
  };
}

export function StatTile({ label, value, tone = 'neutral' }: StatTile.Props) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1.5 rounded-xl px-4 py-3.5',
        tone === 'neutral' && 'bg-bg',
        tone === 'positive' && 'bg-positive-soft',
        tone === 'warning' && 'bg-warning-soft',
        tone === 'negative' && 'bg-negative-soft',
      )}
    >
      <span className="text-ink-2 text-[13px] leading-[18px]">{label}</span>
      <span className="text-xl font-bold tracking-[-0.3px]">{value}</span>
    </div>
  );
}

export namespace StatTile {
  export type Props = {
    label: string;
    value: ReactNode;
    tone?: 'neutral' | 'positive' | 'warning' | 'negative';
  };
}
