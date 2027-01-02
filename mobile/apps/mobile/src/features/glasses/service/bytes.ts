/** Byte helpers for audio that crosses the bridge as base64. Pure, so Node tests run them as they are. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const VALUES = (() => {
  const values = new Int8Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) values[ALPHABET.charCodeAt(i)] = i;
  return values;
})();

export function toBase64(bytes: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out.push(
      (ALPHABET[(n >> 18) & 63] as string) +
        ALPHABET[(n >> 12) & 63] +
        (b === undefined ? "=" : ALPHABET[(n >> 6) & 63]) +
        (c === undefined ? "=" : ALPHABET[n & 63]),
    );
  }
  return out.join("");
}

/** Throws on anything that is not base64. Line breaks are skipped. */
export function fromBase64(text: string): Uint8Array {
  const out = new Uint8Array((text.length * 3) >> 2);
  let buffer = 0;
  let bits = 0;
  let length = 0;
  let padded = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13) continue;
    if (code === 61) {
      padded = true;
      continue;
    }
    const value = code < 128 ? (VALUES[code] as number) : -1;
    if (value < 0 || padded) throw new Error("Invalid base64");
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[length++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, length);
}

/** Little-endian PCM16 to samples. */
export function pcmFromBytes(bytes: Uint8Array): Int16Array {
  const out = new Int16Array(bytes.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = (bytes[i * 2] as number) | ((bytes[i * 2 + 1] as number) << 8);
  return out;
}

export function pcmToBytes(pcm: Int16Array): Uint8Array {
  const out = new Uint8Array(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) {
    const sample = pcm[i] as number;
    out[i * 2] = sample & 0xff;
    out[i * 2 + 1] = (sample >> 8) & 0xff;
  }
  return out;
}

export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function utf8Text(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
