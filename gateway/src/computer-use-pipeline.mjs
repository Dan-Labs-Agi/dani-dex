// Computer-use pipeline: the checks that sit between Dani's agent and the driver.
//
// Ported from the CUA agent's own stages (computeruse/pipeline.ts and its stages/) so the product runs the same
// discipline the research agent does: a target that the window has moved past is refused, a repeated action that
// changes nothing is stopped, and every action that can be checked is checked by reading the window back instead of
// trusting the driver's word. Nothing here reaches the driver as a new tool: it wraps the calls it already takes.
//
// Shape of a call:  call(name, args) -> { content: [{type:"text",text}], structuredContent?: {...}, isError?: true }
import { createHash } from "node:crypto";

/**
 * Rule: a payload that does not carry what the code assumes reads as a confident negative, never as
 * an error. Before trusting any verdict built from a payload, assert the field you depend on is
 * there, and when it is not, say "could not check" rather than "no".
 *
 * Three times in one night, in three different places, the same mistake:
 *  - A window read asked for the default tree and got compact Markdown, which carries no elements
 *    array. The effect check compared two empty fingerprints and reported "unobserved" for actions
 *    that had plainly worked.
 *  - A harness handed the pipeline the driver's payload without the MCP envelope it expects, so
 *    structuredContent was undefined and a window with four addressable elements read as empty.
 *  - Chromium exposes no value for an entry, so the typing check compared a string that was never
 *    there and reported the field unreadable for text that had landed.
 *
 * The habit that catches all three: print the payload, check the field exists, and never let a
 * missing field become a negative answer. The same rule applies to any capability the platform
 * does not have: verify_state answers "unknown" rather than "unsatisfied" for the same reason, and
 * an unknown is not a pass.
 */


const ACTION_TOOLS = new Set(["click", "double_click", "right_click", "type_text", "set_value", "press_key", "hotkey", "scroll", "drag", "move_cursor", "launch_app", "bring_to_front"]);
const CLICK_TOOLS = new Set(["click", "double_click", "right_click"]);
// Typing is checked by reading the field, not the window: a window fingerprint leaves out what a field holds.
const VERIFIED_ACTIONS = new Set(["click", "double_click", "right_click", "press_key", "hotkey"]);
const ADDRESSING = new Set(["pid", "window_id", "element_token", "element_index", "snapshot_id", "session"]);
const ACTION_LIMIT = Number(process.env.DANI_CUA_ACTION_LIMIT ?? 120);

const READ_TIMEOUT_MS = Number(process.env.DANI_CUA_READ_TIMEOUT_MS ?? 8000);

const FINAL_WORDS = /\b(delete|remove|pay|payment|purchase|buy now|place order|confirm|submit|send|publish|transfer|unsubscribe|cancel (my|the) (plan|subscription)|book now|apply now|sign now|agree and continue)\b/i;
const SECRET_WORDS = /\b(password|passcode|pin|secret|token|cvv|cvc|ssn|social security|card number)\b/i;

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const textOf = (result) => (Array.isArray(result?.content) ? result.content : []).filter((c) => c?.type === "text").map((c) => String(c.text ?? "")).join("\n");
const withNote = (result, note) => ({ ...result, content: [...(Array.isArray(result?.content) ? result.content : []), { type: "text", text: note }] });
const refused = (text) => ({ isError: true, content: [{ type: "text", text }] });

const windowKey = (args) => (typeof args?.pid === "number" && typeof args?.window_id === "number" ? `${args.pid}:${args.window_id}` : null);
const elementsOf = (result) => (Array.isArray(result?.structuredContent?.elements) ? result.structuredContent.elements : null);

export function fingerprintOf(result) {
  const elements = elementsOf(result);
  if (!elements) return null;
  const shape = elements.map((e) => `${e.element_index}\u0000${e.depth}\u0000${e.role}\u0000${e.label ?? ""}`);
  const digest = createHash("sha256");
  digest.update([result.structuredContent?.app_name ?? "", result.structuredContent?.window_title ?? "", ...shape].join("\u0001"));
  return digest.digest("hex").slice(0, 16);
}

