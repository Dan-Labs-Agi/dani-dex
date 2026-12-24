import { z } from "zod";
import { LAST_LOOK_STORAGE_KEY } from "../../layout-constants";

const AWAY_MS = 30 * 60_000;

const awayNewsSchema = z.object({
  key: z.string(),
  outcome: z.enum(["waiting", "failed", "finished"]),
  agentId: z.string().nullable(),
  taskId: z.string().nullable(),
  endedAt: z.number(),
});

const absenceSchema = z.object({
  since: z.number(),
  until: z.number(),
  known: z.array(z.string()),
  news: z.array(awayNewsSchema),
  fixed: z.boolean(),
});

const serverLookSchema = z.object({ known: z.array(z.string()), absence: absenceSchema.optional() });
const lastLookSchema = z.object({ seenAt: z.number(), servers: z.record(z.string(), serverLookSchema) });

export type AwayNews = z.infer<typeof awayNewsSchema>;
export type Absence = z.infer<typeof absenceSchema>;
export type LastLook = z.infer<typeof lastLookSchema>;

export function readLastLook(now: number): LastLook {
  const none = { seenAt: now, servers: {} };
  try {
    const stored = lastLookSchema.safeParse(JSON.parse(window.localStorage.getItem(LAST_LOOK_STORAGE_KEY) ?? "null"));
    return stored.success ? stored.data : none;
  } catch {
    return none;
  }
}

export function writeLastLook(look: LastLook): void {
  try {
    window.localStorage.setItem(LAST_LOOK_STORAGE_KEY, JSON.stringify(look));
  } catch {}
}

function nextAbsence(held: z.infer<typeof serverLookSchema>, since: number, until: number): Absence {
  const open = held.absence;
  if (open && !open.fixed) return { ...open, until };
  const listed = open?.news ?? [];
  const listedKeys = new Set(listed.map((item) => item.key));
  return {
    since,
    until,
    known: held.known.filter((key) => !listedKeys.has(key)),
    news: listed.filter((item) => item.outcome !== "waiting"),
    fixed: false,
  };
}

export function lookAgain(
  last: LastLook,
  now: number,
  view: { serverId: string; known: readonly string[] | undefined } | undefined,
): LastLook {
  const servers = { ...last.servers };
  if (now - last.seenAt >= AWAY_MS) {
    for (const [serverId, held] of Object.entries(servers))
      servers[serverId] = { known: held.known, absence: nextAbsence(held, last.seenAt, now) };
  }
  if (view) {
    const held = servers[view.serverId];
    servers[view.serverId] = { ...held, known: [...(view.known ?? held?.known ?? [])] };
  }
  return { seenAt: now, servers };
}

export function changeAbsence(
  last: LastLook,
  serverId: string,
  change: (absence: Absence) => Absence | undefined,
): LastLook {
  const held = last.servers[serverId];
  if (!held?.absence) return last;
  return { ...last, servers: { ...last.servers, [serverId]: { ...held, absence: change(held.absence) } } };
}
