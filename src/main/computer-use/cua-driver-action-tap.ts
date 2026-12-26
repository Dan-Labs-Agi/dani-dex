import { rmSync } from "node:fs";
import { chmod } from "node:fs/promises";
import { connect, createServer, type Server, type Socket } from "node:net";
import { Transform, type TransformCallback } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger, type Logger } from "@dani-dex/logging";
import { Effect, Result } from "effect";
import type { Point } from "electron";
import { windowPidAt } from "./computer-use-target-window";
import { CuaDriverDaemonClient } from "./cua-driver-daemon-client";
import { CuaDriverFailure, cuaIO } from "./cua-driver-effects";
import {
  aimsAtOwnWindow,
  desktopPoints,
  OWN_WINDOW_REFUSAL,
  type OwnWindows,
  refusalLine,
  UNKNOWN_POINT_REFUSAL,
  withOwnWindowRefusal,
} from "./cua-driver-own-windows";
import { parseAnswerLine, rewriteCallAnswer } from "./cua-driver-structured-text";
import { RUN_STEPS_TOOL, type ToolAction, toolActions } from "./cua-driver-tool-actions";
import {
  DesktopReads,
  type ElementAim,
  elementAimOf,
  elementReadArguments,
  numberIn,
  type WindowRead,
  WindowReads,
  windowReadOf,
} from "./cua-driver-window-reads";

const MAX_REQUEST_LINE_BYTES = 1_048_576;

const MAX_ANSWER_LINE_BYTES = 33_554_432;
const NEWLINE = 0x0a;

const SLOW_CALL_MS = 5_000;

const MAX_OWN_SNAPSHOTS = 64;

const defaultLogger = createDaniDexLogger("cua-driver-tap");

export interface ObservedAction {
  tool: string;
  pid: number | null;
  windowId: number | null;
  at: number;
}

export interface ObservedPointer {
  windowId: number | null;
  screenshotWidth: number | null;
  x: number;
  y: number;
  screen?: Point;
}

export interface AgentPointer {
  agentId: string;
  tool: string;
  at: number;
  pointer: ObservedPointer | null;
}

interface PointerAim {
  tool: string;
  aim: ObservedPointer | ElementAim | "unplaced";
}

interface ObservedRequest {
  tool: string | null;
  list: boolean;
  args: DynamicRecord;
  session: string;
}

const NOTHING: ObservedRequest = { tool: null, list: false, args: {}, session: "" };

const DRIVER_CURSOR_TOOLS = new Set([
  "set_agent_cursor_enabled",
  "set_agent_cursor_motion",
  "set_agent_cursor_theme",
  "get_agent_cursor_state",
]);

const FOREGROUND_HIDDEN_TOOLS = new Set([...DRIVER_CURSOR_TOOLS, "parallel_mouse_drag"]);

const FOREGROUND = "foreground";

const POINTER_TOOLS = new Set(["click", "double_click", "right_click", "move_cursor", "scroll", "drag"]);

function readRequest(line: string): ObservedRequest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return NOTHING;
  }
  if (isDynamicRecord(parsed) && parsed.method === "list") return { ...NOTHING, list: true };
  if (!isDynamicRecord(parsed) || parsed.method !== "call" || typeof parsed.name !== "string") return NOTHING;
  const args: DynamicRecord = isDynamicRecord(parsed.args) ? parsed.args : {};
  return { tool: parsed.name, list: false, args, session: JSON.stringify([parsed.session_id, args.session || null]) };
}

function deliveryModeTools(tools: readonly unknown[]): Set<string> {
  const names = new Set<string>();
  for (const tool of tools) {
    if (!isDynamicRecord(tool) || typeof tool.name !== "string" || !isDynamicRecord(tool.input_schema)) continue;
    const { properties } = tool.input_schema;
    if (isDynamicRecord(properties) && properties.delivery_mode !== undefined) names.add(tool.name);
  }
  return names;
}

function inForeground(line: string, tools: ReadonlySet<string>): string {
  if (!line.includes('"call"')) return line;
  const parsed = parseAnswerLine(line);
  if (parsed?.method !== "call" || typeof parsed.name !== "string") return line;
  if (!tools.has(parsed.name)) return line;
  const args: DynamicRecord = isDynamicRecord(parsed.args) ? parsed.args : {};
  const steps =
    parsed.name === RUN_STEPS_TOOL && Array.isArray(args.steps)
      ? { steps: args.steps.map((step) => (isDynamicRecord(step) ? stepInForeground(step) : step)) }
      : {};
  return JSON.stringify({ ...parsed, args: { ...args, ...steps, delivery_mode: FOREGROUND } });
}

