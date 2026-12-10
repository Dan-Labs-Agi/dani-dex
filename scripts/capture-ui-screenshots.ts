// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: untyped account service payloads, typed contracts pending
// biome-ignore-all lint/suspicious/noConsole: proof capture logs
// Launches the built desktop app under xvfb on CI and captures real screenshots:
// first the Dynamic Island settings + overlay proof, then the reachable app screens.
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
  timeout: 120_000,
});

const waitForWindow = async (matches: (url: URL) => boolean, tries = 60): Promise<Page | undefined> => {
  for (let i = 0; i < tries; i++) {
    for (const w of app.windows()) {
      try {
        if (matches(new URL(w.url() || "about:blank"))) return w;
      } catch {
        /* url not parsable yet */
      }
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  return undefined;
};

const captureDesktop = async (name: string): Promise<boolean> => {
  const file = `shots/${name}.png`;
  try {
    const b64 = await app.evaluate(async ({ desktopCapturer }) => {
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 1440, height: 900 },
      });
      const best = sources.find((s) => s.thumbnail && !s.thumbnail.isEmpty());
      return best ? best.thumbnail.toPNG().toString("base64") : "";
    });
    if (b64) {
      writeFileSync(file, Buffer.from(b64, "base64"));
      console.log("desktop captured via desktopCapturer:", file, b64.length);
      return true;
    }
    console.log("desktopCapturer returned no thumbnail");
  } catch (error) {
    console.log("desktopCapturer failed:", String(error).slice(0, 300));
  }
  try {
    execFileSync("ffmpeg", [
      "-loglevel", "error", "-f", "x11grab", "-video_size", "1440x900",
      "-i", process.env.DISPLAY || ":99", "-frames:v", "1", "-y", file,
    ]);
    console.log("desktop captured via ffmpeg:", file);
    return true;
  } catch (error) {
    console.log("ffmpeg capture failed:", String(error).slice(0, 300));
    return false;
  }
};

const shellState = async (overlay: Page | undefined) => {
  if (!overlay) return "no-overlay-window";
  try {
    return JSON.stringify(
      await overlay.evaluate(() => {
        const shell = document.querySelector<HTMLElement>(".dynamic-island-shell");
        if (!shell) return { shell: null };
        const cs = getComputedStyle(shell);
        const r = shell.getBoundingClientRect();
        return {
          dataState: shell.getAttribute("data-state"),
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
          opacity: cs.opacity,
          visibility: cs.visibility,
          transform: cs.transform,
        };
      }),
    );
  } catch (error) {
    return `state read failed: ${String(error).slice(0, 200)}`;
  }
};

let islandFailure = "";

