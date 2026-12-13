#!/usr/bin/env node
// Browser bridge: a stdio MCP server that lets a Dani-Dex agent drive the user's
// logged-in cloud browser. One browser lease per application (the `app` argument),
// capped so other agents keep their leases. Every call is logged without field
// values. Passwords never pass through here: browser_fill_saved asks the vault to
// type them straight into the page, and cards and SSNs are refused.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync as readBytes, existsSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import readline from "node:readline";
import { localCall, closeAllLocal } from "./browser-local.mjs";
import { createComputerUsePipeline } from "./computer-use-pipeline.mjs";
const LOCAL = process.env.BRIDGE_LOCAL === "1";
// Screen visibility: off unless the operator turns it on, either with the env
// flag or by dropping a marker file in ~/.dani. A look costs real tokens, so it
// is opt-in per call as well (the model must pass view:true).
const SHOT_IMAGE = process.env.BRIDGE_SHOT_IMAGE === "1" || existsSync(join(homedir(), ".dani", "shot-image.on"));

const MAX_LEASES = Number(process.env.BRIDGE_MAX_LEASES ?? 3);
const LOG = process.env.BRIDGE_LOG ?? join(homedir(), ".dani", "logs", "browser-bridge.log");
const CONFIG = process.env.BRIDGE_CONFIG ?? "";
const MAX_OUT = Number(process.env.BRIDGE_MAX_OUT ?? 40000);
mkdirSync(join(LOG, ".."), { recursive: true });
const leases = new Map(); // app -> { lease, tab }

const log = (o) => { try { appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...o }) + "\n"); } catch {} };
const run = (args) => new Promise((res, rej) =>
  execFile("tools", args, { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }, (e, so, se) =>
    e ? rej(new Error((se || e.message).trim().slice(0, 600))) : res(so)));
const json = async (args) => JSON.parse(await run([...args, "--json"]));
const clip = (s) => {
  s = typeof s === "string" ? s : JSON.stringify(s);
  if (s.length <= MAX_OUT) return s;
  return s.slice(0, MAX_OUT) +
    `\n[truncated: this result is longer than ${MAX_OUT} characters, so the rest of it is not shown here. It is not missing from the page: use browser_find with words from the part you need to jump straight to it, or browser_scroll and read again.]`;
};

async function leaseFor(app) {
  if (!app || !/^[\w .:-]{1,60}$/.test(app)) throw new Error("app is required: a short name for the application, e.g. 'google-for-startups'");
  const have = leases.get(app);
  if (have) return have;
  if (leases.size >= MAX_LEASES) throw new Error(`lease cap reached (${MAX_LEASES}): call browser_release for a finished app first`);
  const a = ["cloud_browser_scheduler", "acquire", "--mode", "read", "--task-description", `Dani-Dex agent: ${app}`];
  if (CONFIG) a.push("--config", CONFIG);
  const r = await json(a);
  const l = { lease: r.lease_id, tab: r.tab_id };
  leases.set(app, l);
  log({ ev: "lease", app, lease: l.lease, config: r.config });
  return l;
}

