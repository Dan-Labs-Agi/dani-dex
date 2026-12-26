import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { avatarHeadColor } from "@dani-dex/brand/bloub-avatar";
import { type AvatarHue, type DaniDexDesktopApi, LOCAL_SERVER_ID } from "@dani-dex/contracts/ipc";
import { type Browser, chromium, type Page } from "playwright-core";
import { z } from "zod";
import { withoutElectronRuntimeFlags } from "../../lib/electron-spawn-env";

declare global {
  interface Window {
    daniDex: DaniDexDesktopApi;
  }
}

const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".dani-build/agent-cursors-e2e");
const DRIVER_FILE = process.platform === "win32" ? "cua-driver.exe" : "cua-driver";
const DRIVER =
  process.env.OPENBOT_CUA_DRIVER_PATH ?? join(ROOT, "build/cua-driver", process.platform, process.arch, DRIVER_FILE);
const ELECTRON = join(
  ROOT,
  "node_modules/electron/dist",
  readFileSync(join(ROOT, "node_modules/electron/path.txt"), "utf8").trim(),
);
const SCALE = process.argv.find((argument) => argument.startsWith("--force-device-scale-factor="));
const FLAGS = [
  ...(process.platform === "linux" ? ["--no-sandbox", "--ozone-platform=x11"] : []),
  ...(SCALE ? [SCALE] : []),
];
const LIMIT_MS = 60_000;
const CLICK_LIMIT_MS = 3_000;
const CLICK_ATTEMPTS = 5;
const POLL_MS = 50;
const AGENT_KIND = "cursorcheck";
const BOARD_TITLE = "dani-dex agent cursors e2e";
const MAIN_PAGE_URL = "openbot-app://app/index.html";
const OVERLAY_PAGE = "surface=computer-use-highlight";
const REFUSED = /Dani Dex refused this action, because it aims at a window of Dani Dex itself\./u;

const AGENTS: { name: string; hue: AvatarHue }[] = [
  { name: "Ada", hue: 0 },
  { name: "Ben", hue: 30 },
  { name: "Cleo", hue: 100 },
  { name: "Dev", hue: 185 },
  { name: "Esme", hue: 215 },
  { name: "Finn", hue: 55 },
];
const WITHOUT_COMPUTER_USE = { name: "Gus", hue: 150 } as const;

const BOARD_PAGE = `<style>
body{margin:0;font:20px system-ui;display:grid;grid-template-columns:repeat(3,1fr);gap:48px;padding:48px}
button{height:150px;font:inherit}
#log{grid-column:1/-1;height:160px;overflow:auto}
</style>${AGENTS.map((_, index) => `<button>Button ${index + 1}</button>`).join("")}
<div id=log tabindex=0 aria-label=List>${Array.from({ length: 40 }, (_, row) => `<p>Row ${row + 1}</p>`).join("")}</div>
<script>
const places = () => [...document.querySelectorAll("button,#log")].map((node) => {
  const { x, y, width, height } = node.getBoundingClientRect();
  const at = node.at ?? null;
  return { text: node.id || node.textContent, clicks: Number(node.value) || 0, at, x, y, width, height };
});
const tell = () => console.log("BOARD " + JSON.stringify({ places: places(), pixels: devicePixelRatio, scrolled: document.getElementById("log").scrollTop }));
for (const button of document.querySelectorAll("button"))
  button.onclick = ({ clientX, clientY }) => { button.at = { x: clientX, y: clientY }; button.value = Number(button.value) + 1; tell(); };
document.getElementById("log").onscroll = tell;
onresize = tell;
tell();
</script>`;
const BOARD_MAIN = `
const { app, BrowserWindow, screen } = require("electron");
app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: Math.min(1180, screen.getPrimaryDisplay().workAreaSize.width - 200), height: 760, title: ${JSON.stringify(BOARD_TITLE)} });
  window.on("page-title-updated", (event) => event.preventDefault());
  const tellBounds = () => process.stdout.write("BOUNDS " + JSON.stringify({ content: window.getContentBounds(), window: window.getBounds() }) + "\\n");
  window.on("move", tellBounds);
  window.on("resize", tellBounds);
  window.webContents.on("console-message", ({ message }) => {
    tellBounds();
    process.stdout.write(message + "\\n");
  });
  await window.loadURL("data:text/html," + encodeURIComponent(${JSON.stringify(BOARD_PAGE)}));
  tellBounds();
  window.focus();
});
`;

