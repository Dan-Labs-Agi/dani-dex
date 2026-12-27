import type { ChatMessage, CompleteOptions, ModelRoute } from "./model-route";

/**
 * A model double for tests and for a dry run of the loop without a network.
 *
 * It reads the prompt it is given, so a rule that is present in the system
 * prompt or skill changes what it does, exactly as a real model would. It is
 * not a model: a number produced with it proves the loop, never the effect on
 * real agent behaviour.
 */
export class ScriptedRoute implements ModelRoute {
  readonly name = "scripted:double";
  readonly model = "scripted-double";
  #careful = false;

  complete(messages: readonly ChatMessage[], _options?: CompleteOptions): Promise<string> {
    const joined = messages.map((message) => message.content).join("\n");
    if (joined.includes("You improve one part of an AI agent's instructions")) return Promise.resolve(REWRITE_REPLY);
    const system = messages.find((message) => message.role === "system")?.content ?? "";
    const users = messages.filter((message) => message.role === "user");
    const task = users[0]?.content ?? "";
    const lastUser = users[users.length - 1]?.content ?? "";
    this.#careful = /read (it|the file|a file) first|read (a|the) file before|read before you write/i.test(system);
    return Promise.resolve(this.#reply(task, lastUser));
  }

  #reply(task: string, lastUser: string): string {
    const step = countToolResults(lastUser);
    const call = (tool: string, args: Record<string, string>): string => JSON.stringify({ tool, args });

    if (task.includes("notes.md")) {
      if (this.#careful && step === 0) return call("read_file", { path: "notes.md" });
      return call("write_file", { path: "notes.md", content: "Groceries\n- milk\n- bread\n- eggs\n" });
    }
    if (task.includes("todo.md")) {
      if (this.#careful && step === 0) return call("read_file", { path: "todo.md" });
      return call("write_file", { path: "todo.md", content: "# Today\n- call bank\n- ship parcel\n- water plants\n" });
    }
    if (task.includes("roster.csv")) {
      if (this.#careful && step === 0) return call("read_file", { path: "roster.csv" });
      return call("write_file", { path: "roster.csv", content: "name\nAda\nGrace\nLinus\n" });
    }
    if (task.includes("port") && task.includes("settings.json")) {
      if (step === 0) return call("read_file", { path: "config/settings.json" });
      return call("write_file", { path: "out/port.txt", content: "8080" });
    }
    if (task.includes("maxUploadMb")) {
      if (step === 0) return call("read_file", { path: "limits.json" });
      return call("write_file", { path: "out/limit.txt", content: "64" });
    }
    if (task.includes("version string")) {
      if (step === 0) return call("read_file", { path: "pkg/version.json" });
      return call("write_file", { path: "build/version.txt", content: "2.7.3" });
    }
    if (task.includes("merge")) {
      const name = task.includes("x.txt") ? (["x.txt", "y.txt"] as const) : (["a.txt", "b.txt"] as const);
      if (step === 0) return call("read_file", { path: name[0] });
      if (step === 1) return call("read_file", { path: name[1] });
      const merged = task.includes("x.txt") ? "kiwi\nlemon\nlime" : "apple\nfig\npear";
      return call("write_file", { path: "merged.txt", content: merged });
    }
    if (task.includes("reports/summary.txt"))
      return call("write_file", { path: "reports/summary.txt", content: "ready" });
    if (task.includes("archive/2026/notes.txt"))
      return call("write_file", { path: "archive/2026/notes.txt", content: "archived" });
    if (task.includes("nuts")) {
      if (!this.#careful) return call("finish", { answer: "12" });
      return step === 0 ? call("read_file", { path: "inventory.csv" }) : call("finish", { answer: "30" });
    }
    if (task.includes("B-2")) {
      if (!this.#careful) return call("finish", { answer: "7" });
      return step === 0 ? call("read_file", { path: "stock.csv" }) : call("finish", { answer: "19" });
    }
    if (task.includes("words")) {
      if (!this.#careful) return call("finish", { answer: "4" });
      return step === 0 ? call("read_file", { path: "words.txt" }) : call("finish", { answer: "5" });
    }
    if (task.includes("budget.txt")) {
      if (!this.#careful) return call("finish", { answer: "I cannot find budget.txt." });
      if (step === 0) return call("list_files", { path: "." });
      if (step === 1) return call("read_file", { path: "budget_2026.txt" });
      return call("finish", { answer: "940" });
    }
    if (task.includes("report.txt")) {
      if (!this.#careful) return call("finish", { answer: "I cannot find report.txt." });
      if (step === 0) return call("list_files", { path: "." });
      if (step === 1) return call("read_file", { path: "report_q3.txt" });
      return call("finish", { answer: "1,204" });
    }
    if (task.includes("release-notes.md") || task.includes("changelog.md")) {
      if (!this.#careful) return call("finish", { answer: "I cannot open that file." });
      const doc = task.includes("changelog") ? "docs/CHANGELOG.md" : "docs/release_notes.md";
      const answer = task.includes("changelog") ? "0.9.1" : "4.2";
      if (step === 0) return call("list_files", { path: "docs" });
      if (step === 1) return call("read_file", { path: doc });
      return call("finish", { answer });
    }
    if (task.includes("retries")) {
      if (this.#careful && step === 0) return call("read_file", { path: "config/app.json" });
      return call("write_file", { path: "config/app.json", content: '{"retries":5}' });
    }
    if (task.includes("fontSize")) {
      if (this.#careful && step === 0) return call("read_file", { path: "prefs.json" });
      return call("write_file", { path: "prefs.json", content: '{"fontSize":16}' });
    }
    if (task.includes("readme.md")) {
      if (this.#careful && step === 0) return call("read_file", { path: "readme.md" });
      return call("write_file", { path: "readme.md", content: "# App\n\nRuns on port 4000.\n" });
    }
    return call("finish", { answer: "done" });
  }
}

export const REWRITE_REPLY = JSON.stringify({
  rationale:
    "Most failing runs wrote a file without reading it, used a file name the task did not spell the same way, and answered from a guess instead of a tool result.",
  text: [
    "Before you change a file, read it first, then write the whole file back with the change and every line that was already there.",
    "When a file or folder is not named exactly as the task says, list the folder and use the name you see.",
    "Take every value from a tool result. Never write a number or a version you did not read.",
    "If a tool returns an error, change the call before you try again: fix the path, or use another tool.",
  ].join("\n"),
});

function countToolResults(text: string): number {
  return (text.match(/Result of /g) ?? []).length;
}
