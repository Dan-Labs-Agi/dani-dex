// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: untyped payloads
// biome-ignore-all lint/suspicious/noConsole: proof capture logs
// Captures real Dynamic Island proof on CI: the settings switch, the island shown,
// and the island tucked after enabling "Hide when not in use". Then the screen tour.
// Run: xvfb-run -a bun scripts/capture-ui-screenshots.ts
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import electronPath from "electron";
import { _electron, type Page } from "playwright-core";

mkdirSync("shots", { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "dani-shots-"));
const app = await _electron.launch({
  executablePath: electronPath as unknown as string,
  args: ["--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "."],
  // The app's own dev account bootstrap, so the settings UI is reachable without a real sign-in.
  env: { ...process.env, OPENBOT_DEV_REMOTE_ROLE: "host" } as Record<string, string>,
  timeout: 120_000,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const pageWith = async (selector: string, tries = 40): Promise<Page | undefined> => {
  for (let i = 0; i < tries; i++) {
    for (const w of app.windows()) {
      const hit = await w.locator(selector).count().catch(() => 0);
      if (hit > 0) return w;
    }
    await sleep(1_000);
  }
  return undefined;
};

const pageByUrl = async (matches: (url: URL) => boolean, tries = 40): Promise<Page | undefined> => {
  for (let i = 0; i < tries; i++) {
    for (const w of app.windows()) {
      try {
        if (matches(new URL(w.url() || "about:blank"))) return w;
      } catch {
        /* url not parsable yet */
      }
    }
    await sleep(1_000);
  }
  return undefined;
};

const windowList = async () =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle().slice(0, 40), url: w.webContents.getURL().slice(0, 90), visible: w.isVisible(), bounds: w.getBounds() })),
  );

const captureDesktop = async (name: string): Promise<boolean> => {
  const file = `shots/${name}.png`;
  try {
    const b64 = await app.evaluate(async ({ desktopCapturer }) => {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1440, height: 900 } });
      const best = sources.find((s) => s.thumbnail && !s.thumbnail.isEmpty());
      return best ? best.thumbnail.toPNG().toString("base64") : "";
    });
    if (b64) {
      writeFileSync(file, Buffer.from(b64, "base64"));
      console.log("desktop captured:", file);
      return true;
    }
    console.log("desktopCapturer returned no thumbnail");
  } catch (error) {
    console.log("desktopCapturer failed:", String(error).slice(0, 200));
  }
  try {
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "x11grab", "-video_size", "1440x900", "-i", process.env.DISPLAY || ":99", "-frames:v", "1", "-y", file]);
    console.log("desktop captured via ffmpeg:", file);
    return true;
  } catch (error) {
    console.log("ffmpeg capture failed:", String(error).slice(0, 200));
    return false;
  }
};

const overlayState = async (overlay: Page | undefined) => {
  if (!overlay) return "no-overlay-window";
  try {
    return JSON.stringify(
      await overlay.evaluate(() => {
        const shell = document.querySelector<HTMLElement>(".dynamic-island-shell");
        const tuck = document.querySelector<HTMLElement>(".dynamic-island-tuck");
        const read = (el: HTMLElement | null) => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return { rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], opacity: cs.opacity, visibility: cs.visibility, transform: cs.transform, state: el.getAttribute("data-state") };
        };
        return { shell: read(shell), tuck: read(tuck) };
      }),
    );
  } catch (error) {
    return `state read failed: ${String(error).slice(0, 150)}`;
  }
};

let failure = "";

