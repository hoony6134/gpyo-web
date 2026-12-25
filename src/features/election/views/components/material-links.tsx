import { cn, materialText } from '@/common/utils';
import { type Material } from '@/features/election/viewmodels';

/**
 * 후보의 참고 자료 링크. 새 탭에서 열어 지금 화면(고르던 선택지)을 그대로 둔다.
 * 다른 사이트로 나가는 평범한 링크일 뿐이다: 이 앱 안에 불러오거나 끼워 넣지 않고, 어디서 왔는지도 알리지 않는다.
 */
export function MaterialLinks({ materials, className }: MaterialLinks.Props) {
  if (materials.length === 0) return null;
  return (
    <ul className={cn('m-0 flex list-none flex-wrap gap-2 p-0', className)}>
      {materials.map((m, i) => (
        <li key={i} className="max-w-full min-w-0">
          <a
            href={m.url}
            target="_blank"
            rel="noreferrer noopener"
            referrerPolicy="no-referrer"
            title={m.title}
            aria-label={`${materialText(m)} (새 탭에서 열려요)`}
            className="bg-chip text-ink-soft inline-flex h-11 max-w-full items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold no-underline"
          >
            <span className="min-w-0 truncate">{materialText(m)}</span>
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M8 6h10v10M18 6L6 18" />
            </svg>
          </a>
        </li>
      ))}
    </ul>
  );
}

export namespace MaterialLinks {
  export type Props = { materials: Material[]; className?: string };
}
