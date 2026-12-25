import { Link } from '@tanstack/react-router';

import { CenterState, VoterShell, buttonClass } from '@/common/components';

export function NotFoundPage() {
  return (
    <VoterShell>
      <CenterState
        title="페이지를 찾을 수 없어요"
        action={
          <Link to="/" className={buttonClass({ size: 'sm', className: 'mt-3' })}>
            홈으로
          </Link>
        }
      />
    </VoterShell>
  );
}
