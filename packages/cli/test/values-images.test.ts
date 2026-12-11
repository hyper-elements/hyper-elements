/**
 * What a values file's images may load (values-images.ts): files inside its project, URLs on the public internet.
 * What the CLI does with them, drawn, is in drawn.test.ts.
 */
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { brotliCompressSync, deflateRawSync, deflateSync, gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { containedFile, fetchPublic, MAX_IMAGE_BYTES, projectOf, publicAddress, publicHost } from "../src/values-images";
import { WINDOWS } from "./helpers";

// A public host's answers, without a network: its address looked up, and the response its server sends.
const { lookup, request } = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", async (original) => ({ ...(await original<typeof import("node:dns/promises")>()), lookup }));
vi.mock("node:http", async (original) => ({ ...(await original<typeof import("node:http")>()), request }));
vi.mock("node:https", async (original) => ({ ...(await original<typeof import("node:https")>()), request }));

describe("an address on the public internet", () => {
  it("is a global one, not this machine's, a private network's, or a reserved one, written in IPv4 or IPv6", () => {
    for (const address of ["93.184.216.34", "8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001:82a::200e", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1", "2001:200::1"]) {
      expect([address, publicAddress(address)]).toEqual([address, true]);
    }
    for (const address of [
      "0.0.0.0",
      "0.1.2.3",
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "100.127.255.255",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "fe80::1",
      "fc00::1",
      "fd12:3456::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "::127.0.0.1",
      "64:ff9b::10.0.0.1",
      "64:ff9b::a00:1",
      "2002:a00:1::1",
      "2001:db8::1",
      "2001::1",
      "2001:2::1",
      "2001:20::1",
      "2001:1ff::1",
      "3fff::1",
      "3fff:fff::1",
      "fe80::1%lo0",
      "not an address",
    ]) {
      expect([address, publicAddress(address)]).toEqual([address, false]);
    }
  });

  it("is checked for a URL's host before anything is fetched: this machine, a literal address, another scheme, credentials", async () => {
    const why = async (url: string) => {
      const found = await publicHost(new URL(url));
      return "why" in found ? found.why : "public";
    };
    expect(await why("http://localhost:3000/a.png")).toMatch(/^localhost is this machine/);
    expect(await why("http://images.localhost/a.png")).toMatch(/^images\.localhost is this machine/);
    expect(await why("http://127.0.0.1:3000/a.png")).toMatch(/^127\.0\.0\.1 is a private or reserved address/);
    // Written short or in hex, as a browser reads it: the same address.
    expect(await why("http://0x7f.1/a.png")).toMatch(/^127\.0\.0\.1 is a private or reserved address/);
    expect(await why("http://[::1]:3000/a.png")).toMatch(/^::1 is a private or reserved address/);
    expect(await why("http://[::ffff:10.0.0.1]/a.png")).toMatch(/is a private or reserved address/);
    expect(await why("http://169.254.169.254/latest/meta-data/")).toMatch(/is a private or reserved address/);
    expect(await why("file:///etc/hosts")).toMatch(/http or https only, not file:/);
    expect(await why("https://user:secret@93.184.216.34/a.png")).toMatch(/credentials/);
    expect(await why("https://93.184.216.34/a.png")).toBe("public");
    expect(await why("https://[2606:4700:4700::1111]/a.png")).toBe("public");
  });
});

describe("a values file's URL, fetched", () => {
  const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  /** What fetchPublic() gives for an image its server sends with these headers and bytes. */
  const fetched = (headers: Record<string, string>, bytes: Buffer | Buffer[], limit?: number) => {
    lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]);
    request.mockImplementationOnce((_url, _options, answered) => {
      const response = Object.assign(Readable.from(Array.isArray(bytes) ? bytes : [bytes]), { statusCode: 200, headers, complete: true });
      return Object.assign(new EventEmitter(), { end: () => answered(response) });
    });
    return fetchPublic("https://images.example.com/art.svg", AbortSignal.timeout(5000), limit);
  };

  it("is given as its bytes before the server compressed it, as fetch() gives them", async () => {
    const type = { "content-type": "image/svg+xml" };
    for (const [encoding, bytes] of [
      [undefined, SVG],
      ["identity", SVG],
      ["gzip", gzipSync(SVG)],
      ["x-gzip", gzipSync(SVG)],
      ["br", brotliCompressSync(SVG)],
      ["deflate", deflateSync(SVG)],
      ["deflate", deflateRawSync(SVG)],
      ["deflate, gzip", gzipSync(deflateSync(SVG))],
    ] as const) {
      const answer = await fetched({ ...type, ...(encoding ? { "content-encoding": encoding } : {}) }, bytes);
      expect([encoding, answer], String(encoding)).toEqual([encoding, { body: new Uint8Array(SVG), type: "image/svg+xml" }]);
    }
    expect(await fetched({ ...type, "content-encoding": "compress" }, SVG)).toEqual({ failure: "the server compressed it as compress, which the CLI doesn't read" });
    expect(await fetched({ ...type, "content-encoding": "gzip" }, SVG)).toEqual({ failure: "the server said it's compressed as gzip, and it doesn't decompress" });
  });

  it("is read up to its limit, as sent and once decompressed: past it, it isn't held in memory", async () => {
    const type = { "content-type": "image/png" };
    const limit = 64 * 1024;
    const larger = { failure: `it's larger than ${limit} bytes, the most a values file's image may be` };
    const unpacked = { failure: `it decompresses to more than ${limit} bytes, the most a values file's image may be` };
    // At the limit, read; past it, as it arrives (in chunks), or as its length says before it's read.
    expect(await fetched(type, Buffer.alloc(limit), limit)).toEqual({ body: new Uint8Array(limit), type: "image/png" });
    expect(await fetched(type, [Buffer.alloc(limit / 2), Buffer.alloc(limit / 2), Buffer.alloc(1)], limit)).toEqual(larger);
    expect(await fetched({ ...type, "content-length": String(limit + 1) }, Buffer.alloc(1), limit)).toEqual(larger);
    // A few kilobytes that decompress to megabytes, in each coding, and twice over.
    const zeros = Buffer.alloc(8 * 1024 * 1024);
    for (const [encoding, bytes] of [
      ["gzip", gzipSync(zeros)],
      ["br", brotliCompressSync(zeros)],
      ["deflate", deflateSync(zeros)],
      ["deflate", deflateRawSync(zeros)],
      ["gzip, gzip", gzipSync(gzipSync(zeros))],
    ] as const) {
      expect(bytes.length, encoding).toBeLessThan(limit);
      const answer = await fetched({ ...type, "content-encoding": encoding }, bytes, limit);
      // (Its size, not its bytes, where it's read: a diff of megabytes isn't one to read.)
      expect([encoding, "body" in answer ? `${answer.body.length} bytes read` : answer]).toEqual([encoding, unpacked]);
    }
    // The default: 50 MB.
    expect(MAX_IMAGE_BYTES).toBe(50 * 1024 * 1024);
  });
});

