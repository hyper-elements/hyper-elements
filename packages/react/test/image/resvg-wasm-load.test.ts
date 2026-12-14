/**
 * loadResvg() loading resvg's WebAssembly module itself (src/image/browser/resvg.ts), in a test file of its own:
 * resvg's module loads once, and resvg-wasm.test.ts loads it with resvg's own initWasm() first.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadResvg, Resvg } from "../../src/image/browser/resvg";

const WASM = readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"));

describe("loadResvg()", () => {
  it("loads resvg's module once, for every call, and then draws", async () => {
    const first = loadResvg(WASM);
    expect(loadResvg(WASM)).toBe(first);
    await first;
    const png = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="5"/>').render();
    expect([png.width, png.height]).toEqual([3, 5]);
  });
});
