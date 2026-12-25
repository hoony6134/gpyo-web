import { useEffect, useRef } from 'react';

import { Link, useNavigate } from '@tanstack/react-router';

import { CenterState, VoterShell, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { useCompleteLogin } from '@/features/auth/viewmodels';

export function LoginCallbackPage({ code, state, error }: LoginCallbackPage.Props) {
  const navigate = useNavigate();
  const { mutate, isError, error: failure } = useCompleteLogin();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate({ code, state, error }, { onSuccess: (to) => navigate({ href: to, replace: true }) });
  }, [code, state, error, mutate, navigate]);

  return (
    <VoterShell as="main">
      {isError ? (
        <CenterState
          title="로그인하지 못했어요"
          description={errorMessage(failure)}
          action={
            <Link to="/" className={buttonClass({ size: 'sm', className: 'mt-3' })}>
              처음으로
            </Link>
          }
        />
      ) : (
        <CenterState loading description="로그인하는 중이에요" />
      )}
    </VoterShell>
  );
}

export namespace LoginCallbackPage {
  export type Props = { code?: string; state?: string; error?: string };
}