const S = (props, req) => ({ type: "object", properties: props, required: req, additionalProperties: false });
const APP = { type: "string", description: "Short name of the application you are working on (one per application)" };
const DESKTOP_OK = ["get_accessibility_tree", "get_window_state", "list_windows", "list_apps", "get_screen_size", "bring_to_front", "launch_app", "click", "double_click", "drag", "type_text", "press_key", "hotkey", "scroll", "invoke_menu", "read_text"];
const LAUNCH_OK = (process.env.DANI_LAUNCH_ALLOW ?? "google-chrome,zenity,nautilus,xmessage,gedit,libreoffice").split(",");
const deskFails = new Map();
async function desktopCall(a) {
  const key = a.app + ":" + a.tool;
  try { const r = await desktopCallRaw(a); deskFails.delete(key); return r; }
  catch (e) {
    const n = (deskFails.get(key) ?? 0) + 1; deskFails.set(key, n);
    if (n < 2) throw e;
    let wins = ""; try { wins = JSON.stringify(JSON.parse(await desktopCallRaw({ ...a, tool: "list_windows", args: "{}" })).windows.filter((w) => w.pid).map((w) => ({ pid: w.pid, window_id: w.window_id, title: w.title }))); } catch {}
    throw new Error(`${e.message}\n[RECOVERY: ${n} failures in a row for ${a.tool}. Windows now: ${wins || "unknown"}. Re-run get_window_state on the right window for fresh element tokens, call bring_to_front on it, or press_key Escape (foreground) to close a stray dialog. Do not repeat the same call.]`);
  }
}
// The model reads a window through a 6,000-character window into the driver's JSON, and a page with
// many fields overruns it: on a 60-field fixture, 0 of the 60 fields survived the clip before this.
// Frames, action lists and depth are what fill the string and the model needs none of them to act.
// So elements are compacted to what an action needs, a label that only repeats its role is dropped,
// and a query narrows the read to what the caller asked for. When the tree still does not fit, the
// answer stays valid JSON with the tail omitted and counted, rather than a string cut mid-object.
// Container labels in this tree are mostly runs of U+FFFC object-replacement characters, one per
// child, which carry no text at all and cost three bytes each. Stripping them and collapsing the
// whitespace is what makes room for the fields that do have a name.
const cleanLabel = (raw) => String(raw ?? "").replace(/\uFFFC/g, "").replace(/\s+/g, " ").trim();
const compactElement = (e) => {
  // The element index is the token's own suffix and a bare index is refused, so it is dropped: the
  // token is the only address the caller can act on, and this saves about a fifth of the string.
  const out = { role: e.role };
  const label = cleanLabel(e.label);
  if (label && label !== e.role) out.label = label;
  if (typeof e.element_token === "string") out.element_token = e.element_token;
  if (e.focused === true) out.focused = true;
  if (typeof e.value === "string" && e.value) out.value = e.value;
  if (e.enabled === false) out.enabled = false;
  if (e.in_web_content === false) out.in_web_content = false;
  return out;
};
const WINDOW_CLIP = 6000;
const compactWindow = (raw, query) => {
  let parsed; try { parsed = JSON.parse(raw); } catch { return raw; }
  if (!Array.isArray(parsed?.elements)) return raw;
  let elements = parsed.elements;
  const narrowed = typeof query === "string" && query.trim();
  if (narrowed) {
    const q = query.trim().toLowerCase();
    const hits = elements.filter((e) => `${e.role ?? ""} ${cleanLabel(e.label)}`.toLowerCase().includes(q));
    if (hits.length) elements = hits;
  }
  // Only what an action can use, plus anything with a name worth reading. A page tree is mostly
  // unnamed panels and frames, and every one of them costs a token the caller never acts on.
  const ACTABLE = new Set(["entry", "button", "link", "checkbox", "radio", "combobox", "tab", "menuitem", "slider", "spinbutton", "switch", "option", "list item", "tree item"]);
  const CONTAINER = new Set(["panel", "frame", "tool bar", "section", "group", "generic", "scroll pane", "separator", "application", "root pane", "layered pane", "content pane", "filler", "menu bar", "status bar"]);
  const kept = elements
    .map(compactElement)
    .filter((e) => ACTABLE.has(String(e.role)) || (e.label && !CONTAINER.has(String(e.role))));
  const head = { window_title: parsed.window_title, element_count: parsed.elements.length };
  if (narrowed) head.query = query.trim();
  let text = JSON.stringify({ ...head, elements: kept });
  if (text.length > WINDOW_CLIP) {
    let lo = 0, hi = kept.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const probe = JSON.stringify({ ...head, elements: kept.slice(0, mid), omitted: kept.length - mid });
      if (probe.length <= WINDOW_CLIP) lo = mid; else hi = mid - 1;
    }
    text = JSON.stringify({ ...head, elements: kept.slice(0, lo), omitted: kept.length - lo });
  }
  return text;
};

const driverSocket = join(process.env.DANI_PREFIX || join(homedir(), ".dani"), "cua", "driver.sock");
const driverSession = `dani-bridge-${randomUUID()}`;

