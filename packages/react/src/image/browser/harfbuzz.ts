/**
 * loadHarfBuzz(): HarfBuzz's WebAssembly file, hb.wasm, loaded as resvg's is (resvg.ts), for the copy Satori shapes
 * text with (harfbuzz-file.ts). The file is checked before HarfBuzz gets it, so one that doesn't load is said by its
 * name and address, and loading it again works, with no reload of the page.
 */
import { file, stopAnswering } from "./harfbuzz-file";
import { ElementsError } from "@hyper-elements/react";

// The entry's imports are evaluated by now, Satori among them.
stopAnswering();

type Source = string | URL | Request | Response | ArrayBuffer | ArrayBufferView;

const problem = (message: string, fix = "await loadHarfBuzz(hbWasmUrl), with loadHarfBuzz from @hyper-elements/react/image/browser: harfbuzzjs/hb.wasm, served by your app", cause?: unknown) => {
  const error = new ElementsError([{ code: "image/engine", severity: "error", message: `HarfBuzz's WebAssembly file, hb.wasm, which Satori shapes text with, ${message}`, path: "root", fix }]);
  return cause === undefined ? error : Object.assign(error, { cause });
};
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** An address as the page reads it: as it was given where it can't be read (a path, in a Worker made from a blob: URL). */
function shown(address: string): string {
  try {
    return new URL(address, typeof document === "undefined" ? globalThis.location?.href : document.baseURI).href;
  } catch {
    return address;
  }
}

/** The file's bytes, its own copy, checked to be HarfBuzz's: what's given to HarfBuzz is kept for good. */
async function read(source: Source | Promise<Source>): Promise<ArrayBuffer> {
  let from = "given to loadHarfBuzz()";
  let given: Source;
  try {
    given = await source;
    if (typeof given === "string" || given instanceof URL || (typeof Request === "function" && given instanceof Request)) {
      from = `at ${shown(given instanceof Request ? given.url : String(given))}`;
      given = await fetch(given, { credentials: "same-origin" });
    }
  } catch (error) {
    throw problem(`couldn't be fetched (${from}): ${reason(error)}`, undefined, error);
  }
  let bytes: ArrayBuffer;
  if (given instanceof Response) {
    if (given.url) from = `at ${given.url}`;
    if (!given.ok) throw problem(`couldn't be fetched (${from}): the server answered ${given.status}`);
    try {
      bytes = await given.arrayBuffer();
    } catch (error) {
      throw problem(`couldn't be read (${from}): ${reason(error)}`, undefined, error);
    }
  } else if (given instanceof ArrayBuffer) bytes = given.slice(0);
  else if (ArrayBuffer.isView(given)) bytes = new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice().buffer;
  else throw problem(`is given to loadHarfBuzz() as its URL, a fetch() of it or its bytes, not ${given === null ? "null" : typeof given === "object" ? `a ${Object.prototype.toString.call(given).slice(8, -1)}` : String(given)}`);
  // "\0asm", as every WebAssembly file starts. A single-page app's server answers any address with the app's page.
  if (new TextDecoder("latin1").decode(bytes.slice(0, 4)) !== "\0asm") throw problem(`isn't a WebAssembly file (${from}): ${given instanceof Response ? `the server answered with ${given.headers.get("Content-Type") ?? "something else"}` : "its bytes are something else"}`);
  let module: WebAssembly.Module;
  try {
    module = await WebAssembly.compile(bytes);
  } catch (error) {
    throw problem(`couldn't be compiled (${from}): ${reason(error)}`, undefined, error);
  }
  if (!WebAssembly.Module.exports(module).some((exported) => exported.name === "hb_shape")) throw problem(`is another WebAssembly file (${from}), not HarfBuzz's`);
  return bytes;
}

/** The app's loadHarfBuzz(), the last one's error where it failed, and a drawing's own load where the app made none. */
let loading: Promise<void> | undefined;
let failed: unknown;
let trying: Promise<void> | undefined;

const load = async (source: Source | Promise<Source>) => {
  file.give(await read(source));
  file.given = true;
};

/**
 * Loads HarfBuzz's WebAssembly file (`harfbuzzjs/hb.wasm`, which your app serves) for the text Satori draws: its URL, a
 * `fetch()` of it or its bytes. Once is enough: a later call waits for the first, and one after a call that failed
 * tries again. Without it, the first drawing fetches `hb.wasm` from beside the page (or the Worker's script).
 *
 *   await loadHarfBuzz(hbWasmUrl); // harfbuzzjs/hb.wasm, of the version satori installs
 *
 * This entry has to run before satori and harfbuzzjs: an app that imports satori itself imports this first, and one
 * that splits its packages keeps the three in one chunk.
 */
export function loadHarfBuzz(wasm: Source | Promise<Source>): Promise<void> {
  if (file.given) return Promise.resolve();
  return (loading ??= load(wasm).then(
    () => {
      failed = undefined;
    },
    (error: unknown) => {
      // Not loaded: a later call tries again, and a drawing before it says why there's none.
      loading = undefined;
      failed = error;
      throw error;
    }
  ));
}

/** Before Satori draws: HarfBuzz's file, loaded. Each drawing tries again where the last one couldn't load it. */
export async function harfBuzzLoaded(): Promise<void> {
  // HarfBuzz never asked here: satori ran before this entry, so it loaded the file itself, or not.
  if (file.given || file.asked === undefined) return;
  if (loading) return loading;
  if (failed !== undefined) throw failed;
  await (trying ??= load(file.asked).finally(() => (trying = undefined)));
}

/** What Satori threw, said of hb.wasm where HarfBuzz couldn't start ("Aborted(…)", as Emscripten says it). */
export function ofHarfBuzz(error: unknown): unknown {
  if (!/^Aborted\(/.test(reason(error))) return error;
  return file.asked === undefined
    ? problem(`couldn't be loaded from beside the page, where HarfBuzz looks if satori or harfbuzzjs runs before @hyper-elements/react/image/browser (loadHarfBuzz() can't give it its file then): ${reason(error)}`, "import @hyper-elements/react/image/browser before satori, and keep it, satori and harfbuzzjs in one chunk where your bundler splits them; or serve hb.wasm beside the page", error)
    : problem(`isn't one this version of satori can use: ${reason(error)}`, "give loadHarfBuzz() the hb.wasm of the harfbuzzjs version satori installs, then reload the page", error);
}
