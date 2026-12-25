import { env } from './env';
import { type FetchLike, HttpError, readJson } from './http';
import { sessionStore } from './session';

export type ApiClient = {
  get<T>(path: string, opts?: { auth?: 'required' | 'optional' | 'none' }): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
  postForm<T>(path: string, form: FormData): Promise<T>;
};

/**
 * gpyo-api 클라이언트. 인증은 `Authorization: Bearer <세션 JWT>` 뿐이고 쿠키는 보내지 않는다.
 * 투표함(gpyo-box)에는 이 클라이언트를 쓰지 않는다.
 */
export function createApiClient(opts: {
  baseUrl: string;
  getToken: () => string | null;
  onUnauthorized?: () => void;
  fetch?: FetchLike;
}): ApiClient {
  const send = async <T>(
    method: string,
    path: string,
    body?: unknown,
    auth: 'required' | 'optional' | 'none' = 'required',
  ): Promise<T> => {
    const doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = auth === 'none' ? null : opts.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (auth === 'required') throw new HttpError(401, 'UNAUTHENTICATED', '로그인이 필요해요.');
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const res = await doFetch(`${opts.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (res.status === 401 && token) opts.onUnauthorized?.();
    return readJson<T>(res);
  };
  return {
    get: (path, o) => send('GET', path, undefined, o?.auth),
    post: (path, body) => send('POST', path, body ?? {}),
    put: (path, body) => send('PUT', path, body ?? {}),
    patch: (path, body) => send('PATCH', path, body ?? {}),
    delete: (path) => send('DELETE', path),
    postForm: (path, form) => send('POST', path, form),
  };
}

export const api = createApiClient({
  baseUrl: env.apiBaseUrl,
  getToken: () => sessionStore.get()?.token ?? null,
  onUnauthorized: () => sessionStore.set(null),
});
