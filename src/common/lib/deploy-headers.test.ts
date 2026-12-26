import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

const root = new URL('../../../', import.meta.url);
const vercel = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8')) as {
  headers: HeaderRule[];
};
const viteConfig = readFileSync(new URL('vite.config.ts', root), 'utf8');

const all = vercel.headers.find((r) => r.source === '/(.*)')?.headers ?? [];
const header = (key: string) => all.find((h) => h.key === key)?.value ?? '';
const directives = (policy: string) =>
  new Map(
    policy
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.split(/\s+/)[0], d] as const),
  );

describe('배포 응답 헤더 (vercel.json)', () => {
  const csp = directives(header('Content-Security-Policy'));

  it('CSP 를 응답 헤더로도 보내고, 다른 사이트의 틀 안에 넣지 못하게 한다', () => {
    expect(csp.get('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(csp.get('script-src')).toBe("script-src 'self'");
    expect(csp.get('object-src')).toBe("object-src 'none'");
    expect(csp.get('base-uri')).toBe("base-uri 'none'");
    expect(header('X-Frame-Options')).toBe('DENY');
  });

  it('헤더의 지시문은 빌드가 넣는 메타 태그의 것과 글자까지 같다', () => {
    // connect-src 와 default-src 는 환경 변수에 달려 있어 메타 태그에만 있다
    for (const [name, text] of csp) {
      if (name === 'frame-ancestors') continue;
      expect(viteConfig).toContain(`"${text}"`);
    }
    expect(csp.has('connect-src')).toBe(false);
    expect(csp.has('default-src')).toBe(false);
  });

  it('하우스 명단 가져오기의 팝업이 끊기지 않게 COOP 는 same-origin-allow-popups 로 둔다', () => {
    expect(header('Cross-Origin-Opener-Policy')).toBe('same-origin-allow-popups');
  });
});