const rectangle = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
const boardBounds = z.object({ content: rectangle, window: rectangle });
const boardState = z.object({
  places: z.array(
    rectangle.extend({
      text: z.string(),
      clicks: z.number(),
      at: z.object({ x: z.number(), y: z.number() }).nullable(),
    }),
  ),
  pixels: z.number(),
  scrolled: z.number(),
});
const connection = z.object({
  name: z.string(),
  servers: z.array(z.object({ name: z.string(), args: z.array(z.string()) })),
});
const toolResult = z.object({
  content: z.array(z.object({ text: z.string().optional() })),
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
});
const agentAnswer = z.object({ id: z.number(), result: toolResult.optional(), error: z.string().optional() });
const windowList = z.object({
  windows: z.array(
    z.object({ pid: z.number(), window_id: z.number(), title: z.string().nullish(), bounds: rectangle }),
  ),
});
const desktopRead = z.object({ screen_width: z.number(), screenshot_width: z.number() });
const windowRead = z.object({ snapshot_id: z.string(), screenshot_width: z.number().optional() });
const lockFile = z.object({
  cuaDriver: z.object({
    version: z.string(),
    artifacts: z.record(z.string(), z.object({ files: z.record(z.string(), z.string()) })),
  }),
});

type StepArguments = { click: { x: number; y: number } | { role: string; name: string } };
type ToolArguments = Record<string, string | number | boolean | null | readonly StepArguments[]>;
type Place = { x: number; y: number };
type Rectangle = z.infer<typeof rectangle>;
type SeenCursor = Place & { name: string; color: string };

interface Answer {
  text: string;
  refused: boolean;
  content: unknown;
}

class AgentTurn {
  readonly name: string;
  readonly address: string | null;
  readonly #control: Socket;
  readonly #waiting = new Map<number, (answer: z.infer<typeof agentAnswer>) => void>();
  readonly #server: string;
  #nextId = 1;
  ended = false;

  constructor(control: Socket, { name, servers }: z.infer<typeof connection>) {
    this.#control = control;
    this.name = name;
    const server = servers.find(({ args }) => args[0] === "mcp" && args[1] === "--socket");
    this.#server = server?.name ?? "";
    this.address = server?.args[2] ?? null;
    control.on("close", () => {
      this.ended = true;
    });
  }

  read(line: string): void {
    const answer = agentAnswer.parse(JSON.parse(line));
    this.#waiting.get(answer.id)?.(answer);
    this.#waiting.delete(answer.id);
  }

