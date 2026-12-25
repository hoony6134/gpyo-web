import { Fragment } from 'react';

type Option = { id: string; name: string };
type Level = { label: string; value?: string; options: Option[]; onPick: (id: string) => void };

/**
 * 명단 화면의 위치 표시. 단체와 명단을 차례로 보여 주고, 고를 것이 둘 이상인 단계는 눌러서 다른 것으로 바꾼다.
 * 보이는 글자 위에 투명한 select 를 겹쳐서, 너비는 고른 이름에 맞고 고르는 창은 기기의 것을 쓴다.
 */
export function RosterCrumbs({ levels }: RosterCrumbs.Props) {
  return (
    <nav
      aria-label="명단 위치"
      className="text-ink-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm"
    >
      <span>명단</span>
      {levels.map((level) => {
        const picked = level.options.find((o) => o.id === level.value);
        if (!picked) return null;
        return (
          <Fragment key={level.label}>
            <span aria-hidden className="text-knob">
              /
            </span>
            {level.options.length < 2 ? (
              <span className="text-ink-muted max-w-[220px] truncate font-medium">
                {picked.name}
              </span>
            ) : (
              <span className="text-ink-soft bg-chip focus-within:outline-focus relative inline-flex min-h-7 max-w-[240px] items-center gap-1 rounded-lg py-0.5 pr-1.5 pl-2.5 font-medium focus-within:outline-2">
                <span className="truncate">{picked.name}</span>
                <svg
                  aria-hidden
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                >
                  <path d="M3.5 6l4.5 4.5L12.5 6" />
                </svg>
                <select
                  aria-label={`${level.label} 바꾸기`}
                  value={picked.id}
                  onChange={(e) => level.onPick(e.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {level.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

export namespace RosterCrumbs {
  export type Props = { levels: Level[] };
}
