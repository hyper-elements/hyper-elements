/**
 * What the image entry uses of Node's Buffer, for a browser: bytes to base64 and back (a font given as a data: URI, an
 * image's file as one). The browser build gives it to the entry's code in place of the global (tsup.config.ts's
 * `inject`), so the code is the Node builds' and they don't change.
 */
const CHUNK = 0x8000;

class Bytes extends Uint8Array {
  override toString(encoding?: string): string {
    if (encoding !== "base64") return new TextDecoder().decode(this);
    let binary = "";
    for (let i = 0; i < this.length; i += CHUNK) binary += String.fromCharCode(...this.subarray(i, i + CHUNK));
    return btoa(binary);
  }
}

export const Buffer = {
  from(value: string | ArrayBuffer | ArrayLike<number>, encoding?: string): Bytes {
    if (typeof value !== "string") return new Bytes(value instanceof ArrayBuffer ? new Uint8Array(value) : value);
    if (encoding !== "base64") return new Bytes(new TextEncoder().encode(value));
    const binary = atob(value);
    const bytes = new Bytes(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  },
};