  async call(tool: string, args: ToolArguments = {}): Promise<Answer> {
    const id = this.#nextId;
    this.#nextId += 1;
    const answered = new Promise<z.infer<typeof agentAnswer>>((done) => this.#waiting.set(id, done));
    this.#control.write(`${JSON.stringify({ id, server: this.#server, tool, args })}\n`);
    const { result, error } = await answered;
    assert.ok(result, `${this.name} got no answer from ${tool}: ${error}`);
    return {
      text: result.content.map(({ text }) => text ?? "").join("\n"),
      refused: result.isError === true,
      content: result.structuredContent ?? {},
    };
  }

  end(): void {
    this.#control.write(`${JSON.stringify({ id: 0 })}\n`);
  }
}

const children: ChildProcess[] = [];
const turns = new Map<string, AgentTurn>();
const board: { bounds: z.infer<typeof boardBounds> | null; state: z.infer<typeof boardState> | null } = {
  bounds: null,
  state: null,
};
interface Report {
  passed: boolean;
  platform: NodeJS.Platform;
  driver: string;
  driverVersion?: string;
  driverSha256?: string;
  computerUseOff?: { before: string; after: string };
  pixelsPerPoint?: number;
  connections?: { count: number; longestAddressBytes: number };
  sixCursors?: (SeenCursor & { expected: Place | undefined })[];
  clicks?: Record<string, number>;
  driverPoints?: Record<string, Place>;
  boardAfterSixActions?: z.infer<typeof boardState> | null;
  desktopPoints?: { screenPixelsPerPicturePixel: number };
  ownWindow?: { title: string; refusals: Record<string, string> };
  quietCursorsHeldMs?: number;
  oneAgent?: { cursors: SeenCursor[]; frame: Rectangle; board: Rectangle };
  addressAfterRestart?: string;
}

const report: Report = { passed: false, platform: process.platform, driver: DRIVER };

async function waitFor<T>(what: string, read: () => Promise<T | null> | T | null, limitMs = LIMIT_MS): Promise<T> {
  const deadline = Date.now() + limitMs;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}.`);
    await sleep(POLL_MS);
  }
}

function checkDriver(): void {
  assert.ok(existsSync(DRIVER), `Install the driver first with bun run prepare:cua-driver (${DRIVER}).`);
  const lock = lockFile.parse(JSON.parse(readFileSync(join(ROOT, "native-runtime.lock.json"), "utf8")));
  const { version, artifacts } = lock.cuaDriver;
  const files = Object.values(artifacts[`${process.platform}-${process.arch}`]?.files ?? {});
  const digest = createHash("sha256").update(readFileSync(DRIVER)).digest("hex");
  assert.ok(files.includes(digest), `The driver ${digest} is not the pinned ${version}.`);
  report.driverVersion = version;
  report.driverSha256 = digest;
}

async function openControl(work: string): Promise<string> {
  const address =
    process.platform === "win32" ? `\\\\.\\pipe\\dani-dex-cursors-${process.pid}` : join(work, "control.sock");
  const server = createServer((control) => {
    let turn: AgentTurn | null = null;
    createInterface({ input: control }).on("line", (line) => {
      if (turn) return turn.read(line);
      turn = new AgentTurn(control, connection.parse(JSON.parse(line)));
      turns.set(turn.name, turn);
    });
    control.on("error", () => control.destroy());
  });
  await new Promise<void>((done) => server.listen(address, done));
  server.unref();
  return address;
}

async function openBoard(work: string): Promise<void> {
  const folder = join(work, "board");
  await mkdir(folder);
  await writeFile(join(folder, "package.json"), JSON.stringify({ name: "agent-cursors-board", main: "main.js" }));
  await writeFile(join(folder, "main.js"), BOARD_MAIN);
  const child = spawn(ELECTRON, [...FLAGS, "--force-renderer-accessibility", folder], {
    env: withoutElectronRuntimeFlags(process.env),
    stdio: ["ignore", "pipe", "ignore"],
  });
  children.push(child);
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("BOUNDS ")) board.bounds = boardBounds.parse(JSON.parse(line.slice(7)));
    if (line.startsWith("BOARD ")) board.state = boardState.parse(JSON.parse(line.slice(6)));
  });
  await waitFor("the board window", () => board.bounds && board.state);
}

function boardPlace(text: string): Rectangle {
  const place = board.state?.places.find((candidate) => candidate.text === text);
  assert.ok(place && board.bounds, `The board has no ${text}.`);
  const { content } = board.bounds;
  return { ...place, x: place.x + content.x, y: place.y + content.y };
}

function boardClicks(text: string): number {
  return board.state?.places.find((place) => place.text === text)?.clicks ?? 0;
}

interface RunningApp {
  child: ChildProcess;
  browser: Browser;
  page: Page;
}

async function openApp(work: string): Promise<RunningApp> {
  const userData = join(work, "user-data");
  const home = join(work, "home");
  const appData = join(home, "AppData");
  await mkdir(home, { recursive: true });
  if (process.platform === "win32")
    for (const folder of ["Roaming", "Local"]) await mkdir(join(appData, folder), { recursive: true });
  await rm(join(userData, "DevToolsActivePort"), { force: true });
  const missing = (name: string) => join(work, `missing-${name}`);
  const env = {
    ...withoutElectronRuntimeFlags(process.env),
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(appData, "Roaming"),
    LOCALAPPDATA: join(appData, "Local"),
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local/share"),
    XDG_STATE_HOME: join(home, ".local/state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    CODEX_HOME: join(home, ".codex"),
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    HERMES_HOME: join(home, ".hermes"),
    DANI_HERMES_ROOT: join(home, ".hermes"),
    OPENBOT_CODEX_PATH: missing("codex"),
    OPENBOT_CLAUDE_PATH: missing("claude"),
    OPENBOT_GROK_PATH: missing("grok"),
    OPENBOT_HERMES_PATH: missing("hermes"),
    OPENBOT_CUA_DRIVER_PATH: DRIVER,
  };
  const log = openSync(join(OUT, "app.log"), "a");
  const keychain = process.platform === "darwin" ? ["--use-mock-keychain"] : [];
  const child = spawn(
    ELECTRON,
    [ROOT, `--user-data-dir=${userData}`, "--remote-debugging-port=0", ...FLAGS, ...keychain],
    { env, cwd: work, stdio: ["ignore", log, log] },
  );
  children.push(child);
  closeSync(log);
  const running = () => assert.equal(child.exitCode ?? child.signalCode, null, "Dani Dex stopped.");
  const port = await waitFor("the DevTools port", async () => {
    running();
    const text = await readFile(join(userData, "DevToolsActivePort"), "utf8").catch(() => "");
    return Number(text.split("\n")[0]) || null;
  });
  await waitFor("the main window target", async () => {
    running();
    const listed = await fetch(`http://127.0.0.1:${port}/json/list`)
      .then((response) => response.text())
      .catch(() => "");
    return listed.includes(MAIN_PAGE_URL) || null;
  });
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  let seen = "";
  const page = await waitFor("the main window", async () => {
    running();
    const main = pagesOf(browser).find((candidate) => candidate.url().startsWith(MAIN_PAGE_URL));
    const answered = await main
      ?.evaluate(async () => (await window.daniDex.computerUse.getState()).status)
      .catch((error: unknown) => String(error));
    seen = `${pagesOf(browser).map((candidate) => candidate.url())} ${answered}`;
    return main && answered === "ready" ? main : null;
  }).catch((error: unknown) => {
    throw new Error(`${String(error)} Last seen: ${seen}`);
  });
  return { child, browser, page };
}

