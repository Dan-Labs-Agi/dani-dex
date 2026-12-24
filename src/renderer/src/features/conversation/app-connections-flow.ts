import type { ComposioStatus } from "@dani-dex/contracts/composio-apps";
import type { AppConnectionState } from "@dani-dex/ui/features/conversation/AppConnectionsCard";
import { createStore } from "solid-js";
import { refreshConnectedApps } from "../../connected-apps";
import { skillsPort } from "../../skills-port";

type Report = (slugs: readonly string[]) => boolean | Promise<boolean>;

interface CardStatus {
  signedIn: boolean;
  stale: boolean;
  names: Record<string, string>;
  states: Record<string, AppConnectionState>;
}

interface CardFlow {
  readAt: number;
  queue: string[];
  running: boolean;
  connected: string[];
  report: Report | null;
  skip: (() => void) | null;
}

const STATUS_LIFETIME_MS = 30_000;
const REPORT_ATTEMPTS = 60;
const REPORT_RETRY_MS = 2_000;

const [cards, setCards] = createStore<Record<string, CardStatus>>({});
const flows = new Map<string, CardFlow>();

export function appConnectionsCard(messageId: string): CardStatus | undefined {
  return cards[messageId];
}

function flowOf(messageId: string): CardFlow {
  const held = flows.get(messageId);
  if (held) return held;
  const flow: CardFlow = { readAt: 0, queue: [], running: false, connected: [], report: null, skip: null };
  flows.set(messageId, flow);
  return flow;
}

function setState(messageId: string, slug: string, state: AppConnectionState): void {
  setCards((draft) => {
    const card = draft[messageId];
    if (card) card.states[slug] = state;
  });
}

const busy = (state: AppConnectionState | undefined) => state === "queued" || state === "waiting";

export async function readAppConnections(messageId: string, slugs: readonly string[], force = false): Promise<void> {
  const flow = flowOf(messageId);
  if (!force && Date.now() - flow.readAt < STATUS_LIFETIME_MS) return;
  flow.readAt = Date.now();
  const status: ComposioStatus | null = await skillsPort()
    .skills.composioStatus([...slugs])
    .catch(() => null);
  if (!status) flow.readAt = 0;
  setCards((draft) => {
    const before = draft[messageId];
    const card: CardStatus = {
      signedIn: status?.signedIn ?? before?.signedIn ?? true,
      stale: !status || (status.signedIn && !status.checked),
      names: { ...before?.names },
      states: {},
    };
    for (const slug of slugs) {
      const app = status?.apps.find((entry) => entry.slug === slug);
      const old = before?.states[slug];
      if (app) card.names[slug] = app.name;
      card.states[slug] = app?.connected ? "connected" : old && (busy(old) || !app) ? old : "idle";
    }
    draft[messageId] = card;
  });
}

export function connectApps(messageId: string, slugs: readonly string[], report: Report): void {
  const flow = flowOf(messageId);
  flow.report = report;
  for (const slug of slugs) {
    if (busy(cards[messageId]?.states[slug])) continue;
    flow.queue.push(slug);
    setState(messageId, slug, "queued");
  }
  if (!flow.running) void run(messageId, flow);
}

export function openSignInAgain(slug: string): void {
  void skillsPort()
    .skills.connectComposioApp(slug)
    .catch(() => undefined);
}

export function skipApp(messageId: string, slug: string): void {
  const flow = flowOf(messageId);
  const queued = flow.queue.indexOf(slug);
  setState(messageId, slug, "idle");
  if (queued >= 0) flow.queue.splice(queued, 1);
  else flow.skip?.();
}

async function run(messageId: string, flow: CardFlow): Promise<void> {
  flow.running = true;
  for (let slug = flow.queue.shift(); slug !== undefined; slug = flow.queue.shift()) {
    const current = slug;
    setState(messageId, current, "waiting");
    let skipped = false;
    const skip = new Promise<void>((resolve) => {
      flow.skip = () => {
        skipped = true;
        resolve();
      };
    });
    const connection = connectOne(current).then((connected) => {
      if (connected) {
        setState(messageId, current, "connected");
        refreshConnectedApps();
        flow.connected.push(current);
        if (skipped && !flow.running) void sendReport(flow);
      } else if (!skipped) setState(messageId, current, "failed");
    });
    await Promise.race([connection, skip]);
    flow.skip = null;
  }
  flow.running = false;
  await sendReport(flow);
}

async function connectOne(slug: string): Promise<boolean> {
  const { skills } = skillsPort();
  try {
    if ((await skills.connectComposioApp(slug)) === "connected" || (await skills.waitForComposioApp(slug))) return true;
    return (await skills.composioStatus([slug])).apps.some((app) => app.connected);
  } catch {
    return false;
  }
}

async function sendReport(flow: CardFlow): Promise<void> {
  const slugs = flow.connected.splice(0);
  if (slugs.length === 0 || !flow.report) return;
  for (let attempt = 0; attempt < REPORT_ATTEMPTS; attempt += 1) {
    if (await flow.report(slugs)) return;
    await new Promise((resolve) => setTimeout(resolve, REPORT_RETRY_MS));
  }
}