function requestDriver(payload) {
  return new Promise((resolve, reject) => {
    const socket = connect(driverSocket);
    let buffer = "";
    const fail = (error) => {
      socket.destroy();
      reject(error);
    };
    socket.setEncoding("utf8");
    socket.setTimeout(20000, () => fail(new Error("The Computer Use driver did not answer.")));
    socket.once("error", fail);
    socket.once("close", () => reject(new Error("The Computer Use driver closed the connection.")));
    socket.once("connect", () => socket.write(`${JSON.stringify(payload)}\n`));
    socket.on("data", (part) => {
      buffer += part;
      if (buffer.length > 4_194_304) return fail(new Error("The Computer Use driver response is too large."));
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      try {
        const answer = JSON.parse(buffer.slice(0, newline));
        if (answer.ok !== true || !answer.result) return fail(new Error("The Computer Use driver refused the request."));
        resolve(answer.result);
        socket.destroy();
      } catch (error) {
        fail(error);
      }
    });
  });
}

async function callDriver(name, args) {
  const { session: _session, ...toolArgs } = args;
  const result = await requestDriver({
    method: "call",
    name,
    args: toolArgs,
    session_id: driverSession,
    client_kind: "cli",
  });
  if (result.isError !== true) return result;
  const text = driverText(result);
  const detail = result.structuredContent ?? text;
  throw Object.assign(new Error(text.slice(0, 400) || "The Computer Use driver refused the action."), {
    stdout: typeof detail === "string" ? detail : JSON.stringify(detail),
  });
}

function driverText(result) {
  return (result.content ?? []).filter((item) => item.type === "text").map((item) => item.text).join(" ");
}

async function desktopCallRaw(a) {
  if (!DESKTOP_OK.includes(a.tool)) throw new Error("tool not allowed");
  let args; try { args = a.args ? JSON.parse(a.args) : {}; } catch { throw new Error("args must be a JSON object string"); }
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("args must be a JSON object string");
  if (a.tool === "launch_app" && !LAUNCH_OK.includes(String(args.name ?? ""))) throw new Error("launch_app name must be one of: " + LAUNCH_OK.join(", "));
  if (a.tool === "read_text") {
    const pipeline = createComputerUsePipeline({ call: callDriver, driverSession });
    const result = await pipeline.run("read_text", args);
    const text = driverText(result);
    if (result.isError === true) throw new Error(text || "read_text refused");
    return text;
  }
  const { query, ...input } = args;
  const result = await callDriver(a.tool, a.tool === "get_window_state" ? { ...input, tree_format: "elements" } : args);
  const text = result.structuredContent ? JSON.stringify(result.structuredContent) : driverText(result);
  return a.tool === "get_window_state" ? compactWindow(text, query) : text.slice(0, 6000);
}

