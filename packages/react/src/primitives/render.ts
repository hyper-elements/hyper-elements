import React from "react";
import {
  acceptPlugins,
  checkPluginsOption,
  checkRenderOptions,
  checkTemplate,
  ElementsError,
  finishRender,
  LAYOUT_VERSION,
  located,
  prepareTemplate,
  validateTemplate,
  writeTemplate,
  type Diagnostic,
  type OmittedElement,
  type PluginsOption,
  type RenderOptions,
  type RenderResult,
  type ResolvedNode,
} from "@hyper-elements/core";
import { hostMatches, readAddress, SERVICE_TAG } from "../utils/address";
import { collectTemplate, snapshotData, withFields, withFound, type CollectedTemplate } from "./collect";

/** Given to prepare() by the entry that decides a template's measured rules: they're handed over, not refused. */
const DECIDES = Symbol.for("hyper-elements.decides-measured");
/** Given to prepare() by /image's templateAssets(): an Email's pictures, each laid out as the Canvas it's drawn as. */
const PICTURES = Symbol.for("hyper-elements.email-pictures");
/** Given to prepare() by a template's check: each picture laid out, with where it is in the Email (the check reads what's in it). */
const PLACES = Symbol.for("hyper-elements.email-picture-places");
/** Given to prepare() by /pdf and /image: what they find on the tree laid out, said where the template has it, with its `location`. */
const FOUND = Symbol.for("hyper-elements.found-in-layout");
/**
 * On render()'s `assets`, from a tool that links an Email's pictures under a URL of its own (the CLI's preview, check
 * and dev): not where the files will be hosted, so there's no host to hold to the template's image domains.
 */
const STAND_IN = Symbol.for("hyper-elements.assets-stand-in");
import { outlineOf } from "./outline";
import type { Snapshot } from "./snapshot";

function template(element: unknown, call: string, options?: { all?: boolean }) {
  if (snapshotData(element)) return collectTemplate(element as object, options);
  if (!React.isValidElement(element)) {
    throw new TypeError(`[Elements] ${call}() takes a design as JSX (<Email>…</Email>, <Page>…</Page>), not ${element === null ? "null" : typeof element}`);
  }
  return collectTemplate(element, options);
}

/** The template a design's root was (its id and version), where it was one. */
export interface TemplateUsed {
  id: string;
  version: string;
}

const used = (template: TemplateUsed | undefined): { template?: TemplateUsed } => (template ? { template } : {});

/**
 * A snapshot whose template requires a rule it couldn't decide yet (one measured with fonts): a writer refuses it,
 * naming the rule and the writer that decides it, so no required rule is passed by not running.
 */
function undecided(pending: CollectedTemplate["pending"], writer: string): Diagnostic[] {
  return (pending ?? []).map((rule) => ({
    code: "template/rule-not-run",
    severity: "error" as const,
    message: `${writer} can't decide the rule ${rule.rule}${rule.format ? ` (${rule.format})` : ""}, which the template requires: ${rule.decidedBy} does`,
    path: "rules",
  }));
}

/** Where the email client checks are: said once for an Email that doesn't pass email-clients' plugin (plan email-client-models, D7). */
const MORE_CHECKS: Diagnostic = {
  code: "email/more-checks",
  severity: "info",
  message: "Email client checks (what classic Outlook, Gmail, Apple Mail and other clients remove or change, from caniemail's tables and captures of the real clients) come from @hyper-elements/email-clients",
  path: "root",
  fix: "npm i @hyper-elements/email-clients, then validate(email, { plugins: [await emailClients()] })",
};

/**
 * React's notes about the call itself, last: `emailClients` passed (it moved to email-clients' plugin in 0.4; this note
 * goes in 0.5), and for an Email without errors, where its client checks are. `plugins: []` passed turns that one off.
 */
function callNotes(rootType: string | undefined, diagnostics: readonly Diagnostic[], options: { plugins?: unknown; emailClients?: unknown }): Diagnostic[] {
  const out: Diagnostic[] = movedNote(options);
  const plugins = Array.isArray(options.plugins) ? options.plugins : null;
  // email-clients' plugin as core accepted it: one core refused (written for another plugin api) ran no checks.
  const passed = plugins ? acceptPlugins(plugins).plugins.some((p) => p.name === "email-clients") : false;
  if (rootType === "Email" && !passed && !(plugins && plugins.length === 0) && !diagnostics.some((d) => d.severity === "error")) out.push(MORE_CHECKS);
  return out;
}

