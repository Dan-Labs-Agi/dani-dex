import type { ComposioApp } from "@dani-dex/contracts/composio-apps";
import type { MarketplaceApp } from "@dani-dex/ui/features/marketplace/marketplace-model";
import { appCategories, composioCategoryLabel } from "@dani-dex/ui/features/marketplace/marketplace-view";
import { createSignal } from "solid-js";
import { skillsPort } from "./skills-port";

type NamedApp = Pick<ComposioApp, "name" | "slug">;

interface ConnectedApps {
  connected: readonly NamedApp[];
  offered: readonly NamedApp[];
}

const READ_LIFETIME_MS = 30_000;
const LIST_WAIT_MS = 5 * 60_000;
const OFFERED_APPS = 3;

const [kept, setKept] = createSignal<ConnectedApps>({ connected: [], offered: [] });
let list: readonly ComposioApp[] = [];
let offered: readonly NamedApp[] = [];
let listAskAfter = 0;
let readAt = 0;
let lastRead = 0;

export const connectedApps = kept;

function firstMarketplaceApps(apps: readonly ComposioApp[]): NamedApp[] {
  const listings = apps.map(
    ({ slug, name, category }): MarketplaceApp => ({
      kind: "composio",
      id: slug,
      slug,
      name,
      category: composioCategoryLabel(category),
      tagline: "",
      status: "idle",
    }),
  );
  return appCategories(listings)
    .flatMap((group) => group.apps)
    .slice(0, OFFERED_APPS)
    .map(({ id, name }) => ({ slug: id, name }));
}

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
    offered = firstMarketplaceApps(list);
    listAskAfter = Date.now() + LIST_WAIT_MS;
  }
  if (read !== lastRead) return;
  setKept({ connected: list.filter((app) => slugs.has(app.slug)), offered });
}

export function refreshConnectedApps(): void {
  if (lastRead === 0) return;
  listAskAfter = 0;
  void readConnectedApps(true);
}
