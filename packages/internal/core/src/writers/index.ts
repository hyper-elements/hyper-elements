import { checkDocument } from "../normalize";
import { checkTargetExpanded, resolveExpanded, type ResolvedDocument, type ResolvedNode } from "../resolve";
import { ElementsError, type Diagnostic } from "../diagnostics";
import { acceptPlugins, pluginChecks, pluginOutputChecks, type ElementsPlugin, type PluginsOption } from "../plugins";
import { expandDocument } from "../expand";
import { registryOf, type ComponentsOption } from "../registry";
import type { Target } from "../define";
import { renderEmail, type EmailOptions } from "./email";
import { emailSupport } from "./email/support";
import { overflow, pagedSupport } from "./shared/paged";
import { support } from "./shared/support";
import { pageBreakpoints, pagePhoneWidth, renderPage, type PageOptions } from "./page";
import { emailPhoneWidth, emailWidth } from "./email/context";
import { renderText } from "./plain-text";
import { prettyHtml } from "./shared/pretty";
import type { BlockMap } from "./shared/block-map";
import { designPrint, isPlan } from "../plan";
import { drawnInCell, type PartOptions } from "./shared/part";

export { renderEmail, EMAIL_PHONE_MARGIN, type EmailHtml, type EmailOptions } from "./email";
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
  /** Warnings and notes (errors are thrown). */
  diagnostics: Diagnostic[];
  /** With `blockMap`: where each block is in `html`. */
  blocks?: BlockMap;
}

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
}

/**
 * What both validating and rendering do, once: the template checked, its
 * custom components expanded (each rendered once), checked against the output
 * its root says, laid out, and what that output can't do as asked found; then
 * what the plugins find on the laid-out tree (their `check`). What needs the
 * written output is left to rendering (their `checkOutput`).
 */
export function prepareTemplate(input: unknown, options: ComponentsOption & PluginsOption & PartOptions = {}): Prepared {
  const accepted = acceptPlugins(options.plugins);
  const registry = registryOf(options);
  const checked = checkDocument(input, registry);
  const diagnostics = [...checked.diagnostics];
  const failed = () => diagnostics.some((d) => d.severity === "error");
  if (!checked.document || failed()) return { resolved: null, target: null, diagnostics: [...diagnostics, ...accepted.diagnostics], plugins: accepted.plugins };
  const root = checked.document.root.type;
  /** What it found, then what core said about the plugins passed (their `check` runs only on a template laid out without errors). */
  const done = (resolved: ResolvedDocument | null, target: Target | null, checks: Diagnostic[] = []): Prepared => ({ resolved, target, diagnostics: [...diagnostics, ...accepted.diagnostics, ...checks], plugins: accepted.plugins });
  const output = OUTPUTS[root];
  if (!output?.ready) {
    diagnostics.push({ code: "output/unavailable", severity: "error", message: output?.later ?? `A ${root} can't be rendered yet`, path: "root" });
    return done(null, null);
  }
  const expanded = expandDocument(checked.document, registry, output.target);
  diagnostics.push(...expanded.diagnostics);
  if (failed()) return done(null, output.target);
  // A part drawn as a Row's cell (the builder's HTML blocks): what's there fills it, as a Row's child does, once expanded.
  const laidOut = options.cell ? drawnInCell(expanded.document, expanded.paths, options.cell) : expanded.document;
  diagnostics.push(...checkTargetExpanded(laidOut, output.target, registry, expanded.paths));
  if (failed()) return done(null, output.target);
  const resolved = resolveExpanded(laidOut, registry, expanded.paths);
  diagnostics.push(...resolved.diagnostics);
  const found = output.target === "email" ? emailSupport(resolved.root) : support(resolved.root, output.target);
  // A Document's page and a Canvas are a fixed size: content that can't fit is cut off.
  if (root === "Document" || root === "Canvas") found.push(...overflow(resolved.root));
  found.push(...pageBreakpoints(resolved.root));
  diagnostics.push(...inTemplate(resolved, found));
  if (failed()) return done(null, output.target);
  return done(resolved, output.target, pluginChecks(accepted.plugins, resolved));
}

/** Diagnostics found on the tree as laid out, at their places in the template (a Grid's children, a custom component's). */
export function inTemplate(resolved: ResolvedDocument, diagnostics: Diagnostic[]): Diagnostic[] {
  const { templatePath } = resolved;
  return templatePath ? diagnostics.map((diagnostic) => ({ ...diagnostic, path: templatePath(diagnostic.path) })) : diagnostics;
}

/**
 * A template's problems, without writing it: errors make it invalid, warnings and notes don't. A Document's are its
 * PDF's too, and a Canvas's its image's (what they can't show that its HTML can).
 */
export function validateTemplate(input: unknown, options: ComponentsOption & PluginsOption = {}): { valid: boolean; diagnostics: Diagnostic[] } {
  const { diagnostics, resolved } = prepareTemplate(input, options);
  const root = resolved?.root;
  const paged = root?.type === "Document" ? pagedSupport(root, "pdf") : root?.type === "Canvas" ? pagedSupport(root, "image") : [];
  const all = [...diagnostics, ...(resolved ? inTemplate(resolved, paged) : paged)];
  return { valid: !all.some((d) => d.severity === "error"), diagnostics: all };
}

/**
 * A template (Elements' internal tree, with the custom components it uses)
 * rendered to the output its root says: prepared (`prepareTemplate`), then
 * written. Throws an `ElementsError` listing the errors if there are any.
 */
export function renderTemplate(input: unknown, options: RenderOptions & ComponentsOption & PartOptions = {}): RenderResult {
  // Indenting rewrites the HTML after it's written, which would move every offset.
  if (options.blockMap && options.pretty) throw new ElementsError([{ code: "render/block-map-pretty", severity: "error", message: "blockMap gives offsets in the compact HTML; leave pretty off", path: "root" }]);
  const prepared = prepareTemplate(input, options);
  const { resolved, target, plugins } = prepared;
  if (!resolved) throw new ElementsError(prepared.diagnostics);
  const planned: Diagnostic[] = [];
  if (options.plan !== undefined && resolved.root.type === "Document") {
    if (!isPlan(options.plan)) throw new ElementsError([{ code: "render/plan", severity: "error", message: "plan is what paginate() or renderPdf() from @hyper-elements/react/pdf returns ({ pages, design }): give it as it is", path: "root" }]);
    // A plan made from another version of the Document (a page view's, a keystroke old), or that doesn't say which it was
    // made from: its pages as written instead.
    const { design } = options.plan;
    if (design !== designPrint(resolved.root)) {
      options = { ...options, plan: undefined };
      planned.push({
        code: "render/plan",
        severity: "warning",
        message:
          design === undefined
            ? "This plan doesn't say which version of the Document it was made from (its design), so its pages are drawn as written: give render() the plan paginate() or renderPdf() returns, as it is"
            : "This plan was made from another version of the Document (it's changed since), so its pages are drawn as written: paginate it again for the PDF's pages",
        path: "root",
      });
    }
  }
  // A Document drawn from its plan has its pages planned: what doesn't fit one goes on to the next, and what can't is said
  // by the plan's maker, measured (paginate(), renderPdf()), not estimated here.
  const diagnostics = options.plan && resolved.root.type === "Document" ? prepared.diagnostics.filter((d) => d.code !== "document/overflow") : prepared.diagnostics;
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
    diagnostics: [...diagnostics, ...planned, ...inTemplate(resolved, written.diagnostics), ...outputChecks],
    ...(blocks ? { blocks } : {}),
  };
}
