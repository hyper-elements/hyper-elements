/**
 * resvg for a browser (src/image/browser/resvg.ts, which /image/browser draws with), here in Node: drawing before
 * loadResvg() is an `image/engine` error that says what to call; a load that fails can be tried again; one the app made
 * itself with resvg's own initWasm() counts; and system fonts, which the WebAssembly build has no option for, are left
 * out. resvg-wasm-load.test.ts loads it with loadResvg() alone, in a module of its own (resvg's module loads once).
 * test/image/browser/browser-entry.test.ts draws with it in Chromium.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { initWasm } from "@resvg/resvg-wasm";
import { ElementsError } from "@hyper-elements/react";
import { loadResvg, Resvg } from "../../src/image/browser/resvg";

const WASM = readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"));
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="2"><rect width="4" height="2" fill="#ff0000"/></svg>';

describe("resvg's WebAssembly build, for /image/browser", () => {
  it("refuses to draw before loadResvg(), saying to call it", () => {
    let error: unknown;
    try {
      new Resvg(SVG);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ElementsError);
    const [said] = (error as ElementsError).diagnostics;
    expect([said!.code, said!.severity]).toEqual(["image/engine", "error"]);
    expect(said!.message).toContain("loadResvg()");
    expect(said!.fix).toContain("loadResvg(fetch(");
  });

  it("tries again after a load that failed, and takes one the app made itself", async () => {
    await expect(loadResvg(Uint8Array.of(0, 1, 2))).rejects.toThrow();
    expect(() => new Resvg(SVG)).toThrow(ElementsError);
    // The app loaded resvg's module itself: loadResvg() finds it loaded, and a later call waits for the same load.
    await initWasm(WASM);
    await loadResvg(WASM);
    await loadResvg(WASM);
    const png = new Resvg(SVG, { font: { loadSystemFonts: true, defaultFontFamily: "Liberation" } }).render();
    expect([png.width, png.height]).toEqual([4, 2]);
    expect([...png.asPng().subarray(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
  });
});
