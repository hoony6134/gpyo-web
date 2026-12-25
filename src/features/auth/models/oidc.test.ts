import { describe, expect, it } from 'vitest';

import { type OidcConfig, beginLogin, finishLogin } from './oidc';
import { challengeOf } from './pkce';

const config: OidcConfig = {
  clientId: 'gpyo',
  redirectUri: 'https://gpyo.test/login/callback',
  authorizeUrl: 'https://idp.test/authorize',
  tokenUrl: 'https://idp.test/token',
  scope: 'openid profile',
};

const tempStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};

const idTokenWith = (claims: object) =>
  `e30.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.sig`;

describe('OIDC authorization code + PKCE', () => {
  it('RFC 7636 부록 B 의 시험 벡터와 같은 code_challenge 를 낸다', async () => {
    expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('인가 요청에 S256 challenge 와 state 를 싣고, 같은 verifier 로 토큰을 받는다', async () => {
    const store = tempStore();
    const url = new URL(await beginLogin(config, '/elections/e1', store));
    expect(url.origin + url.pathname).toBe(config.authorizeUrl);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const state = url.searchParams.get('state')!;
    const nonce = url.searchParams.get('nonce')!;

    let sent = new URLSearchParams();
    const result = await finishLogin(config, { code: 'abc', state }, store, async (input, init) => {
      expect(input).toBe(config.tokenUrl);
      expect(init?.credentials).toBe('omit');
      sent = new URLSearchParams(init?.body as string);
      return new Response(JSON.stringify({ id_token: idTokenWith({ nonce }) }), { status: 200 });
    });

    expect(sent.get('grant_type')).toBe('authorization_code');
    expect(sent.get('code')).toBe('abc');
    expect(await challengeOf(sent.get('code_verifier')!)).toBe(
      url.searchParams.get('code_challenge'),
    );
    expect(result.returnTo).toBe('/elections/e1');
    expect(store.getItem('gpyo.oidc')).toBeNull();
  });

  it('state 가 다르면 토큰을 요청하지 않는다', async () => {
    const store = tempStore();
    await beginLogin(config, '/', store);
    let called = false;
    await expect(
      finishLogin(config, { code: 'abc', state: 'wrong' }, store, async () => {
        called = true;
        return new Response('{}');
      }),
    ).rejects.toThrow();
    expect(called).toBe(false);
  });

  it('nonce 가 다른 ID 토큰은 받지 않는다', async () => {
    const store = tempStore();
    const url = new URL(await beginLogin(config, '/', store));
    await expect(
      finishLogin(
        config,
        { code: 'abc', state: url.searchParams.get('state')! },
        store,
        async () =>
          new Response(JSON.stringify({ id_token: idTokenWith({ nonce: 'other' }) }), {
            status: 200,
          }),
      ),
    ).rejects.toThrow();
  });
});