/** `emailClients` passed: it moved to email-clients' plugin in 0.4 (this note goes in 0.5). */
function movedNote(options: { emailClients?: unknown } | undefined): Diagnostic[] {
  if (options?.emailClients === undefined) return [];
  return [
    {
      code: "email/clients-moved",
      severity: "info",
      message: "emailClients isn't an option of @hyper-elements/react any more: the email client checks moved to @hyper-elements/email-clients",
      path: "root",
      fix: "npm i @hyper-elements/email-clients, then validate(email, { plugins: [await emailClients({ clients: [...] })] })",
    },
  ];
}

/**
 * A template rendered to the output its root says: `<Email>` to email HTML,
 * `<Page>` to web HTML (`<Document>` to print HTML or PDF and `<Canvas>` to an
 * image come with their writers). Resolves to `{ html, text, … }`, with every
 * problem `validate()` finds and what only writing finds in `diagnostics`;
 * rejects with an `ElementsError` listing them if the template has errors. With
 * `errors: "omit"`, it writes the template without each element that has an
 * error (with what's inside it), and `omitted` lists them; of text where an
 * element goes, it leaves out the text.
 */
export async function render(element: React.ReactElement | Snapshot, options: RenderOptions = {}): Promise<RenderResult & { template?: TemplateUsed }> {
  checkPluginsOption(options.plugins);
  checkRenderOptions(options);
  const { document, diagnostics, components, fields, template: from, pending, imageDomains, collected, leaveOut } = template(element, "render");
  const refused = undecided(pending, "render()");
  if (refused.length) throw new ElementsError(located(refused));
  if (!document || !collected) throw new ElementsError(located(diagnostics));
  // Read as collected, so what has errors is found, and left out where it's to be.
  const checked = checkTemplate({ root: collected }, { ...options, components, leaveOut });
  const found = withFound(diagnostics, checked.diagnostics, fields);
  // (A template is rejected whole: its rules were checked on the whole of it.)
  if ((options.errors !== "omit" || from) && found.some((d) => d.severity === "error")) throw new ElementsError(located(found, collected));
  let written: ReturnType<typeof writeTemplate>;
  try {
    written = writeTemplate(checked, { ...options, components });
  } catch (error) {
    if (error instanceof ElementsError) throw new ElementsError(located(withFound(diagnostics, error.diagnostics, fields), collected));
    throw error;
  }
  const standIn = (options.assets as Record<symbol, unknown> | undefined)?.[STAND_IN] === true;
  const offHost = standIn ? [] : picturesOffHost(written.pictures, options.assets?.url === undefined ? "assets.baseUrl" : "assets.url", imageDomains, from);
  if (offHost.length) throw new ElementsError(located(offHost, collected));
  // An Email's pictures (each Canvas, and Svg) are files it links to: drawn now, by `assets.draw` (without it, returned to draw).
  let rendered: Awaited<ReturnType<typeof finishRender>>;
  try {
    rendered = await finishRender(written, options);
  } catch (error) {
    if (error instanceof ElementsError) throw new ElementsError(located(error.diagnostics, collected));
    throw error;
  }
  const all = withFound(diagnostics, rendered.diagnostics, fields);
  return { ...rendered, diagnostics: located([...all, ...callNotes(document.root.type, all, options)], collected), ...used(from) };
}

/**
 * An Email's pictures hosted where its template's images may not load from: the template's check saw only their files'
 * names, so the host each links to (under `assets.baseUrl`, or where `assets.url` said) is checked here, as an Image's
 * src is there, read as a browser reads it (`//cdn.example.com/a.png` is on cdn.example.com). An address on no host (a
 * `blob:` URL, a path or a `data:` image: an editor's preview) isn't hosted anywhere a reader loads it from.
 */
