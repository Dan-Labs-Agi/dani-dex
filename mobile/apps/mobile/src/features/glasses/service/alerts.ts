/** A timer or reminder that goes off at a set time. */
export interface Alert {
  id: number;
  kind: string;
  label: string;
  at: number;
}

/**
 * Where timers and reminders are kept and what wakes the phone for them. The platform must fire
 * them when the app is closed, so it owns the list.
 */
export interface AlertStore {
  list(): Alert[];
  /** Saves and arms a new alert. */
  add(kind: string, label: string, at: number): Alert;
  remove(ids: number[]): void;
}

export const sortedAlerts = (store: AlertStore): Alert[] => store.list().sort((a, b) => a.at - b.at);

/** Cancels by id, or by label words ("pasta"), or everything of a kind with "all". Returns what was cancelled. */
export function cancelAlerts(store: AlertStore, what: string, kind: string | null): Alert[] {
  const q = what.trim().toLowerCase();
  const candidates = sortedAlerts(store).filter((alert) => kind === null || alert.kind === kind);
  const hit =
    q === "all"
      ? candidates
      : /^[+-]?\d+$/.test(q)
        ? candidates.filter((alert) => alert.id === Number(q))
        : q === ""
          ? candidates.slice(0, 1)
          : candidates.filter((alert) => alert.label.toLowerCase().includes(q));
  store.remove(hit.map((alert) => alert.id));
  return hit;
}

export const spokenText = (alert: Pick<Alert, "kind" | "label">): string =>
  alert.kind === "timer"
    ? `Your ${alert.label.trim() ? alert.label : ""} timer is done.`.replace("  ", " ")
    : `Reminder: ${alert.label}`;
