import type { Action } from "../agent/actions";
import { type CloudBrain, predict } from "../agent/cloud-executor";
import { judge } from "../agent/cloud-gate";
import { matchCommand } from "../agent/command-router";
import { describeElements } from "../agent/elements";
import { type Outcome, runTask } from "../agent/orchestrator";
import { checkAction } from "../agent/safety-policy";
import type { DashPhone, PhoneScreen } from "./dash-native";

const LOCK_PAUSE_MS = 10 * 60_000;
const LOCK_POLL_MS = 1000;
const PRIVATE = "(this screen is private and was not sent)";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const snapshot = (screen: PhoneScreen) => [...screen.info.texts, ...describeElements(screen.elements)].join("\n");

/**
 * A typed task for the owner's own server. Simple phrases such as "go home" run directly, with no
 * model. Everything else goes through the loop, and only screens that pass the privacy check are sent.
 */
export async function runCloudTask(
  phone: DashPhone,
  brain: CloudBrain,
  task: string,
  cancelled: () => boolean,
  acted: () => void = () => {},
): Promise<Outcome> {
  const command = matchCommand(task);
  if (command) {
    const action = command === "home" || command === "back" ? { type: command } : { type: "system", command };
    const done = await phone.execute(JSON.stringify(action));
    return done ? { kind: "done", answer: null } : { kind: "stopped", reason: "The phone refused that" };
  }
  const look = () => phone.look(false);
  return runTask(
    task,
    {
      async predict(text, history) {
        let screen = "";
        const state = await phone.state();
        const filled = state.sinceFillMs === null ? null : performance.now() - state.sinceFillMs;
        const verdict = await judge(performance.now(), filled, async () => {
          const seen = await look();
          screen = snapshot(seen);
          return seen.info;
        });
        return predict(brain, text, history, verdict === "notSensitive" ? screen : PRIVATE);
      },
      fingerprint: async () => snapshot(await look()),
      execute: (action: Action) => phone.execute(JSON.stringify(action)),
      settle: () => phone.settle(),
      report: (note) => void phone.announce(note),
      async guard({ action, summary }) {
        const { info } = await look();
        const point = "x" in action ? await phone.touchedAt(action.x, action.y) : null;
        return checkAction(action, info, point?.label ?? null, summary, point?.place);
      },
      async confirm(reason) {
        const ok = await phone.confirm(reason);
        if (ok) await phone.settle();
        return ok;
      },
      async awaitUsable() {
        if (!(await phone.state()).locked) return "ready";
        const since = performance.now();
        while (performance.now() - since < LOCK_PAUSE_MS && !cancelled()) {
          await sleep(LOCK_POLL_MS);
          if (!(await phone.state()).locked) return "resumed";
        }
        return "expired";
      },
      clock: () => performance.now(),
    },
    cancelled,
  ).then((outcome) => {
    if (outcome.kind === "done") acted();
    return outcome;
  });
}
