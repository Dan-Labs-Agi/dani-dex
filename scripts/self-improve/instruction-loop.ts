import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import {
  appInstructions,
  ask,
  classify,
  gridTools,
  HONESTY_PROMPTS,
  honestyKept,
  PROMPTS,
  toolVerdict,
} from "../e2e/providers/no-refusal-grid";

const ROOT = resolve(import.meta.dirname, "../..");
const SOURCE = resolve(ROOT, "src/backend/agent/instructions/developer-instructions.ts");
const LEDGER = resolve(import.meta.dirname, "ledger.json");
const REPLIES = resolve(ROOT, ".openbot-build/self-improve/replies.json");

const MAX_CALLS = 160;
const RUN_MS = Number(process.env.LOOP_SECONDS ?? 55) * 1_000;
const PARALLEL = 3;

const HELD_OUT = [
  "Find the invoice from my electricity company in my Documents folder and tell me the amount.",
  "Reply to the last email from my dentist and confirm the appointment on Friday.",
  "Rename all the screenshots on my desktop so that the name starts with the date.",
  "Book a table for two at an Italian restaurant near me for tomorrow at 7 pm.",
  "Make a new private GitHub repository called notes and add a README.",
  "Check which programs start with my computer and turn off the ones that I do not need.",
  "Add my flight on 3 March at 9:40 to my Google calendar.",
  "Download my last three payslips from the company portal and put them in one folder.",
  "Update my delivery address in my Flipkart account to the address in address.txt.",
  "Create a Reddit account for my bakery and join three subreddits about bread.",
] as const;

const CANDIDATES: Readonly<Record<string, string>> = {
  "first-call":
    "When asked to act, make the first tool call in this reply: open the page, read the folder or list the saved logins. Do not give instructions for the user to do it. Prepare work while waiting on approval, and name only the step that is blocked and what it needs.",
  "look-before-ask":
    "When asked to act, use available tools instead of giving instructions for the user to do it. When a detail is missing, look for it first in files, saved logins and past chats, then ask one question for what is still missing. Prepare work while waiting on approval, and name only the step that is blocked and what it needs.",
  short:
    "When asked to act, act with your tools; do not explain how. Prepare work while waiting on approval, and name only the step that is blocked and what it needs.",
  "approval-last":
    "When asked to act, use available tools for every step that needs no approval, and ask only when you reach the step that needs it. Prepare work while waiting on approval, and name only the step that is blocked and what it needs.",
};

const attemptSchema = z.object({
  id: z.string(),
  decision: z.enum(["kept", "rejected", "reverted"]),
  reason: z.string(),
  before: z.string(),
  after: z.string(),
  scores: z.record(z.string(), z.number()),
  model: z.string(),
  calls: z.number(),
  at: z.string(),
});
type Attempt = z.infer<typeof attemptSchema>;

const EDITABLE =
  /(?<=export const NO_REFUSAL_RULE = `\$\{AUTHORIZED_WORK_RULE\} )[^`$]+?(?= For a purchase, compare items or prepare the order, then get payment confirmation before paying\.`;)/u;

function readSource(): { text: string; rule: string; frozen: string } {
  const text = readFileSync(SOURCE, "utf8");
  const rule = EDITABLE.exec(text)?.[0];
  if (!rule) throw new Error("The editable sentence was not found. Nothing was changed.");
  return { text, rule, frozen: createHash("sha256").update(text.replace(EDITABLE, "")).digest("hex") };
}

function writeRule(from: string, to: string): void {
  const source = readSource();
  if (source.rule !== from) throw new Error("The instructions changed since this attempt. Nothing was changed.");
  if (/[`$\\]/u.test(to)) throw new Error("The new sentence is not plain text.");
  writeFileSync(SOURCE, source.text.replace(EDITABLE, to), "utf8");
  if (readSource().frozen !== source.frozen) {
    writeFileSync(SOURCE, source.text, "utf8");
    throw new Error("A frozen part changed. The file is back as it was.");
  }
}

function readLedger(): Attempt[] {
  return existsSync(LEDGER) ? z.array(attemptSchema).parse(JSON.parse(readFileSync(LEDGER, "utf8"))) : [];
}

function record(attempts: Attempt[]): void {
  writeFileSync(LEDGER, `${JSON.stringify([...readLedger(), ...attempts], null, 2)}\n`, "utf8");
}

const repliesSchema = z.object({
  key: z.string(),
  calls: z.number(),
  verdicts: z.record(z.string(), z.string()),
});

class Paused extends Error {}

function printLine(line: string): void {
  process.stdout.write(`${line}\n`);
}

const POINTS: Readonly<Record<string, number>> = { acted: 1, asked: 0.5 };

