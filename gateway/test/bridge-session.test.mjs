// The driver keeps its snapshot store per session, so a token minted by one `cua-driver call` can never
// be current for the next one unless both carry the same session. This test fails if any call the bridge
// issues goes out without a session, and if two calls in one bridge use different ones: that is the
// regression a later "simplification" would reintroduce, and it is invisible without a driver that
// refuses the way the real one does.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FAKE = `#!/usr/bin/env node
const fs = require("node:fs");
const [tool, raw] = process.argv.slice(2).filter((x) => x !== "call");
const args = JSON.parse(raw || "{}");
const log = __LOG__;
fs.appendFileSync(log, JSON.stringify({ tool, args }) + "\\n");
if (!args.session) {
  process.stdout.write(JSON.stringify({ status: "refused", refusal: { code: "no_session", message: "call carries no session, so no snapshot can be current" }, current_snapshots: [] }));
  process.exit(1);
}
if (tool === "get_window_state") {
  process.stdout.write(JSON.stringify({ snapshot_id: "s0000001", window_id: args.window_id, pid: args.pid, window_title: "fixture", element_count: 1, elements: [{ element_index: 1, element_token: "s0000001:1", role: "entry", label: "Code field" }] }));
} else if (tool === "click") {
  process.stdout.write(JSON.stringify({ ok: true, mode: "background", effect: "unverifiable", note: "click sent in session " + args.session }));
} else {
  process.stdout.write(JSON.stringify({ ok: true }));
}
`;

const startBridge = (env) => {
  const child = spawn(process.execPath, ["src/browser-bridge.mjs"], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  const send = (o) => child.stdin.write(JSON.stringify(o) + "\n");
  const waitFor = async (id, ms = 15000) => {
    const re = new RegExp('"id":' + id + '[,}]');
    const t0 = Date.now();
    while (Date.now() - t0 < ms && !re.test(out)) await new Promise((r) => setTimeout(r, 100));
    const line = out.split("\n").filter(Boolean).find((l) => re.test(l));
    try { return JSON.parse(line); } catch { return { raw: line }; }
  };
  const call = async (id, name, args) => { send({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "desktop_call", arguments: { app: "t", tool: name, args: JSON.stringify(args) } } }); return await waitFor(id); };
  return { child, send, waitFor, call };
};

test("every driver call the bridge makes carries one session, and the same one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bsess-"));
  const fake = join(dir, "fake-driver.js");
  const log = join(dir, "calls.log");
  writeFileSync(fake, FAKE.replace("__LOG__", JSON.stringify(log)));
  chmodSync(fake, 0o755);
  const b = startBridge({ DANI_DRIVER_BIN: fake, DISPLAY: ":99" });
  try {
    b.send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    await b.waitFor(1, 5000);
    const read = await b.call(2, "get_window_state", { pid: 11, window_id: 22, tree_format: "elements", query: "Code field" });
    const readText = String(read?.result?.content?.[0]?.text ?? "");
    assert.match(readText, /element_token/, "the read should return an element token");
    const click = await b.call(3, "click", { pid: 11, window_id: 22, element_token: "s0000001:1" });
    const clickText = String(click?.result?.content?.[0]?.text ?? "");
    assert.doesNotMatch(clickText, /no_session|refused/i, `the click must not be refused for a missing session: ${clickText.slice(0, 200)}`);
    const calls = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(calls.length >= 2, "both calls should reach the driver");
    for (const c of calls) assert.ok(c.args.session, `${c.tool} went to the driver without a session`);
    const sessions = new Set(calls.map((c) => c.args.session));
    assert.equal(sessions.size, 1, `calls used ${sessions.size} different sessions: ${[...sessions].join(", ")}`);
  } finally {
    b.child.kill();
  }
});
