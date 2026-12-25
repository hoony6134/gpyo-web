import { cn } from '@/common/utils';

/** 로고: 체크한 투표용지가 투표함에 들어가는 심볼 */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 28 28" fill="none">
      <rect width="28" height="28" rx="8" fill="#2457E6" />
      <g transform="translate(5.1 4.6) scale(.278)">
        <rect x="13" y="3" width="38" height="34" rx="6" fill="#FFFFFF" opacity=".5" />
        <path
          d="M26.6 15.6l3.9 3.9 7.2-7.6"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="6" y="28" width="52" height="31" rx="9" fill="#FFFFFF" />
        <rect x="12.5" y="33.5" width="39" height="4.6" rx="2.3" fill="#2457E6" />
      </g>
    </svg>
  );
}

export function CheckBadge({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      className={cn('shrink-0', className)}
    >
      <circle cx="9" cy="9" r="9" fill="#0E7A4D" />
      <path
        d="M5 9.3l2.6 2.6L13 6.5"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 시스템 관리자가 확인한 단체의 이름 옆에 붙인다. */
export function VerifiedBadge({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      role="img"
      aria-label="확인된 단체"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      className={cn('inline-block shrink-0 align-[-3px]', className)}
    >
      <title>확인된 단체</title>
      <path
        d="M10 .8l2.2 1.6 2.7-.1.8 2.6 2.2 1.6-.9 2.5.9 2.6-2.2 1.6-.8 2.6-2.7-.1L10 17.5l-2.2-1.6-2.7.1-.8-2.6-2.2-1.6.9-2.6-.9-2.5 2.2-1.6.8-2.6 2.7.1L10 .8z"
        fill="#2457E6"
        stroke="#2457E6"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M6.6 9.4l2.4 2.4 4.4-4.7"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AlertBadge({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      className={cn('shrink-0', className)}
    >
      <circle cx="9" cy="9" r="9" fill="#A8281F" />
      <path d="M9 4.8v5M9 12.6v.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ChevronLeft() {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="불러오는 중"
      className={cn(
        'border-line-strong border-t-accent inline-block size-6 animate-spin rounded-full border-[3px]',
        className,
      )}
    />
  );
}