export function observationOf(result) {
  if (!result || result.isError === true) return null;
  const elements = elementsOf(result);
  if (!elements) return null;
  return {
    app: result.structuredContent?.app_name,
    window: result.structuredContent?.window_title,
    elements: elements.length,
    fingerprint: fingerprintOf(result),
  };
}

/** Whether the action moved the window. A read-back missing at either end is never read as "nothing happened". */
export const effectVerdict = (before, after) => (!before || !after ? "unobserved" : before.fingerprint === after.fingerprint ? "unchanged" : "changed");

export function effectNote(verdict, tool) {
  if (verdict === "changed") return null;
  if (verdict === "unchanged") {
    return `The ${tool} was sent, and the window shows no change afterwards. That is normal when its effect lands where this window does not show ` +
      `(a file saved, a setting changed, another window opened), and it is also how a ${tool} that hit nothing looks. Read the window with ` +
      `get_window_state and check where the effect should have appeared before doing it a second time: nothing moving here is not a reason by itself.`;
  }
  return `The ${tool} was sent, but the window could not be read back afterwards, so whether it landed is unknown. Read the window with ` +
    `get_window_state and decide from what it shows now; only do it again if the window shows the work still has to be done.`;
}

const withoutAddressing = (args) => Object.fromEntries(Object.entries(args ?? {}).filter(([k]) => !ADDRESSING.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)));

const locate = (args, snapshot) => {
  const token = typeof args?.element_token === "string" ? args.element_token : undefined;
  const index = typeof args?.element_index === "number" ? args.element_index : undefined;
  if (token === undefined && index === undefined) return undefined;
  const els = snapshot?.elements ?? [];
  if (token !== undefined) {
    const exact = els.find((e) => e.element_token === token);
    if (exact) return exact;
    // A token from an earlier read still names the same element by position, so an unchanged page
    // does not cost the agent every token it was given. Role and label are still compared before
    // anything is sent, so a mutated page is refused exactly as before.
    const pos = Number(token.slice(token.lastIndexOf(":") + 1));
    return Number.isInteger(pos) ? els.find((e) => e.element_index === pos) : undefined;
  }
  return els.find((e) => e.element_index === index);
};

const targetIdentity = (call, snapshot) => {
  const found = locate(call.arguments, snapshot);
  return [call.name, withoutAddressing(call.arguments), found ? [found.role, found.label ?? null] : null];
};

