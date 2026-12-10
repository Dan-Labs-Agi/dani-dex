// End-to-end browser flow through the pipeline. It needs a real browser window on the fixture page
// and a driver daemon, so it does not run in CI: set DANI_CUA_E2E=1 and open
// test/fixtures/browser-flow.html in a browser on the display the driver serves.
//
// The assertion that matters is not that the actions were accepted. It is that the page's own
// report names the element that received the text and the button that fired. A pipeline note
// cannot tell a form field from an address bar, because the platform exposes no field value; the
// page can, and a flow that only ever passes proves nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const enabled = process.env.DANI_CUA_E2E === "1";
const DRIVER = process.env.DANI_CUA_DRIVER ?? homedir() + "/.dani/bin/cua-driver";
const envFile = homedir() + "/.dani/run/desktop.env";

const driverEnv = () => {
  let dbus;
  try {
    dbus = /DBUS_SESSION_BUS_ADDRESS='?([^';]+)/.exec(readFileSync(envFile, "utf8"))?.[1];
  } catch {
    // The env file is optional: a caller that already exports DISPLAY and the bus address is fine.
  }
  return { ...process.env, ...(dbus ? { DBUS_SESSION_BUS_ADDRESS: dbus } : {}) };
};

const raw = (name, args) => ({
  content: [],
  structuredContent: JSON.parse(
    execFileSync(DRIVER, ["call", name, JSON.stringify(args)], { env: driverEnv(), timeout: 30000, maxBuffer: 33554432 }).toString(),
  ),
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("browser flow: the page's own report names the field that took the text and the button that fired", { skip: !enabled && "set DANI_CUA_E2E=1 with the fixture open in a browser" }, async () => {
  const p = createComputerUsePipeline({ call: raw });
  let w = null;
  for (let i = 0; i < 20 && !w; i++) {
    await sleep(400);
    w = raw("list_windows", {}).structuredContent.windows.find((x) => x.title.startsWith("CUA-FLOW"));
  }
  assert.ok(w, "no window titled CUA-FLOW: open test/fixtures/browser-flow.html in a browser on the driver's display");

  const target = { pid: w.pid, window_id: w.window_id };
  const read = async () => (await p.run("get_window_state", { ...target, tree_format: "elements" })).structuredContent.elements ?? [];
  const logText = (els) => ((els.find((e) => e.role === "section" && /LOG/.test(e.label ?? "")) ?? {}).label) ?? "";

  let els = await read();
  const field = els.find((e) => e.role === "entry" && /Name field/.test(e.label ?? ""));
  assert.ok(field, "the fixture must expose an entry labelled Name field");

  await p.run("click", { ...target, element_token: field.element_token });
  await p.run("type_text", { ...target, element_token: field.element_token, text: "Dani" });

  els = await read();
  const afterType = logText(els);
  assert.ok(afterType.includes("typed Dani"), "the field must report the text it received; page log was: " + afterType);

  const button = els.find((e) => e.role === "button" && (e.label ?? "").trim() === "Two");
  assert.ok(button, "the fixture must expose a Two button");
  await p.run("click", { ...target, element_token: button.element_token });

  els = await read();
  const afterClick = logText(els);
  assert.ok(afterClick.includes("clicked Two"), "the button must report that it fired; page log was: " + afterClick);
});
