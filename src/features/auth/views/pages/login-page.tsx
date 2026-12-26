import { Link } from '@tanstack/react-router';

import { BottomCta, Button, LogoMark, Notice, VoterShell } from '@/common/components';
import { useLogin } from '@/features/auth/viewmodels';

const points = [
  {
    text: '무엇을 골랐는지는 아무도 몰라요',
    icon: (
      <>
        <rect x="4" y="9" width="12" height="8" rx="2" />
        <path d="M7 9V6.5a3 3 0 016 0V9" />
      </>
    ),
  },
  {
    text: '내 표가 반영됐는지 직접 확인해요',
    icon: (
      <>
        <circle cx="9" cy="9" r="5.5" />
        <path d="M13.2 13.2L17 17" />
      </>
    ),
  },
  { text: '모든 코드가 공개되어 있어요', icon: <path d="M7 6l-4 4 4 4M13 6l4 4-4 4" /> },
];

export function LoginPage({ next }: LoginPage.Props) {
  const { start, pending, error, devAuth } = useLogin();
  return (
    <VoterShell as="main" className="pt-[max(env(safe-area-inset-top),72px)]">
      <div className="flex items-center gap-2">
        <LogoMark />
        <span className="text-[17px] font-bold tracking-[-0.2px]">전자투표시스템</span>
      </div>
      <img
        src="/img/clay_ballot.svg"
        alt=""
        width={96}
        height={96}
        className="mt-9 -ml-1.5 block"
      />
      <h1 className="m-0 mt-4 text-[30px] leading-10 font-bold tracking-[-0.6px]">
        GIST 학부생을 위한
        <br />
        전자투표
      </h1>
      <p className="text-ink-2 m-0 mt-3 text-base leading-6">
        하우스장 선거부터 동아리 투표까지, 한 곳에서 안전하게 참여하세요.
      </p>
      <ul className="m-0 mt-9 flex list-none flex-col gap-[18px] p-0">
        {points.map((p) => (
          <li key={p.text} className="flex items-center gap-3.5">
            <span className="bg-accent-soft flex size-10 shrink-0 items-center justify-center rounded-xl">
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="#2457E6"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {p.icon}
              </svg>
            </span>
            <span className="text-base leading-[22px] font-semibold">{p.text}</span>
          </li>
        ))}
      </ul>
      <BottomCta className="gap-4">
        {error && <Notice tone="negative">{error}</Notice>}
        <Button block disabled={pending} onClick={() => start(next)}>
          인포팀 계정으로 계속하기
        </Button>
        {devAuth && (
          <Link
            to="/dev-login"
            search={{ next }}
            className="text-accent flex h-11 items-center justify-center text-[15px] font-semibold no-underline"
          >
            개발용 로그인
          </Link>
        )}
        <p className="text-ink-2 m-0 text-center text-[13px] leading-[18px]">
          학번이 인증된 학부생 계정만 사용할 수 있어요.
          <br />
          계속하면{' '}
          <Link to="/terms" className="text-ink-2 underline">
            이용약관
          </Link>
          과{' '}
          <Link to="/privacy" className="text-ink-2 underline">
            개인정보처리방침
          </Link>
          에 동의하게 돼요.
        </p>
        <Link
          to="/open-source"
          className="text-accent -mt-1 text-center text-[13px] leading-[18px] font-semibold no-underline"
        >
          전자투표시스템이 어떻게 동작하는지 보기
        </Link>
      </BottomCta>
    </VoterShell>
  );
}

export namespace LoginPage {
  export type Props = { next?: string };
}
