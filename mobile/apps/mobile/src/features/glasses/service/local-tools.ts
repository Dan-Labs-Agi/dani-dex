import { type Alert, type AlertStore, cancelAlerts, sortedAlerts } from "./alerts";
import { englishWeekday, isoMinute, parseTime, parseWhen, weekdayTime } from "./dates";
import type { FunctionDeclaration, ToolArgs, ToolResult } from "./voice-session";

export interface Note {
  text: string;
  saved: string;
}

export interface LocalToolsOptions {
  alerts: AlertStore;
  notes: { read(): Note[]; write(notes: Note[]): void };
  /** Wall clock, epoch milliseconds. */
  now: () => number;
  timeZone: () => string;
  setAlarmClock: ((hour: number, minute: number, label: string) => Promise<void>) | null;
  log: (text: string) => void;
}

const prop = (type: string, description: string) => ({ type, description });

const fn = (
  name: string,
  description: string,
  properties?: Record<string, { type: string; description: string }>,
  required: string[] = [],
): FunctionDeclaration => ({
  name,
  description,
  ...(properties ? { parameters: { type: "OBJECT", properties, ...(required.length > 0 ? { required } : {}) } } : {}),
});

export const LOCAL_DECLARATIONS: FunctionDeclaration[] = [
  fn(
    "get_current_time",
    "Current local date, time, weekday and time zone. Use it to work out times like 'tomorrow at 6'.",
  ),
  fn(
    "set_timer",
    "Start a countdown timer. When it ends the glasses chime and say it's done.",
    {
      seconds: prop("INTEGER", "Timer length in seconds (e.g. 600 for 10 minutes)."),
      label: prop("STRING", "Optional short name, e.g. 'pasta'."),
    },
    ["seconds"],
  ),
  fn(
    "set_reminder",
    "Remind the user of something at a time: the glasses chime and speak the reminder, and the phone shows a notification. " +
      "Give either minutes_from_now or time.",
    {
      text: prop("STRING", "What to remind, e.g. 'call Mom'."),
      minutes_from_now: prop("INTEGER", "Minutes from now, for 'in 20 minutes'."),
      time: prop("STRING", "Local time, ISO like 2026-11-17T18:00, or just 18:00 for the next 6 pm."),
    },
    ["text"],
  ),
  fn("list_timers_and_reminders", "List the timers and reminders that are still waiting, with time left."),
  fn(
    "cancel_timer_or_reminder",
    "Cancel timers or reminders by name or id, or 'all'.",
    {
      which: prop("STRING", "Label words like 'pasta', an id number, or 'all'."),
      kind: prop("STRING", "Optional: 'timer' or 'reminder'."),
    },
    ["which"],
  ),
  fn(
    "set_alarm",
    "Set a wake-up alarm in the phone's Clock app (it rings on the phone even if this app is closed).",
    { time: prop("STRING", "24-hour local time, e.g. 07:00."), label: prop("STRING", "Optional label.") },
    ["time"],
  ),
  fn(
    "save_note",
    "Remember something for the user, e.g. 'parked on level 3' or 'Wi-Fi password is on the fridge'.",
    { text: prop("STRING", "The note.") },
    ["text"],
  ),
  fn("get_notes", "Read back the user's saved notes, newest first."),
  fn(
    "delete_notes",
    "Delete saved notes containing some words, or 'all'.",
    { which: prop("STRING", "Words in the note, or 'all'.") },
    ["which"],
  ),
];

export const LOCAL_NAMES = new Set(LOCAL_DECLARATIONS.map((declaration) => declaration.name));

function text(args: ToolArgs, key: string): string {
  const value = args[key];
  if (value == null) throw new Error(`No value for ${key}`);
  return String(value);
}

const optional = (args: ToolArgs, key: string) => (args[key] == null ? "" : String(args[key]));

function integer(args: ToolArgs, key: string): number {
  const value = Number(text(args, key));
  if (!Number.isFinite(value)) throw new Error(`Value ${key} is not a number`);
  return Math.trunc(value);
}

/** Things Dani can do on the phone itself: time, timers, reminders, alarms, notes. */
export class LocalTools {
  constructor(private readonly options: LocalToolsOptions) {}