try {
  const main = await pageByUrl((url) => url.pathname.endsWith("/index.html"));
  if (!main) throw new Error("main window never opened");
  main.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
  await main.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await main.bringToFront().catch(() => {});
  await sleep(6_000);

  // First run: language picker, then the sign-in gate.
  for (let step = 0; step < 8; step++) {
    const advanced = await main
      .evaluate(() => {
        const labels = [/^Continue$/i, /^Get started$/i, /^Skip$/i, /^Not now$/i, /^Maybe later$/i];
        const nodes = Array.from(document.querySelectorAll<HTMLElement>("button,[role=button]"));
        const target = nodes.find((n) => labels.some((re) => re.test((n.textContent ?? "").trim())) && n.offsetParent !== null);
        if (!target) return false;
        target.click();
        return true;
      })
      .catch(() => false);
    if (!advanced) break;
    console.log("onboarding advanced:", step + 1);
    await sleep(2_500);
  }
  await sleep(1_500);

  // Settings is gated behind sign-in; the app menu opens it for real.
  const clicked = await app
    .evaluate(({ Menu }) => {
      const menu = Menu.getApplicationMenu();
      if (!menu) return "no-menu";
      const walk = (items: unknown[]): string | null => {
        for (const raw of items) {
          const item = raw as { label?: string; click?: () => void; submenu?: { items: unknown[] } };
          if (item.label && /settings|preferences/i.test(item.label) && typeof item.click === "function") {
            item.click();
            return item.label;
          }
          if (item.submenu) {
            const hit = walk(item.submenu.items);
            if (hit) return hit;
          }
        }
        return null;
      };
      return walk(menu.items as unknown[]) ?? "not-found";
    })
    .catch((error) => `menu failed: ${String(error).slice(0, 120)}`);
  console.log("menu settings:", clicked);
  await sleep(2_000);
  for (const w of app.windows()) {
    const dump = await w
      .evaluate(() => (document.body?.innerText ?? "").replace(/\s+/g, " ").slice(0, 600))
      .catch(() => "");
    console.log("WINDOW", w.url().slice(0, 70), "=>", JSON.stringify(dump));
  }

  // The settings modal renders only the active tab, so find the window that holds the
  // Dynamic Island tab, open that tab, and only then look for the switch rows.
  let settings: Page | undefined;
  for (let attempt = 0; attempt < 25 && !settings; attempt++) {
    for (const w of app.windows()) {
      const hasTab = await w
        .evaluate(() => document.body?.innerText?.includes("Dynamic Island") ?? false)
        .catch(() => false);
      if (!hasTab) continue;
      const clickedTab = await w
        .evaluate(() => {
          const nodes = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"],button,a'));
          const target = nodes.find((n) => (n.textContent ?? "").trim() === "Dynamic Island" && n.offsetParent !== null);
          if (!target) return false;
          target.click();
          return true;
        })
        .catch(() => false);
      console.log("dynamic island tab clicked:", clickedTab, w.url().slice(0, 80));
      if (!clickedTab) continue;
      await sleep(2_000);
      if ((await w.locator('[data-settings-row="settings.notch.idle.title"]').count().catch(() => 0)) > 0) {
        settings = w;
        break;
      }
    }
    if (!settings) await sleep(1_000);
  }
  console.log("windows:", JSON.stringify(await windowList()));
  if (!settings) throw new Error("Dynamic Island settings tab never rendered its rows");
  console.log("settings page url:", settings.url().slice(0, 100));

  const setRow = async (key: string, want: boolean) => {
    const row = settings.locator(`[data-settings-row="${key}"]`).first();
    await row.waitFor({ state: "visible", timeout: 20_000 });
    const sw = row.getByRole("switch").first();
    const control = (await sw.count()) > 0 ? sw : row.locator('input[type="checkbox"]').first();
    const isOn = async () => {
      const aria = await control.getAttribute("aria-checked").catch(() => null);
      if (aria !== null) return aria === "true";
      return await control.isChecked().catch(() => false);
    };
    const before = await isOn();
    if (before !== want) {
      await control.click({ force: true });
      await sleep(1_200);
    }
    console.log(`row ${key}: ${before} -> ${await isOn()} (want ${want})`);
  };

  await setRow("settings.notch.show.titleTopOfScreen", true);
  await setRow("settings.notch.idle.title", true);
  await setRow("settings.notch.autoHide.title", false);
  await sleep(1_500);
  await settings.screenshot({ path: "shots/01-dynamic-island-settings.png" });
  console.log("captured 01-dynamic-island-settings.png");

  const overlay = await pageByUrl((url) => url.searchParams.get("surface") === "dynamic-island", 25);
  console.log("overlay:", overlay ? overlay.url().slice(0, 100) : "not found");
  await sleep(3_000);
  console.log("state autoHide=off:", await overlayState(overlay));
  await main.screenshot({ path: "shots/02-island-shown-main-window.png" });
  if (overlay) await overlay.screenshot({ path: "shots/02b-island-shown-overlay.png" }).catch(() => {});
  await captureDesktop("02c-desktop-island-shown");

  await setRow("settings.notch.autoHide.title", true);
  await sleep(4_000);
  console.log("state autoHide=on:", await overlayState(overlay));
  await main.screenshot({ path: "shots/03-island-tucked-main-window.png" });
  if (overlay) await overlay.screenshot({ path: "shots/03b-island-tucked-overlay.png" }).catch(() => {});
  await captureDesktop("03c-desktop-island-tucked");
  console.log("windows after:", JSON.stringify(await windowList()));
} catch (error) {
  failure = String(error).slice(0, 400);
  console.log("ISLAND CAPTURE FAILED:", failure);
  for (const w of app.windows()) {
    await w.screenshot({ path: `shots/00-failure-${Math.random().toString(36).slice(2, 7)}.png` }).catch(() => {});
  }
} finally {
  await app.close().catch(() => {});
  rmSync(profile, { recursive: true, force: true });
}

if (failure) {
  console.error("ISLAND PROOF INCOMPLETE:", failure);
  process.exit(1);
}
console.log("DONE: island proof captured");
