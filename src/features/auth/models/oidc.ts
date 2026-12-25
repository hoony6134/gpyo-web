import { type FetchLike, HttpError } from '@/common/lib';

import { challengeOf, randomString } from './pkce';

export type OidcConfig = {
  clientId: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
};

/** 로그인하러 떠나기 전에 sessionStorage 에 잠깐 두는 값 */
export type PendingLogin = { state: string; verifier: string; nonce: string; returnTo: string };

const KEY = 'gpyo.oidc';
type TempStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** 인가 요청 주소를 만든다 (authorization code + PKCE S256). */
export async function beginLogin(
  config: OidcConfig,
  returnTo: string,
  store: TempStore,
): Promise<string> {
  const pending: PendingLogin = {
    state: randomString(16),
    verifier: randomString(32),
    nonce: randomString(16),
    returnTo,
  };
  store.setItem(KEY, JSON.stringify(pending));
  const url = new URL(config.authorizeUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scope,
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: await challengeOf(pending.verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

/** 돌아온 code 를 ID 토큰으로 바꾼다. state 가 다르면 거부한다. */
export async function finishLogin(
  config: OidcConfig,
  params: { code?: string; state?: string; error?: string },
  store: TempStore,
  fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init),
): Promise<{ idToken: string; returnTo: string }> {
  const raw = store.getItem(KEY);
  store.removeItem(KEY);
  if (params.error) throw new Error('로그인이 취소됐어요.');
  const pending = raw ? (JSON.parse(raw) as PendingLogin) : null;
  if (!pending || !params.code || !params.state || params.state !== pending.state)
    throw new Error('로그인 요청을 확인하지 못했어요. 처음부터 다시 해 주세요.');

  const res = await fetchImpl(config.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      code: params.code,
      code_verifier: pending.verifier,
    }).toString(),
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  const body = (await res.json().catch(() => null)) as { id_token?: string } | null;
  if (!res.ok || !body?.id_token)
    throw new HttpError(
      res.status,
      'IDP_TOKEN_FAILED',
      '인포팀 계정에서 로그인 정보를 받지 못했어요.',
    );
  if (nonceOf(body.id_token) !== pending.nonce)
    throw new Error('로그인 응답이 이 요청의 것이 아니에요. 처음부터 다시 해 주세요.');
  // 서명 검증은 gpyo-api 가 JWKS 로 한다. 여기서는 그대로 넘기기만 한다.
  return { idToken: body.id_token, returnTo: pending.returnTo };
}

function nonceOf(idToken: string): string | undefined {
  try {
    const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return (JSON.parse(atob(payload)) as { nonce?: string }).nonce;
  } catch {
    return undefined;
  }
}
