"""
Automated Playwright E2E QA + visual viewport audit + <60s demo video recorder for SOLA.
Runs against the exact production `dist/client` bundle served by `tools/local-dev-server.ts`.
Uses Chromium CDP `Page.startScreencast` + system `ffmpeg` for crisp 1280x720 H.264 MP4 recording.
"""
import base64
import json
import os
import shutil
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "demo-artifacts"
TMP_FRAMES = ARTIFACTS / "tmp"
ARTIFACTS.mkdir(parents=True, exist_ok=True)
if TMP_FRAMES.exists():
    shutil.rmtree(TMP_FRAMES)
TMP_FRAMES.mkdir(parents=True, exist_ok=True)

PORT = 4177
BASE_URL = f"http://127.0.0.1:{PORT}"


def wait_for_server(url: str, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Local preview server did not start at {url}")


def get_daily_solutions(day_key: str) -> dict:
    """Ask Node directly for the deterministic puzzle solution steps for `day_key`."""
    script = f"""
import {{ generateDailyTriad, tapsBetween, tileMod }} from './src/shared/engine.ts';
const triad = generateDailyTriad({json.dumps(day_key)});
const stages = triad.stages.map((st) => {{
  const rotTiles = st.tiles.filter((t) => t.rotatable).sort((a, b) => a.rotIndex - b.rotIndex);
  return {{
    stageId: st.stageId,
    size: st.size,
    par: st.par,
    steps: rotTiles.map((t, i) => ({{
      x: t.x,
      y: t.y,
      kind: t.kind,
      taps: tapsBetween(st.initialRotations[i], st.solutionRotations[i], tileMod(t.kind)),
    }})).filter((s) => s.taps > 0),
  }};
}});
console.log(JSON.stringify({{ dayKey: triad.dayKey, puzzleNumber: triad.puzzleNumber, stages }}));
"""
    out = subprocess.check_output(
        ["node", "--input-type=module", "-"],
        input=script.encode("utf-8"),
        cwd=str(ROOT),
    )
    return json.loads(out.decode("utf-8"))


def check_no_overflow(page, label: str) -> None:
    metrics = page.evaluate(
        """() => ({
            scrollH: document.documentElement.scrollHeight,
            clientH: document.documentElement.clientHeight,
            scrollW: document.documentElement.scrollWidth,
            clientW: document.documentElement.clientWidth,
        })"""
    )
    assert metrics["scrollH"] <= metrics["clientH"] + 2, (
        f"[{label}] Vertical overflow detected: {metrics}"
    )
    assert metrics["scrollW"] <= metrics["clientW"] + 2, (
        f"[{label}] Horizontal overflow detected: {metrics}"
    )


def main() -> None:
    env = os.environ.copy()
    env["PORT"] = str(PORT)
    env["SOLA_USER"] = "optic_artisan"

    server = subprocess.Popen(
        ["node", "tools/local-dev-server.ts"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        wait_for_server(f"{BASE_URL}/api/init")
        with urllib.request.urlopen(f"{BASE_URL}/api/init") as r:
            init_data = json.loads(r.read().decode("utf-8"))
        day_key = init_data["dayKey"]
        sol_plan = get_daily_solutions(day_key)
        print(f"[QA] Testing SOLA #{sol_plan['puzzleNumber']} ({day_key})")

        console_errors: list[str] = []
        page_errors: list[str] = []
        app_http_errors: list[str] = []
        frames: list[tuple[float, Path]] = []

        def attach_listeners(pg):
            def on_console(m):
                if m.type == "error":
                    loc_url = (m.location or {}).get("url", "")
                    if "local.adguard.org" in loc_url:
                        return
                    if "ERR_CONNECTION_REFUSED" in m.text and (not loc_url or "127.0.0.1" not in loc_url):
                        return
                    console_errors.append(f"{m.text} ({loc_url})")
            pg.on("console", on_console)
            pg.on("pageerror", lambda e: page_errors.append(str(e)))
            pg.on("response", lambda r: app_http_errors.append(f"{r.status} {r.url}") if r.status >= 400 and BASE_URL in r.url else None)

        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(headless=True, channel="msedge")
            except Exception:
                browser = p.chromium.launch(headless=True)

            # 1. Inline Splash Card QA (Desktop & Mobile)
            ctx_splash = browser.new_context(viewport={"width": 680, "height": 480})
            page = ctx_splash.new_page()
            attach_listeners(page)
            page.goto(f"{BASE_URL}/splash.html", wait_until="networkidle")
            page.wait_for_timeout(400)
            check_no_overflow(page, "splash-desktop")
            page.screenshot(path=str(ARTIFACTS / "splash-desktop.png"))

            page.set_viewport_size({"width": 390, "height": 480})
            page.wait_for_timeout(250)
            check_no_overflow(page, "splash-mobile")
            page.screenshot(path=str(ARTIFACTS / "splash-mobile.png"))
            ctx_splash.close()

            # 2. Mobile Expanded Game Viewport QA (390x844 & 375x667)
            ctx_mob = browser.new_context(viewport={"width": 390, "height": 844})
            mpage = ctx_mob.new_page()
            attach_listeners(mpage)
            mpage.goto(f"{BASE_URL}/game.html", wait_until="networkidle")
            mpage.wait_for_timeout(400)
            check_no_overflow(mpage, "game-mobile-390x844")
            mpage.screenshot(path=str(ARTIFACTS / "mobile-game.png"))
            mpage.set_viewport_size({"width": 375, "height": 667})
            mpage.wait_for_timeout(250)
            check_no_overflow(mpage, "game-mobile-375x667")
            ctx_mob.close()

            # 3. Full Recorded Desktop Gameplay Run (1280x720) -> <60s Demo Video!
            ctx_rec = browser.new_context(viewport={"width": 1280, "height": 720})
            rpage = ctx_rec.new_page()
            attach_listeners(rpage)

            cdp = ctx_rec.new_cdp_session(rpage)
            t0 = time.monotonic()

            def on_frame(params):
                idx = len(frames)
                fpath = TMP_FRAMES / f"f_{idx:05d}.png"
                fpath.write_bytes(base64.b64decode(params["data"]))
                frames.append((time.monotonic() - t0, fpath))
                try:
                    cdp.send("Page.screencastFrameAck", {"sessionId": params["sessionId"]})
                except Exception:
                    pass

            cdp.on("Page.screencastFrame", on_frame)
            cdp.send(
                "Page.startScreencast",
                {
                    "format": "png",
                    "maxWidth": 1280,
                    "maxHeight": 720,
                    "everyNthFrame": 1,
                },
            )

            # Start on Splash inline view
            rpage.goto(f"{BASE_URL}/splash.html", wait_until="networkidle")
            rpage.wait_for_timeout(1900)

            # Click Play Today's SOLA -> opens game.html
            rpage.get_by_test_id("launch-game-btn").click()
            rpage.wait_for_url("**/game.html")
            rpage.wait_for_timeout(700)
            check_no_overflow(rpage, "game-desktop-stage1")
            rpage.screenshot(path=str(ARTIFACTS / "stage1-dawn.png"))

            # Solve Stage I (Dawn)
            for step in sol_plan["stages"][0]["steps"]:
                loc = rpage.get_by_test_id(f"tile-{step['x']}-{step['y']}")
                for _ in range(step["taps"]):
                    loc.click()
                    rpage.wait_for_timeout(380)
            rpage.wait_for_timeout(1050)
            check_no_overflow(rpage, "game-desktop-stage2")
            rpage.screenshot(path=str(ARTIFACTS / "stage2-fusion.png"))

            # Solve Stage II (Fusion)
            for step in sol_plan["stages"][1]["steps"]:
                loc = rpage.get_by_test_id(f"tile-{step['x']}-{step['y']}")
                for _ in range(step["taps"]):
                    loc.click()
                    rpage.wait_for_timeout(320)
            rpage.wait_for_timeout(1050)
            check_no_overflow(rpage, "game-desktop-stage3")

            # Toggle Dark Mode on Stage III to showcase Obsidian Observatory polish!
            rpage.get_by_label("Toggle light and dark theme").click()
            rpage.wait_for_timeout(500)
            rpage.screenshot(path=str(ARTIFACTS / "stage3-prism-dark.png"))

            # Solve Stage III (Prism)
            for step in sol_plan["stages"][2]["steps"]:
                loc = rpage.get_by_test_id(f"tile-{step['x']}-{step['y']}")
                for _ in range(step["taps"]):
                    loc.click()
                    rpage.wait_for_timeout(280)

            # Wait for Unified End Scorecard
            rpage.get_by_test_id("share-comment-btn").wait_for(timeout=5000)
            rpage.wait_for_timeout(900)
            check_no_overflow(rpage, "scorecard-desktop")
            rpage.screenshot(path=str(ARTIFACTS / "scorecard.png"))

            # Click Post Scorecard to Comments
            rpage.get_by_test_id("share-comment-btn").click()
            rpage.wait_for_timeout(800)

            # Click Claim Streak Flair
            rpage.get_by_role("button", name="Claim Streak Flair").click()
            rpage.wait_for_timeout(700)

            # Switch to Leaderboard tab
            rpage.get_by_role("button", name="Leaderboard").click()
            rpage.wait_for_timeout(1100)
            rpage.screenshot(path=str(ARTIFACTS / "leaderboard.png"))

            # Open 7-Day Archive Drawer briefly
            rpage.get_by_test_id("archive-btn").click()
            rpage.wait_for_timeout(900)
            rpage.screenshot(path=str(ARTIFACTS / "archive-drawer.png"))
            rpage.get_by_label("Close archive").click()
            rpage.wait_for_timeout(450)

            cdp.send("Page.stopScreencast")
            ctx_rec.close()
            browser.close()

        assert not console_errors, f"Console errors encountered: {console_errors}"
        assert not page_errors, f"Page errors encountered: {page_errors}"
        assert not app_http_errors, f"App HTTP >=400 errors encountered: {app_http_errors}"
        assert len(frames) >= 10, f"Too few screencast frames captured: {len(frames)}"

        # Build ffmpeg concat manifest preserving exact wall-clock frame pacing
        concat_file = TMP_FRAMES / "frames.txt"
        lines: list[str] = []
        for i, (ts, fpath) in enumerate(frames):
            next_ts = frames[i + 1][0] if i + 1 < len(frames) else ts + 0.5
            dur = max(0.033, min(2.0, next_ts - ts))
            safe_p = str(fpath).replace("\\", "/")
            lines.append(f"file '{safe_p}'")
            lines.append(f"duration {dur:.4f}")
        last_p = str(frames[-1][1]).replace("\\", "/")
        lines.append(f"file '{last_p}'")
        concat_file.write_text("\n".join(lines), encoding="utf-8")

        mp4_out = ARTIFACTS / "sola-demo.mp4"
        subprocess.check_call(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_file),
                "-vf",
                "fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2",
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "20",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(mp4_out),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Clean up raw PNG frames
        shutil.rmtree(TMP_FRAMES, ignore_errors=True)

        dur_raw = subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(mp4_out),
            ]
        ).decode("utf-8").strip()
        duration = float(dur_raw)
        assert duration < 59.5, f"Demo video exceeds 60s Devpost limit: {duration:.2f}s"
        size_mb = mp4_out.stat().st_size / (1024 * 1024)
        print(
            f"[QA PASS] {len(frames)} frames -> {mp4_out} ({duration:.1f}s, {size_mb:.2f} MB) | "
            f"Zero console/page errors, zero viewport overflow across desktop & mobile"
        )
    finally:
        server.terminate()
        try:
            server.wait(timeout=3)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()
