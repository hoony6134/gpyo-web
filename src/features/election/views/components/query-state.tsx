import { type ReactNode } from 'react';

import { Link } from '@tanstack/react-router';

import { BackLink, CenterState, VoterShell, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';

/** 불러오는 중이거나 실패했을 때 화면 전체를 대신한다. */
export function QueryState({ loading, error, tone = 'plain', title }: QueryState.Props) {
  return (
    <VoterShell tone={tone}>
      <BackLink to="/" />
      {loading ? (
        <CenterState loading />
      ) : (
        <CenterState
          title={title ?? '불러오지 못했어요'}
          description={error ? errorMessage(error) : undefined}
          action={
            <Link
              to="/"
              className={buttonClass({ size: 'sm', variant: 'secondary', className: 'mt-3' })}
            >
              홈으로
            </Link>
          }
        />
      )}
    </VoterShell>
  );
}

export namespace QueryState {
  export type Props = {
    loading?: boolean;
    error?: unknown;
    tone?: 'plain' | 'grouped';
    title?: ReactNode;
  };
}
