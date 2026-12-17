/**
 * The Buffer that /image/browser's build gives the image entry in place of Node's (src/image/browser/buffer.ts), held
 * to Node's own here: a font's base64 to its bytes, and an image's bytes to base64, the two the entry uses, and the
 * rest of what the stand-in takes. test/image/browser/browser-entry.test.ts draws with it in Chromium.
 */
import { Buffer as Stand } from "../../src/image/browser/buffer";

const bytes = (length: number, seed: number) => Uint8Array.from({ length }, (_, i) => (i * 31 + seed) % 256);

describe("/image/browser's Buffer", () => {
  it("reads base64 to the bytes Node's Buffer reads", () => {
    for (const data of [bytes(0, 0), bytes(1, 7), bytes(2, 9), bytes(3, 11), bytes(257, 3)]) {
      const base64 = Buffer.from(data).toString("base64");
      expect([...Uint8Array.from(Stand.from(base64, "base64"))]).toEqual([...Buffer.from(base64, "base64")]);
    }
  });

  it("writes bytes as the base64 Node's Buffer writes, past one chunk of the conversion too", () => {
    // 0x8000 bytes go to String.fromCharCode() at a time: lengths on each side of one chunk and of two.
    for (const length of [0, 1, 2, 3, 0x7fff, 0x8000, 0x8001, 0x10001]) {
      const data = bytes(length, length);
      expect(Stand.from(data).toString("base64")).toBe(Buffer.from(data).toString("base64"));
    }
  });

  it("takes an ArrayBuffer, a list of numbers, and text as UTF-8, as Node's Buffer does", () => {
    const data = bytes(40, 5);
    expect([...Stand.from(data.buffer)]).toEqual([...data]);
    expect([...Stand.from([0, 255, 128])]).toEqual([0, 255, 128]);
    const text = "Café ☕ 日本";
    expect([...Stand.from(text)]).toEqual([...Buffer.from(text)]);
    expect(Stand.from(text).toString()).toBe(text);
    expect(Stand.from(Buffer.from(text)).toString("utf8")).toBe(text);
  });
});
