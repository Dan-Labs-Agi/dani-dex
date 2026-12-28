import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { adoptLegacyEnvironment } from "../../../src/main/legacy-environment";

class MemoryStorage implements Storage {
  readonly #entries = new Map<string, string>();
  [name: string]: unknown;
  get length() {
    return this.#entries.size;
  }
  clear() {
    this.#entries.clear();
  }
  getItem(key: string) {
    return this.#entries.get(key) ?? null;
  }
  key(index: number) {
    return [...this.#entries.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.#entries.delete(key);
  }
  setItem(key: string, value: string) {
    this.#entries.set(key, value);
  }
}

const REPORT = resolve(import.meta.dirname, "../../../.dani-build/legacy-settings-names-e2e.json");
const results: { name: string; passed: boolean }[] = [];
const check = (name: string, passed: boolean) => results.push({ name, passed });

const localStorage = new MemoryStorage();
const sessionStorage = new MemoryStorage();
localStorage.setItem("openbot:composer-drafts", "draft");
localStorage.setItem("openbot.web.selected-server:me", "server");
localStorage.setItem("openbot.appearance", "dark");
localStorage.setItem("openbot:side-panel-width", "old");
localStorage.setItem("dani-dex:side-panel-width", "new");
localStorage.setItem("openbot.workspace.v1.scope.host", "shared");
localStorage.setItem("unrelated", "same");
Object.assign(globalThis, { window: { localStorage, sessionStorage } });
const nodeProcess = globalThis.process;
Reflect.set(globalThis, "process", undefined);
try {
  await import("../../../src/renderer/src/legacy-storage-keys");
} finally {
  Reflect.set(globalThis, "process", nodeProcess);
}
check("A saved draft moves to the new name", localStorage.getItem("dani-dex:composer-drafts") === "draft");
check("No draft stays under the old name", localStorage.getItem("openbot:composer-drafts") === null);
check("A web client setting moves", localStorage.getItem("dani-dex.web.selected-server:me") === "server");
check("The appearance moves", localStorage.getItem("dani-dex.appearance") === "dark");
check("A newer value is not replaced", localStorage.getItem("dani-dex:side-panel-width") === "new");
check("A key that the phone app shares stays", localStorage.getItem("openbot.workspace.v1.scope.host") === "shared");
check("Other keys stay", localStorage.getItem("unrelated") === "same");

const environment: NodeJS.ProcessEnv = {
  OPENBOT_HOSTED_CLAIM: "claim",
  OPENBOT_LOG_LEVEL: "debug",
  DANI_DEX_LOG_LEVEL: "warn",
  OPENBOT_AGENT_PROCESS: "1",
  PATH: "/bin",
};
adoptLegacyEnvironment(environment);
check("An old server setting is read", environment.DANI_DEX_HOSTED_CLAIM === "claim");
check("No secret stays under the old name", !("OPENBOT_HOSTED_CLAIM" in environment));
check("The new name of a setting wins", environment.DANI_DEX_LOG_LEVEL === "warn");
check("The mark of agent processes stays", environment.OPENBOT_AGENT_PROCESS === "1");
check("Other variables stay", environment.PATH === "/bin");

await mkdir(resolve(REPORT, ".."), { recursive: true });
await writeFile(REPORT, `${JSON.stringify(results, null, 2)}\n`);
for (const { name, passed } of results) process.stdout.write(`${passed ? "PASS" : "FAIL"} ${name}\n`);
if (results.some(({ passed }) => !passed)) process.exitCode = 1;
