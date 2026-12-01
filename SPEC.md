# SOLA — Daily Chromatic Optics (Hackathon Specification)

**Event:** Reddit's Game of the Day Hackathon (`https://redditgameofday2026.devpost.com/`)  
**Deadline:** Tue, Dec 8, 2026 @ 18:00 PST (`2026-12-09 02:00 UTC`)  
**Target Tracks:**
1. **Best Daily Game (`$15,000`) / Honorable Mentions (`10 × $1,000`)** — Original Devvit Web daily game (`sola-daily`)
2. **Most Valuable Feedback (`5 × $200`)** — Engineering-grade Devvit Web `0.15.6` DX/SDK/template bug & API feedback log (`DEVVIT_FEEDBACK.md`)

---

## 1. Hackathon Rubric & Anti-Slop Compliance Audit

Verified verbatim against `redditgameofday2026.devpost.com` & `/rules` on `2026-12-01`:

| Judging Pillar | Requirement | How **SOLA** Nails It |
|---|---|---|
| **Delightful UX** | Exciting layouts & themes; zero wall-of-text onboarding; fits viewport cleanly | Warm **Architectural Ceramic & Brushed Brass** aesthetic (travertine linen light / obsidian brass dark). Stage I (`4×4`) teaches beam routing visually on tap #1 with zero tutorial screens. Fits 100% in mobile & desktop viewports with zero scroll. |
| **Polish** | Launch-quality, compliant with Devvit Rules, zero external asset/font CSP failures, audio + visual juice | Pure inline SVG optics + animated glowing beam motes + Web Audio API harmonic pentatonic chimes + strict TypeScript/ESLint clean build + `@devvit/web@0.15.6` native APIs + verified on mobile (`390×844`) & desktop (`1280×800`). |
| **Reddit-y** | Community-minded, brings players together, NOT on-the-nose Snoo/karma gimmicks | Every Redditor plays the exact same UTC daily triad. One-tap **spoiler-free comment share card** posted straight to the thread, Redis subreddit leaderboard with **Snoovatars**, **Top X% percentile**, **streak flair**, and daily discussion hooks. |
| **Daily Content** | Fresh recurring content, fair/solvable difficulty curve, replayability | Deterministic UTC daily seed (`epoch 2026-11-01`) generates 3 escalating boards/day (**I. Dawn** → **II. Fusion** → **III. Prism**). Exhaustive solver guarantees **100% solvable, unique-solution, exact-Par** puzzles for 365+ consecutive days, plus a **7-day Archive** & **Practice** mode. |

### Submission Rules Checklist
- Built on **Devvit Web** (`@devvit/web`, `@devvit/start`, `devvit` `0.15.6`) using Interactive Posts (`devvit.json` with `default` inline launch entrypoint `splash.html` + expanded `game.html`).
- **DO NOT PUBLISH** during hackathon — upload & playtest only (`devvit upload` + install in public test subreddit or install `devvit-dev-bot`).
- Detailed `README.md` in repo root describing the game & how to play.
- Demo video **strictly `< 60 seconds`** showing real gameplay + Reddit integration.
- Devvit Feedback survey prepared in `DEVVIT_FEEDBACK.md`.

---

## 2. Game Design: **SOLA** (Daily Chromatic Optics)

### Core Loop (~60 Seconds / Day)
Every day at `00:00 UTC`, a new **SOLA Triad** unlocks — three escalating optical boards solved in sequence:

