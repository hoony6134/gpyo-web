import { useCallback, useState } from 'react';

import { useMutation } from '@tanstack/react-query';

import { api, env, errorMessage, sessionStore } from '@/common/lib';
import { type DevLoginInput, authApi, beginLogin, finishLogin } from '@/features/auth/models';

const client = authApi(env.apiBaseUrl, api);

/** 앱 안의 경로만 돌아갈 곳으로 인정한다(열린 리다이렉트 방지). */
export const safeReturnTo = (next: string | undefined) =>
  next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

/** 인포팀 계정 로그인 화면으로 보낸다. */
export function useLogin() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const start = useCallback(async (next?: string) => {
    setPending(true);
    setError(null);
    try {
      if (!env.idp.authorizeUrl || !env.idp.clientId)
        throw new Error('로그인 설정이 비어 있어요. 관리자에게 알려 주세요.');
      window.location.assign(await beginLogin(env.idp, safeReturnTo(next), sessionStorage));
    } catch (e) {
      setError(errorMessage(e));
      setPending(false);
    }
  }, []);
  return { start, pending, error, devAuth: env.devAuth };
}

/** 로그인에서 돌아왔을 때: code → ID 토큰 → 세션 JWT */
export function useCompleteLogin() {
  return useMutation({
    mutationFn: async (params: { code?: string; state?: string; error?: string }) => {
      const { idToken, returnTo } = await finishLogin(env.idp, params, sessionStorage);
      sessionStore.set(await client.createSession(idToken));
      return returnTo;
    },
  });
}

export function useDevLogin() {
  return useMutation({
    mutationFn: async (input: DevLoginInput) => {
      if (!env.devAuth) throw new Error('개발 로그인이 꺼져 있어요.');
      sessionStore.set(await client.devLogin(input));
    },
  });
}
