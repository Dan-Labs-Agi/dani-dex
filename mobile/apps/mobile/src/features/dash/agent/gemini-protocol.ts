import { type Fields, isFields, textOf, toAction } from "./action-parser";
import { type Action, InvalidAction } from "./actions";
import { SYSTEM_GUARD } from "./brain-contract";
import { MAX_CURSORS, MAX_STAGES, type Plan, stageOf } from "./plan-runner";

/** Gemini Live Interactions messages. No device, network or session state. */
const SESSION_MODEL = "gemini-live-1";
/** The data channel takes 64 KiB messages, and base64 adds a third. */
export const MAX_JPEG = 48_000;

/** The screen after an action: its picture and buttons, or the `problem` that kept it back. */
export interface Shown {
  jpegBase64?: string;
  buttons?: string[];
  problem?: string;
  /** What a plan did on the way there. */
  done?: string[];
}

export type LiveEvent =
  | { type: "call"; id: string; name: string; args: Fields }
  | { type: "interrupted" }
  /** The interaction is over on the server. */
  | { type: "ended"; failed: boolean }
  | { type: "problem"; code: string }
  | { type: "other" };

export type LiveCall = Extract<LiveEvent, { type: "call" }>;

/** What a function call asks for. */
export type LiveRequest =
  /** `button` names what to touch, or is empty. */
  | { type: "act"; action: Action; note: string; button: string }
  | { type: "run"; plan: Plan }
  | { type: "finish"; success: boolean; summary: string };

export function instructions(voice: boolean): string {
  return (
    `${SYSTEM_GUARD}\n\n` +
    "You operate an Android phone for its owner with the functions provided. You get a new picture of the " +
    "screen about once a second and after each action. " +
    "Coordinates run from 0 to 1000 across the picture: x from left to right, y from top to bottom. " +
    "Always aim for the center of what you want to touch, and give the button's name exactly as shown: the phone " +
    "then finds that button itself. Results list the buttons on the screen now, with their positions and whether " +
    "a switch is on. Use only the part in quotes as the name. An icon without a name in the list has none: leave the name empty. Call one function at a time, wait for its result, then " +
    "check the newest picture before the next one. Tap a text field before typing in it. If an action fails " +
    "twice, try another way. Never pay, transfer money, or enter a PIN, password or one-time code: ask the owner " +
    "to do that part. If a result says the screen is private, stop and ask the owner to continue by hand. " +
    "Always work with run_plan when a task takes more than one step. It is much faster, because the phone goes from " +
    "stage to stage by itself: each stage starts the moment its buttons appear, with one named cursor per button. " +
    "Plan ahead through screens you have not seen yet, using the names such an app normally shows. If a guess is " +
    "wrong the plan stops there and you see the screen. To search in an app: stage 1 open_app, stage 2 press " +
    "Search, stage 3 press the search box with type_text and press_enter. Then look at the results and choose. Keep anything that sends, posts, deletes, buys or calls out of plans, and " +
    "use tap for it. If a plan stops, read what was done and continue from there: never repeat a finished part. " +
    "Open apps with open_app, never by looking for their icon. " +
    (voice
      ? "The owner's speech is the task. Wait for a request before you act. Speak briefly: say what you are " +
        "about to do in a few words, and say when it is done. Call finish only when the owner says to stop."
      : "The typed message is the task. Do not ask questions. Call finish as soon as it is done or cannot be done.")
  );
}

const text = (description: string) => ({ type: "string", description });
const integer = (description: string) => ({ type: "integer", description });
const bool = (description: string) => ({ type: "boolean", description });
const choice = (description: string, values: string[]) => ({ ...text(description), enum: values });
const declare = (name: string, description: string, fields: Record<string, object>) => ({
  type: "function",
  name,
  description,
  parameters: { type: "object", properties: fields, required: Object.keys(fields) },
});
const list = (description: string, max: number, items: object) => ({
  type: "array",
  description,
  minItems: 1,
  maxItems: max,
  items,
});

function stagesSchema() {
  const press = {
    type: "object",
    required: ["cursor", "button"],
    properties: {
      cursor: text("Short name shown on this cursor, such as Milk"),
      button: text("The exact name of the button"),
      x: integer("0 (left) to 1000 (right). Needed when several buttons have this name"),
      y: integer("0 (top) to 1000 (bottom)"),
      set: choice("For a switch or checkbox: what it should end up as", ["on", "off"]),
    },
  };
  return list("Stages run in order. Each waits for the one before it", MAX_STAGES, {
    type: "object",
    properties: {
      open_app: text("First open this app, by name"),
      presses: list("Then press these buttons together", MAX_CURSORS, press),
      type_text: text("Then type exactly this into the focused field"),
      press_enter: bool("Then press Enter. Only works in search fields"),
      expect: text("Text that shows this stage worked, if you know it"),
    },
  });
}

