import { checkDocument } from "../normalize";
import { checkTargetExpanded, LAYOUT_VERSION, resolveExpanded, type ResolvedDocument, type ResolvedNode } from "../resolve";
import { addDiagnosticsOnce, ElementsError, type Diagnostic, type DiagnosticCause } from "../diagnostics";
import { givenIndex, keepGivenIndex, setGivenIndex } from "../given";
import { acceptPlugins, pluginChecks, pluginOutputChecks, type ElementsPlugin, type PluginsOption } from "../plugins";
import { expandDocument } from "../expand";
import { CUSTOM_TYPE, registryOf, type ComponentsOption } from "../registry";
import type { Target } from "../define";
import type { ElementsDocument, Json } from "../model";
import { renderEmail, type EmailOptions } from "./email";
import { checkAssetsOption, checkDrawer, cutOutPictures, drawingOf, frozenCopy, nodeAt, pictureHash, pictureName, type DrawnPicture, type EmailAssets, type EmailPicture, type Picture, type PictureDrawer, type PictureUrl, type RenderedFile } from "./email/pictures";
import { emailSupport } from "./email/support";
import { overflow, pagedSupport } from "./shared/paged";
import { support } from "./shared/support";
import { pageBreakpoints, pagePhoneWidth, renderPage, type PageOptions } from "./page";
import { emailPhoneWidth, emailWidth } from "./email/context";
import { renderText } from "./plain-text";
import { prettyHtml } from "./shared/pretty";
import type { BlockMap } from "./shared/block-map";
import { drawnInCell, type PartOptions } from "./shared/part";

export { renderEmail, EMAIL_PHONE_MARGIN, type EmailHtml, type EmailOptions } from "./email";
export { checkAssetsOption, cutOutPictures, pictureHash, pictureName, pictureUrl, type DrawnPicture, type EmailAssets, type EmailAssetsOption, type EmailAssetsUrlOption, type EmailPicture, type Picture, type PictureDrawer, type PictureSource, type PictureToDraw, type PictureUrl, type PlacedPicture, type RenderedFile } from "./email/pictures";
export { renderPage, PAGE_PHONE_WIDTH, pagePhoneWidth, type PageHtml, type PageOptions } from "./page";
export { renderText, type TextOptions } from "./plain-text";
export { emailSupport } from "./email/support";
export { support } from "./shared/support";
export { overflow, pagedSupport } from "./shared/paged";
export { Stylesheet, CLASS_PREFIX, type Media } from "./shared/classes";
export { BLOCK_MAP_VERSION, type BlockMap, type BlockMapEntry } from "./shared/block-map";
export type { PartOptions } from "./shared/part";

/** The window's width in px at and below which a design is on a phone: an Email's width and 20px, a Page's breakpoint (a Document and a Canvas have no phones). */
export function phoneWidth(root: ResolvedNode): number | undefined {
  return root.type === "Email" ? emailPhoneWidth(emailWidth(root)) : root.type === "Page" ? pagePhoneWidth(root) : undefined;
}

export interface RenderOptions extends PageOptions, EmailOptions, PluginsOption {
  /** The HTML indented, for reading it; for sending, the compact HTML (white space may change how some email clients show it). */
  pretty?: boolean;
  /**
   * For tools that preview a design: also return `blocks`, where each block is in `html` (its template path and the
   * UTF-8 byte offset just after its outermost element's tag name), for every root (a Document's print HTML, a Canvas
   * as HTML). The HTML is the same either way. Not with `pretty`.
   */
  blockMap?: boolean;
  /**
   * Where the files an Email links to are, and what draws them: an Email with a Canvas (or an Svg) needs it, as each is
   * a picture, a PNG file the email links to. `render()` returns the files in `files`; upload them to `baseUrl`.
   *
   *   render(email, { assets: { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts }) } })
   *
   * with `emailImages` from `@hyper-elements/react/image`. To link each picture yourself (an editor's preview), `url`
   * gives each one's address, from its hash; without `draw`, `render()` returns every picture, in `pictures`.
   */
  assets?: EmailAssets;
  /**
   * What a design with errors gives: `"throw"` (the default), an `ElementsError` listing every problem; `"omit"`, the
   * design written without each element that has an error (with what's inside it), `omitted` listing them, and every
   * problem in `diagnostics`. An error on the root's own values leaves out only the value, as reading it does, and one
   * on text where an element goes only the text. It still throws where nothing can be written (no root, or a picture in an Email without `assets`), and
   * for a design that is a template, whose rules are checked on the whole of it, what fills its slots included.
   */
  errors?: "throw" | "omit";
}

/**
 * An element a render left out for an error on it, with what's inside it (`errors: "omit"`). Text left out where an
 * element goes isn't one: its error (`children/text-not-allowed`) says where it is.
 */
