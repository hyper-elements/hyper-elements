// An app whose bundler puts harfbuzzjs in a chunk of its own (browser-entry.test.ts), as Vite 6 does with a chunk per
// package: it runs before /image/browser, even where satori is in the entry's chunk.
import * as harfbuzz from "harfbuzzjs";
import { drawWith } from "./in-browser.mjs";

// Both used, so a bundler keeps both.
globalThis.harfbuzzFirst = [harfbuzz, drawWith];