function pagesOf(browser: Browser): Page[] {
  return browser.contexts().flatMap((context) => context.pages());
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((done) => child.once("exit", done));
  child.kill();
  const timer = setTimeout(() => child.kill("SIGKILL"), LIMIT_MS / 4);
  await exited;
  clearTimeout(timer);
}

async function overlayCursors({ browser }: RunningApp): Promise<{ cursors: SeenCursor[]; frame: Rectangle | null }> {
  const shown = await Promise.all(
    pagesOf(browser)
      .filter((page) => page.url().includes(OVERLAY_PAGE))
      .map((page) =>
        page
          .evaluate(() => ({
            frames: [...document.querySelectorAll(".computer-use-highlight-surface-frame")].map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return { x: x + window.screenX, y: y + window.screenY, width, height };
            }),
            cursors: [...document.querySelectorAll<HTMLElement>(".computer-use-agent-cursor")].map((node) => {
              const [x = 0, y = 0] = node.style.translate.split(" ").map(Number.parseFloat);
              return {
                name: node.querySelector("bdi")?.textContent ?? "",
                color: node.style.getPropertyValue("--agent-cursor-color"),
                x: x + window.screenX,
                y: y + window.screenY,
              };
            }),
          }))
          .catch(() => null),
      ),
  );
  const overlays = shown.flatMap((overlay) => overlay ?? []);
  return {
    cursors: overlays.flatMap(({ cursors }) => cursors).sort((a, b) => a.name.localeCompare(b.name)),
    frame: overlays.flatMap(({ frames }) => frames)[0] ?? null,
  };
}

function waitForCursors(app: RunningApp, what: string, expected: Record<string, Place>): Promise<SeenCursor[]> {
  let last: SeenCursor[] = [];
  return waitFor(what, async () => {
    last = (await overlayCursors(app)).cursors;
    const names = Object.keys(expected).sort();
    if (last.map(({ name }) => name).join() !== names.join()) return null;
    return last.every((cursor) => isAt(cursor, expected[cursor.name])) ? last : null;
  }).catch((error: unknown) => {
    throw new Error(`${String(error)} Expected ${JSON.stringify(expected)}, last seen ${JSON.stringify(last)}.`);
  });
}

function isAt(cursor: SeenCursor, place: Place | undefined): boolean {
  return place !== undefined && Math.hypot(cursor.x - place.x, cursor.y - place.y) <= 2;
}

function isAround(frame: Rectangle, window: Rectangle): boolean {
  return (["x", "y", "width", "height"] as const).every((side) => Math.abs(frame[side] - window[side]) <= 2);
}

function visibleStrip(under: Rectangle, over: Rectangle): Place {
  const middle = under.y + under.height / 2;
  const strips = [
    { from: under.x, to: Math.min(over.x, under.x + under.width) },
    { from: Math.max(over.x + over.width, under.x), to: under.x + under.width },
  ];
  const strip = strips.find(({ from, to }) => to - from >= 8);
  assert.ok(strip, `The board ${JSON.stringify(over)} leaves a part of Dani Dex ${JSON.stringify(under)} in view.`);
  return { x: (strip.from + strip.to) / 2, y: middle };
}

