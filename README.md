# SOLA — Daily Chromatic Optics

**SOLA** is a bite-sized daily chromatic light-weaving puzzle built natively for Reddit with **Devvit Web (`@devvit/web@0.15.6`)**. Every day at `00:00 UTC`, every Redditor receives the exact same deterministic three-stage optical triad (**I. Dawn → II. Fusion → III. Prism**) and competes on their subreddit's daily leaderboard.

---

## How to Play

1. **Tap brass sockets** to rotate optical pieces:
   - **Brass Mirrors (`/` ↔ `\`)** reflect incoming light beams 90°.
   - **Faceted Glass Wedges (`▲ ▶ ▼ ◀`)** split beams entering their pointed tip into two perpendicular rays, deflect rays hitting their sloped crystal sides out the tip, and block rays hitting their solid brass base.
2. **Fuse Primary Beams:** Overlap **Coral Red**, **Amber Gold**, and **Cobalt Blue** beams to forge **Flame**, **Violet**, **Jade**, and **Sunbeam White** light.
3. **Illuminate Every Crystal:** Each crystal lights up when hit by its exact required color (fused crystals show subtle color-recipe dots along their bezel so zero reading is required).
4. **Beat Par Across All 3 Stages:**
   - **I. Dawn (`4×4`)** — 1 primary beam, mirrors only (instant visual onboarding)
   - **II. Fusion (`5×5`)** — 2 primary beams + glass wedge + chromatic fusion
   - **III. Prism (`6×6`)** — 3 primary beams + 2 glass wedges + multi-color fusion
5. **Share & Compete:** Finish today's triad to unlock your unified **Daily Scorecard**, **Subreddit Leaderboard**, **Percentile Rank**, **Daily Streak**, one-tap **Spoiler-Free Comment Share**, and **Streak User Flair**.

---

## Key Features & Reddit Integration

- **Exhaustively Verified Daily Puzzles:** Deterministic seeded generator (`src/shared/engine.ts`) pairs constructive ray-sculpting with an exhaustive rotation-space solver. Unit tests prove **365 consecutive UTC days (1,095 puzzles)** are 100% solvable, have a **strictly unique solution**, have every rotatable piece load-bearing, and report exact minimum **Par**.
- **Server-Side Anti-Cheat:** `POST /api/complete` re-simulates and verifies the submitted optical rotations against the deterministic daily triad on the Devvit server before recording leaderboard rank or streaks.
- **Native Devvit Web Capabilities:**
  - **Inline Feed Launch Card (`splash.html`) + Full-Viewport Game (`game.html`)** via `devvit.json` multi-entrypoint config and `requestExpandedMode()`.
  - **Redis Leaderboard & Streaks (`src/server/core/storage.ts`):** Subreddit-scoped sorted sets (`zAdd`, `zRange`, `zRank`, `zCard`) for daily rank, Top X% percentile, median taps, Par Master count, and UTC streak continuity.
  - **One-Tap Thread Comments (`POST /api/share-comment`):** Posts a spoiler-free emoji/glyph scorecard straight to the post's comment thread via `reddit.submitComment()`, with Redis duplicate-share protection.
  - **Snoovatars & Streak Flair:** Caches top players' Snoovatar avatars via `reddit.getSnoovatarUrl()` and lets solvers claim an earned subreddit flair (`✦ SOLA Prism Master` / `☀️ SOLA · Nd Streak`) via `reddit.setUserFlair()`.
  - **Automated Daily Scheduler (`0 0 * * *` UTC):** `scheduler.tasks.daily-post` automatically publishes a fresh daily Interactive Post with `postData: { dayKey, puzzleNumber }` every midnight UTC (plus moderator menu actions and `onAppInstall` auto-post).
- **Zero External Asset Dependencies:** Pure inline SVG optics, CSS spring rotations, light & dark architectural ceramic themes ("Sunlit Atelier" / "Obsidian Observatory"), and Web Audio API harmonic pentatonic chimes — 100% compliant with Reddit's strict CSP sandbox.
- **7-Day Archive & Unlimited Practice Mode:** Revisit the past 7 UTC daily triads or play freshly generated practice boards anytime.

---

## Development & Verification

```bash
npm install
npm run test:unit     # Verifies 365 consecutive UTC days (1,095 unique-solution puzzles)
npm run test:types    # Strict TypeScript project references check
npm run lint          # ESLint 10 + React Hooks rules
npm run build         # Production Devvit Web client + Hono server build (@devvit/start/vite)
```

### Deploying to a Test Subreddit (Hackathon Mode — Upload Only, Do Not Publish)

```bash
npx devvit login
npx devvit upload
npx devvit install <your-test-subreddit>
```