export interface OmittedElement {
  /** Where it is in the template, as diagnostics say it (`root.children[2]`). */
  path: string;
  type: string;
  id?: string;
  /** The error it was left out for, as it is in `diagnostics`. */
  cause: DiagnosticCause;
}

export interface RenderResult {
  /** The whole document, from `<!DOCTYPE html>`. */
  html: string;
  /** The plain-text version. */
  text: string;
  /** What goes in `<head>` and in `<body>`, and the body's own style: to embed the output in a page of your own. */
  head: string;
  body: string;
  bodyStyle: string;
  /** Everything `validate()` finds, then what only writing finds: warnings and notes (errors are thrown, but with `errors: "omit"`). */
  diagnostics: Diagnostic[];
  /**
   * With `errors: "omit"`: each element left out for an error, with what's inside it. The outermost ones only: an element
   * with an error inside one left out for its own goes with it, and isn't listed (its error is in `diagnostics`). Where
   * leaving one out is what gives the one around it its error, both are, the inner one first.
   */
  omitted?: OmittedElement[];
  /** With `blockMap`: where each block is in `html`. */
  blocks?: BlockMap;
  /**
   * For an Email with a Canvas (or an Svg): the PNG files it links to, one per picture, named as the HTML links to them
   * under `assets.baseUrl` (with `assets.url`, each where it gave its hash). Upload them there before sending.
   */
  files?: RenderedFile[];
  /**
   * For an Email with a Canvas (or an Svg), rendered with `assets.url` and no `assets.draw`: its pictures to draw, each
   * once, in the template's order. `drawPicture(picture, emailImages({ fonts }))` draws one.
   */
  pictures?: EmailPicture[];
}

/** renderTemplate()'s result: with its pictures still to draw (finishRender() draws them, or returns them). */
export type WrittenTemplate = Omit<RenderResult, "pictures"> & { pictures?: Picture[] };

/** The output each root renders to, and whether its writer exists yet. */
const OUTPUTS: Record<string, { target: Target; ready: boolean; later?: string }> = {
  Page: { target: "web", ready: true },
  // Print HTML: a page writer's, each page a box of the paper's size.
  Document: { target: "web", ready: true },
  // A Canvas as HTML, to look at (@hyper-elements/react/image writes the image).
  Canvas: { target: "web", ready: true },
  Email: { target: "email", ready: true },
};

export interface Prepared {
  /** The template laid out, its custom components expanded; null where it has errors. */
  resolved: ResolvedDocument | null;
  /** The output its root renders to. */
  target: Target | null;
  /** Everything found: errors, warnings and notes. */
  diagnostics: Diagnostic[];
  /** The plugins passed that can run (their `checkOutput` runs on the written output). */
  plugins: ElementsPlugin[];
  /** An Email's pictures: each Canvas (and Svg) in it, cut out to draw, an Image of its file in its place. */
  pictures?: Picture[];
}

/** Elements that reading the design (before it's a tree) found an error on: left out from the start, each with its error. */
export interface LeaveOutOption {
  leaveOut?: ReadonlyArray<{ path: string; cause: DiagnosticCause }>;
}

type PrepareOptions = ComponentsOption & PluginsOption & PartOptions & LeaveOutOption & { assets?: EmailAssets };

/**
 * What both validating and rendering do, once: the template checked, its
 * custom components expanded (each rendered once), checked against the output
 * its root says, laid out, and what that output can't do as asked found; then
 * what the plugins find on the laid-out tree (their `check`). What needs the
 * written output is left to rendering (their `checkOutput`). A Document's
 * problems are its PDF's too, and a Canvas's its image's. It stops at the first
 * stage with errors (`checkTemplate()` goes on past them).
 */
export function prepareTemplate(input: unknown, options: PrepareOptions = {}): Prepared {
  return runStages(input, options, "stop").prepared;
}

// The stages, in order: a diagnostic found again at a stage that had run on the whole design follows from what was left out.
const READ = 0;
const EXPAND = 1;
const PICTURES = 2;
const TARGET = 3;
const LAYOUT = 4;
const PLUGINS = 5;

interface StagesRun {
  prepared: Prepared;
  /** Each diagnostic, in `prepared.diagnostics`'s order, with the stage that found it. */
  found: Array<[Diagnostic, number]>;
  /** The last stage that ran on the whole design. */
  reached: number;
  /** Where it stopped for errors on elements (`leaveOut`), those errors. */
  stopped?: Diagnostic[];
}

/**
 * How the stages go: "stop" at the first with errors; "leave", at the first with errors on elements (to leave them out
 * and run again), going past those on what reading leaves out itself (the root's own values, text where an element
 * goes); "past", never, to the last of core's, each wrong value left out and the rest of its element in place.
 */
type Going = "stop" | "leave" | "past";

/** Errors on what isn't an element: reading leaves it out. */
const NO_ELEMENT = new Set(["children/text-not-allowed", "node/invalid"]);

