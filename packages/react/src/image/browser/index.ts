/**
 * The image entry for a browser, `@hyper-elements/react/image/browser`: what `@hyper-elements/react/image` exports,
 * drawn with resvg's WebAssembly build (@resvg/resvg-wasm) where Node's entry draws with its native addon. The same
 * design gives the same pixels. Load resvg's module once, before anything is drawn:
 *
 *   import { emailImages, loadResvg, renderImage } from "@hyper-elements/react/image/browser";
 *   await loadResvg(fetch(resvgWasmUrl)); // @resvg/resvg-wasm/index_bg.wasm, served by your app
 *
 * Its peers are satori and @resvg/resvg-wasm. Satori loads harfbuzzjs's hb.wasm itself, from beside the page (or the
 * Worker's script): serve that file there too. Node's entry and its builds are unchanged by this one.
 */
export * from "../index";
export { loadResvg } from "./resvg";
