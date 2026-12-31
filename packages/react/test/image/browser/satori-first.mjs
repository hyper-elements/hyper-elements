// An app that imports satori itself, before /image/browser (browser-entry.test.ts): HarfBuzz has asked for its file by
// the time the entry could give it one.
import satori from "satori";
import { drawWith } from "./in-browser.mjs";

// Both used, so a bundler keeps both (this package says its modules have no side effects).
globalThis.satoriFirst = [satori, drawWith];
