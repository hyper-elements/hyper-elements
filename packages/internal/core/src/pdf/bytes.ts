/**
 * Bytes as base64 and as a SHA-256 digest, the same in Node, in a browser and in a Worker: what the react-pdf adapter
 * gives a font file as (a data: URI) and names it by, and what PDF output encodes images with. Uses the platform's own
 * Buffer, Uint8Array.prototype.toBase64 and Web Crypto where they're there, and plain JS where they're not, with no
 * Node imports so bundlers add no polyfill.
 */

const CHUNK = 0x8000;

/** The part of Node's Buffer we use, reached through globalThis so bundlers add no polyfill. */
type NodeBuffer = {
  from(arrayBuffer: ArrayBufferLike, byteOffset?: number, length?: number): { toString(encoding: "base64"): string };
};

/** The part of Web Crypto we use: subtle.digest("SHA-256", bytes). */
type SubtleCryptoLike = {
  digest(algorithm: "SHA-256", data: Uint8Array): Promise<ArrayBuffer>;
};

const nodeBuffer = (): NodeBuffer | undefined => {
  const buf = (globalThis as { Buffer?: unknown }).Buffer;
  return typeof buf === "function" && typeof (buf as { from?: unknown }).from === "function" ? (buf as unknown as NodeBuffer) : undefined;
};

const subtleCrypto = (): SubtleCryptoLike | undefined => {
  const subtle = (globalThis as { crypto?: { subtle?: unknown } }).crypto?.subtle;
  return subtle && typeof (subtle as { digest?: unknown }).digest === "function" ? (subtle as SubtleCryptoLike) : undefined;
};

/** Whether base64() uses a native encoder (Node's Buffer or Uint8Array.prototype.toBase64), fast enough not to cache. */
export const nativeBase64: boolean = Boolean(nodeBuffer() || typeof (Uint8Array.prototype as { toBase64?: unknown }).toBase64 === "function");

/** Bytes as base64. */
export function base64(bytes: Uint8Array): string {
  const buf = nodeBuffer();
  if (buf) return buf.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  const toBase64 = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (typeof toBase64 === "function") return toBase64.call(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

/** Bytes' SHA-256 digest in hex by Web Crypto, or undefined where it isn't there or refuses the buffer. */
export async function subtleDigest(bytes: Uint8Array): Promise<string | undefined> {
  const subtle = subtleCrypto();
  if (!subtle) return undefined;
  try {
    const out = new Uint8Array(await subtle.digest("SHA-256", bytes));
    let hex = "";
    for (let i = 0; i < out.length; i++) hex += HEX[out[i]];
    return hex;
  } catch {
    // subtle.digest refuses a SharedArrayBuffer's view and a typed array of another realm (as in Jest's jsdom).
    return undefined;
  }
}

/** Bytes' SHA-256 digest, in hex: by Web Crypto where it works, else sha256(). */
export async function digest(bytes: Uint8Array): Promise<string> {
  return (await subtleDigest(bytes)) ?? sha256(bytes);
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
  0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** Bytes' SHA-256 digest, in hex. */
export function sha256(message: Uint8Array): string {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const length = message.length;
  const padded = new Uint8Array((((length + 8) >> 6) + 1) << 6);
  padded.set(message);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((length * 8) / 2 ** 32));
  view.setUint32(padded.length - 4, (length * 8) >>> 0);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }
  return Array.from(h, (word) => word.toString(16).padStart(8, "0")).join("");
}

/**
 * A quick hash of a file's bytes (32-bit FNV-1a over all of them): what a cache kept by a buffer checks, so a buffer
 * written over with other bytes (one a server reuses) is encoded again, never given as the file it held before.
 */
export function fingerprint(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return (hash ^ bytes.length) >>> 0;
}
