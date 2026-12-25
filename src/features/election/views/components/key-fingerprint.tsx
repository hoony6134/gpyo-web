import { cn } from '@/common/utils';
import { groupHex } from '@/features/election/viewmodels';

/**
 * 견줘 볼 값(선거 공개키, 게시판의 끝 값)을 네 자씩 끊어 고정폭 글꼴로 보여 준다.
 * 사람이 소리 내어 읽거나 화면을 나란히 놓고 견주기 쉽게 하는 것이 목적이다.
 */
export function KeyFingerprint({ value, label, className }: KeyFingerprint.Props) {
  const groups = groupHex(value).split(' ');
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'bg-bg grid grid-cols-4 gap-x-3 gap-y-1.5 rounded-xl px-4 py-3 font-mono text-[15px] leading-[22px] font-semibold tabular-nums',
        className,
      )}
    >
      {groups.map((g, i) => (
        <span key={i} className="text-center">
          {g}
        </span>
      ))}
    </div>
  );
}

export namespace KeyFingerprint {
  export type Props = { value: string; label: string; className?: string };
}
