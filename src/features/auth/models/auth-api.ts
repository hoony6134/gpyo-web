import { type ApiClient, type FetchLike, type Session, readJson } from '@/common/lib';

import { type DevLoginInput, type Me } from './types';

const post = async <T>(url: string, body: unknown, fetchImpl?: FetchLike): Promise<T> => {
  const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  return readJson<T>(
    await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    }),
  );
};

/** 세션을 만드는 두 호출은 아직 세션이 없으므로 Authorization 없이 보낸다. */
export const authApi = (baseUrl: string, api: ApiClient, fetchImpl?: FetchLike) => ({
  createSession: (idToken: string) =>
    post<Session>(`${baseUrl}/auth/session`, { idToken }, fetchImpl),
  devLogin: (input: DevLoginInput) => post<Session>(`${baseUrl}/auth/dev-login`, input, fetchImpl),
  me: () => api.get<Me>('/me'),
});
