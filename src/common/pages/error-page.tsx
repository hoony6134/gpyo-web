import { Link } from '@tanstack/react-router';

import { CenterState, VoterShell, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';

interface ErrorPageProps {
  error: unknown;
  reset?: () => void;
}

export function ErrorPage({ error, reset }: ErrorPageProps) {
  return (
    <VoterShell>
      <CenterState
        title="문제가 생겼어요"
        description={errorMessage(error)}
        action={
          <div className="mt-3 flex gap-2.5">
            {reset && (
              <button type="button" onClick={reset} className={buttonClass({ size: 'sm' })}>
                다시 시도
              </button>
            )}
            <Link to="/" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
              홈으로
            </Link>
          </div>
        }
      />
    </VoterShell>
  );
}