function centre({ x, y, width, height }: Rectangle): Place {
  return { x: x + width / 2, y: y + height / 2 };
}

async function sendMessage(app: RunningApp, agentId: string, name: string): Promise<AgentTurn> {
  turns.delete(name);
  await app.page.evaluate(
    ({ agentId, text }) => window.daniDex.agent.sendMessage({ agentId, text }).then(() => undefined),
    { agentId, text: `cursor check for ${name}` },
  );
  return waitFor(`the turn of ${name}`, () => turns.get(name) ?? null);
}

async function createAgent(app: RunningApp, name: string, avatarHue: AvatarHue): Promise<string> {
  const { page } = app;
  return waitFor(`the agent ${name}`, () =>
    page
      .evaluate(
        ({ name, avatarHue, model }) =>
          window.daniDex.agent
            .createAgent({
              name,
              description: "Made by the agent cursors check.",
              avatarSeed: name.toLowerCase(),
              avatarHue,
              initialMessage: `cursor check for ${name}`,
              provider: "acp",
              model,
            })
            .then(({ id }) => id),
        { name, avatarHue, model: `${AGENT_KIND}/default` },
      )
      .catch((error: unknown) => {
        if (/is not (?:connected|installed)|listed no models/u.test(String(error))) return null;
        throw error;
      }),
  );
}