export function tools(voice: boolean) {
  const note = text("What this does, in a few words, naming the button or field");
  const button = text(
    "The exact name of the button, icon or field, from the newest list or picture. Empty if it has none",
  );
  const at = { button, x: integer("0 (left) to 1000 (right)"), y: integer("0 (top) to 1000 (bottom)"), note };
  return [
    declare("tap", "Tap a button, or a point.", at),
    declare("open_app", "Open an app by its name. Use run_plan instead if you know what comes next.", {
      app: text("The app's name, such as Spotify"),
      note,
    }),
    declare(
      "run_plan",
      "Do several steps in one go: open apps, press named buttons with one cursor each, type and search.",
      {
        stages: stagesSchema(),
        note: text("What the whole plan does, in a few words"),
      },
    ),
    declare("double_tap", "Double-tap a button, or a point.", at),
    declare("long_press", "Touch and hold a button, or a point.", at),
    declare("swipe", "Drag from one point to another.", {
      from_x: integer("Start x"),
      from_y: integer("Start y"),
      to_x: integer("End x"),
      to_y: integer("End y"),
      note,
    }),
    declare("scroll", "Show more content in one direction.", {
      direction: choice("Where the hidden content is", ["up", "down", "left", "right"]),
      note,
    }),
    declare("type_text", "Type into the focused text field.", { text: text("The exact text"), note }),
    declare("press_enter", "Press Enter on the keyboard.", { note }),
    declare("go_back", "Go back.", { note }),
    declare("go_home", "Go to the home screen.", { note }),
    declare("wait", "Wait a second for the screen to change.", { note }),
    declare("finish", voice ? "End the session. Only when the owner asks to stop." : "End the task.", {
      success: bool("Whether the task was completed"),
      summary: text("One short sentence for the owner"),
    }),
  ];
}

export const createSession = (voice: boolean, extra = "") => ({
  model: SESSION_MODEL,
  store: false,
  system_instruction: instructions(voice) + extra,
  tools: tools(voice),
  generation_config: { thinking_level: "low", speech_config: [{ voice: "Fola", language: "en-US" }] },
});

export const textInput = (value: string) =>
  JSON.stringify({ event_type: "input", content: [{ type: "text", text: value }] });

export const pictureInput = (jpegBase64: string) =>
  JSON.stringify({ event_type: "input.video.append", mime_type: "image/jpeg", data: jpegBase64 });

/** What a function call returns. The buttons matter most: the picture can arrive after the model moves on. */
export function outcome(problem: string | null, screen: Shown = {}) {
  return {
    ...(problem === null ? { ok: true } : { error: problem }),
    ...(screen.problem ? { screen: screen.problem } : {}),
    ...(screen.done?.length ? { done: screen.done } : {}),
    ...(screen.buttons?.length ? { buttons: screen.buttons } : {}),
  };
}

/** A typed message has no other place for the buttons. */
export const withButtons = (value: string, screen: Shown) =>
  screen.buttons?.length ? `${value}\n\nButtons on the screen now:\n${screen.buttons.join("\n")}` : value;

export const functionResult = (call: LiveCall, problem: string | null, screen: Shown = {}) =>
  JSON.stringify({
    event_type: "function_result",
    call_id: call.id,
    name: call.name,
    is_error: problem !== null,
    result: outcome(problem, screen),
  });

export const INTERACTION_COMPLETE = JSON.stringify({ event_type: "interaction.complete" });

/** Error text can echo the request, so only a bare identifier is kept for logs and the user. */
function errorCode(error: Fields): string {
  const code = textOf(error, "code");
  return /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : "unknown";
}

function required(body: Fields, key: string): string {
  if (body[key] === undefined || body[key] === null) throw new Error(`Missing ${key}`);
  return textOf(body, key);
}

function liveEvent(body: unknown): LiveEvent {
  if (!isFields(body)) throw new Error("Not an event");
  switch (required(body, "event_type")) {
    case "function_call": {
      const raw = body.arguments;
      const args: unknown = typeof raw === "string" ? JSON.parse(raw.trim() ? raw : "{}") : (raw ?? {});
      return {
        type: "call",
        id: required(body, "call_id"),
        name: required(body, "name"),
        args: isFields(args) ? args : {},
      };
    }
    case "output.interrupted":
      return { type: "interrupted" };
    case "interaction.completed":
      return { type: "ended", failed: false };
    case "interaction.cancelled":
      return { type: "ended", failed: true };
    case "interaction.status_update": {
      const status = textOf(body, "status");
      if (status === "completed") return { type: "ended", failed: false };
      if (status === "failed" || status === "cancelled") return { type: "ended", failed: true };
      return { type: "other" };
    }
    case "error":
      return { type: "problem", code: errorCode(isFields(body.error) ? body.error : body) };
    default:
      return { type: "other" };
  }
}

