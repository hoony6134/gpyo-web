import { cn } from '@/common/utils';
import { ROSTER_TEMPLATES, type TemplateChoice } from '@/features/admin/viewmodels';

const OPTIONS: { id: TemplateChoice; label: string; description: string; help: string }[] = [
  {
    id: 'auto',
    label: '자동으로 고르기',
    description: '머리글을 보고 알맞은 양식을 골라요',
    help: '머리글 행을 보고 기본 양식인지 하우스 거주자 양식인지 골라요. 어떤 양식으로 읽었는지는 미리 보기에서 알려 드려요.',
  },
  ...ROSTER_TEMPLATES,
];

/** 명단을 어떤 양식으로 읽을지 고른다. 고른 양식이 기대하는 열을 아래에 풀어 적는다. */
export function TemplatePicker({ value, onChange, disabled }: TemplatePicker.Props) {
  const picked = OPTIONS.find((o) => o.id === value) ?? OPTIONS[0];
  return (
    <div className="flex flex-col gap-2.5">
      <div
        role="radiogroup"
        aria-label="명단 양식"
        className="grid grid-cols-3 gap-2 max-[640px]:grid-cols-1"
      >
        {OPTIONS.map((o) => {
          const on = o.id === picked.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(o.id)}
              className={cn(
                'flex min-h-11 flex-col gap-0.5 rounded-xl border-0 px-3.5 py-2.5 text-left disabled:opacity-45',
                on ? 'bg-accent-soft text-accent-strong' : 'bg-bg text-ink-soft',
              )}
            >
              <span className="text-[15px] leading-[22px] font-bold">{o.label}</span>
              <span className={cn('text-[13px] leading-[18px]', !on && 'text-ink-2')}>
                {o.description}
              </span>
            </button>
          );
        })}
      </div>
      <span className="text-ink-2 text-[13px] leading-[19px]">{picked.help}</span>
    </div>
  );
}

export namespace TemplatePicker {
  export type Props = {
    value: TemplateChoice;
    onChange: (next: TemplateChoice) => void;
    disabled?: boolean;
  };
}