const TOOLS = [
  { name: "browser_open", description: "Open a URL in the logged-in cloud browser and return the page as an accessibility tree with [ref=nX] markers.", inputSchema: S({ app: APP, url: { type: "string" } }, ["app", "url"]) },
  { name: "browser_read", description: "Re-read the current page (fresh refs).", inputSchema: S({ app: APP }, ["app"]) },
  { name: "browser_find", description: "Find elements by plain-language query; returns refs.", inputSchema: S({ app: APP, query: { type: "string" } }, ["app", "query"]) },
  { name: "browser_click", description: "Click an element by ref.", inputSchema: S({ app: APP, ref: { type: "string" } }, ["app", "ref"]) },
  { name: "browser_fill", description: "Type a non-secret value into a field by ref (names, answers, URLs). Never use for passwords.", inputSchema: S({ app: APP, ref: { type: "string" }, value: { type: "string" } }, ["app", "ref", "value"]) },
  { name: "browser_select", description: "Choose an option in a native select by ref.", inputSchema: S({ app: APP, ref: { type: "string" }, value: { type: "string" } }, ["app", "ref", "value"]) },
  { name: "browser_press", description: "Press a key: enter, tab, escape, up, down, pageup, pagedown, home, end.", inputSchema: S({ app: APP, key: { type: "string" } }, ["app", "key"]) },
  { name: "browser_upload", description: "Upload a local file into a file input by ref.", inputSchema: S({ app: APP, ref: { type: "string" }, file_path: { type: "string" } }, ["app", "ref", "file_path"]) },
  { name: "browser_fill_saved", description: "Have the vault type a saved login password or username, address or phone into a field. You never see the value. Cards and SSNs are refused.", inputSchema: S({ app: APP, ref: { type: "string" }, kind: { type: "string", enum: ["login", "address", "phone"] }, name: { type: "string", description: "Vault item name" }, key: { type: "string", description: "password, username, line1, city, state, zip, country, number" } }, ["app", "ref", "kind", "name", "key"]) },
  { name: "browser_screenshot", description: SHOT_IMAGE
      ? "Save a PNG of the page for the human operator, or set view:true to get the page back as an image you can look at. A look costs about 2,500 tokens, so ask for it only when the text read cannot answer: layout, colour, charts, icons, canvas."
      : "Save a PNG of the page for the human operator (you cannot view it). Use browser_read to see the page.",
    inputSchema: S(SHOT_IMAGE ? { app: APP, view: { type: "boolean", description: "Return the PNG to you as an image to look at" } } : { app: APP }, ["app"]) },
  { name: "browser_captcha_checkbox", description: "Click a plain 'I am not a robot' checkbox like a normal user (real mouse click, then wait). Never use for image or puzzle challenges: if one appears this reports a wall and you must stop.", inputSchema: S({ app: APP }, ["app"]) },
  { name: "desktop_call", description: "Fallback for what the page tools cannot do (native file pickers, OS dialogs, non-browser windows). Text-only, no screenshots. Flow: list_windows, then get_window_state {pid,window_id} to get elements, then click/type_text with the element_token from that result (bare element_index is refused). Pass a query to get_window_state to narrow a big page to the elements whose role or label match. read_text {pid,window_id,element_token} returns the value a field or widget holds now, read the way a person reads it (select all, copy, clipboard), because the accessibility tree does not expose it. Also launch_app {name}, bring_to_front, double_click, drag, press_key, hotkey, scroll, invoke_menu, get_screen_size, list_apps. args is a JSON object string.", inputSchema: S({ app: APP, tool: { type: "string", enum: DESKTOP_OK }, args: { type: "string" } }, ["app", "tool"]) },
  { name: "browser_release", description: "Release the browser for this application when it is finished.", inputSchema: S({ app: APP }, ["app"]) },
];

