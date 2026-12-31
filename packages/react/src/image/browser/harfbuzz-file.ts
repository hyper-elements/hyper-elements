/**
 * HarfBuzz's WebAssembly file (hb.wasm) given to the copy Satori shapes text with. harfbuzzjs fetches it from beside
 * the page as its module is evaluated, takes no option for it, and keeps a failure for good: where the page's address
 * isn't the file's folder (a single-page app's nested route, a Worker made from a blob: URL) nothing could be drawn.
 *
 * So this module is evaluated just before Satori, as a file of its own in the build (tsup.config.ts): an entry's
 * imports are evaluated in order, before any of its own code. fetch() is wrapped while they are, and the one request
 * for hb.wasm gets a promise of the file, kept once it's loaded and checked (harfbuzz.ts); every other request goes
 * where it went. The wrapper is gone once HarfBuzz has asked, and at the latest as the entry's own code starts, so no
 * code of the app's runs under it. Where Satori or harfbuzzjs ran before this entry (the app imported it first, or a
 * bundler put it in a chunk of its own), HarfBuzz has asked already: it loads its own file, as without this.
 */
export interface HarfBuzzFile {
  /** The address HarfBuzz asked for, as it wrote it: none where it hasn't asked here. */
  asked?: string;
  /** The file, once it's given. HarfBuzz waits for it, so nothing is kept of a load that fails. */
  bytes: Promise<ArrayBuffer>;
  given?: boolean;
  give(bytes: ArrayBuffer): void;
}

const FILE = Symbol.for("hyper-elements.harfbuzz-file");

/** One for the page, whichever copy of this entry asks or gives: they share Satori, so its HarfBuzz too. */
export const file: HarfBuzzFile = ((globalThis as unknown as Record<symbol, HarfBuzzFile | undefined>)[FILE] ??= (() => {
  let give!: HarfBuzzFile["give"];
  const bytes = new Promise<ArrayBuffer>((resolve) => (give = resolve));
  return { bytes, give };
})());

const own = globalThis.fetch;
let answering = true;

const wrapper: typeof fetch = (input, init) => {
  if (!answering || typeof input !== "string" || !/(?:^|\/)hb\.wasm$/.test(input)) return Reflect.apply(own, globalThis, [input, init]);
  stopAnswering();
  file.asked = input;
  // Its type is what WebAssembly.instantiateStreaming() takes: with another, HarfBuzz would fetch the file again.
  return file.bytes.then((bytes) => new Response(bytes, { headers: { "Content-Type": "application/wasm" } }));
};

/** Puts fetch() back. Where something has wrapped it since, that stays, and this only passes requests on. */
export function stopAnswering(): void {
  answering = false;
  if (globalThis.fetch === wrapper) globalThis.fetch = own;
}

try {
  if (typeof own === "function") globalThis.fetch = wrapper;
} catch {
  // A page whose fetch can't be replaced: HarfBuzz loads its own file, as without this.
}
