import type { SidebarAway, SidebarAwayRow, SidebarRunningNow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { sameData } from "../agents/agent-runtime-snapshot";
import { type AwayFacts, awayRows, keysWithoutTime } from "./away-summary";
import { type Absence, changeAbsence, type LastLook, lookAgain, readLastLook, writeLastLook } from "./away-time";

const START_MS = 8_000;
const LOOK_MS = 60_000;
const COLLECT_MS = 30_000;
const RETURN_CLICK_MS = 400;

export function createAway(input: {
  serverId: () => string | undefined;
  loaded: () => boolean;
  facts: () => AwayFacts;
  running: () => Pick<SidebarRunningNow, "work" | "onOpen"> | undefined;
  loadLists?: () => void;
}): () => SidebarAway | undefined {
  const serverId = createMemo(() => input.serverId());
  const [absence, setAbsence] = createSignal<Absence | undefined>(undefined, { equals: sameData });
  const [started, setStarted] = createSignal(false);
  const loaded = createMemo(() => started() && input.loaded());
  const ready = createMemo((was?: boolean) => was === true || loaded());
  const rows = createMemo(
    (): SidebarAwayRow[] => {
      const open = absence();
      return open ? awayRows(open, input.facts()) : [];
    },
    { equals: sameData },
  );

  const record = (change: (last: LastLook, now: number) => LastLook) => {
    const now = Date.now();
    const next = change(readLastLook(now), now);
    writeLastLook(next);
    const id = serverId();
    setAbsence(id === undefined ? undefined : next.servers[id]?.absence);
  };
  const look = () => {
    const id = serverId();
    const view = id === undefined ? undefined : { serverId: id, known: loaded() ? knownKeys() : undefined };
    record((last, now) => lookAgain(last, now, view));
  };
  const knownKeys = () => keysWithoutTime(input.facts());
  const change = (update: (open: Absence) => Absence | undefined) => {
    const id = serverId();
    if (id !== undefined) record((last) => changeAbsence(last, id, update));
  };
  const collect = () => {
    const news = rows().map((row) => row.key);
    change((open) => (news.length > 0 ? { ...open, news } : undefined));
  };

  createEffect(serverId, (id) => {
    setAbsence(id === undefined ? undefined : readLastLook(Date.now()).servers[id]?.absence);
  });
  const collecting = createMemo(() => {
    const open = absence();
    return open && !open.news && loaded() ? open.until : undefined;
  });
  createEffect(collecting, (until) => {
    if (until === undefined) return;
    input.loadLists?.();
    const timer = window.setTimeout(collect, COLLECT_MS);
    return () => window.clearTimeout(timer);
  });
  onSettled(() => {
    const lookWithFocus = () => {
      if (document.hasFocus()) look();
    };
    let returned: number | undefined;
    const lookAfterClick = () => {
      window.clearTimeout(returned);
      returned = window.setTimeout(look, RETURN_CLICK_MS);
    };
    lookWithFocus();
    const start = window.setTimeout(() => setStarted(true), START_MS);
    const timer = window.setInterval(lookWithFocus, LOOK_MS);
    window.addEventListener("focus", lookAfterClick);
    window.addEventListener("blur", look);
    window.addEventListener("pagehide", lookWithFocus);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(returned);
      window.clearInterval(timer);
      window.removeEventListener("focus", lookAfterClick);
      window.removeEventListener("blur", look);
      window.removeEventListener("pagehide", lookWithFocus);
    };
  });

  return () => {
    const running = input.running();
    return running && ready() && rows().length > 0
      ? {
          rows: rows(),
          more: running.work.more,
          onOpen: running.onOpen,
          onClose: () => change(() => undefined),
        }
      : undefined;
  };
}
