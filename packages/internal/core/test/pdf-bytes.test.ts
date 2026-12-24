/** Base64 encoding and SHA-256 digests: native paths and pure-JS fallbacks agree with Node's Buffer and crypto. */
import { createHash } from "node:crypto";
import { base64, digest, nativeBase64 } from "../src/pdf/bytes";

/** Deterministic bytes of any length, covering every byte value. */
function sample(length: number, seed = 1): Uint8Array {
  const out = new Uint8Array(length);
  let state = seed;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = state >>> 24;
  }
  return out;
}

const LENGTHS = [0, 1, 2, 3, 63, 64, 65, 100_003];
const backing = sample(2048, 42);
const cases: Array<[string, Uint8Array]> = [
  ...LENGTHS.map((n): [string, Uint8Array] => [`${n} bytes`, sample(n, n + 7)]),
  ["subarray with offset", backing.subarray(17, 17 + 1003)],
];

// Precomputed with Node's Buffer and crypto before any test stubs globals away.
const expected = cases.map(([label, bytes]) => ({
  label,
  bytes,
  b64: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64"),
  sha: createHash("sha256").update(bytes).digest("hex"),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pdf bytes", () => {
  it("reports nativeBase64 as true where Buffer is available", () => {
    expect(nativeBase64).toBe(true);
  });

  it("base64() matches Buffer for all lengths and a subarray with an offset", () => {
    for (const { label, bytes, b64 } of expected) {
      expect(base64(bytes), label).toBe(b64);
    }
  });

  it("base64() matches Buffer with globalThis.Buffer stubbed away", () => {
    vi.stubGlobal("Buffer", undefined);
    for (const { label, bytes, b64 } of expected) {
      expect(base64(bytes), label).toBe(b64);
    }
  });

  it("base64() uses bytes.toBase64() when globalThis.Buffer is absent and toBase64 is present", () => {
    vi.stubGlobal("Buffer", undefined);
    const bytes = sample(19, 3);
    const toBase64 = vi.fn().mockReturnValue("from-toBase64");
    Object.defineProperty(bytes, "toBase64", { value: toBase64 });
    expect(base64(bytes)).toBe("from-toBase64");
    expect(toBase64).toHaveBeenCalledTimes(1);
  });

  it("digest() matches node:crypto for all lengths and a subarray with an offset", async () => {
    for (const { label, bytes, sha } of expected) {
      expect(await digest(bytes), label).toBe(sha);
    }
  });

  it("digest() falls back to sha256() with globalThis.crypto stubbed away", async () => {
    vi.stubGlobal("crypto", undefined);
    for (const { label, bytes, sha } of expected) {
      expect(await digest(bytes), label).toBe(sha);
    }
  });

  it("digest() falls back to sha256() when crypto.subtle.digest throws", async () => {
    const failing = vi.fn().mockRejectedValue(new TypeError("cross-realm buffer"));
    vi.stubGlobal("crypto", { subtle: { digest: failing } });
    for (const { label, bytes, sha } of expected) {
      expect(await digest(bytes), label).toBe(sha);
    }
    expect(failing).toHaveBeenCalledTimes(expected.length);
  });
});
