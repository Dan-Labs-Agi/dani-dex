import { Adpcm, FRAME_BYTES, FRAME_SAMPLES } from "./audio";

/** CTRL telemetry can stay healthy while the audio characteristic has stalled. */
export class MicWatch {
  private last: number | null = null;

  enable(now: number): void {
    if (this.last === null) this.last = now;
  }

  disable(): void {
    this.last = null;
  }

  frame(now: number): void {
    if (this.last !== null) this.last = now;
  }

  stalled(now: number): boolean {
    return this.last !== null && now - this.last >= 4_000;
  }
}

const MAX_GAP = 250; // five seconds; larger jumps start a new timeline
const MAX_SILENCE = 5;

const sequence = (packet: Uint8Array) => (packet[0] as number) | ((packet[1] as number) << 8);

/** Hold at most one reordered successor and the two possible reboot frames. */
export class GlassesMic {
  private readonly decoder = new Adpcm();
  private readonly pcm = new Int16Array(FRAME_SAMPLES);
  private readonly silence = new Int16Array(MAX_SILENCE * FRAME_SAMPLES);
  private last = -1;
  private pending: Uint8Array | null = null;
  private restartZero: Uint8Array | null = null;
  private restartNext: Uint8Array | null = null; // 1, or 2 arriving ahead of 1
  packets = 0;
  lost = 0;
  malformed = 0;

  /** `audio` gets buffers that are reused: copy what must be kept. */
  constructor(
    private readonly audio: (pcm: Int16Array, count: number) => void,
    private readonly onDecodedFrame?: () => void,
  ) {}

  get waiting(): boolean {
    return this.pending !== null || this.restartZero !== null || this.restartNext !== null;
  }

  get heldSequence(): number {
    return this.pending ? sequence(this.pending) : -1;
  }

  reset(): void {
    this.restart();
    this.packets = 0;
    this.lost = 0;
    this.malformed = 0;
  }

  restart(): void {
    this.pending = null;
    this.clearCandidates();
    this.last = -1;
  }

  private clearCandidates(): void {
    this.restartZero = null;
    this.restartNext = null;
  }

  private acceptRestart(zero: Uint8Array, next: Uint8Array): void {
    this.restart();
    this.deliver(zero);
    this.deliver(next);
  }

  receive(packet: Uint8Array): boolean {
    if (packet.length !== FRAME_BYTES || (packet[4] as number) > 88) {
      this.malformed++;
      return false;
    }
    const seq = sequence(packet);
    // Either 0/1 or 0/2 can be late after wrap. Let the old timeline continue
    // until the original deadline unless all three opening frames arrive.
    if (this.last >= 3 && this.last <= MAX_GAP) {
      const zero = this.restartZero;
      if (seq === 0) {
        if (zero) return false;
        this.restartZero = packet;
        return true;
      }
      if (seq === 1 || (seq === 2 && zero)) {
        const next = this.restartNext;
        if (!next) {
          this.restartNext = packet;
          return true;
        }
        if (!zero || seq === sequence(next)) return false;
        this.acceptRestart(zero, seq === 1 ? packet : next);
        this.deliver(seq === 2 ? packet : next);
        return true;
      }
    }
    if (this.last !== -1) {
      const distance = (seq - this.last) & 0xffff;
      if (distance === 0 || distance >= 65536 - MAX_GAP) return false;
      const held = this.pending;
      if (distance === 2 && held) return false;
      this.clearCandidates();
      if (distance === 1) {
        this.deliver(packet);
        this.releasePending();
        return true;
      }
      // The held successor closes the first gap; measure the next gap from it.
      const ahead = held ? (seq - sequence(held)) & 0xffff : distance;
      if (ahead > MAX_GAP + 1) {
        this.restart();
      } else {
        if (held) this.releasePending();
        if (ahead === 2) {
          this.pending = packet;
          return true;
        }
      }
    }
    this.deliver(packet);
    return true;
  }

  releasePending(): void {
    // Without a continuation, retain the two-packet reboot heuristic. A lone
    // candidate expires without advancing the decoder or the watchdog.
    const zero = this.restartZero;
    const next = this.restartNext;
    if (zero && next) {
      this.acceptRestart(zero, next);
      return;
    }
    this.clearCandidates();
    const packet = this.pending;
    if (!packet) return;
    this.pending = null;
    this.deliver(packet);
  }

  private deliver(packet: Uint8Array): void {
    const seq = sequence(packet);
    const gap = (seq - this.last - 1) & 0xffff;
    // Larger jumps are discontinuities. Never synthesize more than 100 ms of silence.
    if (this.last !== -1 && gap >= 1 && gap <= MAX_GAP) {
      this.lost += gap;
      if (gap <= MAX_SILENCE) this.audio(this.silence, gap * FRAME_SAMPLES);
    }
    this.last = seq;
    this.packets++;
    this.decoder.decodePacket(packet, this.pcm);
    this.onDecodedFrame?.();
    this.audio(this.pcm, FRAME_SAMPLES);
  }
}