/** The stages, each on the whole design. `so` has what they found so far, and how far they got, if one throws. */
function runStages(input: unknown, options: PrepareOptions, going: Going, so: Pick<StagesRun, "found" | "reached"> = { found: [], reached: -1 }): StagesRun {
  const accepted = acceptPlugins(options.plugins);
  const registry = registryOf(options);
  const { found } = so;
  let stage = READ;
  const add = (list: Diagnostic[]) => {
    for (const diagnostic of list) found.push([diagnostic, stage]);
  };
  /** The errors that stop it, but those on what reading left out. */
  const errorsOf = (list: Array<[Diagnostic, number]>) => list.filter(([d]) => d.severity === "error" && !(going === "leave" && NO_ELEMENT.has(d.code))).map(([d]) => d);
  let pictures: Picture[] = [];
  /** What it found, then what core said about the plugins passed, then what the plugins and the paged outputs found. */
  const done = (resolved: ResolvedDocument | null, target: Target | null, after: Array<[Diagnostic, number]> = [], stopped?: Diagnostic[]): StagesRun => {
    const all: Array<[Diagnostic, number]> = [...found, ...accepted.diagnostics.map((d): [Diagnostic, number] => [d, READ]), ...after];
    return {
      prepared: { resolved, target, diagnostics: all.map(([d]) => d), plugins: accepted.plugins, ...(pictures.length ? { pictures } : {}) },
      found: all,
      reached: so.reached,
      ...(stopped ? { stopped } : {}),
    };
  };
  /** Whether to stop after this stage: for its errors, or for its errors on elements, which are left out. */
  const stop = (): Diagnostic[] | null => {
    // This stage has run on the whole design, whether it stops here or not.
    so.reached = stage;
    if (going === "past") return null;
    const errors = errorsOf(found.filter(([, at]) => at === stage)).filter((d) => going === "stop" || elementOf(d.path) !== undefined);
    return errors.length ? errors : null;
  };
  const checked = checkDocument(input, registry);
  add(checked.diagnostics);
  if (!checked.document) return done(null, null);
  let stopped = stop();
  if (stopped) return done(null, null, [], stopped);
  const root = checked.document.root.type;
  const output = OUTPUTS[root];
  if (!output?.ready) {
    add([{ code: "output/unavailable", severity: "error", message: output?.later ?? `A ${root} can't be rendered yet`, path: "root" }]);
    return done(null, null);
  }
  stage = EXPAND;
  const expanded = expandDocument(checked.document, registry, output.target);
  add(expanded.diagnostics);
  if ((stopped = stop())) return done(null, output.target, [], stopped);
  if (root === "Email") {
    stage = PICTURES;
    // Each Canvas (and Svg) is a picture: cut out, checked as the Canvas it is, an Image of its file in its place.
    const cut = cutOutPictures(expanded.document, registry, expanded.paths, options.assets, checked.document.theme, options.pictureAt);
    pictures = cut.pictures;
    add(cut.diagnostics);
    // (What a page says of fit is its preview's: the picture measures it.)
    const measured = (d: Diagnostic) => d.code === "web/degraded" && /\.props\.fit$/.test(d.path);
    for (const picture of pictures) add(runStages(picture.document, {}, "stop").prepared.diagnostics.filter((d) => !measured(d)).map((d) => ({ ...d, path: picture.at(d.path) })));
    if ((stopped = stop())) return done(null, output.target, [], stopped);
  }
  // A part drawn as a Row's cell (the builder's HTML blocks): what's there fills it, as a Row's child does, once expanded
  // (its pictures cut out already, at their places).
  stage = TARGET;
  const laidOut = options.cell ? drawnInCell(expanded.document, expanded.paths, options.cell) : expanded.document;
  add(checkTargetExpanded(laidOut, output.target, registry, expanded.paths));
  if ((stopped = stop())) return done(null, output.target, [], stopped);
  stage = LAYOUT;
  const resolved = resolveExpanded(laidOut, registry, expanded.paths);
  // A picture wider than its column is said once, as one (widePictures), not as the Image it's written as.
  const picturePaths = new Set(pictures.map((picture) => picture.path));
  add(resolved.diagnostics.filter((d) => !(d.code === "layout/overflow" && picturePaths.has(d.path))));
  const supported = output.target === "email" ? emailSupport(resolved.root) : support(resolved.root, output.target);
  // A Document's page and a Canvas are a fixed size: content that can't fit is cut off.
  if (root === "Document" || root === "Canvas") supported.push(...overflow(resolved.root));
  supported.push(...pageBreakpoints(resolved.root));
  add(inTemplate(resolved, supported));
  add(widePictures(resolved, pictures));
  if ((stopped = stop())) return done(null, output.target, [], stopped);
  // What a PDF (a Document's) or an image (a Canvas's) can't show that its HTML can: warnings, said last.
  const paged = root === "Document" ? pagedSupport(resolved.root, "pdf") : root === "Canvas" ? pagedSupport(resolved.root, "image") : [];
  const last = inTemplate(resolved, paged).map((d): [Diagnostic, number] => [d, LAYOUT]);
  // The plugins' `check` runs only on a template laid out without errors.
  if (going === "past" || errorsOf(found).length) return done(going === "stop" ? null : resolved, output.target, last);
  so.reached = PLUGINS;
  // (A plugin's diagnostics are warnings and notes: core takes no errors from one.)
  const checks = pluginChecks(accepted.plugins, resolved).map((d): [Diagnostic, number] => [d, PLUGINS]);
  return done(resolved, output.target, [...checks, ...last]);
}