function picturesOffHost(pictures: ReadonlyArray<{ path: string; nodeId?: string; src: string }> | undefined, given: string, domains: readonly string[] | undefined, from: TemplateUsed | undefined): Diagnostic[] {
  if (!pictures?.length || !domains?.length) return [];
  const id = from?.id ?? "its template";
  const list = domains.join(", ");
  return pictures.flatMap((picture) => {
    const where = pictureHost(picture.src);
    if (where === "none") return [];
    let message: string;
    if (where === "unknown") message = `This picture's file loads from ${JSON.stringify(picture.src)} (${given}), whose host can't be read (a sending service's tag fills it in), so it can't be held to ${id}'s image domains (${list})`;
    else if (where.credentials) message = `This picture's file is at ${JSON.stringify(picture.src)} (${given}), which carries credentials (user@host): ${id}'s images load from ${list}`;
    else if (domains.some((domain) => hostMatches(where.host, domain))) return [];
    else message = `This picture's file is hosted at ${where.host} (${given}), which isn't one of ${id}'s image domains (${list})`;
    return [
      {
        code: "template/image-domain",
        severity: "error" as const,
        message: `${message} (required by ${id})`,
        path: picture.path,
        fix: `host the Email's files under one of ${list}`,
        ...(picture.nodeId ? { nodeId: picture.nodeId } : {}),
      },
    ];
  });
}

/**
 * The host a picture's file loads from, as a browser reads its address on any page: a host (with or without its
 * scheme), or none (a `blob:` URL or a `data:` image, or a path, on the page's own host, as an editor's preview links
 * it). A sending service's tag after the host leaves it what's written (`https://cdn.example.com/{{id}}.png`), as in an
 * Image's src; one that can make it any host (`{{cdn}}/a.png`) is unknown, as an address a URL can't read.
 */