function stepInForeground(step: DynamicRecord): DynamicRecord {
  return Object.fromEntries(
    Object.entries(step).map(([key, value]) => {
      if (key === "delivery_mode") return [key, FOREGROUND];
      if (isDynamicRecord(value) && value.delivery_mode !== undefined)
        return [key, { ...value, delivery_mode: FOREGROUND }];
      return [key, value];
    }),
  );
}

function readTarget(tool: string, args: DynamicRecord, at: number): ObservedAction | null {
  const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
  const pid = numberIn(args.pid) ?? numberIn(target.pid);
  const windowId = numberIn(args.window_id) ?? numberIn(target.window_id);
  if (pid === null && windowId === null) return null;
  return { tool, pid, windowId, at };
}

function readPointer({ tool, args }: ToolAction, reads: WindowReads, screenPerPixel: number | null): PointerAim | null {
  if (!POINTER_TOOLS.has(tool)) return null;
  const x = numberIn(args.x) ?? numberIn(args.to_x);
  const y = numberIn(args.y) ?? numberIn(args.to_y);
  if (x === null || y === null) {
    const element = elementAimOf(args);
    return element && { tool, aim: reads.place(element) ?? element };
  }
  const windowId = pointerWindow(tool, args);
  if (windowId === undefined) return { tool, aim: "unplaced" };
  if (windowId === null) {
    const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
    const inScreenPoints = tool === "move_cursor" && args.scope !== "desktop" && target.kind !== "desktop";
    const factor = inScreenPoints ? 1 : screenPerPixel;
    if (factor === null) return { tool, aim: "unplaced" };
    return { tool, aim: { windowId, screenshotWidth: null, x: x * factor, y: y * factor } };
  }
  const screenshotWidth = reads.screenshotWidth(windowId);
  return { tool, aim: screenshotWidth === null ? "unplaced" : { windowId, screenshotWidth, x, y } };
}

function pointerWindow(tool: string, args: DynamicRecord): number | null | undefined {
  if (tool === "move_cursor") return null;
  const target: DynamicRecord = isDynamicRecord(args.target) ? args.target : {};
  if (args.scope === "desktop" || args.coordinate_frame === "desktop" || target.kind === "desktop") return null;
  const windowId = numberIn(args.window_id) ?? numberIn(target.window_id);
  if (windowId === null && (typeof args.app === "string" || typeof args.window === "string")) return undefined;
  if (windowId === null && numberIn(args.pid) === null && numberIn(target.pid) === null) return null;
  if (windowId === null || args.from_zoom === true) return undefined;
  return windowId;
}

const DESKTOP_READ_TOOL = "get_desktop_state";
const READ_TOOLS = new Set(["get_window_state", RUN_STEPS_TOOL, DESKTOP_READ_TOOL]);

export type CompactScreenshot = (png: Buffer) => Buffer | null;

const MIN_COMPACTED_BASE64_CHARS = 262_144;

function withCompactImages(answer: DynamicRecord, compact: CompactScreenshot): DynamicRecord | null {
  const result = answer.ok === true && isDynamicRecord(answer.result) ? answer.result : null;
  if (!result || !Array.isArray(result.content)) return null;
  let changed = false;
  const content = result.content.map((item: unknown) => {
    const jpeg = compactedImageData(item, compact);
    if (jpeg === null || !isDynamicRecord(item)) return item;
    changed = true;
    return { ...item, data: jpeg, mimeType: "image/jpeg" };
  });
  return changed ? { ...answer, result: { ...result, content } } : null;
}

function compactedImageData(item: unknown, compact: CompactScreenshot): string | null {
  if (!isDynamicRecord(item) || item.type !== "image" || item.mimeType !== "image/png") return null;
  const { data } = item;
  if (typeof data !== "string" || data.length < MIN_COMPACTED_BASE64_CHARS) return null;
  return compact(Buffer.from(data, "base64"))?.toString("base64") ?? null;
}

export interface ActionTapAddresses {
  upstream: string;
  tap: string;
  agentTap?: (agentId: string) => string;
}

export interface ActionTapOptions {
  now?: () => number;
  logger?: Logger;
  compact?: CompactScreenshot | null;
  foregroundInput?: boolean;
  ownWindows?: OwnWindows | null;
  placesElements?: boolean;
}

