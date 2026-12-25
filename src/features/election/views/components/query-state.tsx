import { type ReactNode } from 'react';

import { Link } from '@tanstack/react-router';

import { BackLink, CenterState, VoterShell, buttonClass } from '@/common/components';
import { errorMessage } from '@/common/lib';
import { accessDenial } from '@/features/election/viewmodels';

/**
 * 불러오는 중이거나 실패했을 때 화면 전체를 대신한다.
 * 서버가 선거를 보여 주지 않으면(공개 범위 밖) 그 사정을 알린다: 로그인하면 볼 수 있으면 로그인으로 보내고 돌아오게 하고,
 * 선거인에게만 공개된 선거일 수 있으면 그렇게 말한다. 이때 선거의 제목은 화면도 모른다.
 */
export function QueryState({
  loading,
  error,
  tone = 'plain',
  title,
  signedIn = true,
  returnTo,
}: QueryState.Props) {
  const denial = error ? accessDenial(error, signedIn) : null;
  const home = (
    <Link to="/" className={buttonClass({ size: 'sm', variant: 'secondary', className: 'mt-3' })}>
      홈으로
    </Link>
  );
  return (
    <VoterShell tone={tone}>
      <BackLink to="/" />
      {loading ? (
        <CenterState loading />
      ) : denial ? (
        <CenterState
          title={denial.title}
          description={denial.description}
          action={
            denial.kind === 'login' ? (
              <Link
                to="/"
                search={returnTo ? { next: returnTo } : {}}
                className={buttonClass({ size: 'sm', className: 'mt-3' })}
              >
                로그인하기
              </Link>
            ) : (
              home
            )
          }
        />
      ) : (
        <CenterState
          title={title ?? '불러오지 못했어요'}
          description={error ? errorMessage(error) : undefined}
          action={home}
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
    /** 로그인하지 않고도 열리는 화면에서만 false 로 준다 */
    signedIn?: boolean;
    /** 로그인한 뒤 돌아올 주소 */
    returnTo?: string;
  };
}