/** One message may carry one event or a batch. Throws when it is neither. */
export function parseEvents(message: string): LiveEvent[] {
  const body: unknown = JSON.parse(message);
  if (Array.isArray(body)) return body.map(liveEvent);
  if (isFields(body) && "event_type" in body) return [liveEvent(body)];
  if (isFields(body) && Array.isArray(body.events)) return body.events.map(liveEvent);
  throw new Error("Not an event");
}

const trimmed = (fields: Fields, key: string, max: number) => textOf(fields, key).trim().slice(0, max);

function toPlan(args: Fields): Plan {
  const wrong = (why: string): never => {
    throw new InvalidAction(why);
  };
  const items = (from: Fields, key: string, max: number): Fields[] => {
    const found = from[key];
    if (!Array.isArray(found)) return wrong(`Missing ${key}`);
    if (found.length < 1 || found.length > max) wrong(`Use 1 to ${max} ${key}`);
    return found.map((item: unknown) => (isFields(item) ? item : wrong(`Invalid ${key}`)));
  };
  const stages = items(args, "stages", MAX_STAGES).map((stage) => {
    const open = trimmed(stage, "open_app", 60);
    const type = textOf(stage, "type_text").slice(0, 500);
    const enter = stage.press_enter === true;
    const alone = Boolean(open || type || enter);
    const given = stage.presses;
    const empty = !Array.isArray(given) || given.length === 0;
    const presses = (alone && empty ? [] : items(stage, "presses", MAX_CURSORS)).map((press, i) => {
      const button = trimmed(press, "button", 200) || wrong("Every press needs a button name");
      let at: [number, number] | null = null;
      if ("x" in press || "y" in press) {
        const { x, y } = press;
        const valid = (value: unknown): value is number =>
          typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
        if (!valid(x) || !valid(y)) return wrong("Invalid position");
        at = [x, y];
      }
      const set = textOf(press, "set");
      const on = set === "" ? null : set === "on" ? true : set === "off" ? false : wrong("set must be on or off");
      return { cursor: trimmed(press, "cursor", 16) || `${i + 1}`, button, at, on };
    });
    if (new Set(presses.map((press) => press.cursor)).size !== presses.length)
      wrong("Give each cursor in a stage its own name");
    return stageOf({ presses, expect: trimmed(stage, "expect", 100), open, type, enter });
  });
  return { stages, note: trimmed(args, "note", 120) };
}

/** Throws `InvalidAction` for anything off-schema; nothing is guessed. */
export function toRequest(name: string, args: Fields): LiveRequest {
  if (name === "finish")
    return { type: "finish", success: args.success === true, summary: textOf(args, "summary").slice(0, 300) };
  if (name === "run_plan") return { type: "run", plan: toPlan(args) };
  if (name === "open_app") {
    const app = trimmed(args, "app", 60);
    if (!app) throw new InvalidAction("Which app?");
    return { type: "run", plan: { stages: [stageOf({ open: app })], note: trimmed(args, "note", 120) } };
  }
  const point = (x: string, y: string) => [args[x], args[y]];
  let action: Fields;
  switch (name) {
    case "tap":
      action = { action_type: "click", coordinate: point("x", "y") };
      break;
    case "double_tap":
    case "long_press":
      action = { action_type: name, coordinate: point("x", "y") };
      break;
    case "swipe":
      action = {
        action_type: "drag",
        start_coordinate: point("from_x", "from_y"),
        end_coordinate: point("to_x", "to_y"),
      };
      break;
    case "scroll": {
      // Gemini names the side to reveal. Sideways, a scroll action names the way the finger moves.
      const side = textOf(args, "direction", "missing");
      action = { action_type: "scroll", direction: side === "left" ? "right" : side === "right" ? "left" : side };
      break;
    }
    case "type_text":
      action = { action_type: "input_text", text: textOf(args, "text") };
      break;
    case "press_enter":
      action = { action_type: "keyboard_enter" };
      break;
    case "go_back":
      action = { action_type: "navigate_back" };
      break;
    case "go_home":
      action = { action_type: "navigate_home" };
      break;
    case "wait":
      action = { action_type: "wait" };
      break;
    default:
      throw new InvalidAction("Unknown function");
  }
  return {
    type: "act",
    action: toAction(action),
    note: trimmed(args, "note", 120),
    button: trimmed(args, "button", 200),
  };
}

/** A user-facing reason for a failed HTTP call. The body is only searched, never shown. */
export function httpProblem(status: number, body: string): string {
  if (status === 401 || status === 403 || body.includes("API_KEY_INVALID")) return "Gemini rejected the API key";
  if (status === 429) return "Gemini’s usage limit is reached. Try again later";
  if (status === 404) return `This Gemini key can’t use ${SESSION_MODEL}`;
  return `Gemini couldn’t start a session (HTTP ${status})`;
}
