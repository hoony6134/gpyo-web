import { VerifiedBadge } from '@/common/components';
import { cn } from '@/common/utils';

/** 선거를 연 단체의 이름. 확인된 단체면 이름 옆에 체크 표시가 붙는다. 단체 없이 만든 투표면 만든 사람을 적는다. */
export function OrgName({ org, className }: OrgName.Props) {
  if (!org) return null;
  return (
    <span
      className={cn('text-ink-2 block min-w-0 text-[13px] leading-[18px] font-medium', className)}
    >
      {org.personal ? `${org.name}님이 개인으로 만든 투표` : org.name}
      {org.verified && !org.personal && <VerifiedBadge size={15} className="ml-1" />}
    </span>
  );
}

export namespace OrgName {
  export type Props = {
    org: { name: string; verified: boolean; personal?: boolean } | undefined;
    className?: string;
  };
}