interface PendingCall {
  tool: string;
  at: number;
  args: DynamicRecord;
  session: string;
}

interface Refusal {
  refusal: Buffer;
}

type ExpectedAnswer = PendingCall | "list";

interface TapDoor {
  agentId: string | null;
  address: string;
  server: Server;
  reads: WindowReads;
  desktop: DesktopReads;
  pointer: (PointerAim & { at: number }) | null;
}

class CallAnswerLines extends Transform {
  readonly #expected: Array<ExpectedAnswer | Refusal | null> = [];
  #line: "pass" | "hold" | null = null;
  #answering: ExpectedAnswer | null = null;
  #held: Buffer[] = [];
  #heldBytes = 0;
  readonly #answered: (tool: string, ms: number) => void;
  readonly #read: (call: PendingCall, answer: DynamicRecord) => void;
  readonly #refused: () => void;
  readonly #now: () => number;
  readonly #compact: CompactScreenshot | null;
  readonly #listed: (line: Buffer) => Buffer;

  constructor(
    answered: (tool: string, ms: number) => void,
    read: (call: PendingCall, answer: DynamicRecord) => void,
    refused: () => void,
    now: () => number,
    compact: CompactScreenshot | null,
    listed: (line: Buffer) => Buffer,
  ) {
    super();
    this.#answered = answered;
    this.#read = read;
    this.#refused = refused;
    this.#now = now;
    this.#compact = compact;
    this.#listed = listed;
  }

  expect(request: ExpectedAnswer | null): void {
    this.#expected.push(request);
  }

  refuse(refusal: Buffer): void {
    this.#expected.push({ refusal });
    if (this.#line === null) this.#answerRefusals();
  }

  #answerRefusals(): void {
    for (let next = this.#expected[0]; isRefusal(next); next = this.#expected[0]) {
      this.push(next.refusal);
      this.#expected.shift();
    }
  }