  async run(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      switch (name) {
        case "get_current_time":
          return this.currentTime();
        case "set_timer":
          return this.setTimer(integer(args, "seconds"), optional(args, "label"));
        case "set_reminder":
          return this.setReminder(args);
        case "list_timers_and_reminders":
          return this.listAlerts();
        case "cancel_timer_or_reminder":
          return this.cancel(text(args, "which"), optional(args, "kind").trim() ? optional(args, "kind") : null);
        case "set_alarm":
          return await this.setAlarm(text(args, "time"), optional(args, "label"));
        case "save_note":
          return this.saveNote(text(args, "text"));
        case "get_notes":
          return { notes: this.options.notes.read().slice(0, 20) };
        case "delete_notes":
          return this.deleteNotes(text(args, "which"));
        default:
          return { error: `unknown function ${name}` };
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message || error.name : String(error) };
    }
  }

  private currentTime(): ToolResult {
    const now = new Date(this.options.now());
    return { now: isoMinute(now), weekday: englishWeekday(now), time_zone: this.options.timeZone() };
  }

  private clock(at: number): string {
    return weekdayTime(new Date(at));
  }

  private left(at: number): string {
    const s = Math.max(0, Math.floor((at - this.options.now()) / 1000));
    if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
    if (s >= 60) return `${Math.floor(s / 60)} min ${s % 60} s`;
    return `${s} s`;
  }

  private setTimer(seconds: number, label: string): ToolResult {
    if (seconds < 1 || seconds > 86_400) throw new Error("Timer must be between 1 second and 24 hours.");
    const alert = this.options.alerts.add("timer", label, this.options.now() + seconds * 1000);
    this.options.log(`Timer set: ${label.trim() ? label : "timer"} for ${this.left(alert.at)}`);
    return { ok: true, id: alert.id, ends_at: this.clock(alert.at), label };
  }

  private setReminder(args: ToolArgs): ToolResult {
    const what = text(args, "text");
    const now = this.options.now();
    let at: number;
    if (args.minutes_from_now != null) at = now + integer(args, "minutes_from_now") * 60_000;
    else if (optional(args, "time").trim()) {
      const time = optional(args, "time");
      const parsed = parseWhen(time, now);
      if (parsed === null) {
        throw new Error(`Couldn't understand the time '${time}'. Use 2026-11-17T18:00 or 18:00.`);
      }
      at = parsed;
    } else throw new Error("Say when: minutes_from_now or time.");
    if (at <= now) throw new Error("That time has already passed.");
    const alert = this.options.alerts.add("reminder", what, at);
    this.options.log(`Reminder set: "${what}" at ${this.clock(at)}`);
    return { ok: true, id: alert.id, at: this.clock(at), in: this.left(at) };
  }

  private listAlerts(): ToolResult {
    return {
      waiting: sortedAlerts(this.options.alerts).map((a: Alert) => ({
        id: a.id,
        kind: a.kind,
        label: a.label,
        at: this.clock(a.at),
        time_left: this.left(a.at),
      })),
    };
  }

  private cancel(which: string, kind: string | null): ToolResult {
    const gone = cancelAlerts(this.options.alerts, which, kind);
    if (gone.length > 0) this.options.log(`Cancelled: ${gone.map((a) => `${a.kind} ${a.label}`.trim()).join(", ")}`);
    return { cancelled: gone.map((a) => `${a.kind} '${a.label}' at ${this.clock(a.at)}`) };
  }

  private async setAlarm(time: string, label: string): Promise<ToolResult> {
    const parsed = parseTime(time.trim());
    if (!parsed) throw new Error(`Text '${time.trim()}' could not be parsed as a time.`);
    const shown = `${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`;
    const { setAlarmClock } = this.options;
    if (!setAlarmClock) throw new Error("This phone does not let Dani set Clock alarms. Offer a reminder instead.");
    void setAlarmClock(parsed.hour, parsed.minute, label.trim() ? label : "Dani alarm").catch((error: unknown) =>
      this.options.log(`Alarm: ${error instanceof Error ? error.message : String(error)}`),
    );
    this.options.log(`Alarm set in the Clock app for ${shown}`);
    return { ok: true, time: shown, note: "Set in the phone's Clock app." };
  }

  private saveNote(note: string): ToolResult {
    const notes = [{ text: note, saved: this.clock(this.options.now()) }, ...this.options.notes.read()];
    this.options.notes.write(notes.slice(0, 100));
    this.options.log(`Note saved: ${note}`);
    return { ok: true };
  }

  private deleteNotes(which: string): ToolResult {
    const q = which.trim().toLowerCase();
    const notes = this.options.notes.read();
    const keep = q === "all" ? [] : notes.filter((note) => !note.text.toLowerCase().includes(q));
    this.options.notes.write(keep);
    const removed = notes.length - keep.length;
    this.options.log(`Notes deleted: ${removed}`);
    return { deleted: removed };
  }
}