function pictureHost(src: string): { host: string; credentials: boolean } | "none" | "unknown" {
  if (src.includes("\uFDD0")) return "unknown";
  if (SERVICE_TAG.test(src)) {
    // eslint-disable-next-line no-control-regex
    const text = src.replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
    const address = readAddress(/^[/\\]{2}/.test(text) ? `https:${text}` : text);
    if (address.kind === "host") return address;
    if (address.kind === "scheme") return "none";
    // A path, unless its first part is a tag: `/{{x}}` filled with "/other.example" is on that host.
    return address.kind === "relative" && !/^[/\\](?:\{[{%]|<%)/.test(text) ? "none" : "unknown";
  }
  const read = (base: string) => {
    try {
      return new URL(src, base);
    } catch {
      return undefined;
    }
  };
  // Read on two pages: an address on a host is on it on both, a path on each page's own.
  const [one, two] = [read("https://one.invalid/"), read("https://two.invalid/")];
  if (!one || !two) return "unknown";
  if (one.protocol !== "http:" && one.protocol !== "https:") return "none";
  if (one.host !== two.host) return "none";
  return { host: one.hostname, credentials: Boolean(one.username || one.password) };
}

/** `validate()`'s options: `plugins`, the packages that add checks (`[await emailClients()]`). */
export type ValidateOptions = PluginsOption;

export interface ValidationResult {
  /** No errors (there may be warnings and notes). */
  valid: boolean;
  /** Each problem: a code, how bad it is, what's wrong and what to do instead, and where (`root.children[2].style.margin`). */
  diagnostics: Diagnostic[];
  /** The template the design's root was, where it was one. */
  template?: TemplateUsed;
}

/**
 * A template's problems, without rendering it or throwing: for editors, tests
 * and agents checking what they wrote. It goes as far as rendering does before
 * writing: custom components expanded (and their output checked), the output's
 * own checks, layout, and what the output can't do as asked (`email/…`).
 * Warnings and notes leave it valid. What needs the written output is left to
 * `render()` (a plugin's `checkOutput`). Email client checks come from a plugin:
 * `validate(email, { plugins: [await emailClients()] })` with
 * @hyper-elements/email-clients; without it, an Email gets one note saying so.
 */
export function validate(element: React.ReactElement | Snapshot, options: ValidateOptions = {}): ValidationResult {
  checkPluginsOption(options.plugins);
  // A template design with formats and none named is checked in each.
  const { document, diagnostics, components, fields, template: from, checkedFormats, collected, leaveOut } = template(element, "validate", { all: true });
  if (checkedFormats) return { valid: checkedFormats.valid, diagnostics: located([...checkedFormats.diagnostics, ...movedNote(options as { emailClients?: unknown })]), ...used(from) };
  // Read as collected: core goes on past each error, leaving out what it's on, so it finds what every stage finds.
  const all = document && collected ? withFound(diagnostics, validateTemplate({ root: collected }, { components, plugins: options.plugins, leaveOut }).diagnostics, fields) : diagnostics;
  const withNotes = located([...all, ...callNotes(document?.root.type, all, options)], collected ?? undefined);
  return { valid: !withNotes.some((d) => d.severity === "error"), diagnostics: withNotes, ...used(from) };
}

/**
 * A template laid out, as text: each block on a line under what holds it, with its width on desktop and what it
 * shows (a heading's words, a link's URL, an image's alt text), and whether a Row stacks on phones. To check a
 * template's layout without reading its HTML. Throws an `ElementsError` listing the problems if it has errors.
 */
export function outline(element: React.ReactElement | Snapshot): string {
  const { document, diagnostics, components, collected } = template(element, "outline");
  if (!document || diagnostics.some((d) => d.severity === "error")) throw new ElementsError(located(diagnostics, collected ?? undefined));
  // Laying it out finds problems of its own (a composite's, an output's): those are the ones it throws.
  const prepared = prepareTemplate(document, { components });
  const root = prepared.resolved?.root;
  if (!root) throw new ElementsError(located([...diagnostics, ...prepared.diagnostics], collected ?? undefined));
  return outlineOf(root);
}

/**
 * A template laid out, for an entry that writes another output (`@hyper-elements/react/pdf`): its tree, every block's
 * width worked out, and what was found. What render() does before it writes HTML; `root` is null where there are
 * errors. The tree is the writers' input, not a format to store: it changes with Elements, and `layout` says which
 * format it's in (a writer refuses one it doesn't read).
 */
export function prepare(
  element: React.ReactElement | Snapshot,
  options?: Record<string, never>
): { root: ResolvedNode | null; diagnostics: Diagnostic[]; layout: number; template?: TemplateUsed } {
  const { document, diagnostics, components, fields, template: from, pending, collected } = template(element, "prepare");
  const at = collected ?? undefined;
  // It takes no options since 0.4: `emailClients` from code written for 0.3 gets the note validate() and render() give, last.
  const moved = movedNote(options as { emailClients?: unknown } | undefined);
  // What a writer is given (/pdf and /image prepare what they draw): a required rule not decided yet is refused, but by
  // the entry that decides it (/image's renderImage(), for a Canvas's measured rules), which is handed them instead.
  const decides = !!(options as Record<symbol, unknown> | undefined)?.[DECIDES];
  const refused = decides ? [] : undecided(pending, "A writer");
  if (refused.length) return { root: null, diagnostics: located([...diagnostics, ...refused], at), layout: LAYOUT_VERSION, ...used(from) };
  if (!document || diagnostics.some((d) => d.severity === "error")) return { root: null, diagnostics: located([...diagnostics, ...moved], at), layout: LAYOUT_VERSION, ...used(from) };
  const prepared = prepareTemplate(document, { components });
  const root = prepared.resolved?.root ?? null;
  const asked = options as Record<symbol, unknown> | undefined;
  // Each picture as the Canvas it's drawn as: its paths (a diagnostic's) said as the Email template's.
  const drawn = prepared.pictures?.length && (asked?.[PICTURES] || asked?.[PLACES])
    ? prepared.pictures.flatMap((picture) => {
        const laid = prepareTemplate(picture.document).resolved;
        return laid ? [{ root: laid.root, laidOut: picture.laidOut, at: (path: string) => picture.at(laid.templatePath?.(path) ?? path) }] : [];
      })
    : [];
  const pictures = { ...(asked?.[PICTURES] && drawn.length ? { [PICTURES]: drawn.map((picture) => picture.root) } : {}), ...(asked?.[PLACES] && drawn.length ? { [PLACES]: drawn } : {}) };
  const inTemplate = (found: readonly Diagnostic[]) => located(withFields(found.map((d) => ({ ...d, path: prepared.resolved?.templatePath?.(d.path) ?? d.path })), fields), at);
  // (A Document is prepared for its PDF and a Canvas for its image: what they can't show that the HTML can is said.)
  return { root, diagnostics: located([...withFound(diagnostics, prepared.diagnostics, fields), ...moved], at), layout: LAYOUT_VERSION, ...used(from), ...(decides && pending?.length ? { [DECIDES]: pending } : {}), ...(asked?.[FOUND] ? { [FOUND]: inTemplate } : {}), ...pictures };
}

export type { OmittedElement, RenderOptions, RenderResult, ResolvedNode };