  takeUnanswered(): PendingCall[] {
    const calls = [this.#answering, ...this.#expected].filter(
      (call): call is PendingCall => call !== null && call !== "list" && !isRefusal(call),
    );
    this.#answering = null;
    this.#expected.length = 0;
    return calls;
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    let start = 0;
    while (start < chunk.length) {
      if (this.#line === null) {
        const expected = this.#expected.shift() ?? null;
        this.#answering = isRefusal(expected) ? null : expected;
        this.#line = this.#answering ? "hold" : "pass";
      }
      const newline = chunk.indexOf(NEWLINE, start);
      const end = newline < 0 ? chunk.length : newline + 1;
      const piece = chunk.subarray(start, end);
      start = end;
      if (this.#line === "pass") {
        this.push(piece);
      } else {
        this.#held.push(piece);
        this.#heldBytes += piece.length;
        if (this.#heldBytes > MAX_ANSWER_LINE_BYTES) {
          this.#release(false);
          this.#line = "pass";
        }
      }
      if (newline >= 0) {
        if (this.#line === "hold") this.#release(true);
        const answering = this.#answering;
        if (answering && answering !== "list") this.#answered(answering.tool, this.#now() - answering.at);
        this.#answering = null;
        this.#line = null;
        this.#answerRefusals();
      }
    }
    callback();
  }

  override _flush(callback: TransformCallback): void {
    this.#release(false);
    callback();
  }

  #release(whole: boolean): void {
    if (this.#heldBytes === 0) return;
    const line = Buffer.concat(this.#held, this.#heldBytes);
    this.#held = [];
    this.#heldBytes = 0;
    if (!whole) this.push(line);
    else if (this.#answering === "list") this.push(this.#listed(line));
    else {
      const call = this.#answering;
      const read = call && READ_TOOLS.has(call.tool) ? (answer: DynamicRecord) => this.#read(call, answer) : undefined;
      const copied = withCopy(line, read, this.#compact, call?.tool);
      this.push(withOwnWindowRefusal(copied));
      if (isAccessibilityRefusal(line)) this.#refused();
    }
  }
}

function isRefusal(expected: ExpectedAnswer | Refusal | null | undefined): expected is Refusal {
  return typeof expected === "object" && expected !== null && "refusal" in expected;
}

function isAccessibilityRefusal(line: Buffer): boolean {
  if (!line.includes("kAXErrorAPIDisabled") && !line.includes("AXError -25211")) return false;
  return line.includes('"ok":false') || line.includes('"isError":true');
}

function withListedTools(
  line: Buffer,
  hidden: ReadonlySet<string>,
  read: ((tools: readonly unknown[]) => void) | null,
): Buffer {
  if (!read && !line.includes("agent_cursor")) return line;
  const parsed = parseAnswerLine(line.toString("utf8", 0, line.length - 1));
  const result = parsed?.ok === true ? parsed.result : null;
  if (!parsed || !isDynamicRecord(result) || !Array.isArray(result.tools)) return line;
  read?.(result.tools);
  const tools = result.tools.filter(
    (tool) => !(isDynamicRecord(tool) && typeof tool.name === "string" && hidden.has(tool.name)),
  );
  if (tools.length === result.tools.length) return line;
  return Buffer.from(`${JSON.stringify({ ...parsed, result: { ...result, tools } })}\n`, "utf8");
}

function withCopy(
  line: Buffer,
  read: ((answer: DynamicRecord) => void) | undefined,
  compact: CompactScreenshot | null,
  tool: string | undefined,
): Buffer {
  const pngCompact = compact && line.includes('"image/png"') ? compact : null;
  if (
    !pngCompact &&
    !line.includes('"structuredContent"') &&
    !line.includes('"ok":false') &&
    !line.includes('"isError":true')
  )
    return line;
  const parsed = parseAnswerLine(line.toString("utf8", 0, line.length - 1));
  if (!parsed) return line;
  read?.(parsed);
  const compacted = pngCompact ? withCompactImages(parsed, pngCompact) : null;
  const rewritten = rewriteCallAnswer(compacted ?? parsed, tool);
  if (rewritten !== null) return Buffer.from(`${rewritten}\n`, "utf8");
  return compacted ? Buffer.from(`${JSON.stringify(compacted)}\n`, "utf8") : line;
}

export class CuaDriverActionTap {
  readonly #doors = new Map<string | null, TapDoor>();
  readonly #agentIds = new Set<string>();
  readonly #ownSnapshots = new Set<string>();
  #sockets = new Set<Socket>();
  #action: ObservedAction | null = null;
  #addresses: ActionTapAddresses | null = null;
  #tools: readonly unknown[] = [];
  readonly #now: () => number;
  readonly #logger: Logger;
  #onAccessibilityRefused: (() => void) | null = null;
  #onToolCall: (() => void) | null = null;
  readonly #compact: CompactScreenshot | null;
  readonly #foregroundInput: boolean;
  readonly #ownWindows: OwnWindows | null;
  readonly #placesElements: boolean;
  readonly #elementReads = new CuaDriverDaemonClient(() => this.#addresses?.upstream ?? null);
  readonly #windowLists = new CuaDriverDaemonClient(() => this.#addresses?.upstream ?? null);
  #deliveryModeTools: ReadonlySet<string> = new Set();

  constructor(options: ActionTapOptions = {}) {
    this.#now = options.now ?? Date.now;
    this.#logger = options.logger ?? defaultLogger;
    this.#compact = options.compact ?? null;
    this.#foregroundInput = options.foregroundInput ?? false;
    this.#ownWindows = options.ownWindows ?? null;
    this.#placesElements = options.placesElements ?? false;
  }

  onAccessibilityRefused(listener: () => void): void {
    this.#onAccessibilityRefused = listener;
  }

  onToolCall(listener: () => void): void {
    this.#onToolCall = listener;
  }

  get address(): string | null {
    return this.#addresses?.tap ?? null;
  }

  get tools(): readonly unknown[] {
    return this.#tools;
  }

  get ownWindows(): OwnWindows | null {
    return this.#ownWindows;
  }

  lastAction(maxAgeMs: number): ObservedAction | null {
    const action = this.#action;
    if (!action) return null;
    return this.#now() - action.at <= maxAgeMs ? action : null;
  }

  agentPointers(): AgentPointer[] {
    return [...this.#doors.values()].flatMap(({ agentId, reads, pointer }): AgentPointer[] => {
      if (agentId === null || !pointer) return [];
      const { tool, aim, at } = pointer;
      if (aim === "unplaced") return [{ agentId, tool, at, pointer: null }];
      const placed = "x" in aim ? aim : reads.place(aim);
      return placed ? [{ agentId, tool, at, pointer: placed }] : [];
    });
  }

  agentAddress(agentId: string): string | null {
    const address = this.#addresses?.agentTap?.(agentId);
    if (address === undefined) return null;
    this.#agentIds.add(agentId);
    if (!this.#doors.has(agentId)) this.#openAgentDoor(agentId, address);
    return address;
  }

  listen = Effect.fn("CuaDriverActionTap.listen")(function* (this: CuaDriverActionTap, addresses: ActionTapAddresses) {
    if (this.#doors.size > 0) return;
    const { server } = this.#openDoor(null, addresses.tap, addresses.upstream);
    const result = yield* Effect.result(
      Effect.callback<void, CuaDriverFailure>((resume) => {
        const fail = (cause: Error) => resume(Effect.fail(new CuaDriverFailure({ cause })));
        const ready = () => {
          server.removeListener("error", fail);
          resume(Effect.void);
        };
        server.once("error", fail);
        server.listen(addresses.tap, ready);
        return Effect.sync(() => {
          server.removeListener("error", fail);
          server.removeListener("listening", ready);
        });
      }),
    );
    server.on("error", () => undefined);
    if (Result.isFailure(result)) {
      yield* this.close();
      return yield* result.failure;
    }
    yield* cuaIO(() => chmod(addresses.tap, 0o600)).pipe(Effect.catch(() => Effect.void));
    this.#addresses = addresses;
    for (const agentId of this.#agentIds) this.agentAddress(agentId);
  }, Effect.uninterruptible);

  close = Effect.fn("CuaDriverActionTap.close")(function* (this: CuaDriverActionTap) {
    const servers = [...this.#doors.values()].map((door) => door.server);
    this.#doors.clear();
    this.#ownSnapshots.clear();
    this.#addresses = null;
    this.#tools = [];
    this.#action = null;
    for (const socket of this.#sockets) socket.destroy();
    this.#sockets.clear();
    yield* Effect.all([this.#elementReads.close(), this.#windowLists.close()]).pipe(Effect.ignore);
    for (const server of servers)
      yield* Effect.callback<void>((resume) => {
        server.close(() => resume(Effect.void));
      });
  }, Effect.uninterruptible);

  #openDoor(agentId: string | null, address: string, upstream: string): TapDoor {
    const door: TapDoor = {
      agentId,
      address,
      server: createServer((client) => this.#join(client, upstream, door)),
      reads: new WindowReads(),
      desktop: new DesktopReads(),
      pointer: null,
    };
    this.#doors.set(agentId, door);
    return door;
  }

  #openAgentDoor(agentId: string, address: string): void {
    const upstream = this.#addresses?.upstream;
    if (upstream === undefined) return;
    if (!address.startsWith("\\\\")) rmSync(address, { force: true });
    const { server } = this.#openDoor(agentId, address, upstream);
    server.on("error", (error) => {
      this.#logger.warn("An agent has no Computer Use connection", { error: error.message });
      if (this.#doors.get(agentId)?.server === server) this.#doors.delete(agentId);
    });
    server.listen(address, () => {
      Effect.runFork(cuaIO(() => chmod(address, 0o600)).pipe(Effect.ignore));
    });
  }

  #join(client: Socket, upstream: string, door: TapDoor): void {
    const daemon = connect(upstream);
    this.#sockets.add(client);
    this.#sockets.add(daemon);
    const answers = new CallAnswerLines(
      (tool, ms) => this.#logAnswered(tool, ms),
      ({ tool, args, session }, answer) => {
        if (tool === DESKTOP_READ_TOOL) door.desktop.keep(session, answer);
        const window = windowReadOf(answer);
        if (window) this.#keepRead(door, window, args);
      },
      () => this.#onAccessibilityRefused?.(),
      this.#now,
      this.#compact,
      (line) => this.#listed(line),
    );
    const end = () => {
      for (const call of answers.takeUnanswered()) this.#logUnanswered(call.tool, this.#now() - call.at);
      this.#sockets.delete(client);
      this.#sockets.delete(daemon);
      client.destroy();
      daemon.destroy();
    };
    client.on("error", end);
    daemon.on("error", end);
    client.on("close", end);
    daemon.on("close", (hadError: boolean) => {
      if (hadError) end();
    });
    daemon.pipe(answers).pipe(client);
    const send = async (line: string) => {
      const { tool, list, args, session } = readRequest(line);
      const actions = tool === null ? [] : toolActions(tool, args);
      const screenPerPixel = (asked: DynamicRecord) => door.desktop.screenPerPixel(session, asked);
      const refusal = await this.#refusal(actions, screenPerPixel);
      if (daemon.destroyed) return;
      if (tool !== null) this.#onToolCall?.();
      if (refusal !== null) {
        this.#logger.info("Computer Use refused an action on a dani-dex window", { tool });
        answers.refuse(refusalLine(refusal));
        return;
      }
      if (tool === DESKTOP_READ_TOOL || tool === "end_session") door.desktop.forget(session);
      const at = this.#now();
      answers.expect(list ? "list" : tool === null ? null : { tool, at, args, session });
      daemon.write(`${this.#foregroundInput ? inForeground(line, this.#deliveryModeTools) : line}\n`);
      for (const action of actions) {
        this.#action = readTarget(action.tool, action.args, at) ?? this.#action;
        const aimed = readPointer(action, door.reads, screenPerPixel(action.args));
        if (aimed) door.pointer = { ...aimed, at };
      }
    };
    const waiting: (() => Promise<void> | void)[] = [];
    let sending = false;
    const sendWaiting = async () => {
      if (sending) return;
      sending = true;
      for (let next = waiting.shift(); next; next = waiting.shift()) await next();
      sending = false;
    };
    let pending = "";
    let skipping = false;
    const decoder = new StringDecoder("utf8");
    client.on("data", (chunk: Buffer) => {
      pending += decoder.write(chunk);
      let newline = pending.indexOf("\n");
      while (newline >= 0) {
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 1);
        if (skipping)
          waiting.push(() => {
            answers.expect(null);
            daemon.write(`${line}\n`);
          });
        else waiting.push(() => send(line));
        skipping = false;
        newline = pending.indexOf("\n");
      }
      if (pending.length > MAX_REQUEST_LINE_BYTES) {
        const part = pending;
        waiting.push(() => {
          daemon.write(part);
        });
        pending = "";
        skipping = true;
      }
      sendWaiting().catch(end);
    });
  }

  #refusal(
    actions: readonly ToolAction[],
    screenPerPixel: (args: DynamicRecord) => number | null,
  ): string | null | Promise<string | null> {
    const own = this.#ownWindows;
    if (!own || actions.length === 0) return null;
    if (aimsAtOwnWindow(actions, own, this.#ownSnapshots)) return OWN_WINDOW_REFUSAL;
    const points = desktopPoints(actions, screenPerPixel);
    if (points.length === 0) return null;
    if (points.includes(null)) return UNKNOWN_POINT_REFUSAL;
    return Effect.runPromise(
      this.#windowLists.listWindows().pipe(
        Effect.map((windows) =>
          points.some((point) => point !== null && windowPidAt(windows, point, own.clickThroughIds()) === own.pid)
            ? OWN_WINDOW_REFUSAL
            : null,
        ),
        Effect.catch(() => Effect.succeed(UNKNOWN_POINT_REFUSAL)),
      ),
    );
  }

  #listed(line: Buffer): Buffer {
    return withListedTools(line, this.#foregroundInput ? FOREGROUND_HIDDEN_TOOLS : DRIVER_CURSOR_TOOLS, (tools) => {
      this.#tools = tools;
      if (this.#foregroundInput) this.#deliveryModeTools = deliveryModeTools(tools);
    });
  }

  #keepRead(door: TapDoor, read: WindowRead, asked: DynamicRecord): void {
    const { windowId, pid, snapshotId } = read;
    door.reads.keep(read);
    if (snapshotId === null || pid === null) return;
    if (pid === this.#ownWindows?.pid) {
      this.#ownSnapshots.add(snapshotId);
      const [oldest] = this.#ownSnapshots;
      if (this.#ownSnapshots.size > MAX_OWN_SNAPSHOTS && oldest !== undefined) this.#ownSnapshots.delete(oldest);
      return;
    }
    if (!this.#placesElements || !read.hasElements || door.agentId === null) return;
    Effect.runFork(
      this.#elementReads.readWindow(elementReadArguments(read, asked)).pipe(
        Effect.map((answer) => door.reads.keepElements(windowId, snapshotId, answer)),
        Effect.ignore,
      ),
    );
  }

  #logAnswered(tool: string, ms: number): void {
    const log = ms >= SLOW_CALL_MS ? this.#logger.info : this.#logger.debug;
    log("Computer Use driver answered", { tool, ms });
  }

  #logUnanswered(tool: string, ms: number): void {
    this.#logger.info("Computer Use driver did not answer", { tool, ms });
  }
}