try {
  const main = await waitForWindow((url) => url.pathname.endsWith("/index.html"));
  if (!main) throw new Error("main window (index.html) never opened");
  main.on("console", (m) => console.log("[renderer]", m.type(), m.text().slice(0, 300)));
  main.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
  await main.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await main.bringToFront().catch(() => {});

  let mounted = false;
  for (let i = 0; i < 18; i++) {
    await main.waitForTimeout(5_000);
    const size = await main.evaluate(() => document.body?.innerText?.length ?? 0).catch(() => 0);
    const buttons = await main.getByRole("button").count().catch(() => 0);
    console.log(`t+${(i + 1) * 5}s text=${size} buttons=${buttons} url=${main.url().slice(0, 100)}`);
    if (buttons > 2 || size > 400) {
      mounted = true;
      break;
    }
  }
  console.log("mounted:", mounted);

  const dumpUi = async (label: string) => {
    const info = await main
      .evaluate(() => ({
        text: (document.body?.innerText ?? "").slice(0, 1200),
        buttons: Array.from(document.querySelectorAll("button,[role=button]"))
          .map((b) => (b.textContent ?? "").trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 40),
        tabs: Array.from(document.querySelectorAll("[role=tab]"))
          .map((t) => (t.textContent ?? "").trim().slice(0, 40))
          .filter(Boolean),
      }))
      .catch(() => ({ text: "", buttons: [], tabs: [] }));
    console.log(`UI[${label}] text=${JSON.stringify(info.text.slice(0, 700))}`);
    console.log(`UI[${label}] buttons=${JSON.stringify(info.buttons)}`);
    console.log(`UI[${label}] tabs=${JSON.stringify(info.tabs)}`);
  };

  try {
    for (let step = 0; step < 8; step += 1) {
      const advanced = await main
        .evaluate(() => {
          const labels = [/^Continue$/i, /^Get started$/i, /^Skip$/i, /^Not now$/i, /^Maybe later$/i, /^Continue without/i];
          const nodes = Array.from(document.querySelectorAll<HTMLElement>("button,[role=button]"));
          const target = nodes.find((n) => labels.some((re) => re.test((n.textContent ?? "").trim())) && n.offsetParent !== null);
          if (!target) return false;
          target.click();
          return true;
        })
        .catch(() => false);
      if (!advanced) break;
      console.log(`onboarding step ${step + 1} advanced`);
      await main.waitForTimeout(2_500);
    }
    await main.waitForTimeout(2_000);
    await dumpUi("after-onboarding");
    await main.screenshot({ path: "shots/00-after-onboarding.png" });

    // Settings is behind the sign-in gate, but the app's own menu can open it.
    // This uses the product's real menu action, no faked state.
    const menuLabels = await app
      .evaluate(({ Menu }) => {
        const walk = (items: { label: string; submenu?: { items: unknown[] } }[]): string[] =>
          items.flatMap((i) => [i.label, ...(i.submenu ? walk(i.submenu.items as never[]) : [])]);
        const menu = Menu.getApplicationMenu();
        return menu ? walk(menu.items as never[]) : [];
      })
      .catch(() => [] as string[]);
    console.log("menu labels:", JSON.stringify(menuLabels));

    const clickMenuSettings = async () =>
      app
        .evaluate(({ Menu }) => {
          const menu = Menu.getApplicationMenu();
          if (!menu) return "no-menu";
          const walk = (items: never[]): unknown => {
            for (const raw of items) {
              const item = raw as { label?: string; click?: () => void; submenu?: { items: never[] } };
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
          return walk(menu.items as never[]) ?? "not-found";
        })
        .catch((error) => `menu failed: ${String(error).slice(0, 150)}`);

    console.log("menu settings click:", await clickMenuSettings());
    await main.waitForTimeout(3_000);

    let opened = false;
    for (const attempt of ["Control+Comma", "button", "menu"] as const) {
      if (attempt === "Control+Comma") {
        await main.keyboard.press("Control+Comma");
      } else if (attempt === "button") {
        const b = main.getByRole("button", { name: /^Settings/i }).first();
        if ((await b.count()) > 0 && (await b.isVisible().catch(() => false))) await b.click();
      } else {
        await main.evaluate(() => {
          const nodes = Array.from(document.querySelectorAll<HTMLElement>("button,[role=button],[role=menuitem]"));
          const target = nodes.find((n) => /settings/i.test(n.textContent ?? "") && n.offsetParent !== null);
          if (target) target.click();
        });
      }
      await main.waitForTimeout(2_500);
      if ((await main.locator('[data-settings-row="settings.notch.idle.title"]').count()) > 0) {
        opened = true;
        console.log("settings panel open via", attempt);
        break;
      }
      await dumpUi(`settings-attempt-${attempt}`);
    }
    if (!opened) {
      await main.screenshot({ path: "shots/00-settings-unreachable.png" });
      throw new Error("settings panel never opened; see UI dumps");
    }

    const tab = main.getByRole("tab", { name: "Dynamic Island", exact: true }).first();
    if (await tab.isVisible().catch(() => false)) {
      await tab.click();
    } else {
      await main.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll<HTMLElement>('[role=tab],button,a'));
        const target = nodes.find((n) => /dynamic island/i.test(n.textContent ?? "") && n.offsetParent !== null);
        if (target) target.click();
      });
    }
    await main.waitForTimeout(2_500);
    await dumpUi("island-tab");

    await setRow("settings.notch.show.titleTopOfScreen", true);
    await setRow("settings.notch.idle.title", true);
    await setRow("settings.notch.autoHide.title", false);
    await main.waitForTimeout(1_500);
    await main.screenshot({ path: "shots/01-dynamic-island-settings.png" });
    console.log("captured shots/01-dynamic-island-settings.png");

    const overlay = await waitForWindow((url) => url.searchParams.get("surface") === "dynamic-island", 30);
    console.log("overlay window:", overlay ? overlay.url().slice(0, 120) : "not found");
    await main.waitForTimeout(3_000);
    console.log("shell autoHide=off:", await shellState(overlay));
    await main.screenshot({ path: "shots/02-island-on-main-window.png" });
    await captureDesktop("02b-desktop-island-shown");

    await setRow("settings.notch.autoHide.title", true);
    await main.waitForTimeout(4_000);
    console.log("shell autoHide=on:", await shellState(overlay));
    await main.screenshot({ path: "shots/03-island-tucked-main-window.png" });
    await captureDesktop("03b-desktop-island-tucked");

    const bounds = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle().slice(0, 60), bounds: w.getBounds(), visible: w.isVisible() })),
    );
    console.log("windows:", JSON.stringify(bounds));
  } catch (error) {
    islandFailure = String(error).slice(0, 400);
    console.log("ISLAND CAPTURE FAILED:", islandFailure);
    await main.screenshot({ path: "shots/00-island-failure-state.png" }).catch(() => {});
  }

  await main.bringToFront().catch(() => {});
  let n = 4;
  const snap = async (label: string) => {
    const file = `shots/${String(n).padStart(2, "0")}-${label}.png`;
    n += 1;
    await main.waitForTimeout(2_500);
    await main.screenshot({ path: file });
    console.log("captured", file);
  };
  for (const label of ["New agent", "Agents", "Chats", "Library", "Workflows", "Skills", "Settings"]) {
    try {
      const target = main.getByRole("button", { name: new RegExp(`^${label}`, "i") }).first();
      if ((await target.count()) > 0 && (await target.isVisible())) {
        await target.click();
        await snap(label.toLowerCase().replace(/\s+/g, "-"));
      }
    } catch (error) {
      console.log("skip", label, String(error).slice(0, 120));
    }
  }
} finally {
  await app.close().catch(() => {});
  rmSync(profile, { recursive: true, force: true });
}

if (islandFailure) {
  console.error("ISLAND PROOF INCOMPLETE:", islandFailure);
  process.exit(1);
}
console.log("DONE: island proof captured");
