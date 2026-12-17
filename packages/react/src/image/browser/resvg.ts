/**
 * resvg for a browser: its WebAssembly build (@resvg/resvg-wasm) where Node draws with its native addon
 * (@resvg/resvg-js). The browser build of the image entry (src/image/browser/index.ts) takes this module for every
 * import of @resvg/resvg-js, the core's adapter's included (tsup.config.ts), so the code that draws is the same.
 *
 * Its module is loaded once, by loadResvg(), before anything is drawn: a browser has no file system to read it from.
 */
import { initWasm, Resvg as WasmResvg } from "@resvg/resvg-wasm";
import { ElementsError } from "@hyper-elements/react";

type Options = ConstructorParameters<typeof WasmResvg>[1] & { font?: { loadSystemFonts?: boolean } };

let loading: Promise<void> | undefined;
let loaded = false;

/**
 * Loads resvg's WebAssembly module, from its file (`@resvg/resvg-wasm/index_bg.wasm`, which your app serves): a URL, a
 * `fetch()` of it, its bytes or a compiled `WebAssembly.Module`. Once is enough: a later call waits for the first.
 *
 *   await loadResvg(fetch(resvgWasmUrl));
 *
 * `resvgWasmUrl` is where your app serves the file. A bundler gives it: in Vite,
 * `import resvgWasmUrl from "@resvg/resvg-wasm/index_bg.wasm?url"`; in webpack 5,
 * `new URL("@resvg/resvg-wasm/index_bg.wasm", import.meta.url)`; with esbuild, its `file` loader. With none, copy the
 * file to your app's public folder and give its path.
 */
export function loadResvg(wasm: Parameters<typeof initWasm>[0]): Promise<void> {
  loading ??= initWasm(wasm).then(
    () => {
      loaded = true;
    },
    (error: unknown) => {
      // Loaded already, by the app's own initWasm(): resvg's module is one per page.
      if (/Already initialized/.test(String(error))) {
        loaded = true;
        return;
      }
      // Not loaded: a later call tries again.
      loading = undefined;
      throw error;
    }
  );
  return loading;
}

/** resvg-js's Resvg as the core's adapter makes it, drawn by the WebAssembly build. */
export class Resvg extends WasmResvg {
  constructor(svg: string | Uint8Array, options?: Options) {
    if (!loaded) {
      throw new ElementsError([
        {
          code: "image/engine",
          severity: "error",
          message: "resvg's WebAssembly module isn't loaded: in a browser, call loadResvg() with its file (@resvg/resvg-wasm/index_bg.wasm) before drawing",
          path: "root",
          fix: "await loadResvg(fetch(resvgWasmUrl)), with loadResvg from @hyper-elements/react/image/browser",
        },
      ]);
    }
    // A browser has no system fonts to load, and the WebAssembly build has no option for them.
    const { font, ...rest } = options ?? {};
    const { loadSystemFonts: _none, ...fontRest } = font ?? {};
    super(svg, { ...rest, ...(Object.keys(fontRest).length ? { font: fontRest } : {}) });
  }
}