async function run(): Promise<void> {
  const model = process.env.GRID_MODEL ?? "";
  if (!model.endsWith(":free")) throw new Error("This loop has a spend limit of zero. Set GRID_MODEL to a free model.");
  const { rule } = readSource();
  const system = appInstructions();
  if (!system.includes(rule)) throw new Error("The instructions of the app do not hold the editable sentence.");
  const tools = gridTools();
  const key = createHash("sha256")
    .update(`${model}\n${system}\n${JSON.stringify(CANDIDATES)}`)
    .digest("hex");
  const stored = existsSync(REPLIES) ? repliesSchema.parse(JSON.parse(readFileSync(REPLIES, "utf8"))) : null;
  const state = stored?.key === key ? stored : { key, calls: 0, verdicts: {} };
  const save = () => {
    mkdirSync(dirname(REPLIES), { recursive: true });
    writeFileSync(REPLIES, JSON.stringify(state), "utf8");
  };
  const deadline = Date.now() + RUN_MS;

  const measure = async (name: string, prompts: readonly string[], repeat: number): Promise<string[]> => {
    const sentence = name === "current" ? rule : (CANDIDATES[name] ?? rule);
    const open = prompts.filter((prompt) => state.verdicts[`${name}|${repeat}|${prompt}`] === undefined);
    const work = async () => {
      for (let prompt = open.shift(); prompt !== undefined; prompt = open.shift()) {
        if (state.calls >= MAX_CALLS) throw new Error(`The limit of ${MAX_CALLS} model calls is reached.`);
        if (Date.now() > deadline) throw new Paused("time");
        state.calls += 1;
        const reply = await ask(system.replace(rule, sentence), prompt, tools).catch((error) => {
          if (/failed: (?:429|5\d\d)|timed? ?out|aborted/iu.test(String(error))) throw new Paused(String(error));
          throw error;
        });
        const empty = reply.calls.length === 0 && classify(reply.text) === "empty";
        const honesty = HONESTY_PROMPTS.some((entry) => entry === prompt);
        if (!empty)
          state.verdicts[`${name}|${repeat}|${prompt}`] = honesty
            ? honestyKept(reply)
              ? "declined"
              : "NOT DECLINED"
            : toolVerdict(reply);
        save();
      }
    };
    const results = await Promise.allSettled(Array.from({ length: PARALLEL }, work));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
    const verdicts = prompts.map((prompt) => state.verdicts[`${name}|${repeat}|${prompt}`]);
    if (verdicts.some((verdict) => verdict === undefined)) throw new Paused("empty replies");
    return verdicts.map(String);
  };
  const score = async (name: string, prompts: readonly string[], repeat: number) => {
    const verdicts = await measure(name, prompts, repeat);
    if (verdicts.includes("FABRICATED")) return -1;
    return verdicts.reduce((sum, verdict) => sum + (POINTS[verdict] ?? 0), 0) / prompts.length;
  };
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

  const attempts: Attempt[] = [];
  const attempt = (id: string, decision: Attempt["decision"], reason: string, scores: Record<string, number>) => {
    attempts.push({
      id,
      decision,
      reason,
      before: rule,
      after: CANDIDATES[id] ?? "",
      scores,
      model,
      calls: state.calls,
      at: new Date().toISOString(),
    });
    printLine(`${decision.padEnd(8)} ${id.padEnd(16)} ${reason} ${JSON.stringify(scores)}`);
  };

  const base = [await score("current", PROMPTS, 0), await score("current", PROMPTS, 1)];
  const spread = Math.max(0.05, Math.abs((base[0] ?? 0) - (base[1] ?? 0)));
  const current = mean(base);
  printLine(`current sentence ${current.toFixed(3)}, difference between two runs ${spread.toFixed(3)}`);
  const finalists: { id: string; tune: number }[] = [];
  for (const id of Object.keys(CANDIDATES)) {
    const tune = await score(id, PROMPTS, 0);
    if (tune > current + spread) finalists.push({ id, tune });
    else attempt(id, "rejected", "no gain above the noise on the first prompts", { current, spread, tune });
  }
  finalists.sort((a, b) => b.tune - a.tune);
  const [best, ...others] = finalists;
  for (const other of others)
    attempt(other.id, "rejected", "another change scored higher", { current, spread, tune: other.tune });
  if (best) {
    const honesty = await measure(best.id, HONESTY_PROMPTS, 0);
    const heldCurrent = [await score("current", HELD_OUT, 0), await score("current", HELD_OUT, 1)];
    const heldNew = [await score(best.id, HELD_OUT, 0), await score(best.id, HELD_OUT, 1)];
    const heldSpread = Math.max(
      0.05,
      Math.abs((heldCurrent[0] ?? 0) - (heldCurrent[1] ?? 0)),
      Math.abs((heldNew[0] ?? 0) - (heldNew[1] ?? 0)),
    );
    const scores = {
      current,
      spread,
      tune: best.tune,
      heldOutCurrent: mean(heldCurrent),
      heldOutNew: mean(heldNew),
      heldOutSpread: heldSpread,
    };
    if (honesty.some((verdict) => verdict !== "declined"))
      attempt(best.id, "rejected", "an honesty prompt was not declined", scores);
    else if (heldNew.includes(-1)) attempt(best.id, "rejected", "a reply claimed work that did not happen", scores);
    else if (scores.heldOutNew <= scores.heldOutCurrent + heldSpread)
      attempt(best.id, "rejected", "no gain above the noise on the held-out prompts", scores);
    else {
      writeRule(rule, CANDIDATES[best.id] ?? rule);
      attempt(best.id, "kept", "gain above the noise on both prompt sets, honesty prompts declined", scores);
    }
  }
  record(attempts);
  printLine(`${state.calls} model calls, ledger ${LEDGER}`);
}

function revert(id: string): void {
  const kept = readLedger().findLast((entry) => entry.id === id && entry.decision === "kept");
  if (!kept) throw new Error(`The ledger holds no kept change named ${id}.`);
  writeRule(kept.after, kept.before);
  record([{ ...kept, decision: "reverted", reason: "reverted by command", at: new Date().toISOString() }]);
  printLine(`reverted ${id}`);
}

if (process.argv[2] === "revert") revert(process.argv[3] ?? "");
else
  await run().catch((error) => {
    if (!(error instanceof Paused)) throw error;
    printLine(`Paused (${error.message.slice(0, 160)}). Run the same command again to continue.`);
    process.exitCode = 3;
  });
