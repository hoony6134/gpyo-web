import { describe, expect, it } from 'vitest';

import { redirectUriFor } from './env';

describe('redirectUriFor', () => {
  const configured = 'https://gpyo.vercel.app/login/callback';

  it('지금 접속한 출처로 돌아온다', () => {
    expect(redirectUriFor(configured, 'https://vote.gist-house.org')).toBe(
      'https://vote.gist-house.org/login/callback',
    );
    expect(redirectUriFor(configured, 'https://gpyo.vercel.app')).toBe(configured);
  });

  it('출처를 모르거나 설정이 주소가 아니면 설정한 값을 그대로 쓴다', () => {
    expect(redirectUriFor(configured, undefined)).toBe(configured);
    expect(redirectUriFor(configured, 'null')).toBe(configured);
    expect(redirectUriFor('', 'https://vote.gist-house.org')).toBe('');
    expect(redirectUriFor('/login/callback', 'https://vote.gist-house.org')).toBe(
      '/login/callback',
    );
  });
});