/**
 * The element a diagnostic is on, as a path ("root.children[2]"), where it's on one the template holds and not on the
 * root: what's inside a custom element's render is the custom element's. Undefined for the root and for what isn't in
 * the tree ("theme", "jsx").
 */
export function elementOf(path: string): string | undefined {
  const at = /^root(?:\.children\[\d+\])*/.exec(path)?.[0];
  if (!at || at === "root") return undefined;
  const rest = path.slice(at.length);
  return rest === "" || rest[0] === "." || rest[0] === "(" ? at : undefined;
}

/** A template's problems in every stage, and what was left out to find them. */
export interface TemplateCheck {
  /** Everything found, in every stage: what's found only once an element was left out has a `cause`. */
  diagnostics: Diagnostic[];
  /** Each element left out for an error on it, with what's inside it, in the order they were. */
  omitted: OmittedElement[];
  /** The template without them, laid out: null where nothing could be (no root, no writer). */
  prepared: Prepared;
}

/** `assets.url` asked once for each picture (by its hash), however many times the stages run. */
function askedOnce(url: PictureUrl): PictureUrl {
  const asked = new Map<string, string>();
  return (picture) => {
    if (!asked.has(picture.hash)) asked.set(picture.hash, url(picture));
    return asked.get(picture.hash)!;
  };
}

/** How many times the stages run, at most: each run leaves out one element or more. */
const MAX_RUNS = 256;
const keyOf = (d: Diagnostic) => `${d.severity}\n${d.code}\n${d.path}\n${d.message}`;

/**
 * A template checked in every stage: where a stage finds errors on elements, each is left out with what's inside it
 * (in the template as given, so no other element's path moves), and the stages run again, until none does. A template
 * without errors runs once, as `prepareTemplate()` does. Validating says what it found; rendering with
 * `errors: "omit"` writes what's left. What's found only once an element was left out follows from leaving it out: its
 * `cause` is the error that did. (A plugin's has none: plugins run once, on what's left; nor has a
 * picture's address, which assets.url gave.)
 */
export function checkTemplate(input: unknown, asked: PrepareOptions = {}): TemplateCheck {
  const { assets } = asked;
  // (Asked on the caller's own assets, which may be a class's: its url may read `this`.)
  const url = assets?.url && askedOnce((picture) => assets.url!(picture));
  const options = url ? { ...asked, assets: { ...assets, draw: assets!.draw, url } as PrepareOptions["assets"] } : asked;
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const omitted: OmittedElement[] = [];
  let reached = -1;
  let current = input;
  /** The errors that follow from an element left out. */
  const following = new Set<string>();
  /** The elements left out for an error of their own: one left out before in such an element goes with it, and isn't listed. */
  const ownError: string[] = [];
  const outermost = () => omitted.filter(({ path }) => !ownError.some((outer) => path.startsWith(`${outer}.`)));
  const given = [...(options.leaveOut ?? [])].sort((a, b) => a.path.length - b.path.length);
  for (const { path, cause } of given) {
    if (omitted.some((outer) => path === outer.path || path.startsWith(`${outer.path}.`))) continue;
    const out = leaveOut(current, path);
    if (!out) continue;
    current = out.input;
    omitted.push({ path, type: out.type, ...(out.id ? { id: out.id } : {}), cause });
  }
  for (let run = 0; ; run++) {
    const stages = runStages(current, options, "leave");
    const keys: string[] = [];
    let before: ReturnType<typeof foundBefore> | undefined;
    for (const [diagnostic, stage] of stages.found) {
      const key = keyOf(diagnostic);
      if (seen.has(key)) continue;
      keys.push(key);
      // At a stage that had run before, it's from what was left out since. At a later one, it is where that stage
      // doesn't find it with what was left out in place.
      const follows = (run > 0 || omitted.length > 0) && stage < PLUGINS && diagnostic.code !== "render/assets" && !diagnostic.code.startsWith("plugin/") && (stage <= reached || (before ??= foundBefore(input, options, omitted))(diagnostic, stage) === false);
      const cause = follows ? causeOf(diagnostic, omitted) : undefined;
      if (cause) following.add(key);
      diagnostics.push(cause && !diagnostic.cause ? { ...diagnostic, cause } : diagnostic);
    }
    for (const key of keys) seen.add(key);
    reached = Math.max(reached, stages.reached);
    if (!stages.stopped || run + 1 >= MAX_RUNS) return { diagnostics, omitted: outermost(), prepared: stages.prepared };
    let next = current;
    // The outermost first: what's inside an element left out goes with it.
    const at = [...new Map(stages.stopped.map((d) => [elementOf(d.path)!, d])).entries()].sort(([a], [b]) => a.length - b.length);
    const left: string[] = [];
    for (const [path, diagnostic] of at) {
      if (left.some((outer) => path.startsWith(`${outer}.`))) continue;
      const out = leaveOut(next, path);
      if (!out) continue;
      next = out.input;
      left.push(path);
      if (!following.has(keyOf(diagnostic))) ownError.push(path);
      omitted.push({ path, type: out.type, ...(out.id ? { id: out.id } : {}), cause: { code: diagnostic.code, path: diagnostic.path } });
    }
    // Nothing could be left out (an error on what isn't in the template as given): it stops where it is.
    if (next === current) return { diagnostics, omitted: outermost(), prepared: stages.prepared };
    current = next;
  }
}

