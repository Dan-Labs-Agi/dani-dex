/** Shared by the glasses tests: packets as the glasses build them, and a repeatable random source. */
import { type Adpcm, HEADER_BYTES } from "./audio";

/** A packet as the glasses or the speaker link build it: the codec state, then the audio. */
export function encodePacket(codec: Adpcm, packet: Uint8Array, sequence: number, pcm: Int16Array): void {
  packet[0] = sequence;
  packet[1] = sequence >> 8;
  packet[2] = codec.pred;
  packet[3] = codec.pred >> 8;
  packet[4] = codec.index;
  packet.set(codec.encode(pcm, 0, pcm.length), HEADER_BYTES);
}

export const samples = (length: number, at: (i: number) => number) => Int16Array.from({ length }, (_, i) => at(i));
export const filled = (length: number, value: number) => new Int16Array(length).fill(value);

export function random(seed: number): (low: number, high: number) => number {
  let state = seed >>> 0;
  return (low, high) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return low + Math.floor((state / 2 ** 32) * (high - low));
  };
}
