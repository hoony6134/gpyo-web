# gpyo-web

지표(GIST 학부생 전자투표)의 웹 앱입니다. 서버 렌더링 없이 브라우저에서만 도는 앱이고, 홈 화면에 설치할 수 있는 PWA입니다.

표는 브라우저에서 암호화됩니다. 투표권은 `gpyo-api`에서 은닉 서명으로 받고, 표는 로그인 정보 없이 `gpyo-box`에 냅니다. 암호 연산은 모두 [`gpyo-crypto`](../gpyo-crypto)가 합니다.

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
| `SWAGGER_URL` 등                                                                           | 선택. `bun run gen:api`로 OpenAPI 타입을 받을 때만 씁니다                                          |

빌드는 백엔드 없이 됩니다. CSP의 `connect-src`는 빌드할 때 위 주소들의 출처로 정해지므로, 주소를 바꾸면 다시 빌드해야 합니다.

## 확인

```sh
bun run test       # Vitest: 투표권 발급 → 표 만들기 → 열어 보기 → 제출 → 게시판 검증
bun run lint
bun run typecheck
bun run build
node scripts/render-check.cjs   # 빌드를 띄워 Chromium으로 주요 화면을 찍고 점검
```

`render-check`는 Playwright와 Chromium이 깔린 환경에서 돕니다. 진짜 암호 연산으로 도는 가짜 백엔드를 붙여 투표를 끝까지 해 보고, 가로 넘침·CSP 위반·투표함 요청의 식별 헤더·서비스 워커 캐시를 확인합니다. 스크린숏은 `.render-check/`에 생기며 커밋하지 않습니다.

## 지키는 것

- 분석 도구, 외부 스크립트, 외부 글꼴이 없습니다. 글꼴(Pretendard)도 직접 서빙합니다.
- CSP는 인라인 스크립트를 막고, 연결은 `gpyo-api`·`gpyo-box`·IdP로만 허용합니다. `referrer`는 `no-referrer`입니다.
- `gpyo-box`로 가는 요청에는 `Authorization` 헤더, 쿠키, 리퍼러가 없습니다.
- 기기에 남는 것은 선거별 투표권과 서명, 제출 뒤의 검증 코드뿐입니다. 은닉에 쓴 값과 표를 여는 난수는 메모리에만 있습니다. 세션은 탭을 닫으면 사라집니다(`sessionStorage`).
- 개표 위원의 비밀키는 파일로만 내려받고 서버로 보내지 않습니다.

## PWA

- 서비스 워커(`src/sw.ts`)는 같은 출처의 정적 파일만 담습니다. API와 투표함 요청은 건드리지 않습니다.
- 새 버전은 "새 버전이 있어요" 안내에서 **새로 고침**을 눌러야 적용됩니다. 투표 도중에 화면이 바뀌지 않게 하려는 것입니다.
- 오프라인에서는 앱 화면만 뜨고 투표는 할 수 없습니다.
- 아이콘은 `bun run gen:icons`로 로고에서 다시 만듭니다.

## 배포

`vercel.json`에 SPA 폴백과 보안 헤더가 들어 있습니다.

지금 `gpyo-crypto`는 `file:../gpyo-crypto` 의존성입니다. Vercel은 이 저장소만 받아 가므로 그대로는 빌드되지 않습니다. 배포 전에 git 또는 npm 의존성으로 바꿔야 합니다.

```jsonc
"gpyo-crypto": "github:<owner>/gpyo-crypto#<tag>"
```

## 구조

[gsainfoteam/template-csr-fe](https://github.com/gsainfoteam/template-csr-fe)에서 시작했습니다. `src/features/<기능>/{models,viewmodels,views}` 구조와 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.

## 라이선스

AGPL-3.0-only
