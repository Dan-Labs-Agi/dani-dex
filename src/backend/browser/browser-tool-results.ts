import type { BrowserElement, BrowserJsonValue, BrowserSnapshot } from "@dani-dex/contracts/ipc";
import { isString } from "@dani-dex/contracts/runtime-values";
import type { DynamicToolResult } from "../protocol";
import {
  BROWSER_STRING_MORE,
  BROWSER_VALUE_MORE,
  BROWSER_VALUE_TEXT_LIMIT,
  cutModelText,
  jsonStringFit,
  type ModelTextCut,
} from "../providers/model-text-limit";
import type { BrowserCardFillResult } from "./browser-card-fill";
import type { BrowserScriptResult } from "./browser-script";
import type { BrowserFillFieldsResult, DialogTabResult } from "./browser-tab-operations";

export function textResult(value: unknown): DynamicToolResult {
  return {
    success: true,
    contentItems: [{ type: "inputText", text: JSON.stringify(value) }],
  };
}

export function valueTextResult(value: BrowserJsonValue): DynamicToolResult {
  const text = JSON.stringify(value);
  let shown = text;
  if (isString(value)) {
    const cut = cutStringValue(value);
    if (cut) shown = `${JSON.stringify(cut.text)}\n${cut.note}`;
  } else {
    const cut = cutModelText(text, BROWSER_VALUE_TEXT_LIMIT, BROWSER_VALUE_MORE);
    if (cut) shown = `${cut.text}\n${cut.note}`;
  }
  return { success: true, contentItems: [{ type: "inputText", text: shown }] };
}

function cutStringValue(value: string): ModelTextCut | null {
  if (JSON.stringify(value).length <= BROWSER_VALUE_TEXT_LIMIT) return null;
  return cutModelText(value, jsonStringFit(value, BROWSER_VALUE_TEXT_LIMIT), BROWSER_STRING_MORE);
}

export function boundedScriptValue(value: BrowserJsonValue | undefined): { value?: string; valueCut?: string } {
  if (value === undefined) return {};
  if (isString(value)) {
    const cut = cutStringValue(value);
    return cut ? { value: cut.text, valueCut: cut.note } : {};
  }
  const json = JSON.stringify(value);
  if (json.length <= BROWSER_VALUE_TEXT_LIMIT) return {};
  const cut = cutModelText(json, jsonStringFit(json, BROWSER_VALUE_TEXT_LIMIT), BROWSER_VALUE_MORE);
  return cut ? { value: cut.text, valueCut: cut.note } : {};
}

export type ClosedTabResult = { tabId: string; closed: true; openerTabId?: string };

type SnapshotToolPayload =
  | BrowserSnapshot
  | ClosedTabResult
  | DialogTabResult
  | BrowserFillFieldsResult
  | (Pick<BrowserCardFillResult, "filled"> &
      Partial<Pick<BrowserCardFillResult, "unconfirmed">> & {
        snapshot: BrowserSnapshot | ClosedTabResult | DialogTabResult | null;
      })
  | (BrowserScriptResult & {
      tabId: string;
      valueCut?: string;
      snapshotError?: string;
      url?: string;
      snapshot?: BrowserSnapshot;
    });

export function snapshotTextResult(value: SnapshotToolPayload): DynamicToolResult {
  return {
    success: true,
    contentItems: [{ type: "inputText", text: snapshotJson(value) }],
  };
}

export function snapshotJson(value: SnapshotToolPayload): string {
  if ("elements" in value) return JSON.stringify(withElementLines(value));
  if ("snapshot" in value) return JSON.stringify({ ...value, snapshot: withElementLines(value.snapshot) });
  return JSON.stringify(value);
}

function withElementLines(snapshot: BrowserSnapshot | ClosedTabResult | DialogTabResult | null | undefined) {
  return snapshot && "elements" in snapshot ? { ...snapshot, elements: snapshot.elements.map(elementLine) } : snapshot;
}

const ROLE_TAGS: Readonly<Record<string, readonly string[]>> = {
  button: ["button"],
  link: ["a"],
  textbox: ["input", "textarea"],
  searchbox: ["input"],
  combobox: ["input"],
  checkbox: ["input"],
  radio: ["input"],
  slider: ["input"],
  spinbutton: ["input"],
  option: ["option"],
  img: ["img"],
};

function elementLine(element: BrowserElement): string {
  const tokens = [element.ref];
  if (element.role) tokens.push(element.role);
  tokens.push(JSON.stringify(element.name));
  if (!element.role || !ROLE_TAGS[element.role]?.includes(element.tag)) tokens.push(`<${element.tag}>`);
  if (element.value !== null) tokens.push(`value=${JSON.stringify(element.value)}`);
  if (element.description) tokens.push(`description=${JSON.stringify(element.description)}`);
  tokens.push(...element.states);
  const { bounds, frame } = element;
  if (bounds) tokens.push(`bounds=${bounds.x},${bounds.y},${bounds.width},${bounds.height}`);
  if (frame) tokens.push(`frame=${frame.id}`, `frameUrl=${JSON.stringify(frame.url)}`);
  return tokens.join(" ");
}