const shotPathIn = (r) => {
  const seen = new Set();
  const walk = (v) => {
    if (v == null || seen.has(v)) return null;
    if (typeof v === "string") {
      const m = v.match(/(\/[^\s"()]+\.png)/);
      if (m) return m[1];
      try { return walk(JSON.parse(v)); } catch { return null; }
    }
    if (typeof v !== "object") return null;
    seen.add(v);
    if (typeof v.path === "string" && /\.png$/.test(v.path)) return v.path;
    for (const k of Object.keys(v)) { const hit = walk(v[k]); if (hit) return hit; }
    return null;
  };
  return walk(r);
};

// One look: capture the page, hand the PNG back as an image block the model can
// actually see, and log what it cost.
async function shotImage(a) {
  const t0 = Date.now();
  let path;
  if (LOCAL) {
    path = shotPathIn(String(await localCall("browser_screenshot", a)));
  } else {
    const l = await leaseFor(a.app);
    path = shotPathIn(await json(["cloud_browser", "screenshot", "--lease-id", l.lease, "--tab-id", String(l.tab), "--save"]));
  }
  if (!path) throw new Error("screenshot saved but its path was not in the result");
  const bytes = readBytes(path);
  const ms = Date.now() - t0;
  log({ ev: "shot_image", app: a.app, bytes: bytes.length, b64: Math.ceil(bytes.length / 3) * 4, ms });
  return { __image: true, mimeType: "image/png", data: bytes.toString("base64"),
    text: `Page image attached (PNG, ${Math.round(bytes.length / 1024)} KB, ${ms} ms). Look at it for layout, colour, charts and anything the text read cannot express; use browser_read for exact text and refs.` };
}

async function call(name, a) {
  if (SHOT_IMAGE && name === "browser_screenshot" && a?.view) return shotImage(a);
  const app = a.app;
  if (name === "desktop_call") return clip(await desktopCall(a));
  if (LOCAL) { if (!app || !/^[\w .:-]{1,60}$/.test(app)) throw new Error("app is required"); return clip(await localCall(name, a)); }
  if (name === "browser_release") {
    const l = leases.get(app); if (!l) return "no lease";
    await run(["cloud_browser_scheduler", "release", "--lease-id", l.lease]); leases.delete(app); log({ ev: "release", app }); return "released";
  }
  const l = await leaseFor(app);
  const base = ["cloud_browser"];
  const L = ["--lease-id", l.lease];
  const T = ["--tab-id", String(l.tab)];
  switch (name) {
    case "browser_open": {
      if (!/^https?:\/\//.test(a.url)) throw new Error("url must start with http or https");
      const r = await json([...base, "navigate-and-read", ...L, ...T, "--url", a.url]); return clip(r);
    }
    case "browser_read": return clip(await json([...base, "read-page", ...L, ...T]));
    case "browser_find": return clip(await json([...base, "find", ...L, ...T, "--query", a.query]));
    case "browser_click": return clip(await json([...base, "click", ...L, "--ref", a.ref]));
    case "browser_fill": return clip(await json([...base, "form-input", ...L, "--ref", a.ref, "--value", a.value]));
    case "browser_select": return clip(await json([...base, "select-option", ...L, "--ref", a.ref, "--value", a.value]));
    case "browser_press": return clip(await json([...base, "key-press", ...L, ...T, "--key", a.key]));
    case "browser_upload": return clip(await json([...base, "upload-file", ...L, "--ref", a.ref, "--file-path", a.file_path]));
    case "browser_fill_saved": {
      if (!["login", "address", "phone"].includes(a.kind)) throw new Error("only login, address and phone items can be filled here");
      return clip(await json(["vault", "fill", "--lease-id", l.lease, "--kind", a.kind, "--name", a.name, "--key", a.key, "--field-ref", a.ref, "--return-channel", "none"]));
    }
    case "browser_screenshot": { await json([...base, "screenshot", ...L, ...T, "--save"]); return "Screenshot saved for the operator. You cannot view images, so do not open it; use browser_read to see the page."; }
    default: throw new Error("unknown tool " + name);
  }
}

async function handle(m) {
  const { id, method, params } = m;
  if (id === undefined) return null;
  if (method === "initialize") return { jsonrpc: "2.0", id, result: { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "dani-browser-bridge", version: "0.1.0" } } };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    const { name, arguments: a = {} } = params ?? {};
    const t0 = Date.now();
    try {
      const out = await call(name, a);
      const text = typeof out === "string" ? out : out.text;
      log({ ev: "call", tool: name, app: a.app, ref: a.ref, valueLen: a.value?.length, ms: Date.now() - t0, ok: true });
      const content = [{ type: "text", text }];
      if (out && out.__image) content.push({ type: "image", data: out.data, mimeType: out.mimeType });
      return { jsonrpc: "2.0", id, result: { content } };
    } catch (e) {
      log({ ev: "call", tool: name, app: a.app, ms: Date.now() - t0, ok: false, err: String(e.message).slice(0, 200) });
      return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: String(e.message) }] } };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } };
}
const release = async () => { closeAllLocal(); for (const [, l] of leases) await run(["cloud_browser_scheduler", "release", "--lease-id", l.lease]).catch(() => {}); };

if (process.env.BRIDGE_PORT) {
  // HTTP mode: runs as its own process so the tool credentials stay out of the
  // agent runtime's curated environment. Bearer token from a 0600 file.
  const { createServer } = await import("node:http");
  const { readFileSync } = await import("node:fs");
  const token = readFileSync(process.env.BRIDGE_TOKEN_FILE, "utf8").trim();
  createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401).end(); return; }
    if (req.method !== "POST") { res.writeHead(405).end(); return; }
    let body = ""; for await (const c of req) body += c;
    let m; try { m = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
    const r = await handle(m);
    if (!r) { res.writeHead(202).end(); return; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r));
  }).listen(Number(process.env.BRIDGE_PORT), "127.0.0.1");
  const bye = async () => { await release(); process.exit(0); };
  process.on("SIGTERM", bye); process.on("SIGINT", bye);
} else {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", async (line) => { let m; try { m = JSON.parse(line); } catch { return; } const r = await handle(m); if (r) process.stdout.write(JSON.stringify(r) + "\n"); });
  const bye = async () => { await release(); process.exit(0); };
  process.on("SIGTERM", bye); process.on("SIGINT", bye); rl.on("close", bye);
}
