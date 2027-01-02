import "./polyfills";

/** The parts of Node the command runtime uses, as React Native can give them. */

const later = globalThis.setTimeout;
const cancel = globalThis.clearTimeout;

export function setTimeout(callback: () => void, ms: number) {
  return { id: later(callback, ms), unref() {} };
}

export function clearTimeout(timer: { id: ReturnType<typeof later> } | undefined): void {
  if (timer) cancel(timer.id);
}

interface Signal {
  aborted: boolean;
  cancel?: () => void;
  throwIfAborted(): void;
}

export class AbortController {
  signal: Signal = {
    aborted: false,
    throwIfAborted() {
      if (this.aborted) throw Error("Cancelled");
    },
  };
  abort(): void {
    this.signal.aborted = true;
    this.signal.cancel?.();
  }
}

export const timers = {
  setTimeout(ms: number, _value: undefined, { signal }: { signal: Signal }): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = later(resolve, ms);
      signal.cancel = () => {
        cancel(timer);
        reject(Error("Cancelled"));
      };
    });
  },
};

export const Buffer = { byteLength: (text: string) => new TextEncoder().encode(text).length };

/** Event and stream ids only have to be unique, not secret. */
export const randomUUID = (): string =>
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
