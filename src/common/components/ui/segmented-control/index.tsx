import { cn } from '@/common/utils';

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: SegmentedControl.Props<T>) {
  return (
    <span
      role="radiogroup"
      aria-label={label}
      className={cn('bg-bg inline-flex max-w-full shrink-0 gap-1 rounded-xl p-[3px]', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-[34px] rounded-[9px] border-0 px-3 text-sm font-semibold whitespace-nowrap disabled:opacity-45',
              on ? 'text-ink shadow-seg bg-white' : 'text-ink-2 bg-transparent',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </span>
  );
}

export namespace SegmentedControl {
  export type Option<T extends string> = { value: T; label: string; disabled?: boolean };
  export type Props<T extends string> = {
    value: T;
    onChange: (next: T) => void;
    options: Option<T>[];
    label: string;
    className?: string;
  };
}
