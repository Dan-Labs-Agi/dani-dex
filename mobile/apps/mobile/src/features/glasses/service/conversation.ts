/** Firmware replies in order, without turn IDs. Never have two gate-off requests outstanding. */
export const DUPLEX_TIMEOUT_MS = 3_500;

type Phase = "waitOn" | "on" | "waitOff" | "off" | "drainOff";

export class DuplexGate {
  private phase: Phase = "waitOn";
  private deadline = 0;
  private baseline = 0;
  private hasMic = false;

  get confirmed(): boolean {
    return this.phase === "off";
  }

  reset(): void {
    this.phase = "waitOn";
    this.deadline = 0;
    this.hasMic = false;
  }

  /** True means issue mic on + gate off, starting a new bounded prebuffer. */
  begin(now: number, packets: number): boolean {
    this.deadline = now + DUPLEX_TIMEOUT_MS;
    return this.requestOff(now, packets);
  }

  gateOn(now: number, packets: number): boolean {
    // Even a duplicate of the initial on must not discharge a cancelled turn's off.
    if (this.phase !== "waitOn") return false;
    this.phase = "on";
    return this.requestOff(now, packets);
  }

  private requestOff(now: number, packets: number): boolean {
    if (this.phase !== "on" || now >= this.deadline) return false;
    this.phase = "waitOff";
    this.baseline = packets;
    return true;
  }

  gateOff(): void {
    if (this.phase === "waitOff") this.phase = "off";
    else if (this.phase === "drainOff") this.phase = "waitOn";
  }

  audio(packets: number): boolean {
    if (this.phase !== "waitOff" && !this.confirmed) return false;
    // Gap-filling silence does not increment the decoded MIC packet counter.
    if (!this.hasMic) this.hasMic = packets !== this.baseline;
    return this.hasMic;
  }

  authorized(now: number): boolean {
    return this.confirmed && this.hasMic && now < this.deadline;
  }

  /** True means restore gate on. Cancelling while waiting for a barrier must not queue another. */
  end(): boolean {
    this.deadline = 0;
    this.hasMic = false;
    if (this.phase === "waitOff") this.phase = "drainOff";
    else if (this.phase === "off") this.phase = "waitOn";
    else return false;
    return true;
  }
}

export const SILENCE_MS = 30_000;

export type ConversationState = "disconnected" | "idle" | "standby" | "opening" | "live";
export type ButtonAction = "talk" | "interrupt" | "end";

const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value);

/** All transitions are serialized by the service. No local wake audio belongs to a cloud session. */
export class Conversation {
  state: ConversationState = "disconnected";
  handsFree = false;
  speaking = false;
  private downAt: number | null = null;
  private deadline = 0;
  private playbackDeadline = 0;
  private unplayedMs = 0;
  private silentTail = 0;
  private retry = 0;
  private awakeUntil = 0;

  get active(): boolean {
    return this.state === "opening" || this.state === "live";
  }

  get standby(): boolean {
    return this.state === "standby";
  }

  connected(): void {
    this.state = "idle";
    this.sleep();
  }

  /** A brief flap does not reset the backoff. A healthy link does. */
  stable(): void {
    this.retry = 0;
    this.awakeUntil = 0;
  }

  disconnected(userStopped: boolean): void {
    this.state = "disconnected";
    this.sleep();
    if (userStopped) {
      this.handsFree = false;
      this.stable();
    }
  }

  /** A series of failed attempts must not renew the CPU lock indefinitely. */
  retryAwakeMs(now: number): number {
    if (this.awakeUntil === 0) this.awakeUntil = now + 60_000;
    return Math.max(0, this.awakeUntil - now);
  }

  reconnectDelayMs(): number {
    const delay = Math.min(20_000, 1_000 << this.retry);
    if (this.retry < 5) this.retry++;
    return delay;
  }

  enableWake(enable: boolean): void {
    this.handsFree = enable && this.state !== "disconnected";
    if (!this.active || !enable) this.sleep();
  }

  buttonDown(now: number): void {
    if (this.state !== "disconnected" && this.downAt === null) this.downAt = now;
  }

  buttonUp(now: number): ButtonAction | null {
    const start = this.downAt;
    if (start === null) return null;
    this.downAt = null;
    if (now - start >= 1_500) return this.active ? "end" : null;
    return this.active ? "interrupt" : "talk";
  }

  begin(now: number, keyword: boolean): boolean {
    if (!this.standby && (keyword || this.state !== "idle")) return false;
    this.downAt = null;
    this.state = "opening";
    this.deadline = now + 12_000;
    return true;
  }

  ready(now: number): boolean {
    if (this.state !== "opening" || now >= this.deadline) return false;
    this.state = "live";
    this.deadline = now + SILENCE_MS;
    return true;
  }

  // Queued callbacks can run after silence expires but before the service's timeout handler.
  liveAt(now: number): boolean {
    return this.state === "live" && this.remaining(now) > 0;
  }

  speech(now: number, active: boolean): void {
    if (!this.liveAt(now)) return;
    this.speaking = active;
    this.deadline = Math.max(this.deadline, now + SILENCE_MS);
  }

  private backlog(queuedMs: number, bufferMs: number): number {
    return clamp(queuedMs, 0, 30_000) + clamp(bufferMs, 0, 8_000);
  }

  /** Track the last audible sample within the 16 kHz queue. */
  playback(now: number, samples: Int16Array, queuedMs: number, bufferMs: number): number {
    if (!this.liveAt(now)) return 0;
    const total = this.backlog(queuedMs, bufferMs);
    let last = samples.length - 1;
    while (last >= 0 && (samples[last] as number) <= 400 && (samples[last] as number) >= -400) last--;
    if (last >= 0) {
      this.silentTail = samples.length - 1 - last;
      this.unplayedMs = Math.max(0, total - Math.trunc(this.silentTail / 16));
      this.playbackDeadline = now + this.unplayedMs + SILENCE_MS;
    } else if (this.unplayedMs > 0) {
      this.silentTail += samples.length;
      this.playbackProgress(now, queuedMs, bufferMs);
    }
    return total;
  }

  playbackProgress(now: number, queuedMs: number, bufferMs: number): void {
    if (this.unplayedMs === 0 || !this.liveAt(now)) return;
    const left = Math.max(0, this.backlog(queuedMs, bufferMs) - Math.trunc(this.silentTail / 16));
    // Rebase only on evidence of drain. A repeated/stale buffer reading cannot renew the timer.
    if (left >= this.unplayedMs) return;
    this.unplayedMs = left;
    // An empty queue proves playback ended by now, not that it lasted until this poll.
    const projected = now + left + SILENCE_MS;
    this.playbackDeadline = left === 0 ? Math.min(this.playbackDeadline, projected) : projected;
  }

  private clearPlayback(): void {
    this.unplayedMs = 0;
    this.playbackDeadline = 0;
  }

  interrupted(now: number): void {
    if (!this.liveAt(now)) return;
    this.clearPlayback();
    this.deadline = now + SILENCE_MS;
  }

  remaining(now: number): number {
    if (this.speaking) return SILENCE_MS;
    if (this.active) return Math.max(0, Math.max(this.deadline, this.playbackDeadline) - now);
    return 0;
  }

  sleep(): void {
    this.downAt = null;
    this.speaking = false;
    this.clearPlayback();
    if (this.state !== "disconnected") this.state = this.handsFree ? "standby" : "idle";
  }
}
