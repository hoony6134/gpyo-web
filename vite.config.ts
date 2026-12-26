import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { tanstackRouter } from '@tanstack/router-plugin/vite';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Plugin, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const originOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/**
 * 빌드 결과의 index.html 에 CSP 메타 태그를 넣는다.
 * connect-src 는 환경 변수로 받은 두 백엔드와 IdP 토큰 엔드포인트, 하우스 사이트 API 의 출처만 허용한다.
 * 하우스 사이트 API 는 명단을 가져올 때 한 번 부른다. 기본값은 src/common/lib/env.ts 와 같다.
 * 개발 서버는 Vite 가 인라인 스크립트를 쓰므로 빌드에만 적용한다.
 *
 * 메타 태그로는 frame-ancestors 를 줄 수 없고, HTML 이 아닌 응답에는 적용되지 않는다. 그래서 환경 변수와
 * 상관없는 지시문은 vercel.json 의 응답 헤더로도 보낸다(frame-ancestors 'none' 포함). 브라우저는 두 정책을
 * 모두 지키므로, connect-src 는 여기(메타 태그)에서, 나머지는 양쪽에서 막힌다. 아래 목록을 바꾸면
 * vercel.json 의 Content-Security-Policy 도 함께 바꾼다 (src/common/lib/deploy-headers.test.ts 가 확인한다).
 */
function csp(env: Record<string, string>): Plugin {
  return {
    name: 'gpyo-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const connect = [
        "'self'",
        originOf(env.VITE_API_BASE_URL),
        originOf(env.VITE_BOX_BASE_URL),
        originOf(env.VITE_IDP_TOKEN_URL),
        originOf(env.VITE_HOUSE_API_URL || 'https://api.gist-house.org'),
      ].filter((v, i, a) => v && a.indexOf(v) === i);
      const policy = [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        `connect-src ${connect.join(' ')}`,
        "worker-src 'self'",
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'",
      ].join('; ');
      return html.replace(
        '<!--csp-->',
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [
      tanstackRouter({
        autoCodeSplitting: true,
      }),
      tsconfigPaths({ projects: ['./tsconfig.json'] }),
      tailwindcss(),
      react(),
      csp(env),
      VitePWA({
        // 직접 쓴 서비스 워커(src/sw.ts)에 앱 셸 목록만 주입한다. 런타임 캐싱 규칙은 없다.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        injectRegister: false,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        },
        manifest: {
          id: '/',
          name: '전자투표시스템',
          short_name: '전자투표시스템',
          description: 'GIST 학부생을 위한 전자투표',
          lang: 'ko',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#2457E6',
          background_color: '#FFFFFF',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: (id: string) => {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('@tanstack')) {
              return 'vendor-tanstack';
            }
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      testTimeout: 30000,
    },
  };
});