describe("a values file's file", () => {
  const made = () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "hyper-elements-values-images-")));
    const project = join(root, "project");
    mkdirSync(join(project, "designs/art"), { recursive: true });
    mkdirSync(join(root, "project-evil"));
    writeFileSync(join(project, "package.json"), "{}");
    writeFileSync(join(project, "designs/art/a.png"), "a");
    writeFileSync(join(root, "canary.png"), "outside");
    writeFileSync(join(root, "project-evil/b.png"), "beside");
    return { root, project };
  };

  it("is its project's: the workspace's root, else the nearest folder with a package.json", () => {
    const { project } = made();
    expect(projectOf(join(project, "designs/art"))).toBe(project);
    writeFileSync(join(project, "pnpm-workspace.yaml"), "packages: []\n");
    mkdirSync(join(project, "packages/site"), { recursive: true });
    writeFileSync(join(project, "packages/site/package.json"), "{}");
    expect(projectOf(join(project, "packages/site"))).toBe(project);
  });

  it("is read inside the project only, its links followed, and a folder that only starts like it is outside", () => {
    const { root, project } = made();
    expect(containedFile(project, join(project, "designs/art/a.png"))).toEqual({ path: join(project, "designs/art/a.png") });
    expect(containedFile(project, join(root, "canary.png"))).toEqual({ why: "it leads out of the values file's project" });
    expect(containedFile(project, join(root, "project-evil/b.png"))).toEqual({ why: "it leads out of the values file's project" });
    expect(containedFile(project, `${join(project, "designs/art/a.png")}\0.png`)).toEqual({ why: "its path holds a NUL character" });
    // A file that isn't there: the path as given, for the read to say so.
    expect(containedFile(project, join(project, "designs/none.png"))).toEqual({ path: join(project, "designs/none.png") });
    if (WINDOWS) return;
    symlinkSync(join(root, "canary.png"), join(project, "designs/art/link.png"));
    expect(containedFile(project, join(project, "designs/art/link.png"))).toEqual({ why: "it links out of the values file's project" });
    symlinkSync(join(project, "designs/art/a.png"), join(project, "designs/inside.png"));
    expect(containedFile(project, join(project, "designs/inside.png"))).toEqual({ path: join(project, "designs/art/a.png") });
  });
});
