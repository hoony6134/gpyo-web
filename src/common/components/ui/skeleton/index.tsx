import { cn } from '@/common/utils';

/** 내용이 올 자리를 미리 잡아 두는 회색 덩어리. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('bg-skeleton block animate-pulse rounded-lg', className)}
    />
  );
}

/** 화면 한 장이 뜨기 전에 보여 주는 뼈대: 제목 두 줄과 카드 몇 장. */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-1 flex-col pt-6">
      <span className="sr-only">불러오는 중이에요</span>
      <Skeleton className="h-8 w-3/5 rounded-xl" />
      <Skeleton className="mt-3 h-8 w-2/5 rounded-xl" />
      <Skeleton className="mt-5 h-4 w-4/5" />
      <div className="mt-8 flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="border-line-strong bg-surface rounded-2xl border p-5">
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="mt-3 h-5 w-3/4" />
            <Skeleton className="mt-2.5 h-4 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
