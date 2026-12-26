# gpyo-web

전자투표시스템(GIST 학부생 전자투표)의 웹 앱입니다. 서버 렌더링 없이 브라우저에서만 도는 앱이고, 홈 화면에 설치할 수 있는 PWA입니다.

표는 브라우저에서 암호화됩니다. 투표권은 `gpyo-api`에서 은닉 서명으로 받고, 표는 로그인 정보 없이 `gpyo-box`에 냅니다. 암호 연산은 모두 [`gpyo-crypto`](../gpyo-crypto)가 합니다.

운영 주소는 <https://vote.gist-house.org> 입니다(`https://gpyo.vercel.app` 도 같은 앱입니다).

## 화면

| 주소                                              | 내용                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| `/`                                               | 로그인, 선거 목록                                                     |
| `/elections/:id` → `/vote` → `/confirm` → `/done` | 선거 정보, 투표권 발급, 투표용지, 확인(표 열어 보기), 제출, 검증 코드 |
| `/elections/:id/result`, `/verify`                | 결과, 검증 코드 조회, 게시판 직접 검증                                |
| `/elections/:id/turnout`                          | 투표율 페이지 (설정에 따라 없음 · 투표권자만 · 전체 공개)             |
| `/elections/:id/trustee`                          | 개표 위원: 키 만들기, 부분 복호화                                     |
| `/admin/**`                                       | 선거 만들기, 명단, 진행 현황, 개표                                    |

## 실행