1. **Stage I — Dawn (`4×4`):** 1 Primary Emitter (Amber Gold), 3–4 rotatable brass mirrors (`/` ↔ `\`), 1 crystal target. Teaches tap-to-rotate beam routing in ~8 seconds with zero prose.
2. **Stage II — Fusion (`5×5`):** 2 Primary Emitters (Coral Red + Cobalt Blue, or Coral + Amber, or Cobalt + Amber), 4–5 rotatable mirrors + 1 glass splitter, 2–3 crystal targets including **1 fused secondary color** (`Violet`, `Flame`, or `Jade`). Teaches additive chromatic fusion organically.
3. **Stage III — Prism (`6×6`):** 2–3 Primary Emitters (`Red`, `Blue`, `Amber`), 5–7 rotatable mirrors + 1–2 rotatable glass splitters + fixed stone blockers, 3–4 crystal targets including **fused secondary / Pure White (`R+B+Y`) prism crystal**. Genuine daily "Aha!" brain teaser.

### Mechanics & Mathematical Guarantees
- **Additive Chromatic Bitmask (`3-bit` RGB-style primary optics):**
  - `1` (`001`) = **Coral Red** (`#E84855`)
  - `2` (`010`) = **Amber Gold** (`#F4A236`)
  - `4` (`100`) = **Cobalt Blue** (`#2D7FF9`)
  - `3` (`011`) = **Flame Orange** (`R + Y`, `#F97316`)
  - `5` (`101`) = **Violet** (`R + B`, `#9B5DE5`)
  - `6` (`110`) = **Jade Emerald** (`Y + B`, `#10B981`)
  - `7` (`111`) = **Pure Sunbeam / White** (`R + Y + B`, `#FFFBEB` / golden aura)
- **Optical Elements:**
  - **Emitter (fixed edge/cell source):** Fires a primary color beam in a cardinal direction (`N, E, S, W`).
  - **Brass Mirror (rotatable, 2 states):** `/` (`state 0`) or `\` (`state 1`). Reflects beam 90°. 1 tap flips state.
  - **Glass Splitter (rotatable, 4 states):** 4-way T-prism (`state 0..3`, oriented `N/E/S/W` base). When hit from its spine, splits beam perpendicular both ways; when hit from the flat side, reflects + passes through; exact deterministic optics table with loop termination (visited `(x, y, dir, color)` state guard — infinite bounce loops impossible!).
  - **Stone Pillar (fixed):** Blocks beams cleanly.
  - **Chromatic Crystal (fixed target):** Accepts passing beams (transparent to light so beams can chain through multiple crystals!) and **ignites** when the bitwise OR of all beams passing through it equals its exact required color mask (strict match — excess wrong color shows a subtle "over-mixed" pulse so players must route cleanly!).
- **Exact Solver & Generator Guarantee:**
  - Deterministic PRNG (`mulberry32` seeded from `dayKey` + `stageIndex`).
  - Constructive placement of emitters + solution optical layout -> ray-trace to place target crystals -> **exhaustive state-space solver** over all $2^m \cdot 4^s$ rotations of active rotatable tiles to verify:
    1. **Exactly 1 unique solution** (no unintended alternate valid configurations!).
    2. **Every rotatable tile is load-bearing** (flipping it from the solution breaks at least one crystal).
    3. **Scrambled starting state** is chosen to have **0 crystals solved initially** (or at most 1 teaser in Stage III if needed) and exact shortest tap distance `Par` within calibrated bounds (`Stage I: 2–3`, `Stage II: 4–6`, `Stage III: 6–9`).
  - **Unit test suite verifies 365 consecutive UTC days (`2026-11-01` through `2027-10-31`)**: 1,095 puzzles total — 100% solvable, 100% unique solution, 100% exact Par verified!
- **Scoring & Mastery Stars:**
  - Per stage: `✦✦✦` (≤ Par, 0 hints), `✦✦✧` (≤ Par + 2, ≤ 1 hint), `✦✧✧` (Solved).
  - Daily Composite Score (lower is better for tie-break; stored in Redis ZSET as higher-is-better rank score): `1_000_000 - (excessTaps * 10_000) - (hintsUsed * 15_000) - clamp(elapsedSec, 0, 9999)`.
- **Contextual Hint:** Tapping the subtle `Hint` icon highlights ONE misaligned brass socket with a soft pulsing amber ring (computed directly from the exact unique solution).

---

## 3. Native Devvit Web Architecture (`@devvit/web@0.15.6`)

### Project Layout
```
E:\earn-your-living\projects\reddit-game\
├── devvit.json                  # App config (sola-daily), entrypoints, redis/reddit perms, scheduler, menu, triggers
├── package.json                 # Node >=24, @devvit/web 0.15.6, @devvit/start 0.15.6, React 19, Tailwind 4, Hono
├── vite.config.ts               # @devvit/start/vite + react + tailwindcss
├── src/
│   ├── shared/
│   │   ├── types.ts             # Shared API & game types (named exports, type aliases)
│   │   ├── engine.ts            # Pure deterministic optics simulator, ray-tracer, PRNG, generator & exact solver
│   │   ├── share.ts             # Spoiler-free Reddit comment & clipboard share-card formatter
│   │   └── engine.test.ts       # Exhaustive 365-day (1,095 puzzles) solver + optics unit tests
│   ├── server/
│   │   ├── index.ts             # Hono entrypoint + @devvit/web/server
│   │   ├── core/
│   │   │   ├── post.ts          # submitCustomPost with daily title + postData
│   │   │   └── storage.ts       # Redis service (leaderboard ZSET, streaks, daily results, Snoovatar cache)
│   │   └── routes/
│   │       ├── api.ts           # /api/init, /api/complete, /api/leaderboard, /api/share-comment, /api/claim-flair
│   │       ├── menu.ts          # Mod menu: Post Today's SOLA, View Subreddit Stats
│   │       ├── triggers.ts      # onAppInstall -> creates first daily interactive post
│   │       └── scheduler.ts     # /internal/scheduler/daily-post (cron "0 0 * * *")
│   └── client/
│       ├── splash.html / splash.tsx  # Lightweight inline feed launch card with live daily stats & animated mini-optics
│       ├── game.html / game.tsx      # Full-viewport tactile SOLA game, sound engine, unified end-state scorecard, leaderboard & archive
│       ├── audio.ts                  # Zero-dependency Web Audio API pentatonic chimes & ceramic click synth
│       ├── api.ts                    # Typed client API wrapper with graceful local-preview fallback
│       └── components/
│           ├── OpticsBoard.tsx       # High-craft SVG optical grid, additive beam rendering, animated motes, crystals
│           ├── EndScorecard.tsx      # Unified single-screen result card (stars, stats, streak, share-to-comments, flair, leaderboard)
│           └── ArchiveDrawer.tsx     # Compact 7-day archive + practice selector modal
├── tools/
│   ├── local-dev-server.ts      # Local Hono preview server simulating Devvit Redis/Reddit for Playwright E2E & video capture
│   └── capture-demo.mjs         # Playwright visual QA + <60s demo video recorder
├── README.md                    # Submission-ready root README (required by Devpost rules)
├── DEVVIT_FEEDBACK.md           # Actionable Devvit 0.15.6 engineering feedback for 5×$200 Feedback Award
└── HANDOFF.md                   # 2-minute morning `devvit login` + `devvit upload` + Devpost submit guide
```

### Server Endpoints & Redis Schema
- `GET /api/init?day=YYYY-MM-DD`: Returns authenticated Reddit username, Snoovatar URL, post's target `dayKey` (from `context.postData` or UTC today), user's saved completion (if already played today), user's streak stats, and community daily summary (total solvers, median taps, par rate).
- `POST /api/complete`: Validates puzzle solution server-side by re-running `verifySolution(dayKey, finalStates)` from `src/shared/engine.ts` (**anti-cheat!**), records completion in Redis hash `sola:day:{dayKey}:results`, updates sorted set `sola:day:{dayKey}:lb`, updates user streak hash `sola:user:{username}:stats`, and returns exact rank, percentile, streak, and top leaderboard!
- `GET /api/leaderboard?day=YYYY-MM-DD`: Returns top 10 daily solvers (username, Snoovatar, stars, taps, par, elapsedSec, streak) + caller's rank/percentile.
- `POST /api/share-comment`: Posts the spoiler-free SOLA scorecard directly as a comment on `context.postId` via `reddit.submitComment`, idempotently guarded in Redis (`sola:day:{dayKey}:shared:{username}`) so users can't accidentally spam duplicates.
- `POST /api/claim-flair`: Sets subreddit user flair (`☀️ SOLA · {streak}d` or `✦ Prism Master`) via `reddit.setUserFlair` when eligible.
- `POST /internal/scheduler/daily-post`: Runs daily at `00:00 UTC`, checks Redis lock `sola:posted:{dayKey}` to guarantee idempotency, and posts today's Interactive Post via `reddit.submitCustomPost`.

---

## 4. Verification Plan
1. **365-Day Mathematical Proof (`npm run test:unit`):** Exhaustively verify 365 days × 3 stages = 1,095 puzzles for solvability, unique solution, exact Par, no infinite beam loops, and server-side anti-cheat verification.
2. **Devvit Production Build & Lint (`npm run build && npm run test:types && npm run lint`):** Verify real `@devvit/start/vite` + `@devvit/web@0.15.6` bundle compiles cleanly with zero TypeScript or ESLint errors.
3. **Playwright E2E + Viewport Audit:** Test both `splash.html` (inline 500px card) and `game.html` across desktop (`1280×800`) and mobile (`390×844`) — verify zero console errors, zero overflow/scroll during gameplay, interactive rotation, color fusion, hint pulse, complete 3-stage run, end scorecard, comment share, leaderboard, and 7-day archive.
4. **Demo Video (`< 60s`, `1280×720` MP4):** Crisp Playwright + `ffmpeg` capture showing inline splash -> launch -> Stage I/II/III gameplay -> chromatic fusion bloom -> unified scorecard + leaderboard + Reddit comment share.
