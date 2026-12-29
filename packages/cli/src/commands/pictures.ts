/**
 * An Email's pictures (each Canvas in it, and each Svg on its own): PNG files its HTML links to under a URL, drawn by
 * the project's `@hyper-elements/react/image` (`emailImages()`, and so its `satori` and `@resvg/resvg-js`) with the fonts
 * and images `templateAssets()` lists for them, loaded as a Canvas's are (assets.ts).
 *
 * An Email is rendered as it is first: only one with pictures (render()'s `email/canvas-assets`) loads the image entry.
 */
import { loadAssets, offlineFailure } from "../assets";
import type { Diagnostic, PictureFile } from "../protocol";
import { loadEntry } from "./render";
import { cliDiagnostic, elementsErrorDiagnostics, type CommandResult, type TemplateContext } from "./shared";

/**
 * Where `preview` and `check --rendered` link an Email's pictures where no URL is given. `preview` writes each file
 * beside its previews and links it there, as `BESIDE`: as long, since the previews mark each block by its offset in
 * the email's HTML.
 */
export const STAND_IN_URL = "http://a/";
export const BESIDE = "./assets/";

/** What render()'s `assets` takes. */
export interface PictureAssets {
  baseUrl: string;
  draw: unknown;
}

/**
 * On render()'s `assets` where the CLI links the pictures under a URL of its own (the stand-in, dev's server): not
 * where the files will be hosted, so render() holds no host to the template's image domains.
 */
const STAND_IN = Symbol.for("hyper-elements.assets-stand-in");

type Made = { assets: PictureAssets; diagnostics: Diagnostic[] } | { failed: CommandResult };

/** Each template's drawers, by URL: `dev` renders an Email and its previews with one. */
const made = new WeakMap<TemplateContext, Map<string, Promise<Made>>>();

/** Whether an error is render()'s, for an Email whose pictures need `assets`. */
export function needsPictures(error: unknown): boolean {
  return !!elementsErrorDiagnostics(error)?.some((d) => d.code === "email/canvas-assets");
}

/** What an Email's pictures are drawn with and linked under, or why they can't be: made once per template and URL. */
export function pictureAssets(context: TemplateContext, baseUrl: string): Promise<Made> {
  let byUrl = made.get(context);
  if (!byUrl) made.set(context, (byUrl = new Map()));
  let found = byUrl.get(baseUrl);
  if (!found) byUrl.set(baseUrl, (found = makeAssets(context, baseUrl)));
  return found;
}

async function makeAssets(context: TemplateContext, baseUrl: string): Promise<Made> {
  const entry = await loadEntry(context, "Canvas");
  if (Array.isArray(entry)) {
    return { failed: { status: "error", diagnostics: [], error: `An Email's pictures (each Canvas, and Svg on its own) are drawn with ${entry.join(" and ")}, not installed where this design is: npm i ${entry.join(" ")}` } };
  }
  if (entry === "old" || typeof entry.emailImages !== "function") {
    return { failed: { status: "error", diagnostics: [cliDiagnostic("pictures", "error", "This @hyper-elements/react can't draw an Email's pictures: it has no emailImages()", "update @hyper-elements/react")] } };
  }
  let listed;
  try {
    listed = entry.templateAssets(context.element);
  } catch (error) {
    const diagnostics = elementsErrorDiagnostics(error);
    if (diagnostics) return { failed: { status: "error", diagnostics } };
    throw error;
  }
  const { options } = context;
  const loaded = await loadAssets(listed, { template: context.file, imageFolders: context.imageFolders, fromValues: context.fromValues, cwd: context.cwd, public: options.public, refreshSince: options.refreshSince, offline: options.offline });
  if (offlineFailure(loaded)) return { failed: { status: "error", diagnostics: loaded.diagnostics } };
  return { assets: { baseUrl, draw: entry.emailImages({ fonts: loaded.fonts, images: loaded.images }) }, diagnostics: loaded.diagnostics };
}

/**
 * `attempt` as it is; for an Email with pictures, again with them, drawn and linked under `baseUrl` (where there's
 * none, `missing` says what to give). What loading their fonts and images said comes before what the render says.
 * `standIn`: `baseUrl` is the CLI's own, not where the files will be hosted (render() checks no host for it).
 */
export async function withPictures<T>(
  context: TemplateContext,
  baseUrl: string | undefined,
  attempt: (assets?: PictureAssets) => Promise<T>,
  missing: (diagnostics: Diagnostic[]) => CommandResult = (diagnostics) => ({ status: "error", diagnostics }),
  standIn = false,
): Promise<{ value: T; diagnostics: Diagnostic[]; drawn: boolean } | { failed: CommandResult }> {
  try {
    return { value: await attempt(), diagnostics: [], drawn: false };
  } catch (error) {
    if (!needsPictures(error)) throw error;
    if (baseUrl === undefined) return { failed: missing(elementsErrorDiagnostics(error)!) };
  }
  const made = await pictureAssets(context, baseUrl);
  if ("failed" in made) return made;
  const assets = standIn ? { ...made.assets, [STAND_IN]: true } : made.assets;
  try {
    return { value: await attempt(assets), diagnostics: made.diagnostics, drawn: true };
  } catch (error) {
    const diagnostics = elementsErrorDiagnostics(error);
    if (diagnostics) return { failed: { status: "error", diagnostics: [...made.diagnostics, ...diagnostics] } };
    throw error;
  }
}

/** `render`'s `email/canvas-assets`, said as the CLI takes what it needs. */
export function missingUrl(diagnostics: Diagnostic[]): CommandResult {
  return {
    status: "error",
    diagnostics: diagnostics.map((d) =>
      d.code === "email/canvas-assets"
        ? {
            ...d,
            message: "A Canvas (or an Svg on its own) in an Email is a picture, a PNG file the email links to: say where the files will be hosted",
            fix: "give --assets-url <url>: render writes the files to <out>/assets/ (or --assets-dir), to upload there",
          }
        : d,
    ),
  };
}

/** What render() drew, for the parent to write (IPC carries text). */
export function pictureFiles(files: ReadonlyArray<{ name: string; bytes: Uint8Array }> | undefined): PictureFile[] | undefined {
  return files?.length ? files.map((file) => ({ name: file.name, data: Buffer.from(file.bytes).toString("base64") })) : undefined;
}