export function createComputerUsePipeline({ call: rawCall, log = () => {}, flags = {}, driverSession } = {}) {
  // Element tokens are session-scoped in the driver: a token minted in one session is refused by
  // the next, which turns every read-then-act element click into "older read". One stable session
  // per pipeline keeps the tokens the agent was given usable for the actions it takes with them.
  const sessionId = driverSession ?? `dani-${Math.random().toString(36).slice(2, 10)}`;
  // Delivery ladder. Chromium and Electron refuse synthetic input sent to a window that does not
  // have the input focus: the background route resolves the accessible and fires its action first,
  // falls back to the virtual pointer, and answers background_unavailable when neither can reach
  // the window. The driver's escalation is a foreground click, which takes focus for the duration,
  // so it is taken only after the background rung is refused, and the fact is recorded.
  const refusalCode = (e) => {
    try { return JSON.parse(String(e?.stdout ?? "")).code; } catch { return undefined; }
  };
  // A refusal is an answer, not a crash. The driver exits non-zero and puts its reason on stdout as
  // {code, hint}; when that was rethrown, a harness died on element_bounds_unavailable instead of
  // being told to read the window again. Every action now gets the refusal back as an error result
  // that names the code, except background_unavailable, which is escalated first.
  const refusalOf = (e) => {
    try {
      const parsed = JSON.parse(String(e?.stdout ?? ""));
      return parsed && typeof parsed.code === "string" ? parsed : null;
    } catch {
      return null;
    }
  };
  const call = async (name, args) => {
    try {
      return await rawCall(name, { session: sessionId, ...(args ?? {}) });
    } catch (e) {
      if (refusalCode(e) === "background_unavailable" && !args?.delivery_mode) {
        session.counters.foregroundEscalations = (session.counters.foregroundEscalations ?? 0) + 1;
        session.delivery = "foreground";
        // The escalation path keeps its existing contract: when both routes refuse, the refusal is
        // thrown, because that is what the caller already handles for a window that will not take input.
        return await rawCall(name, { session: sessionId, ...(args ?? {}), delivery_mode: "foreground" });
      }
      const refusal = refusalOf(e);
      if (!refusal) throw e;
      return refused(`The driver refused ${name}: ${refusal.code}${refusal.hint ? ` - ${String(refusal.hint).slice(0, 200)}` : ""}`);
    }
  };

  const on = { stale: true, identity: true, loop: true, effect: true, typing: true, scroll: true, risk: true, evidence: true, ...flags };
  const session = {
    lastWindow: new Map(),
    staleWindows: new Set(),
    snapshots: new Map(),
    actions: 0,
    counters: { actions: 0, changed: 0, unchanged: 0, unobserved: 0, refusals: {}, readBacks: 0, addedMs: 0, foregroundEscalations: 0 },
    lastUnchanged: null,
    unchangedCount: 0,
  };

  async function readWindow(target) {
    const started = Date.now();
    try {
      const result = await Promise.race([
        call("get_window_state", { tree_format: "elements", ...target }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("read-back timed out")), READ_TIMEOUT_MS)),
      ]);
      session.counters.readBacks += 1;
      const key = windowKey(target);
      const snapshot = result?.structuredContent;
      if (key && snapshot?.elements) session.snapshots.set(key, snapshot);
      return result;
    } catch (e) {
      log({ ev: "read_back_failed", err: String(e.message).slice(0, 120) });
      return null;
    } finally {
      session.counters.addedMs += Date.now() - started;
    }
  }

  function staleRefusal(call_) {
    if (!on.stale) return null;
    const key = windowKey(call_.arguments);
    if (!key || !session.staleWindows.has(key) || typeof call_.arguments?.element_token === "string") return null;
    const indexed = typeof call_.arguments?.element_index === "number";
    const pointed = typeof call_.arguments?.x === "number" && typeof call_.arguments?.y === "number";
    if (!indexed && !pointed) return null;
    session.counters.refusals.stale = (session.counters.refusals.stale ?? 0) + 1;
    return refused("The window changed since this target was chosen. Read it again with get_window_state, then choose the target shown now.");
  }

  // Element identity. A token or index is only a promise about a snapshot; a page can mutate
  // without the window ever registering a change, and then the old address resolves to a
  // different element. Every element-addressed action therefore re-reads the window once and
  // compares the target's role and label with what the snapshot recorded.
  async function identityCheck(call_) {
    if (!on.identity) return null;
    const key = windowKey(call_.arguments);
    if (!key) return null;
    const addressed = typeof call_.arguments?.element_token === "string" || typeof call_.arguments?.element_index === "number";
    if (!addressed) return null;
    const before = session.snapshots.get(key);
    if (!before) return null;
    const was = locate(call_.arguments, before);
    if (!was) return { refusal: refused("That target is not in the last read of this window. Read the window with get_window_state, then choose the target shown now.") };
    const fresh = await readWindow({ pid: call_.arguments.pid, window_id: call_.arguments.window_id, tree_format: "elements" });
    const now = fresh?.structuredContent;
    if (!now?.elements) return { note: "The window could not be read back before this action, so the target was not confirmed against the page as it stands now." };
    const is = (now.elements ?? []).find((e) => e.element_index === was.element_index);
    if (!is) {
      session.counters.refusals.stale = (session.counters.refusals.stale ?? 0) + 1;
      return { refusal: refused("That target no longer exists: the page changed since it was chosen. Read the window with get_window_state, then choose the target shown now.") };
    }
    if (is.role !== was.role || (is.label ?? "") !== (was.label ?? "")) {
      session.counters.refusals.stale = (session.counters.refusals.stale ?? 0) + 1;
      return { refusal: refused(`That target now resolves to ${is.role} "${String(is.label ?? "").slice(0, 60)}", not ${was.role} "${String(was.label ?? "").slice(0, 60)}": the page changed since it was chosen. Read the window with get_window_state, then choose the target shown now.`) };
    }
    const freshToken = is.element_token ?? (now.snapshot_id ? now.snapshot_id + ":" + is.element_index : null);
    if (typeof call_.arguments?.element_token === "string" && freshToken && freshToken !== call_.arguments.element_token) return { token: freshToken };
    return null;
  }

  function loopRefusal(call_) {
    if (!on.loop || !ACTION_TOOLS.has(call_.name)) return null;
    const key = windowKey(call_.arguments);
    const identity = createHash("sha256")
      .update(JSON.stringify([targetIdentity(call_, key ? session.snapshots.get(key) : undefined), key, session.lastWindow.get(key ?? "")?.fingerprint ?? null]))
      .digest("hex");
    const text = session.actions >= ACTION_LIMIT
      ? "This computer turn has reached its action limit. Stop and tell the person what is done so far."
      : session.lastUnchanged === identity && session.unchangedCount >= 2
        ? "The same action left the window unchanged twice. Read the window and choose another way, or ask the person for help."
        : null;
    if (text) session.counters.refusals.loop = (session.counters.refusals.loop ?? 0) + 1;
    return text ? refused(text) : null;
  }

  function recordAction(call_, before, verdict) {
    session.counters[verdict] += 1;
    if (verdict !== "unchanged") { session.lastUnchanged = null; session.unchangedCount = 0; return; }
    const key = windowKey(call_.arguments);
    const identity = createHash("sha256")
      .update(JSON.stringify([targetIdentity(call_, key ? session.snapshots.get(key) : undefined), key, before?.fingerprint ?? null]))
      .digest("hex");
    session.unchangedCount = session.lastUnchanged === identity ? session.unchangedCount + 1 : 1;
    session.lastUnchanged = identity;
  }

  async function verifiedEffect(call_) {
    const target = { pid: call_.arguments?.pid, window_id: call_.arguments?.window_id };
    if (typeof target.pid !== "number" || typeof target.window_id !== "number") return null;
    const key = windowKey(call_.arguments);
    const before = session.lastWindow.get(key) ?? observationOf(await readWindow(target));
    const result = await call(call_.name, call_.arguments);
    if (result?.isError === true) return result;
    const after = observationOf(await readWindow(target));
    const verdict = effectVerdict(before, after);
    if (key && after) session.lastWindow.set(key, after);
    if (key && verdict === "changed") session.staleWindows.add(key);
    recordAction(call_, before, verdict);
    const note = effectNote(verdict, call_.name);
    return note ? withNote(result, note) : result;
  }

  async function verifiedTyping(call_) {
    const key = windowKey(call_.arguments);
    const snapshot = key ? session.snapshots.get(key) : undefined;
    const old = locate(call_.arguments, snapshot);
    const expected = call_.name === "set_value" ? call_.arguments?.value : call_.arguments?.text;
    const result = await call(call_.name, call_.arguments);
    if (result?.isError === true) return result;
    if (!old) return withNote(result, "Text entered, but the field could not be read back, so whether it took is unknown.");
    const label = String(old.label ?? "");
    if (/secure|password/i.test(String(old.role ?? "")) || SECRET_WORDS.test(label)) return withNote(result, "Text entered in a sensitive field; its value was not checked.");
    const fresh = await readWindow({ pid: call_.arguments.pid, window_id: call_.arguments.window_id });
    const elements = elementsOf(fresh) ?? [];
    const alike = elements.filter((e) => e.role === old.role && e.label === old.label);
    const now = alike.find((e) => e.element_index === old.element_index) ?? (alike.length === 1 ? alike[0] : null);
    if (typeof expected !== "string") return withNote(result, "Text entered, but this field could not be read back.");
    if (typeof now?.value !== "string") {
      // Chromium does not expose an entry's value in its accessibility tree, so a field's own value
      // cannot be compared there. Fall back to what the window does report: the typed text has to
      // appear in the tree somewhere, which catches text that went nowhere. It cannot tell a field
      // from the address bar, so a caller that cares which element took the text has to assert that
      // against the page's own report.
      const shown = elements.map((e) => `${e.label ?? ""} ${e.value ?? ""}`).join(" ");
      return withNote(result, shown.includes(expected)
        ? "Text entered; the window now reports the typed text, though this platform does not expose the field's own value."
        : "The text was sent, but the window does not report it anywhere. Read the window before deciding what to do next.");
    }
    return withNote(result, now.value === expected ? "Text entered; the field read-back matched." : "Text entered, but the field read-back differed. Read the field before deciding what to do next.");
  }

  async function verifiedScroll(call_) {
    const target = { pid: call_.arguments?.pid, window_id: call_.arguments?.window_id };
    if (typeof target.pid !== "number" || typeof target.window_id !== "number") return null;
    const key = windowKey(call_.arguments);
    const before = session.lastWindow.get(key) ?? observationOf(await readWindow(target));
    const result = await call(call_.name, call_.arguments);
    if (result?.isError === true) return result;
    const firstRead = await readWindow(target);
    const first = observationOf(firstRead);
    if (!before || !first) return withNote(result, "The scroll was sent, but the window could not be checked afterwards.");
    if (before.fingerprint !== first.fingerprint) { if (key) session.lastWindow.set(key, first); return withNote(result, "The window changed after scrolling."); }
    const focusedArea = (elementsOf(firstRead) ?? []).filter((e) => /scrollarea/i.test(String(e.role ?? "")) && e.focused === true);
    if (focusedArea.length === 1 && typeof focusedArea[0].element_token === "string") {
      const areaResult = await call("scroll", { ...call_.arguments, element_token: focusedArea[0].element_token, element_index: undefined });
      if (areaResult?.isError !== true) {
        const afterArea = observationOf(await readWindow(target));
        if (afterArea && afterArea.fingerprint !== first.fingerprint) { if (key) session.lastWindow.set(key, afterArea); return withNote(areaResult, "The focused scroll area moved."); }
      }
    }
    const direction = call_.arguments?.direction;
    if (direction !== "down" && direction !== "up") return withNote(result, "The view did not change after scrolling.");
    const keyName = direction === "down" ? "PageDown" : "PageUp";
    const keyResult = await call("press_key", { pid: target.pid, window_id: target.window_id, key: keyName });
    if (keyResult?.isError === true) return withNote(result, "The view did not move, and the page key was refused. Read the window before trying another action.");
    const afterKey = observationOf(await readWindow(target));
    if (afterKey && afterKey.fingerprint !== first.fingerprint) { if (key) session.lastWindow.set(key, afterKey); return withNote(keyResult, `The view moved with ${keyName}.`); }
    return withNote(result, "The view appears to be at its end. Read the window before trying another action.");
  }

  function riskNote(call_) {
    if (!on.risk) return null;
    if (call_.name === "press_key" && String(call_.arguments?.key ?? "").toLowerCase() === "return") return null; // covered by the click notes
    if (!CLICK_TOOLS.has(call_.name) && call_.name !== "press_key") return null;
    const key = windowKey(call_.arguments);
    const snapshot = key ? session.snapshots.get(key) : undefined;
    const found = locate(call_.arguments, snapshot);
    const label = String(found?.label ?? "");
    const windowTitle = String(snapshot?.window_title ?? "");
    const doubtful = !found && (call_.arguments?.element_token !== undefined || call_.arguments?.element_index !== undefined);
    const risky = FINAL_WORDS.test(label) || FINAL_WORDS.test(windowTitle) || doubtful;
    if (!risky) return null;
    return `Before going further: ${label ? `"${label.slice(0, 60)}"` : "this target"}${windowTitle ? ` in "${windowTitle.slice(0, 60)}"` : ""} may be an action that cannot be undone. ` +
      `Only continue if the person asked for exactly this, and say in your answer what was committed.`;
  }

  // Reading a value off the screen. Chromium does not put an entry's value in the accessibility
  // tree, so the tree cannot answer "what is in this field", and that gap is the shared cause under
  // the tasks that fail on a page rather than on a click: a date, a chosen option, an autocomplete
  // value, a spinner. The route that works for any widget is the clipboard: focus the element,
  // select all, copy, read the clipboard.
  //
  // A copy that silently does nothing leaves the clipboard holding whatever was there before, and
  // that reads back as a confident wrong answer: on a 20-episode probe the last 3 episodes all
  // returned the same earlier episode's value. So the clipboard is seeded with a sentinel first.
  // If the read comes back as the sentinel, no copy happened and the answer is "unknown", never a
  // stale value. The person's own clipboard text goes back afterwards.
  const clipboardText = async () => {
    try {
      const r = await call("clipboard_read", { include_text: true });
      const text = r?.structuredContent?.text;
      return typeof text === "string" ? text : null;
    } catch {
      return null;
    }
  };

  async function readText(args) {
    const target = { pid: args?.pid, window_id: args?.window_id };
    if (typeof target.pid !== "number" || typeof target.window_id !== "number") {
      return refused("read_text needs the pid and window_id of the window to read.");
    }
    let addressed = typeof args?.element_token === "string" || typeof args?.element_index === "number";
    // A caller that has a window but no element token can name the field by its label. The tree is
    // read here, in this pipeline's own session, because a token from someone else's read is refused.
    if (!addressed && typeof args?.label === "string" && args.label) {
      // A window that has never been activated exposes only its chrome to the accessibility tree, so
      // the page's own fields are not in it yet. Activating the window first is what makes them appear.
      try { await call("bring_to_front", target); } catch {}
      const snap = await call("get_window_state", { ...target, tree_format: "elements" });
      const hit = (snap?.structuredContent?.elements ?? []).find((e) => (e.label ?? "") === args.label) ??
        (snap?.structuredContent?.elements ?? []).find((e) => (e.label ?? "").includes(args.label));
      if (!hit) return refused(`No element labelled "${args.label.slice(0, 60)}" is in this window now. Read the window and name the field as it is shown.`);
      args = { ...args, element_token: hit.element_token };
      addressed = true;
    }
    const previous = await clipboardText();
    try {
      const focus = addressed
        ? await call("click", { ...target, element_token: args.element_token, element_index: args.element_index })
        : await call("bring_to_front", target);
      if (focus?.isError === true) return focus;
    } catch (e) {
      // The driver refuses a click it cannot place (element_bounds_unavailable when the element has
      // no frame in the current read, for one). That is a refusal to report, not a crash.
      return refused(`The field could not be focused: ${String(e.message).slice(0, 160)}. Read the window and choose the field again.`);
    }
    const sentinel = `dani-read-${Math.random().toString(36).slice(2, 10)}`;
    const seed = await call("clipboard_write", { text: sentinel });
    if (seed?.isError === true) {
      return refused("The clipboard could not be set, so a copy could not be told from a stale clipboard. The value on the screen is unknown.");
    }
    await call("press_key", { ...target, key: "ctrl+a" });
    await call("press_key", { ...target, key: "ctrl+c" });
    const copied = await clipboardText();
    if (previous !== null && copied !== null && previous !== copied) await call("clipboard_write", { text: previous });
    if (copied === null) return refused("The clipboard could not be read, so the value on the screen is unknown.");
    if (copied === sentinel) {
      return refused("The copy did not reach the clipboard, so the value on the screen is unknown. The field may not have had focus: read the window, choose the field again, and retry.");
    }
    const value = copied.replace(/\r/g, "");
    const result = { content: [{ type: "text", text: value }], structuredContent: { text: value, source: "clipboard" } };
    if (!value.trim()) {
      return withNote(result, "Nothing was on the clipboard after the copy: either the field is empty or the focus was not in it. Read the window and try again.");
    }
    if (value.includes("\n")) {
      return withNote(result, "The copy came back as several lines, so the selection was probably the page rather than the field. The value is in the answer, but check it before relying on it.");
    }
    return withNote(result, `Copied from the focused element: ${JSON.stringify(value.length > 80 ? value.slice(0, 80) + "\u2026" : value)}.`);
  }

  function summary() {
    const c = session.counters;
    const held = Object.values(c.refusals).reduce((s, n) => s + n, 0);
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    if (c.actions === 0) return held > 0 ? `No action was taken on this computer; ${plural(held, "call was", "calls were")} held back.` : null;
    const actions = plural(c.actions, "action", "actions");
    const heldText = held > 0 ? `; ${plural(held, "call was", "calls were")} held back` : "";
    const read = c.changed + c.unchanged + c.unobserved;
    if (read === 0) return `${actions} on this computer; the window was not read back, so none were confirmed${heldText}.`;
    if (c.changed === read) return `${actions} on this computer, all confirmed by the window changing${heldText}.`;
    return `${actions} on this computer; ${c.changed} confirmed by the window changing, ${read - c.changed} not confirmed${heldText}.`;
  }

  /** Run one driver call through the checks. Returns the call's answer, with a plain note when there is something to say. */
  async function run(name, args) {
    const call_ = { name, arguments: args ?? {} };
    if (name === "get_window_state") {
      const result = await call(name, { tree_format: "elements", ...args });
      const key = windowKey(args);
      const snapshot = result?.structuredContent;
      if (key && snapshot?.elements) session.snapshots.set(key, snapshot);
      const observed = observationOf(result);
      if (key && observed) { session.lastWindow.set(key, observed); session.staleWindows.delete(key); }
      return result;
    }
    const stale = staleRefusal(call_);
    if (stale) return stale;
    const identity = await identityCheck(call_);
    if (identity?.refusal) return identity.refusal;
    const loop = loopRefusal(call_);
    if (identity?.token && call_.arguments) call_.arguments = { ...call_.arguments, element_token: identity.token };
    if (loop) return loop;
    if (name === "read_text") return readText(call_.arguments);
    const acting = ACTION_TOOLS.has(name);
    if (acting) { session.actions += 1; session.counters.actions += 1; }
    let result;
    if (on.effect && VERIFIED_ACTIONS.has(name)) result = await verifiedEffect(call_);
    else if (on.scroll && name === "scroll") result = await verifiedScroll(call_);
    else if (on.typing && (name === "type_text" || name === "set_value")) result = await verifiedTyping(call_);
    else result = await call(name, call_.arguments);
    const delivery = session.delivery ?? "background";
    session.delivery = null;
    const risk = acting ? riskNote(call_) : null;
    const deliveryNote = delivery === "foreground"
      ? "This action was delivered in the foreground: the window refused background input, so it was activated for the duration and the window that had focus was restored afterwards."
      : null;
    let out = result;
    if (risk) out = withNote(out, risk);
    if (identity?.note) out = withNote(out, identity.note);
    if (deliveryNote) out = withNote(out, deliveryNote);
    return out;
  }

  return { run, summary, counters: () => ({ ...session.counters, refusals: { ...session.counters.refusals } }), text: (r) => textOf(r) };
}
