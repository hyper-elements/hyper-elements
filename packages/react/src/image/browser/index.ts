/**
 * The image entry for a browser, `@hyper-elements/react/image/browser`: what `@hyper-elements/react/image` exports,
 * drawn with resvg's WebAssembly build (@resvg/resvg-wasm) where Node's entry draws with its native addon. The same
 * design gives the same pixels. Load its two WebAssembly files once, before anything is drawn:
 *
 *   import { emailImages, loadHarfBuzz, loadResvg, renderImage } from "@hyper-elements/react/image/browser";
 *   await loadResvg(fetch(resvgWasmUrl)); // @resvg/resvg-wasm/index_bg.wasm, served by your app
 *   await loadHarfBuzz(hbWasmUrl); // harfbuzzjs/hb.wasm, served by your app
 *
 * Its peers are satori and @resvg/resvg-wasm. Without loadHarfBuzz(), hb.wasm is fetched from beside the page (or the
 * Worker's script) at the first drawing. Node's entry and its builds are unchanged by this one.
 */
// First: what it imports first is evaluated before Satori (harfbuzz-file.ts).
export { loadHarfBuzz } from "./harfbuzz";
export * from "../index";
export { loadResvg } from "./resvg";
