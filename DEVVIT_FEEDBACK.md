# Devvit Web (`0.15.6`) Developer Experience Feedback Report

**Project Built:** `sola-daily` (SOLA — Daily Chromatic Optics, Devvit Web React 19 + Hono + Redis + Scheduler)  
**Environment:** Windows 11 (x64), Node `v26.12.1`, `@devvit/web@0.15.6`, `@devvit/start@0.15.6`, `@devvit/cli@0.15.6`, Vite `8.3.7`  
**Target Track:** Reddit's Game of the Day Hackathon — **Most Valuable Feedback Award (`5 × $200`)**

Below are 6 concrete, verified, reproducible bugs and high-impact DX improvements encountered while building and verifying a full Devvit Web daily game from scratch. Each item includes exact reproduction details, root cause, and a specific actionable fix.

---

## 1. [Bug — Official Starter Template] `npm run lint` Fails Out-of-the-Box on Every Windows Machine

- **Where:** `reddit/devvit-template-react` -> `package.json` (`"lint": "eslint 'src/**/*.{ts,tsx}'"`)
- **Reproduction:** Clone `reddit/devvit-template-react` on Windows 10/11, run `npm install && npm run lint`.
- **Observed Error:**
  ```
  ESLint: 10.14.0
  No files matching the pattern "'src/**/*.{ts,tsx}'" were found.
  ```
- **Root Cause:** Windows `cmd.exe` (used by `npm run`) does not strip single quotes around glob arguments, so ESLint receives a literal leading `'` character in the path pattern.
- **Actionable Fix:** Change the template script to double quotes (`"lint": "eslint \"src/**/*.{ts,tsx}\""`), which works identically across Windows, macOS, and Linux.

---

## 2. [Bug — Official Starter Template] `AGENTS.md` Contradicts the Actual `devvit-template-react` Stack & Scripts

- **Where:** `reddit/devvit-template-react` -> `AGENTS.md`
- **Observed Drift (3 concrete mismatches):**
  1. `AGENTS.md` states: `Backend: Node.js v22 serverless environment (Devvit), Hono, TRPC` and `Communication: tRPC v11` with `src/server/trpc.ts`. In reality, the template uses **plain Hono REST routes** (`src/server/routes/api.ts`), has **zero tRPC dependencies**, and sets `"engines": { "node": ">=24.0.0" }`.
  2. `AGENTS.md` instructs agents/developers to run `npm run type-check` and `npm run test -- my-file-name`, but `package.json` defines `npm run test:types` and `npm run test:unit` (neither `type-check` nor `test` exists).
  3. `devvit.json` in the template still sets `"inline": true` under `post.entrypoints.default`, even though `https://developers.reddit.com/schema/config-file.v1.json` explicitly marks `inline` as `"deprecated": true` (*"Has no effect. Inline is always implied for post entrypoints"*).
- **Impact:** Both human developers and AI coding assistants following `AGENTS.md` immediately generate broken tRPC boilerplate or fail running non-existent npm scripts.
- **Actionable Fix:** Sync `AGENTS.md` with the actual Hono REST template & script names, remove the deprecated `inline` property from `devvit.json`, and add a CI check in `reddit/devvit-template-react` that validates `devvit.json` against `config-file.v1.json`.

---

## 3. [Missing CLI Capability] No Offline `devvit validate` or Local Web Emulator for CI & Playwright E2E Testing

- **Where:** `@devvit/cli@0.15.6` (`devvit --help`)
- **Problem:** Every validation or runtime command (`devvit playtest`, `devvit upload`, `devvit install`) requires live Reddit OAuth credentials and a real subreddit. There is:
  1. No `devvit validate` command to verify `devvit.json` against `config-file.v1.json`, verify all `menu`/`triggers`/`scheduler` endpoints exist in the built server bundle, and verify `post.entrypoints` HTML files exist in `dist/client`.
  2. No local offline emulator (`devvit dev --local`) that serves `dist/client` alongside the built `dist/server/index.cjs` backed by an in-memory Redis + mock Reddit context.
- **Impact:** Developers cannot run automated Playwright E2E tests, viewport regression checks, or GitHub Actions CI without hand-writing a custom mock server (`tools/local-dev-server.ts`) duplicating their Hono routes and Redis logic.
- **Actionable Fix:**
  1. Add `devvit validate` (offline, zero auth) checking JSON schema, entrypoint paths, server bundle integrity, and permission requirements.
  2. Add `devvit playtest --local` powered by the same in-memory mocks already shipped in `@devvit/test`, enabling one-command local browser testing and CI Playwright runs.

---

## 4. [Performance — Windows CLI] `npx devvit --version` Has ~11s Cold-Start Latency on Windows

- **Where:** `@devvit/cli@0.15.6` (`win32-x64`, Node `v26.12.1`)
- **Observation:** Simply running `npx devvit --version` took ~11 seconds to print `@devvit/cli/0.15.6 win32-x64 node-v26.12.1`.
- **Root Cause:** Eager loading of heavy protobuf/gRPC and oclif command modules at CLI bootstrap time, compounded by 566 installed packages including duplicate `esbuild` versions (`0.25.9` and `0.28.2`) and deprecated transitive packages (`glob@7.2.3`, `inflight@1.0.6`, `http-call@5.3.0`).
- **Actionable Fix:** Lazy-load protobuf/gRPC clients only for network commands (leaving `--version`, `--help`, and offline validation sub-500ms) and deduplicate/update `esbuild` + `glob` dependencies.

---

## 5. [SDK Ergonomics] `@devvit/web/client` Effects Throw Uncaught Errors Outside Reddit's Iframe Without a Detection Helper

- **Where:** `@devvit/web/client` (`requestExpandedMode`, `showToast`, `navigateTo`, `context`)
- **Problem:** When previewing `splash.html` or `game.html` in a standard local browser (or Playwright), calling `requestExpandedMode()` or `showToast()` throws without a documented `isInDevvitHost()` / `isEmbeddedInReddit()` runtime guard, forcing every app to wrap client effects in `try/catch` boilerplate.
- **Actionable Fix:** Export a lightweight `isDevvitEnvironment(): boolean` helper (and optional graceful no-op/console-log mode in development) from `@devvit/web/client`.

---

## 6. [Schema / Docs Clarity] Conflicting Guidance on `permissions.reddit.asUser` vs `scope: "user"`

- **Where:** `config-file.v1.json` vs `RedditClient.d.ts` (`submitComment` / `submitCustomPost`)
- **Observation:** `RedditClient.d.ts` documents `runAs: 'USER'` on `submitComment()` and `submitCustomPost()`, while `config-file.v1.json` defines `permissions.reddit.asUser: ["SUBMIT_POST", "SUBMIT_COMMENT", "SUBSCRIBE_TO_SUBREDDIT"]` yet simultaneously says in its description: *"These are not currently in use, please set scope to `"user"` instead to submit posts or comments as the user."*
- **Impact:** Developers building Reddit-native features (like one-click daily game scorecard comments) are unsure whether `asUser` is still required during App Review or if `scope: "user"` alone enables `runAs: 'USER'`.
- **Actionable Fix:** Mark `permissions.reddit.asUser` as `"deprecated": true` in the JSON schema (matching `inline`) and include a concise 5-line `devvit.json` snippet directly in the `submitComment({ runAs: 'USER' })` JSDoc and docs page.

---

## Copy-Paste Summary for the Devpost Developer Satisfaction Survey

If the survey uses a single free-text box, paste Sections **1–6** above verbatim — every finding is specific, verified on `@devvit/web@0.15.6` / Windows Node 26, and directly actionable by the Devvit engineering team.
