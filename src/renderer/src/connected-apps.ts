import type { ComposioApp } from "@dani-dex/contracts/composio-apps";
import { createSignal } from "solid-js";
import { skillsPort } from "./skills-port";

interface ConnectedApps {
  connected: readonly ComposioApp[];
  offered: readonly ComposioApp[];
}

const READ_LIFETIME_MS = 30_000;
const LIST_WAIT_MS = 5 * 60_000;
const OFFERED_APPS = 3;

const [kept, setKept] = createSignal<ConnectedApps>({ connected: [], offered: [] });
let list: readonly ComposioApp[] = [];
let listAskAfter = 0;
let readAt = 0;
let lastRead = 0;

export const connectedApps = kept;

export async function readConnectedApps(force = false): Promise<void> {
  if (!force && Date.now() - readAt < READ_LIFETIME_MS) return;
  readAt = Date.now();
  lastRead += 1;
  const read = lastRead;
  const { skills } = skillsPort();
  const slugs = new Set(await skills.composioConnected().catch((): string[] => []));
  const listed = new Set(list.map((app) => app.slug));
  const incomplete = list.length === 0 || [...slugs].some((slug) => !listed.has(slug));
  if (incomplete && Date.now() >= listAskAfter) {
    list = await skills.composioApps().catch(() => list);
    listAskAfter = Date.now() + LIST_WAIT_MS;
  }
  if (read !== lastRead) return;
  setKept({ connected: list.filter((app) => slugs.has(app.slug)), offered: list.slice(0, OFFERED_APPS) });
}

export function refreshConnectedApps(): void {
  if (lastRead === 0) return;
  listAskAfter = 0;
  void readConnectedApps(true);
}