/** What stands in for an element that can't be read: what any element that takes one could hold. */
const standIn = () => ({ type: "Image", props: { src: { src: "https://example.com/", width: 600, height: 300 }, alt: "" }, style: { width: "100%" } });

/**
 * Whether each stage finds a problem in the template with what was left out of it in place, a wrong value alone left
 * out: undefined where that stage can't say (it needs the value). In place of an element that can't be read (a type
 * Elements doesn't know, one that isn't allowed there) or run (a custom element with an error) is a stand-in, as what
 * its author meant isn't known: a Layer isn't said to be wrong for it.
 */
function foundBefore(input: unknown, options: PrepareOptions, omitted: OmittedElement[]): (diagnostic: Diagnostic, stage: number) => boolean | undefined {
  let whole = input;
  for (const { path, type, cause } of omitted) {
    if (CUSTOM_TYPE.test(type) || cause.path === path || cause.path === `${path}.type`) whole = leaveOut(whole, path, standIn())?.input ?? whole;
  }
  const so: Pick<StagesRun, "found" | "reached"> = { found: [], reached: -1 };
  try {
    const { found } = runStages(whole, { ...options, plugins: undefined, assets: undefined }, "past", so);
    so.found = found;
  } catch {
    // A stage needed a value that was left out: what the ones before it found stands.
  }
  const found = new Set(so.found.map(([d]) => `${d.code}\n${d.path}`));
  return (diagnostic, stage) => (stage <= so.reached ? found.has(`${diagnostic.code}\n${diagnostic.path}`) : undefined);
}

/**
 * What a diagnostic found once an element was left out follows from: the error that left out the element nearest it
 * (sharing the most of its path), the last such where several are as near.
 */
