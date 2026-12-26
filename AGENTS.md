# gpyo-web

전자투표시스템(전자투표)의 웹 앱. [gsainfoteam/template-csr-fe](https://github.com/gsainfoteam/template-csr-fe)에서 시작했다.

## Environment & Tooling

- Use Bun for installs, scripts, and lockfile updates.
- Run lint/format tasks with Bun (`bun run lint`, `bun run check`).
- Tests run with Vitest (`bun run test`); `node scripts/render-check.cjs` drives the production build in Chromium against fake backends.
- Routing is file-based via TanStack Router — run `tsr generate` (or `bun run build`) to regenerate `routeTree.gen.ts` after adding/removing route files.

## Project Structure

### MVVM & Feature-Based Architecture

This project follows MVVM (Model-View-ViewModel) pattern and feature-based file structure:

- **Features**: `src/features/` — Feature modules organized by domain
  - Each feature contains: `models/`, `viewmodels/`, `views/`, `index.ts`
- **Common**: `src/common/` — Shared code across features
  - `components/` — Reusable UI components
  - `lib/` — Library configurations (api, session, env, dayjs)
  - `utils/` — Utility functions
  - `const/` — Shared constants

### Layer Access Rules

Enforced by `eslint-plugin-boundaries`:

- **View → ViewModel → Model**: Views must access Models only through ViewModels.
  - Views cannot directly access Models.
  - ViewModels cannot reference Views (UI components).
  - Models are the bottom layer and cannot reference ViewModels or Views.

### API Schema Types

- **Do NOT** import types directly from `@/@types/api-schema` outside of model files.
- **DO** import types from each feature's `models/index.ts`.
- Exception: `src/features/*/models/**/*.ts` and `src/common/lib/api.ts` may import directly.

### Cross-Layer Imports

- Use `index.ts` for cross-layer imports. Do not import internal files directly.
  - Example: Import from `@/features/auth` instead of `@/features/auth/viewmodels/use-login`.

## Naming Conventions

Enforced by `eslint-plugin-check-file`:

- All files and folders under `src/` must use **kebab-case**.
  - Examples: `use-auth-prompt.ts`, `notice-card.tsx`, `api-client/`
- Exception: `src/routes/` is exempt — TanStack Router requires its own file naming convention (e.g. `$postId.tsx`, `_layout.tsx`).

## Import Conventions

Enforced by `eslint-plugin-import-x`:

- Import order (each group separated by a blank line):
  1. `builtin`
  2. `external` — `react` and `@tanstack/**` go first within this group
  3. `internal` — path aliases (`@/**`)
  4. `parent` / `sibling` / `index`
  5. `type`
- Use inline type imports: `import { type Foo } from '...'` (not `import type { Foo }`).
- No duplicate imports.
- No unused imports (error).

## Components Structure

### `src/common/components/`

Split into **`ui/`** (primitives) and other directories (composites/layouts):

#### `ui/` — Primitive components

- No feature/domain imports: do not import from `@/features/*`.
- Do not use auth hooks or feature viewmodels.
- Single-purpose building blocks mapping to one element or a small generic pattern.

#### Other directories — Composite components

- **`layout/`**: Layout-level wrappers (e.g. page shells, navigation frames).

Do **not** put components that use `@/features/*` or feature viewmodels under `ui/`.

### Component Type Conventions

- Use namespace merging for component-related types such as props and state.

```ts
export function Button({ label, variant }: Button.Props) { ... }

export namespace Button {
  export type Props = {
    label: string;
    variant?: 'primary' | 'secondary';
  };
}
```

### Component Folder

- Each shared component lives in a **folder named after the component** (kebab-case), implemented in `index.tsx`.
- There is no Storybook. Check screens with `node scripts/render-check.cjs`.

## Voting App Rules

These are not style preferences; breaking one breaks ballot secrecy or verifiability.

- **No analytics, trackers, third-party scripts or fonts.** Everything is served from our own origin; the CSP in `vite.config.ts` enforces it.
- **Do not reimplement crypto.** Use `gpyo-crypto` (`src/features/election/models/vote.ts`, `board.ts`).
- **Requests to gpyo-box carry no identity**: no `Authorization` header, no cookies, no referrer (`box-client.ts`). Requests to gpyo-api carry the session as a Bearer token, never cookies.
- **Storage**: per user and election, only the token and its signature (and later the receipt) go to `localStorage` (`vote-store.ts`; the key carries the user id, and nothing is read or written without a logged-in user). The token is removed once it has no further use (after casting when revoting is off, when voting is over, on logout); logout also removes the receipts. The blinding inverse and the ballot opening stay in memory. The only other item is the election fingerprint first seen per election (`gpyo.v2.pin.*`, a public value).
- **Election key and fingerprint**: what voters and trustees compare is computed on the device from the election definition that is used for encryption (`models/seal.ts`), never a string the server sent separately. Voting and decryption stop when it differs from the server value or from the fingerprint seen before.
- **Trustee keys**: the private key, the passkey PRF output and the recovery phrase stay in memory only — never `localStorage`, `sessionStorage`, IndexedDB or logs. Only ciphertext wrapped in the browser goes to gpyo-api (`src/features/trustee/models/escrow.ts`); one passkey and one recovery phrase per account, never one per election.
- **House import**: the one-time token the house site posts back stays in memory only — never storage, logs or gpyo-api. It is used for exactly one request to the house API (`src/features/admin/models/house-import.ts`). Accept a `message` only when origin, `type` and `state` all match. Keep `Cross-Origin-Opener-Policy: same-origin-allow-popups` in `vercel.json`; `same-origin` cuts the popup off.
- **Service worker** (`src/sw.ts`) caches same-origin static files only. It must never handle API or ballot box requests.
- **Copy**: Korean 해요체, short. Say "검증 코드", not "영수증 코드". The fixture user is "김지스트".
- The API contract is hand-typed in each feature's `models/types.ts`; `bun run gen:api` is optional and skipped when `SWAGGER_URL` is unset.

## Commits & PRs

- Title format: `<type>(<scope>): <title>`, lowercase English (scope optional)
- `<title>` uses imperative mood (e.g., add, fix, update).
- `<type>` options:
  - `feat`: New feature or capability.
  - `fix`: Bug or incorrect behavior fix.
  - `docs`: Documentation-only changes.
  - `style`: Code style/format changes with no behavior impact.
  - `refactor`: Code structure improvements without behavior changes.
  - `test`: Adds or updates tests.
  - `chore`: Maintenance tasks that don't affect runtime behavior.
  - `ci`: Changes to CI/CD configuration.
