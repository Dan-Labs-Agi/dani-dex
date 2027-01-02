import { type Action, type Direction, InvalidAction } from "./actions";

/**
 * Parses `<think>…</think><summary>…</summary><tool_call>{json}</tool_call>`.
 * Anything malformed is rejected, never guessed at.
 */
const MAX_TEXT = 2000;
const DIRECTIONS: readonly Direction[] = ["up", "down", "left", "right"];

export type Fields = Record<string, unknown>;

export const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A field as text, or `fallback` when it is missing. */
export function textOf(fields: Fields, key: string, fallback = ""): string {
  const value = fields[key];
  if (value === undefined || value === null) return fallback;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

const afterThinking = (raw: string) => {
  const end = raw.lastIndexOf("</think>");
  return end < 0 ? raw : raw.slice(end + "</think>".length);
};

export const summaryOf = (raw: string): string =>
  /<summary>([\s\S]*?)<\/summary>/.exec(afterThinking(raw))?.[1]?.trim() ?? "";

export function parseAction(raw: string): Action {
  const calls = [...afterThinking(raw).matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/g)];
  if (calls.length !== 1) throw new InvalidAction(`Expected one <tool_call>, found ${calls.length}`);
  let json: unknown;
  try {
    json = JSON.parse((calls[0]?.[1] ?? "").trim());
  } catch {
    throw new InvalidAction("Tool call is not JSON");
  }
  if (!isFields(json)) throw new InvalidAction("Tool call is not JSON");
  return toAction(json);
}

function point(json: Fields, key: string): [number, number] {
  const array = json[key];
  if (!Array.isArray(array)) throw new InvalidAction(`Missing ${key}`);
  if (array.length !== 2) throw new InvalidAction(`${key} needs two numbers`);
  const [x, y] = array.map((value) =>
    typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : Number.NaN,
  ) as [number, number];
  if (!(x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) throw new InvalidAction(`${key} is outside 0..1000`);
  return [Math.trunc(x), Math.trunc(y)];
}

function actionText(json: Fields): string {
  const value = textOf(json, "text");
  if (!value || value.length > MAX_TEXT) throw new InvalidAction(`Text must be 1..${MAX_TEXT} characters`);
  return value;
}

/** One action object, already separated from the model's other output. */
export function toAction(json: Fields): Action {
  const type = textOf(json, "action_type");
  switch (type) {
    case "click":
    case "double_tap":
    case "long_press": {
      const [x, y] = point(json, "coordinate");
      return { type: type === "click" ? "click" : type === "double_tap" ? "doubleTap" : "longPress", x, y };
    }
    case "drag": {
      const [x1, y1] = point(json, "start_coordinate");
      const [x2, y2] = point(json, "end_coordinate");
      return { type: "drag", x1, y1, x2, y2 };
    }
    case "input_text":
      return { type: "inputText", text: actionText(json) };
    case "answer":
      return { type: "answer", text: actionText(json) };
    case "scroll": {
      const wanted = textOf(json, "direction", "down").toLowerCase();
      const direction = DIRECTIONS.find((known) => known === wanted);
      if (!direction) throw new InvalidAction("Unknown scroll direction");
      return { type: "scroll", direction };
    }
    case "navigate_back":
      return { type: "back" };
    case "navigate_home":
      return { type: "home" };
    case "keyboard_enter":
      return { type: "enter" };
    case "wait":
      return { type: "wait" };
    case "status": {
      const goal = textOf(json, "goal_status");
      if (goal === "complete") return { type: "status", complete: true };
      if (goal === "infeasible") return { type: "status", complete: false };
      throw new InvalidAction("Unknown goal_status");
    }
    default:
      throw new InvalidAction(`Unknown action_type '${type}'`);
  }
}