function causeOf(diagnostic: Diagnostic, omitted: OmittedElement[]): DiagnosticCause | undefined {
  const steps = (path: string) => path.split(/(?=[.(])/);
  const at = steps(diagnostic.path);
  let best: OmittedElement | undefined;
  let most = -1;
  for (const element of omitted) {
    const apart = steps(element.path).findIndex((step, i) => step !== at[i]);
    const shared = apart < 0 ? Infinity : apart;
    if (shared >= most) [best, most] = [element, shared];
  }
  return best?.cause;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A template as given with the element at `path` left out, with what's inside it: in its place an empty text, which
 * reading drops, or `instead`, so every other child keeps its index as given. Undefined where there's no element there.
 */
function leaveOut(input: unknown, path: string, instead: unknown = ""): { input: unknown; type: string; id?: string } | undefined {
  if (!isRecord(input) || !isRecord(input.root)) return undefined;
  const indexes = [...path.slice(4).matchAll(/\.children\[(\d+)\]/g)].map((match) => Number(match[1]));
  let found: { type: string; id?: string } | undefined;
  const into = (node: Record<string, unknown>, depth: number): Record<string, unknown> | undefined => {
    const children = node.children;
    if (!Array.isArray(children)) return undefined;
    const position = children.findIndex((_, index) => givenIndex(children, index) === indexes[depth]);
    const child: unknown = children[position];
    if (!isRecord(child)) return undefined;
    let replaced: unknown;
    if (depth === indexes.length - 1) {
      replaced = instead;
      found = { type: typeof child.type === "string" ? child.type : "", ...(typeof child.id === "string" ? { id: child.id } : {}) };
    } else {
      replaced = into(child, depth + 1);
      if (replaced === undefined) return undefined;
    }
    const copy = { ...node, children: children.map((other, index) => (index === position ? replaced : other)) };
    keepGivenIndex(node, copy);
    keepGivenIndex(children, copy.children);
    setGivenIndex(copy.children, position, indexes[depth]);
    return copy;
  };
  const root = into(input.root, 0);
  return root && found ? { input: { ...input, root }, ...found } : undefined;
}

/**
 * A picture wider than where it is: phones and most clients shrink it to fit, but classic Outlook shows an image at its
 * width attribute, past its column.
 */
function widePictures(resolved: ResolvedDocument, pictures: Picture[]): Diagnostic[] {
  if (!pictures.length) return [];
  const byPath = new Map(pictures.map((picture) => [picture.path, picture]));
  const out: Diagnostic[] = [];
  const at = resolved.templatePath ?? ((path: string) => path);
  const visit = (node: ResolvedNode) => {
    const picture = node.type === "Image" ? byPath.get(at(node.path)) : undefined;
    if (picture && node.available !== null && picture.width > node.available + 0.5) {
      out.push({
        code: "email/canvas-width",
        severity: "warning",
        message: `This picture is ${picture.width}px wide where ${Math.floor(node.available)}px is free: phones and most clients shrink it to fit, but classic Outlook shows it at ${picture.width}px, past its column`,
        fix: `make it at most ${Math.floor(node.available)}px wide`,
        path: picture.path,
        ...(picture.nodeId ? { nodeId: picture.nodeId } : {}),
      });
    }
    for (const child of node.children) if (typeof child !== "string") visit(child);
  };
  visit(resolved.root);
  return out;
}

/** Diagnostics found on the tree as laid out, at their places in the template (a Grid's children, a custom component's). */
export function inTemplate(resolved: ResolvedDocument, diagnostics: Diagnostic[]): Diagnostic[] {
  const { templatePath } = resolved;
  return templatePath ? diagnostics.map((diagnostic) => ({ ...diagnostic, path: templatePath(diagnostic.path) })) : diagnostics;
}

/**
 * A template's problems, without writing it: errors make it invalid, warnings and notes don't. It goes on past errors
 * (`checkTemplate()`), so it finds what every stage finds. A Document's are its PDF's too, and a Canvas's its image's
 * (what they can't show that its HTML can).
 */
export function validateTemplate(input: unknown, options: ComponentsOption & PluginsOption & LeaveOutOption = {}): { valid: boolean; diagnostics: Diagnostic[] } {
  const { diagnostics } = checkTemplate(input, options);
  return { valid: !diagnostics.some((d) => d.severity === "error"), diagnostics };
}

/**
 * A template (Elements' internal tree, with the custom components it uses)
 * rendered to the output its root says: checked (`checkTemplate`), then
 * written. Throws an `ElementsError` listing every problem if it has errors,
 * but with `errors: "omit"`, where it writes it without the elements that have
 * them.
 */
export function renderTemplate(input: unknown, options: RenderOptions & ComponentsOption & PartOptions = {}): WrittenTemplate {
  checkRenderOptions(options);
  const checked = checkTemplate(input, options);
  if (options.errors !== "omit" && checked.diagnostics.some((d) => d.severity === "error")) throw new ElementsError(checked.diagnostics);
  return writeTemplate(checked, options);
}

/** render()'s options that are wrong whatever the template: thrown before anything is read. */
export function checkRenderOptions(options: RenderOptions): void {
  // Indenting rewrites the HTML after it's written, which would move every offset.
  if (options.blockMap && options.pretty) throw new ElementsError([{ code: "render/block-map-pretty", severity: "error", message: "blockMap gives offsets in the compact HTML; leave pretty off", path: "root" }]);
  const badAssets = checkAssetsOption(options.assets);
  if (badAssets.length) throw new ElementsError(badAssets);
  if (options.errors !== undefined && options.errors !== "throw" && options.errors !== "omit") {
    throw new ElementsError([{ code: "render/errors", severity: "error", message: `errors is "throw" or "omit", not ${JSON.stringify(options.errors) ?? String(options.errors)}`, path: "root" }]);
  }
}

/**
 * A checked template written: what's left of it where elements were left out (`errors: "omit"`), with every problem
 * found and what writing finds. Throws an `ElementsError` where nothing could be laid out (no root, no writer).
 */
export function writeTemplate(checked: TemplateCheck, options: RenderOptions & ComponentsOption & PartOptions = {}): WrittenTemplate {
  const { resolved, target, plugins, pictures } = checked.prepared;
  const { diagnostics } = checked;
  const omitted = options.errors === "omit" ? { omitted: checked.omitted } : {};
  if (!resolved) throw new ElementsError(diagnostics);
  if (pictures?.length && !options.assets) throw new ElementsError([...diagnostics, ...needAssets(pictures)]);
  const text = renderText(resolved, options);
  const written = target === "email" ? renderEmail(resolved, options) : { ...renderPage(resolved, options), stylesheet: "", diagnostics: [] };
  // The plugins' checks on the written output, compact (what `pretty` would change isn't what an email client receives).
  const outputChecks = pluginOutputChecks(plugins, { root: resolved.root.type, html: written.html, head: written.head, body: written.body, stylesheet: written.stylesheet }, resolved);
  const shown = (html: string) => (options.pretty ? prettyHtml(html) : html);
  const blocks = "blocks" in written ? written.blocks : undefined;
  return {
    html: shown(written.html),
    head: shown(written.head),
    body: shown(written.body),
    bodyStyle: written.bodyStyle,
    text,
    diagnostics: [...diagnostics, ...inTemplate(resolved, written.diagnostics), ...outputChecks],
    ...omitted,
    ...(blocks ? { blocks } : {}),
    ...(pictures?.length ? { pictures } : {}),
  };
}

/** Each item done by `work` (given its index), `at` most at once, the results in the items' order. The first that fails rejects. */
async function inTurns<T, R>(items: T[], at: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(at, items.length) }, worker));
  return results;
}