[Bun](https://bun.sh)이 필요합니다.

```sh
bun install
cp .env.example .env   # 값 채우기
bun run dev            # http://localhost:5173
```

| 변수                                                                                       | 내용                                                                                               |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL`                                                                        | `gpyo-api` 주소, `/v1`까지                                                                         |
| `VITE_BOX_BASE_URL`                                                                        | `gpyo-box` 주소, `/v1`까지. api가 알려 주는 투표함 주소의 출처가 이 값과 다르면 표를 내지 않습니다 |
| `VITE_IDP_CLIENT_ID` `VITE_IDP_REDIRECT_URI` `VITE_IDP_AUTHORIZE_URL` `VITE_IDP_TOKEN_URL` | 인포팀 계정 OIDC (authorization code + PKCE)                                                       |
| `VITE_IDP_SCOPE`                                                                           | 기본값 `openid profile email student_id`                                                           |
| `VITE_AUTH_MODE`                                                                           | `dev`이면 `/dev-login`이 열립니다. 운영에서는 비워 둡니다                                          |
| `VITE_VERIFIER_URL`                                                                        | 독립 검증기 안내 링크                                                                              |
| `VITE_HOUSE_SITE_URL`                                                                      | 선택. 명단을 가져올 하우스 사이트. 기본값 `https://www.gist-house.org`                             |
| `VITE_HOUSE_API_URL`                                                                       | 선택. 하우스 사이트 API. 기본값 `https://api.gist-house.org`                                       |
| `VITE_HOUSE_MESSAGE_ORIGINS`                                                               | 선택. 허용 메시지를 받아들일 출처(쉼표로 구분). 기본값은 아래 "하우스 사이트에서 가져오기" 참고    |
| `SWAGGER_URL` 등                                                                           | 선택. `bun run gen:api`로 OpenAPI 타입을 받을 때만 씁니다                                          |

빌드는 백엔드 없이 됩니다. CSP의 `connect-src`는 빌드할 때 위 주소들의 출처로 정해지므로, 주소를 바꾸면 다시 빌드해야 합니다.

로그인 뒤 돌아오는 주소는 `VITE_IDP_REDIRECT_URI`의 경로를 **지금 접속한 출처**에 붙여 만듭니다. 같은 앱을 여러 도메인으로 열어도 들어온 도메인으로 돌아옵니다. 그래서 쓰는 도메인마다 다음이 필요합니다.

- 인포팀 계정(IdP)의 클라이언트에 `<도메인>/login/callback`을 등록합니다.
- `gpyo-api`와 `gpyo-box`의 `WEB_ORIGIN`에 그 출처를 넣습니다(쉼표로 여러 개).
- 하우스 사이트에서 명단을 가져오려면 하우스 사이트 관리 화면의 허용 도메인에도 넣습니다.

개표 위원의 패스키와 브라우저에 남는 투표 접수 기록은 도메인마다 따로입니다. 위원은 키를 만든 도메인에서 개표해야 합니다.

## 하우스 사이트에서 가져오기

명단 화면에서 하우스 사이트(gist-house.org)에 올라와 있는 현재 거주자의 학번, 이름, 하우스를 가져와 새 명단 버전으로 저장할 수 있습니다. 호실은 받지 않습니다.

1. **하우스 사이트 열기**를 누르면 `<VITE_HOUSE_SITE_URL>/admin/connect/gpyo`가 새 창으로 열립니다. 하우스 사이트 관리자가 로그인하고 허용하면 한 번만 쓸 수 있는 값이 `postMessage`로 돌아옵니다.
2. 메시지는 출처, `type`, 이번 요청의 `state`가 모두 맞을 때만 받아들입니다. 받아들이는 출처는 `VITE_HOUSE_SITE_URL`의 출처와 그 관리자 주소(`www.` → `admin.`, `stg.` → `stg.admin.`)이고, `VITE_HOUSE_MESSAGE_ORIGINS`를 적으면 적은 것만 받아들입니다.
3. 받은 값으로 브라우저가 `<VITE_HOUSE_API_URL>/integrations/gpyo/residents`를 한 번 부릅니다. 이 값은 메모리에만 있고 저장소, 로그, `gpyo-api`로 가지 않습니다.
4. 받아 온 명단은 같은 학번을 한 번으로 줄이고 하우스를 알 수 없는 사람을 뺀 뒤, 파일로 올릴 때와 같은 미리 보기(`?dryRun=true`)를 거쳐 저장합니다.

| 환경     | `VITE_HOUSE_SITE_URL`        | `VITE_HOUSE_API_URL`             |
| -------- | ---------------------------- | -------------------------------- |
| 운영     | `https://www.gist-house.org` | `https://api.gist-house.org`     |
| 스테이징 | `https://stg.gist-house.org` | `https://stg.api.gist-house.org` |

하우스 사이트 쪽에서 이 앱의 출처를 허용 목록(`GPYO_IMPORT_ALLOWED_ORIGINS`)에 넣어야 동작합니다. 새 창이 이 앱으로 답을 보낼 수 있도록 `vercel.json`의 `Cross-Origin-Opener-Policy`는 `same-origin-allow-popups`입니다. `same-origin`으로 되돌리면 새 창과의 연결이 끊겨 가져오기가 되지 않습니다.

## 확인

```sh
bun run test       # Vitest: 투표권 발급 → 표 만들기 → 열어 보기 → 제출 → 게시판 검증
bun run lint
bun run typecheck
bun run build
node scripts/render-check.cjs   # 빌드를 띄워 Chromium으로 주요 화면을 찍고 점검
```

`render-check`는 Playwright와 Chromium이 깔린 환경에서 돕니다. 진짜 암호 연산으로 도는 가짜 백엔드를 붙여 투표를 끝까지 해 보고, 가로 넘침·CSP 위반·투표함 요청의 식별 헤더·서비스 워커 캐시를 확인합니다. 하우스 사이트에서 가져오기는 가짜 하우스 사이트와 API를 다른 출처의 서버로 띄워 새 창, `postMessage`, 다른 출처 요청까지 실제로 돌려 봅니다. 앱의 포트 뒤로 네 개를 더 쓰므로 다른 점검과 겹치면 `RENDER_CHECK_PORT`로 옮깁니다. 스크린숏은 `.render-check/`에 생기며 커밋하지 않습니다.

## 지키는 것

- 분석 도구, 외부 스크립트, 외부 글꼴이 없습니다. 글꼴(Pretendard)도 직접 서빙합니다.
- CSP는 인라인 스크립트를 막고, 연결은 `gpyo-api`·`gpyo-box`·IdP와 하우스 사이트 API(명단을 가져올 때 한 번)로만 허용합니다. `referrer`는 `no-referrer`입니다.
- `gpyo-box`로 가는 요청에는 `Authorization` 헤더, 쿠키, 리퍼러가 없습니다.
- 기기에 남는 것은 선거별 투표권과 서명, 제출 뒤의 검증 코드뿐입니다. 은닉에 쓴 값과 표를 여는 난수는 메모리에만 있습니다. 세션은 탭을 닫으면 사라집니다(`sessionStorage`).
- 하우스 사이트에서 명단을 가져올 때 받는 한 번 쓰는 값은 메모리에만 두고 `gpyo-api`로 보내지 않습니다.
- 개표 위원의 비밀키는 서버로 보내지 않습니다. 브라우저에서 패스키와 복구 문구로 잠근 암호문만 맡기고(`src/features/trustee/models/escrow.ts`), 비밀키·패스키가 내준 값·복구 문구는 메모리에만 둡니다.

## PWA

- 서비스 워커(`src/sw.ts`)는 같은 출처의 정적 파일만 담습니다. API와 투표함 요청은 건드리지 않습니다.
- 새 버전은 "새 버전이 있어요" 안내에서 **새로 고침**을 눌러야 적용됩니다. 투표 도중에 화면이 바뀌지 않게 하려는 것입니다.
- 오프라인에서는 앱 화면만 뜨고 투표는 할 수 없습니다.
- 아이콘은 `bun run gen:icons`로 로고에서 다시 만듭니다.

## 배포

`vercel.json`에 SPA 폴백과 보안 헤더가 들어 있습니다.

`gpyo-crypto`는 깃 주소(커밋 고정)로 받습니다. `main`에 푸시하면 Vercel이 배포합니다.

## 구조

[gsainfoteam/template-csr-fe](https://github.com/gsainfoteam/template-csr-fe)에서 시작했습니다. `src/features/<기능>/{models,viewmodels,views}` 구조와 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.

## 라이선스

AGPL-3.0-only
