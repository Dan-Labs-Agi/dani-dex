import type {
  TeachAction,
  TeachElement,
  TeachSnapshot,
  TeachTarget,
  TeachVerification,
  TeachVerificationMethod,
} from "@openbot/contracts/ipc";

/**
 * The window a step is read from, at one moment: the element list the agent saw, the visible text built from
 * it, and the picture it saw it in. Everything here is raw. A trainer maps it; this module never shapes it.
 */

const MAX_ELEMENTS = 2000;
const MAX_TEXT_LINES = 400;
const MAX_TEXT_CHARS = 200;

type Record_ = { [key: string]: unknown };

const isRecord = (value: unknown): value is Record_ => typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);
const numberOf = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** A box as the driver gives it: an array, or an object with named edges. */
function boxOf(value: unknown): [number, number, number, number] | undefined {
  if (Array.isArray(value) && value.length === 4) {
    const edges = value.map((edge) => numberOf(edge));
    if (edges.every((edge) => edge !== undefined)) return edges as [number, number, number, number];
    return undefined;
  }
  if (isRecord(value)) {
    const left = numberOf(value.left ?? value.x);
    const top = numberOf(value.top ?? value.y);
    const right = numberOf(value.right);
    const bottom = numberOf(value.bottom);
    if (left !== undefined && top !== undefined && right !== undefined && bottom !== undefined) return [left, top, right, bottom];
    const width = numberOf(value.width);
    const height = numberOf(value.height);
    if (left !== undefined && top !== undefined && width !== undefined && height !== undefined)
      return [left, top, left + width, top + height];
  }
  return undefined;
}

function elementOf(entry: unknown): TeachElement | null {
  if (!isRecord(entry)) return null;
  const id = textOf(entry.element_token) ?? textOf(entry.element_id) ?? textOf(entry.id);
  if (!id) return null;
  const element: TeachElement = {
    id,
    role: textOf(entry.role) ?? "",
    label: (textOf(entry.label) ?? textOf(entry.name) ?? textOf(entry.text) ?? "").slice(0, MAX_TEXT_CHARS),
  };
  const frame = boxOf(entry.frame ?? entry.bounds);
  if (frame) element.frame = frame;
  const screenshotFrame = boxOf(entry.screenshot_frame);
  if (screenshotFrame) element.screenshotFrame = screenshotFrame;
  const scale = numberOf(entry.frame_scale);
  if (scale !== undefined) element.frameScale = scale;
  if (typeof entry.enabled === "boolean") element.enabled = entry.enabled;
  if (typeof entry.visible === "boolean") element.visible = entry.visible;
  return element;
}

/** The visible text of a window, in reading order: each element's own name, deduplicated, blanks dropped. */
export function screenTextOf(elements: readonly TeachElement[]): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const element of elements) {
    const line = element.label.trim().replace(/\s+/gu, " ");
    if (line === "" || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
    if (lines.length >= MAX_TEXT_LINES) break;
  }
  return lines;
}

/**
 * The snapshot in one driver answer. Null when the answer carried no element tree: a picture alone is not what
 * the agent read, and a record that says otherwise would train on text that was never on screen.
 */
export function snapshotFrom(answer: unknown, at: number, extra: { screenshot?: string; url?: string } = {}): TeachSnapshot | null {
  const result = isRecord(answer) && isRecord(answer.result) ? answer.result : isRecord(answer) ? answer : null;
  if (!result) return null;
  const structured = isRecord(result.structuredContent) ? result.structuredContent : result;
  const list = structured.elements;
  if (!Array.isArray(list)) return null;
  const elements: TeachElement[] = [];
  for (const entry of list) {
    const element = elementOf(entry);
    if (element) elements.push(element);
    if (elements.length >= MAX_ELEMENTS) break;
  }
  const bounds = boxOf(structured.window_bounds);
  const snapshot: TeachSnapshot = {
    at,
    elements,
    screenText: screenTextOf(elements),
  };
  const app = textOf(structured.app_name) ?? textOf(structured.app);
  if (app) snapshot.app = app;
  const title = textOf(structured.window_title) ?? textOf(structured.title);
  if (title) snapshot.window = title;
  if (extra.url) snapshot.url = extra.url;
  if (extra.screenshot) snapshot.screenshot = extra.screenshot;
  const width = numberOf(structured.width) ?? (bounds ? Math.round(bounds[2] - bounds[0]) : undefined);
  const height = numberOf(structured.height) ?? (bounds ? Math.round(bounds[3] - bounds[1]) : undefined);
  if (width !== undefined && width > 0) snapshot.width = width;
  if (height !== undefined && height > 0) snapshot.height = height;
  return snapshot;
}

