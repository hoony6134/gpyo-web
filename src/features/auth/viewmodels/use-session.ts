import { useSyncExternalStore } from 'react';

import { useQuery } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';

import { api, env, sessionStore } from '@/common/lib';
import { authApi } from '@/features/auth/models';

const client = authApi(env.apiBaseUrl, api);

export function useSession() {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.get);
}

export function logout() {
  sessionStore.set(null);
}

/** 내 정보와 권한. 관리 화면에 들어갈 수 있는지 판단하는 데 쓴다. */
export function useMe() {
  const session = useSession();
  return useQuery({
    queryKey: ['me', session?.user.id],
    queryFn: client.me,
    enabled: !!session,
    staleTime: 60_000,
  });
}

/** 라우트의 beforeLoad 에서 부른다. 로그인하지 않았으면 첫 화면으로 보낸다. */
export function requireSession(location: { href: string }) {
  if (!sessionStore.get()) throw redirect({ to: '/', search: { next: location.href } });
}