async function main(): Promise<void> {
  assert.ok(
    process.argv.includes("--private-desktop"),
    "This check clicks in real windows. Run it with --private-desktop, on a desktop that nobody uses.",
  );
  checkDriver();
  await mkdir(OUT, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "dani-dex-agent-cursors-"));
  try {
    const control = await openControl(work);
    let app = await openApp(work);
    await app.page.evaluate(
      ({ id, command, args, server }) =>
        window.daniDex.customAgents.save(
          { id, name: "Cursor check", command, args, env: [], usagePrompt: null },
          server,
        ),
      {
        id: AGENT_KIND,
        command: process.execPath,
        args: [join(import.meta.dirname, "agent-cursors-agent.ts"), control],
        server: LOCAL_SERVER_ID,
      },
    );
    await openBoard(work);

    const ids = new Map<string, string>();
    for (const { name, hue } of [...AGENTS, WITHOUT_COMPUTER_USE]) ids.set(name, await createAgent(app, name, hue));
    const idOf = (name: string) => ids.get(name) ?? "";
    const turnOf = (name: string) => waitFor(`the turn of ${name}`, () => turns.get(name) ?? null);

    const gus = WITHOUT_COMPUTER_USE.name;
    const gusBefore = await turnOf(gus);
    assert.ok(gusBefore.address, "Gus has Computer Use before the switch is off.");
    gusBefore.end();
    await app.page.evaluate(
      (agentId) => window.daniDex.agent.updateAgent({ agentId, computerUse: false }).then(() => undefined),
      idOf(gus),
    );
    const gusAfter = await sendMessage(app, idOf(gus), gus);
    assert.equal(gusAfter.address, null, "Gus gets no Computer Use connection after the switch is off.");
    report.computerUseOff = { before: "connected", after: "no connection" };

    const team = await Promise.all(AGENTS.map(({ name }) => turnOf(name)));
    const addresses = new Map(team.map(({ name, address }) => [name, address ?? ""]));
    assert.equal(new Set(addresses.values()).size, AGENTS.length, "Each agent has its own Computer Use address.");
    const lengths = [...addresses.values()].map((address) => Buffer.byteLength(address));
    assert.ok(process.platform !== "darwin" || Math.max(...lengths) < 104, "Each address fits in a macOS socket path.");
    report.connections = { count: addresses.size, longestAddressBytes: Math.max(...lengths) };

    const [ada, ben, cleo, dev, esme, finn] = team;
    assert.ok(ada && ben && cleo && dev && esme && finn);
    const boardWindow = await waitFor("the board window in the driver", async () => {
      const { windows } = windowList.parse((await ada.call("list_windows")).content);
      return windows.find(({ title }) => title === BOARD_TITLE) ?? null;
    });
    const target = { pid: boardWindow.pid, window_id: boardWindow.window_id };
    const reads: ToolArguments[] = [{}, { tree_format: "elements", include_screenshot: false, max_elements: 251 }];
    for (const extra of reads) {
      const { content } = await ada.call("get_window_state", { ...target, ...extra });
      const short = Object.entries(Object(content)).map(([key, value]) => [key, JSON.stringify(value).slice(0, 160)]);
      process.stdout.write(`PROBE ${JSON.stringify(Object.fromEntries(short))}\n`);
    }
    process.stdout.write(`PROBE-WINDOW ${JSON.stringify({ boardWindow, bounds: board.bounds })}\n`);
    const scale = process.platform === "darwin" ? 1 : (board.state?.pixels ?? 1);
    report.pixelsPerPoint = scale;
    const driverPoints: Record<string, Place> = {};
    report.driverPoints = driverPoints;
    const readBoard = async (turn: AgentTurn) => {
      const answer = await turn.call("get_window_state", target);
      const { snapshot_id: snapshot, screenshot_width: width } = windowRead.parse(answer.content);
      const pixel = (place: Place) => {
        assert.ok(width, `The window read has a screenshot: ${answer.text.slice(0, 600)}`);
        const { bounds } = boardWindow;
        return {
          x: ((place.x * scale - bounds.x) * width) / bounds.width,
          y: ((place.y * scale - bounds.y) * width) / bounds.width,
        };
      };
      return { answer, snapshot, pixel };
    };
    const tokenOf = ({ answer, snapshot }: Awaited<ReturnType<typeof readBoard>>, button: string) => {
      const row = new RegExp(`\\[(\\d+)\\] (?:AX)?button "${button}`, "iu").exec(answer.text)?.[1];
      assert.ok(row, `The window read lists ${button}: ${answer.text.slice(0, 1500)}`);
      return `${snapshot}:${row}`;
    };
    const clickUntilSeen = async (turn: AgentTurn, button: string, aim: () => Promise<ToolArguments>) => {
      const before = boardClicks(button);
      for (let attempt = 1; ; attempt += 1) {
        const answer = await turn.call("click", { ...target, ...(await aim()) });
        assert.ok(!answer.refused, answer.text);
        const landed = /screen_point=\((-?[\d.]+), (-?[\d.]+)\)/u.exec(answer.text);
        if (landed) driverPoints[turn.name] = { x: Number(landed[1]) / scale, y: Number(landed[2]) / scale };
        report.clicks = { ...report.clicks, [`${turn.name}, ${button}`]: attempt };
        const seen = waitFor(`${button} to be clicked`, () => boardClicks(button) > before || null, CLICK_LIMIT_MS);
        if (await seen.catch(() => attempt === CLICK_ATTEMPTS && seen)) return;
      }
    };
    const clickElement = (turn: AgentTurn, button: string) =>
      clickUntilSeen(turn, button, async () => ({ element_token: tokenOf(await readBoard(turn), button) }));
    const clickPixel = async (turn: AgentTurn, button: string) => {
      await clickUntilSeen(turn, button, async () => (await readBoard(turn)).pixel(centre(boardPlace(button))));
      const place = board.state?.places.find(({ text }) => text === button);
      assert.ok(place?.at, `${button} tells where it was clicked.`);
      const missed = Math.hypot(place.at.x - place.x - place.width / 2, place.at.y - place.y - place.height / 2);
      assert.ok(missed <= 2, `The click of ${turn.name} is ${missed} points from the centre of ${button}.`);
    };

    await Promise.all([
      clickElement(ada, "Button 1"),
      clickElement(ben, "Button 2"),
      clickPixel(cleo, "Button 3"),
      clickPixel(dev, "Button 4"),
      clickPixel(esme, "Button 5"),
    ]);
    const list = centre(boardPlace("log"));
    const { pixel } = await readBoard(finn);
    const scroll = { ...target, ...pixel(list), direction: "down", amount: 5 };
    const inBackground = await finn.call("scroll", scroll);
    const scrolled = inBackground.refused
      ? await finn.call("scroll", { ...scroll, delivery_mode: "foreground" })
      : inBackground;
    assert.ok(!scrolled.refused, scrolled.text);
    const expected: Record<string, Place> = {
      Ada: centre(boardPlace("Button 1")),
      Ben: centre(boardPlace("Button 2")),
      Cleo: centre(boardPlace("Button 3")),
      Dev: centre(boardPlace("Button 4")),
      Esme: centre(boardPlace("Button 5")),
      Finn: list,
    };
    const six = await waitForCursors(app, "six cursors", expected);
    for (const cursor of six) {
      const landed = driverPoints[cursor.name];
      assert.ok(!landed || isAt(cursor, landed), `${cursor.name} is where the driver clicked.`);
    }
    for (const { name, hue } of AGENTS) {
      const color = six.find((cursor) => cursor.name === name)?.color;
      assert.equal(color, avatarHeadColor(name.toLowerCase(), hue), `${name} has the colour of the avatar.`);
    }
    report.sixCursors = six.map((cursor) => ({ ...cursor, expected: expected[cursor.name] }));
    report.boardAfterSixActions = board.state;
    await writeOverlayPicture(app);

    for (const round of [1, 2]) {
      await Promise.all(
        team.map(async (turn, index) => {
          const button = `Button ${((index + round) % team.length) + 1}`;
          await ((index + round) % 2 === 0 ? clickElement(turn, button) : clickPixel(turn, button));
          expected[turn.name] = centre(boardPlace(button));
        }),
      );
      await waitForCursors(app, `six cursors after round ${round}`, expected);
    }

    const quietSince = Date.now();
    const stepped = await ben.call("run_steps", {
      ...target,
      steps: [{ click: { role: "button", name: "Button 1" } }],
    });
    assert.ok(!stepped.refused, stepped.text);
    expected.Ben = centre(boardPlace("Button 1"));
    await waitForCursors(app, "the cursor of Ben after a click in steps", expected);

    const mainWindows = windowList
      .parse((await ada.call("list_windows")).content)
      .windows.filter(({ pid }) => pid === app.child.pid);
    assert.ok(mainWindows.length > 0, "The driver lists the windows of Dani Dex.");
    const size = await app.page.evaluate(() => ({ width: window.outerWidth, height: window.outerHeight }));
    const difference = ({ bounds: { width, height } }: (typeof mainWindows)[number]) =>
      Math.abs(width / scale - size.width) + Math.abs(height / scale - size.height);
    const [ownWindow] = mainWindows.sort((a, b) => difference(a) - difference(b));
    assert.ok(ownWindow, `One of ${JSON.stringify(mainWindows)} is the main window ${JSON.stringify(size)}.`);
    const own = { pid: ownWindow.pid, window_id: ownWindow.window_id };
    const ownRead = await ada.call("get_window_state", own);
    const ownSnapshot = windowRead.parse(ownRead.content).snapshot_id;
    const aimed: [string, string, ToolArguments][] = [
      ["click by point", "click", { ...own, x: 40, y: 40 }],
      ["click by element", "click", { ...own, element_token: `${ownSnapshot}:1` }],
      ["click by element alone", "click", { element_token: `${ownSnapshot}:1` }],
      ["scroll", "scroll", { ...own, x: 40, y: 40, direction: "down" }],
      ["drag", "drag", { ...own, from_x: 40, from_y: 40, to_x: 90, to_y: 90 }],
      ["steps", "run_steps", { ...own, steps: [{ click: { x: 40, y: 40 } }] }],
      ["steps by title", "run_steps", { window: ownWindow.title ?? "", steps: [{ click: { x: 40, y: 40 } }] }],
      ["steps by app", "run_steps", { app: "Dani Dex", steps: [{ click: { x: 40, y: 40 } }] }],
      [
        "script",
        "run_script",
        {
          script: `const app = await cua.getApp({ pid: ${own.pid}, windowId: ${own.window_id} }); await app.click([40, 40]);`,
        },
      ],
    ];
    const refusals: Record<string, string> = {};
    for (const [name, tool, args] of aimed) {
      const answer = await ada.call(tool, args);
      refusals[name] = answer.text.slice(0, 200);
      assert.ok(answer.refused, `The ${name} on Dani Dex is refused: ${answer.text.slice(0, 400)}`);
      assert.match(answer.text, REFUSED, name);
    }
    report.ownWindow = { title: ownWindow.title ?? "", refusals };

    const desktopPixel = async (turn: AgentTurn, place: Place) => {
      const read = await turn.call("get_desktop_state", { max_image_dimension: 1000 });
      const { screen_width: screen, screenshot_width: picture } = desktopRead.parse(read.content);
      assert.ok(picture < screen, "The desktop picture is smaller than the screen.");
      report.desktopPoints = { screenPixelsPerPicturePixel: screen / picture };
      return { scope: "desktop", x: (place.x * picture) / screen, y: (place.y * picture) / screen };
    };
    const onScreen = ({ x, y }: Place) => ({ x: x * scale, y: y * scale });
    const beforeDesktopClick = boardClicks("Button 6");
    const desktopClick = await esme.call("click", await desktopPixel(esme, onScreen(centre(boardPlace("Button 6")))));
    assert.ok(!desktopClick.refused, desktopClick.text);
    await waitFor("the click on the desktop", () => boardClicks("Button 6") > beforeDesktopClick || null);
    expected.Esme = centre(boardPlace("Button 6"));
    await waitForCursors(app, "the cursor of Esme after a click on the desktop", expected);
    const strip = visibleStrip(ownWindow.bounds, boardWindow.bounds);
    const onDaniDex = await esme.call("click", await desktopPixel(esme, strip));
    refusals["click on the desktop"] = onDaniDex.text.slice(0, 200);
    assert.ok(onDaniDex.refused, `The click on the desktop over Dani Dex is refused: ${onDaniDex.text.slice(0, 400)}`);
    assert.match(onDaniDex.text, REFUSED, "click on the desktop");

    const [first, refusal, last] = await Promise.all([
      ada.call("get_window_state", target),
      ada.call("click", { ...own, x: 40, y: 40 }),
      ada.call("list_windows"),
    ]);
    assert.ok(windowRead.safeParse(first.content).success && windowList.safeParse(last.content).success);
    assert.match(refusal.text, REFUSED, "Answers keep their order around a refusal.");
    await waitForCursors(app, "the cursor of Ada to stay in place after refusals", expected);
    const { x: left, y: top } = boardPlace("Button 1");
    const besideButton = (await readBoard(ada)).pixel({ x: left - 24, y: top + 20 });
    const byTitle = await ada.call("run_steps", { window: BOARD_TITLE, steps: [{ click: besideButton }] });
    assert.ok(!byTitle.refused, byTitle.text.slice(0, 400));
    delete expected.Ada;
    await waitForCursors(app, "the cursor of Ada to leave after a click without a known place", expected);

    cleo.end();
    delete expected.Cleo;
    await waitForCursors(app, "the cursor of Cleo to leave when the turn ends", expected);
    const devTurn = await app.page.evaluate(async (agentId) => {
      const snapshot = await window.daniDex.agent.getRuntimeSnapshot();
      return snapshot?.activeTurns.find((turn) => turn.agentId === agentId)?.turnId ?? null;
    }, idOf("Dev"));
    assert.ok(devTurn, "Dev has a running turn.");
    await app.page.evaluate(
      ({ agentId, turnId }) => window.daniDex.agent.interrupt({ agentId, turnId }).then(() => undefined),
      { agentId: idOf("Dev"), turnId: devTurn },
    );
    delete expected.Dev;
    await waitForCursors(app, "the cursor of Dev to leave when the user stops the agent", expected);
    report.quietCursorsHeldMs = Date.now() - quietSince;
    for (const turn of [ben, esme, finn, gusAfter]) turn.end();

    await waitForCursors(app, "no cursor of another agent", {});
    await clickPixel(ada, "Button 2");
    const alone = await waitForCursors(app, "the cursor of one agent", { Ada: centre(boardPlace("Button 2")) });
    const frame = await waitFor("the highlight of one agent", async () => (await overlayCursors(app)).frame);
    const { x, y, width, height } = boardWindow.bounds;
    const boardFrame = { x: x / scale, y: y / scale, width: width / scale, height: height / scale };
    report.oneAgent = { cursors: alone, frame, board: boardFrame };
    assert.ok(isAround(frame, boardFrame), `The highlight ${JSON.stringify(report.oneAgent)} is around the board.`);
    ada.end();
    await waitForCursors(app, "no cursor", {});

    await app.browser.close();
    await stop(app.child);
    app = await openApp(work);
    const again = await sendMessage(app, idOf("Ada"), "Ada");
    assert.equal(again.address, addresses.get("Ada"), "The address of an agent stays the same after a restart.");
    report.addressAfterRestart = "same";
    again.end();
    await app.browser.close();
    report.passed = true;
  } finally {
    for (const child of children.reverse()) await stop(child);
    await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    await rm(work, { recursive: true, force: true });
  }
}

async function writeOverlayPicture({ browser }: RunningApp): Promise<void> {
  const page = pagesOf(browser).find((candidate) => candidate.url().includes(OVERLAY_PAGE));
  await page?.screenshot({ path: join(OUT, "overlay.png"), omitBackground: true });
}

try {
  await main();
  process.exit(0);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
}