const normal = (value: string) => value.trim().replace(/\s+/gu, " ").toLowerCase();
const keyOf = (element: TeachElement) => `${normal(element.role)}|${normal(element.label)}`;

/** What changed between two reads of the same window, in words a reader can check against the two snapshots. */
export function describeChange(before: TeachSnapshot | null, after: TeachSnapshot): string {
  if (!before) return "This was the first read of the window, so there was nothing to compare it with.";
  const oldKeys = new Set(before.elements.map(keyOf));
  const newKeys = new Set(after.elements.map(keyOf));
  const appeared = [...newKeys].filter((key) => !oldKeys.has(key)).length;
  const disappeared = [...oldKeys].filter((key) => !newKeys.has(key)).length;
  const parts: string[] = [];
  if (before.window !== after.window && (before.window || after.window))
    parts.push(`the window title went from "${before.window ?? ""}" to "${after.window ?? ""}"`);
  if (appeared > 0) parts.push(`${appeared} element${appeared === 1 ? "" : "s"} appeared`);
  if (disappeared > 0) parts.push(`${disappeared} element${disappeared === 1 ? "" : "s"} disappeared`);
  if (parts.length === 0) return `Nothing changed: the same ${after.elements.length} elements are on screen.`;
  return `The read after the step showed ${parts.join(", ")}.`;
}

export interface VerifyInput {
  action: TeachAction;
  target?: TeachTarget;
  /** The text that was entered or selected, which is what a field reads back. */
  value?: string;
  /** What the window looked like before the step. Null when nothing was read before it. */
  before: TeachSnapshot | null;
  /** What the window looked like after the step. Null when nothing was read after it. */
  after: TeachSnapshot | null;
  evidenceStep?: number;
  now: number;
}

const unverified = (observed: string, method: TeachVerificationMethod, now: number): TeachVerification => ({
  verified: false,
  method,
  observed,
  at: now,
});

/**
 * Whether a step did something, and what proved it. Only an observed change counts: a step whose effect nobody
 * saw is left unverified rather than called a success, because a training row reads `verified` as ground truth.
 */
export function verifyStep(input: VerifyInput): TeachVerification {
  const { after, before, now } = input;
  if (!after) return unverified("Nothing was read after the step, so its effect was not observed.", "none", now);
  if (after.elements.length === 0 && (before?.elements.length ?? 0) > 0)
    return unverified("The read after the step came back with no elements, so the window could not be checked.", "none", now);
  if (input.action === "note" || input.action === "wait")
    return unverified("A note or a wait has no effect of its own to observe.", "none", now);

  const evidence = (verified: boolean, method: TeachVerificationMethod, observed: string): TeachVerification => ({
    verified,
    method,
    observed,
    ...(input.evidenceStep !== undefined ? { evidenceStep: input.evidenceStep } : {}),
    at: now,
  });

  if (input.action === "type" || input.action === "select") {
    const wanted = normal(input.target?.label ?? input.target?.text ?? "");
    const entered = normal(input.value ?? "");
    if (entered !== "" && input.value !== "{{secret}}") {
      const readBack = after.elements.find((element) => normal(element.label) === entered);
      if (readBack) return evidence(true, "value_read", `The field now reads "${readBack.label}".`);
    }
    if (wanted !== "") {
      const field = after.elements.find((element) => normal(element.label) === wanted);
      if (field)
        return evidence(
          true,
          "accessibility_diff",
          `The field "${field.label}" is still on screen after the entry. ${describeChange(before, after)}`,
        );
    }
    const changed = describeChange(before, after);
    const didChange = changed.startsWith("The read after the step showed");
    return evidence(didChange, "accessibility_diff", changed);
  }

  const changed = describeChange(before, after);
  const didChange = changed.startsWith("The read after the step showed");
  if (input.action === "navigate" && before && before.window !== after.window)
    return evidence(true, "accessibility_diff", changed);
  return evidence(didChange, "accessibility_diff", changed);
}

/** Marks every step a later step repeats as `retried`, and gives that later step the index it retries. */
export function markRetries<T extends { action: string; target?: TeachTarget; outcome?: string; retryOf?: number }>(
  steps: readonly T[],
): T[] {
  const out = steps.map((step) => ({ ...step }));
  const seen = new Map<string, number>();
  out.forEach((step, index) => {
    const target = step.target;
    const key = `${step.action}|${normal(target?.label ?? target?.text ?? "")}`;
    if (key.endsWith("|")) return;
    const first = seen.get(key);
    if (first === undefined) {
      seen.set(key, index);
      return;
    }
    const earlier = out[first];
    if (earlier && earlier.outcome === "success") return;
    if (earlier) earlier.outcome = "retried";
    step.retryOf = first;
  });
  return out;
}