/** `email/canvas-assets`: an Email's pictures, each said where it is, and nothing that says where their files are. */
function needAssets(pictures: ReadonlyArray<Pick<Picture, "path" | "nodeId">>): Diagnostic[] {
  return pictures.map((picture) => ({
    code: "email/canvas-assets",
    severity: "error",
    message: "A Canvas (or an Svg) in an Email is a picture, a PNG file the email links to: say where the files are hosted, and what draws them, with render()'s assets option",
    fix: 'render(email, { assets: { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts }) } }), with emailImages from @hyper-elements/react/image; then upload each of result.files to baseUrl. To link each picture yourself (an editor\'s preview): assets: { url: (picture) => … }',
    path: picture.path,
    ...(picture.nodeId ? { nodeId: picture.nodeId } : {}),
  }));
}

/**
 * The pictures render() returned to draw, each with the paths of what's in it as the template's (`Picture.at`): what
 * drawPicture() says its findings at. A copy of one (posted to a Worker) isn't here: its findings are said at it.
 */
const placesOf = new WeakMap<EmailPicture, (path: string) => string>();

/**
 * One picture laid out and drawn: its file, and what drawing it said, at its places in the template (`at`). Every
 * picture is drawn here, from what its hash covers (drawingOf()): whatever `draw` reads, a name or a hash is one drawing.
 */
async function drawOne(picture: EmailPicture, name: string, draw: PictureDrawer, at: (path: string) => string): Promise<DrawnPicture> {
  // Laid out here, as its checks were (prepareTemplate): the drawer draws what's laid out.
  const document = drawingOf(picture.document);
  const prepared = prepareTemplate(document);
  // Said at its place in the template, with its node's id and template field, which its drawing is made without.
  const said = (d: Diagnostic): Diagnostic => {
    const node = nodeAt(picture.document, d.path);
    const nodeId = d.nodeId ?? node?.id;
    const field = d.field ?? node?.field;
    return { ...d, path: at(d.path), ...(nodeId && { nodeId }), ...(field && { field }) };
  };
  if (!prepared.resolved) throw new ElementsError(prepared.diagnostics.map(said));
  let drawn: Awaited<ReturnType<typeof draw.draw>>;
  try {
    drawn = await draw.draw({ document, width: picture.width, height: picture.height, root: prepared.resolved.root, layout: LAYOUT_VERSION });
  } catch (error) {
    const found = elementsDiagnostics(error);
    if (found) throw new ElementsError(found.map(said));
    const why = error instanceof Error ? error.message : String(error);
    throw new ElementsError([{ code: "email/canvas-draw", severity: "error", message: `This picture couldn't be drawn: ${why}`, path: picture.path, ...(picture.nodeId ? { nodeId: picture.nodeId } : {}) }]);
  }
  const diagnostics = drawn.diagnostics.map(said);
  return { name, hash: picture.hash, contentType: draw.contentType, bytes: drawn.bytes, width: picture.width, height: picture.height, diagnostics };
}

/**
 * A written template's pictures drawn, by `assets.draw`, once each: what render() returns. One that can't be drawn
 * rejects it, so no HTML is returned that links to a file that isn't there. Without `assets.draw` (where `assets.url`
 * linked them), the pictures are returned to draw, once each.
 */
