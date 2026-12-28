/**
 * What's read of a collected design without React: a snapshot's data, the tree's node shape, and how the read's
 * diagnostics are joined with core's. `@hyper-elements/react/inspect` imports these, and no React; it reaches the
 * collecting render (which needs React) through `collector()`, registered by the main entry's collect.tsx.
 */
import { givenIndex, type Diagnostic } from "@hyper-elements/core";
import type { CollectedTemplate } from "./collect";

/** The brand every copy of Elements recognizes a snapshot by (`snapshot()`): its collected design is under it. */
export const SNAPSHOT = Symbol.for("hyper-elements.snapshot");

/** A required rule a template's check couldn't decide yet (one measured with fonts): a writer refuses the snapshot. */
export interface PendingRule {
  rule: string;
  format?: string;
  /** The writer that decides it ("@hyper-elements/react/image's renderImage()"). */
  decidedBy: string;
}

/** What a snapshot holds, under `SNAPSHOT`. */
export interface SnapshotData {
  collected: CollectedTemplate;
  template?: { id: string; version: string };
  pending?: readonly PendingRule[];
  /** Its template's image domains, where its Email has pictures: render() checks the host their files go under. */
  imageDomains?: readonly string[];
}

/** A snapshot's data, where the value is one (from any copy of Elements). */
export function snapshotData(value: unknown): SnapshotData | undefined {
  const data = value && typeof value === "object" ? (value as Record<symbol, unknown>)[SNAPSHOT] : undefined;
  return data && typeof data === "object" && "collected" in data ? (data as SnapshotData) : undefined;
}

/** The JSX tags that aren't their element's type: `<Document.Page>` is a DocumentPage. */
export const TAGS: Readonly<Record<string, string>> = Object.freeze({ DocumentPage: "Document.Page" });
/** Each such tag's type. */
export const TYPES_OF_TAGS: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(TAGS).map(([type, tag]) => [tag, type])));

/**
 * Where a node's own keys go: the rest of its JSX props are its semantic props. Phone and hover styles are blocks of its
 * style; a mobile={…} or hover={…} prop is an unknown prop, whose message says so.
 */
export const OWN_KEYS: ReadonlySet<string> = new Set(["id", "style", "hidden", "displayCondition"]);
/**
 * A built-in's theme props (its variants, a scope's tokens, a root's theme) and the template field it shows. A
 * custom element keeps props of these names: a `field` it declares is its own.
 */
export const BUILT_IN_KEYS: ReadonlySet<string> = new Set(["variant", "tokens", "theme", "field"]);

export interface JsonNode {
  type: string;
  [key: string]: unknown;
  children: Array<JsonNode | string>;
}

/** Each bound node's template field, by its path as collected (the paths diagnostics name). */
export function boundFields(node: JsonNode, path: string, out: Map<string, string>): Map<string, string> {
  if (typeof node.field === "string") out.set(path, node.field);
  node.children.forEach((child, index, children) => typeof child !== "string" && boundFields(child, `${path}.children[${givenIndex(children, index)}]`, out));
  return out;
}

/**
 * Diagnostics with the template field of the node each is about, or of the nearest bound node holding it: a problem in
 * a bound Heading's Span is the headline's too.
 */
export function withFields(diagnostics: Diagnostic[], fields: ReadonlyMap<string, string> | undefined): Diagnostic[] {
  if (!fields?.size) return diagnostics;
  return diagnostics.map((diagnostic) => {
    if (diagnostic.field !== undefined) return diagnostic;
    for (let path = diagnostic.path; path; ) {
      const field = fields.get(path);
      if (field !== undefined) return { ...diagnostic, field };
      // Up one step: past a key (".style.color"), an expansion ("(acme.Card)") or a child index.
      const cut = Math.max(path.lastIndexOf("."), path.lastIndexOf("("));
      path = cut > 0 ? path.slice(0, cut) : "";
    }
    return diagnostic;
  });
}

/**
 * What the collecting render's read of a design said, then what core found on the document it read: core reads that
 * document again, and says again what's as true of it read (a block hidden on phones and on desktops), which a design
 * is told once.
 */
export function withFound(said: Diagnostic[], found: Diagnostic[], fields: ReadonlyMap<string, string> | undefined): Diagnostic[] {
  // Its severity too: an error is never left out for a warning that reads the same.
  const key = (diagnostic: Diagnostic) => `${diagnostic.severity}\n${diagnostic.code}\n${diagnostic.path}\n${diagnostic.message}`;
  const heard = new Set(said.map(key));
  return [...said, ...withFields(found, fields).filter((diagnostic) => !heard.has(key(diagnostic)))];
}

/** Where the main entry's collecting render is registered, for an entry that loads no React (`/inspect`). */
const COLLECTOR = Symbol.for("hyper-elements.collect-template");

/** The collecting render: JSX collected into Elements' tree and checked (collect.tsx's `collectTemplate`). */
export type Collector = (element: object, options?: { all?: boolean; built?: boolean }) => CollectedTemplate;

/** Registers the collecting render, for the entries that load no React. The first copy of Elements to load keeps its. */
export function registerCollector(collect: Collector): void {
  (globalThis as Record<symbol, unknown>)[COLLECTOR] ??= collect;
}

/** The collecting render, where a copy of Elements' main entry has loaded (any design written with its elements has). */
export function collector(): Collector | undefined {
  const found = (globalThis as Record<symbol, unknown>)[COLLECTOR];
  return typeof found === "function" ? (found as Collector) : undefined;
}
