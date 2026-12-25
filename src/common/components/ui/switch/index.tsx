import { cn } from '@/common/utils';

export function Switch({ checked, onChange, label, disabled }: Switch.Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-8 w-[52px] shrink-0 rounded-full border-0 disabled:opacity-45',
        checked ? 'bg-accent' : 'bg-knob',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 size-7 rounded-full bg-white transition-[left] duration-150',
          checked ? 'left-[22px]' : 'left-0.5',
        )}
      />
    </button>
  );
}

export namespace Switch {
  export type Props = {
    checked: boolean;
    onChange: (next: boolean) => void;
    label: string;
    disabled?: boolean;
  };
}