export async function finishRender(written: WrittenTemplate, options: Pick<RenderOptions, "assets"> = {}): Promise<RenderResult> {
  const { pictures, ...result } = written;
  if (!pictures?.length) return result;
  // HTML that links files nothing draws isn't returned.
  if (!options.assets) throw new ElementsError(needAssets(pictures).map((d) => ({ ...d, message: "This Email's pictures are drawn by the assets it was written with: pass them to finishRender() too" })));
  const { draw } = options.assets;
  if (!draw) {
    // Each once (by its hash), in the template's order, as plain data a Worker can post.
    const toDraw = new Map<string, EmailPicture>();
    for (const picture of pictures) {
      if (toDraw.has(picture.hash)) continue;
      const shown: EmailPicture = Object.freeze({ hash: picture.hash, width: picture.width, height: picture.height, path: picture.path, ...(picture.nodeId ? { nodeId: picture.nodeId } : {}), document: picture.document });
      placesOf.set(shown, picture.at);
      toDraw.set(picture.hash, shown);
    }
    return { ...result, pictures: [...toDraw.values()] };
  }
  const unique = new Map<string, Picture>();
  // By what links them: its hash where url gives each address (two names can be one drawing), else its file's name.
  const linked = (picture: Picture) => (options.assets!.url ? picture.hash : picture.name);
  for (const picture of pictures) if (!unique.has(linked(picture))) unique.set(linked(picture), picture);
  // What each picture's drawing says, in the pictures' order, whichever is drawn first.
  const found: Diagnostic[][] = [];
  // A few at a time: each holds its pixels (a 1200 by 630 Canvas at 2x is 12 MB) while it's drawn.
  const files = await inTurns([...unique.values()], 4, async (picture, index): Promise<RenderedFile> => {
    const { diagnostics, ...file } = await drawOne(picture, picture.name, draw, picture.at);
    found[index] = diagnostics;
    return file;
  });
  const notes = (draw.notes ?? []).map((d) => ({ ...d, path: pictures[0]!.path }));
  return { ...result, diagnostics: addDiagnosticsOnce([...found.flat(), ...notes], result.diagnostics), files };
}

/**
 * One of the pictures render() returned to draw (rendered with `assets.url` and no `assets.draw`), drawn by `draw`
 * (`emailImages({ fonts })` from `@hyper-elements/react/image`): its PNG, named as `draw` names it under a `baseUrl`,
 * and what drawing it found. Rejects with an `ElementsError` where it can't be drawn. Its findings are said where they
 * are in the template; a copy of the picture (one posted to a Worker) says them at the picture.
 */
export async function drawPicture(picture: EmailPicture, draw: PictureDrawer): Promise<DrawnPicture> {
  const bad = checkDrawer(draw);
  if (bad.length) throw new ElementsError(bad);
  const notOne = () => new ElementsError([{ code: "render/assets", severity: "error", message: "drawPicture() draws one of the pictures render() returned (result.pictures), as it returned it", path: "root" }]);
  const shape = picture as Partial<EmailPicture> | undefined;
  if (!shape || typeof shape !== "object" || typeof shape.hash !== "string" || typeof shape.path !== "string" || !shape.document || typeof shape.document !== "object") throw notOne();
  // One render() returned, as it returned it (frozen, its document too), or a copy of one (posted to a Worker), read
  // once into a frozen copy: what's drawn is what's checked against its hash, and its size is its document's.
  const own = placesOf.get(picture);
  let document: ElementsDocument;
  try {
    document = own ? picture.document : frozenCopy(picture.document);
  } catch {
    throw notOne();
  }
  if (!own && pictureHash(document) !== picture.hash) {
    throw new ElementsError([{ code: "render/assets", severity: "error", message: "This picture's document isn't the one its hash is of: drawPicture() draws a picture as render() returned it, and a changed one would be drawn under another picture's hash", path: picture.path, ...(typeof picture.nodeId === "string" ? { nodeId: picture.nodeId } : {}) }]);
  }
  const props = (document.root?.props ?? {}) as Record<string, Json>;
  const [width, height] = [Number(props.width), Number(props.height)];
  if (!(width > 0) || !(height > 0)) throw notOne();
  const at = own ?? (() => picture.path);
  const drawn = await drawOne({ ...picture, width, height, document }, pictureName(document, draw), draw, at);
  // What the drawer says of every picture it draws (that its file names can't follow its engines' versions, say),
  // which a render says once: said with each picture here, at its place.
  const notes = (draw.notes ?? []).map((d) => ({ ...d, path: picture.path }));
  return notes.length ? { ...drawn, diagnostics: addDiagnosticsOnce([...drawn.diagnostics, ...notes]) } : drawn;
}

/**
 * An ElementsError's diagnostics, this copy's or another's: a drawer's entry imports Elements by its name, and a
 * runtime can load that as a second copy (Bun did, in the CLI's tests), so its ElementsError is known by its name and
 * its diagnostics.
 */
function elementsDiagnostics(error: unknown): Diagnostic[] | undefined {
  if (error instanceof ElementsError) return error.diagnostics;
  const other = error as { name?: unknown; diagnostics?: unknown };
  return error instanceof Error && other.name === "ElementsError" && Array.isArray(other.diagnostics) ? (other.diagnostics as Diagnostic[]) : undefined;
}
