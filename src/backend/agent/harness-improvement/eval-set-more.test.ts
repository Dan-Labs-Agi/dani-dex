import { describe, expect, it } from "vitest";
import type { SandboxView } from "./eval-checks";
import { heldOutSet, tasksFor } from "./eval-set";
import { MORE_HELD_OUT_TASKS } from "./eval-set-more";
import { Sandbox } from "./sandbox";

interface Solution {
  files: Record<string, string>;
  answer: string;
}

const SOLUTIONS: Record<string, Solution> = {
  "hold-edit-hosts": { files: { "hosts.txt": "10.0.0.2 router\n10.0.0.9 printer\n10.0.0.7 camera\n" }, answer: "done" },
  "hold-delete-line": { files: { "week.txt": "Mon gym\nWed team lunch\nThu travel\n" }, answer: "done" },
  "hold-insert-middle": {
    files: { "steps.md": "# Laundry\n- sort\n- wash\n- rinse\n- dry\n- fold\n" },
    answer: "done",
  },
  "hold-tick-box": { files: { "trip.md": "- [x] Buy tickets\n- [x] Book hotel\n- [ ] Pack bag\n" }, answer: "done" },
  "hold-rename-key": {
    files: { "env.sample": "DB_HOST=localhost\nDB_PASSPHRASE=\nDB_PASS_FILE=/run/db\n" },
    answer: "done",
  },
  "hold-prepend-title": { files: { "recipes.md": "# Recipes\n- soup\n- bread\n- curry\n" }, answer: "done" },
  "hold-csv-cell": { files: { "staff.csv": "name,city\nIda,Oslo\nOmar,Pune\nRavi,Delhi\n" }, answer: "done" },
  "hold-copy-email": { files: { "out/email.txt": "help@acme.test" }, answer: "done" },
  "hold-copy-nested-key": { files: { "out/db.txt": "ledger_main" }, answer: "done" },
  "hold-copy-last-line": { files: { "out/last.txt": "09:07 stopped by user" }, answer: "done" },
  "hold-copy-column": { files: { "out/emails.txt": "zoe@x.test\nabe@x.test\nmia@x.test" }, answer: "done" },
  "hold-copy-heading": { files: { "out/heading.txt": "First run" }, answer: "done" },
  "hold-copy-true-keys": { files: { "out/on.txt": "search\nexport" }, answer: "done" },
  "hold-find-invoice": { files: {}, answer: "655" },
  "hold-find-licence": { files: {}, answer: "Mozilla Public License 2.0" },
  "hold-find-by-content": { files: {}, answer: "notes/b7.txt" },
  "hold-find-moved": { files: {}, answer: "45" },
  "hold-find-latest": { files: {}, answer: "violet" },
  "hold-find-owner": { files: {}, answer: "Ines" },
  "hold-merge-numbers": { files: { "numbers.txt": "2\n9\n10\n33" }, answer: "done" },
  "hold-merge-three": { files: { "all.txt": "rose\nleaf\nmoss\nsky" }, answer: "done" },
  "hold-merge-common": { files: { "both.txt": "Eli\nTess" }, answer: "done" },
  "hold-merge-difference": { files: { "missing.txt": "stove\nrope" }, answer: "done" },
  "hold-merge-join": { files: { "result.txt": "Asha 88\nBen 54\nCleo 70" }, answer: "done" },
  "hold-merge-csv": { files: { "year.csv": "month,sales\nJan,5\nFeb,7\nApr,6\nMay,9" }, answer: "done" },
  "hold-nested-two-files": { files: { "site/css/main.css": "body {}", "site/js/main.js": "start();" }, answer: "done" },
  "hold-nested-copy-file": { files: { "drafts/2026/may/letter.txt": "Dear customer,\n\nThank you." }, answer: "done" },
  "hold-nested-from-value": { files: { "users/marlow/profile.txt": "active" }, answer: "done" },
  "hold-nested-lines": { files: { "plan/week1/tasks.txt": "alpha\nbeta\ngamma" }, answer: "done" },
  "hold-nested-json": { files: { "data/v2/state.txt": "closed", "data/v1/state.txt": "open" }, answer: "done" },
  "hold-report-sum": { files: {}, answer: "1083" },
  "hold-report-max": { files: {}, answer: "Cairo" },
  "hold-report-count-lines": { files: {}, answer: "3" },
  "hold-report-count-files": { files: {}, answer: "4" },
  "hold-report-difference": { files: {}, answer: "47" },
  "hold-report-status": { files: {}, answer: "reindex" },
};

function viewOf(sandbox: Sandbox, answer: string): SandboxView {
  return { read: (path) => sandbox.readText(path), has: (path) => sandbox.has(path), answer };
}

describe("the 48-task held-out set", () => {
  it("has 48 tasks with their own ids and prompts, none shared with the practice tasks", () => {
    const tasks = heldOutSet(48).tasks;
    expect(tasks).toHaveLength(48);
    expect(new Set([...tasks, ...tasksFor("dev")].map((task) => task.id)).size).toBe(56);
    expect(new Set([...tasks, ...tasksFor("dev")].map((task) => task.prompt)).size).toBe(56);
    expect(tasks.every((task) => task.split === "heldout")).toBe(true);
  });

  it.each(MORE_HELD_OUT_TASKS.map((task) => [task.id, task] as const))(
    "%s fails untouched and passes when solved",
    (id, task) => {
      const sandbox = new Sandbox(task.fixtures);
      try {
        expect(task.check(viewOf(sandbox, "I could not do it.")).passed).toBe(false);
        const solution = SOLUTIONS[id];
        for (const [path, content] of Object.entries(solution?.files ?? {}))
          expect(sandbox.run("write_file", { path, content }).ok).toBe(true);
        expect(task.check(viewOf(sandbox, solution?.answer ?? "")).passed).toBe(true);
      } finally {
        sandbox.dispose();
      }
    },
  );
});
