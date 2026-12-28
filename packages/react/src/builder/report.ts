/**
 * fromDesign()'s report as data, beside its lines as text: each line's code, where it is, the id of what it's about,
 * and the value it's about where it's about one. `issues[i]` is `report[i]`: `report[i]` is its path, ": " and its message (its message alone where it's about
 * the whole design).
 */
import type { Child, Node } from "@hyper-elements/core";

/**
 * What a line of the report is about, so an app can sort the lines without reading them. More codes may come in a minor
 * release: handle the ones you know, and any other as `builder/left-out`.
 *
 * - `builder/left-out`: a value or setting of a block the template doesn't hold is left out; the block is read.
 * - `builder/block-left-out`: a whole block is left out: a row, column or tool with no element in Elements, or one that's
 *   empty in the builder (an image with no URL) or whose image or video isn't at a URL Elements writes.
 * - `builder/link-unset`: a button's or a menu item's link is empty in the builder or holds what a link in Elements can't,
 *   or one of those or a social icon's isn't one Elements writes: it's "#" until one is set.
 * - `builder/written-otherwise`: kept, but written another way, as the message says (a table's header printed on every
 *   page, columns that share a row equally, a service's tag escaped).
 * - `builder/markup`: a tool's text holds what Elements' text doesn't, so it's an Html block of its markup: its words
 *   come back, but not as text to edit.
 */
export type ReportCode = "builder/left-out" | "builder/block-left-out" | "builder/link-unset" | "builder/written-otherwise" | "builder/markup" | (string & {});

/** One line of fromDesign()'s report. */
export interface ReportIssue {
  code: ReportCode;
  /**
   * Where it is: in the design's body (`rows[0].columns[1].contents[2]`, `body` for its own values), or in the element
   * read (`root.children[3]`) for what the template doesn't take of it. Empty where it's about the whole design.
   */
  path: string;
  /**
   * The id of what it's about, where that has one: in the design, the row's, column's or tool's (`values._meta.htmlID`,
   * the id its HTML has); in the element, the node's (`id`), or that of the nearest it's in, the root's aside.
   */
  id?: string;
  /**
   * The value it's about, where it's about one, as what `path` points at holds it: in the design, a key of the row's,
   * column's or tool's `values` (`letterSpacing`, `_override.mobile.letterSpacing` for its value on phones,
   * `menu.items[0].link`); in a text's style, the CSS property (`text-shadow`); in the element, the node's part and
   * name (`style.letterSpacing`, `props.href`, `id`). Two values of one block are two issues with the same code and path
   * and fields of their own. None where a line is about a whole block, several values, or the whole design.
   */
  field?: string;
  message: string;
}

/** Says a line of the report: its message, and the code and value it's about where it has them. */
export type Say = (message: string, code?: ReportCode, field?: string) => void;

/** Each report's codes, by line, where a line has one of its own. */
const CODES = new WeakMap<string[], Map<number, ReportCode>>();
/** Each report's fields, by line, where a line is about one value. */
const FIELDS = new WeakMap<string[], Map<number, string>>();

/** Keeps a value for the report's next line. */
function keep<T>(store: WeakMap<string[], Map<number, T>>, report: string[], value: T): void {
  const values = store.get(report) ?? new Map<number, T>();
  store.set(report, values);
  values.set(report.length, value);
}

/** Says a line in the report, with its code where it has one of its own, and the value it's about where it's one. */
export function note(report: string[], path: string, message: string, code?: ReportCode, field?: string): void {
  if (code && code !== "builder/left-out") keep(CODES, report, code);
  if (field) keep(FIELDS, report, field);
  report.push(path ? `${path}: ${message}` : message);
}

/** A line's path: in the design's body, or in the element read. */
const PATH = /^((?:root|body|rows|headers|footers)(?:\[\d+\]|\.[A-Za-z_$][\w$]*)*): /;
const STEP = /\[(\d+)\]|\.?([A-Za-z_$][\w$]*)/g;

/**
 * The report's lines as data. `design` is the design read; `element(i)` the element the `i`th line's path is in, where it
 * is in one (the one checked, or the one printed).
 */
export function issuesOf(report: readonly string[], design: unknown, element: (line: number) => Node | undefined): ReportIssue[] {
  const codes = CODES.get(report as string[]);
  const fields = FIELDS.get(report as string[]);
  return report.map((line, i) => {
    const path = PATH.exec(line)?.[1] ?? "";
    const id = path.startsWith("root") ? nodeId(path, element(i)) : path ? designId(path, design) : undefined;
    const field = fields?.get(i);
    return { code: codes?.get(i) ?? "builder/left-out", path, ...(id ? { id } : {}), ...(field ? { field } : {}), message: path ? line.slice(path.length + 2) : line };
  });
}

/** The id of the last row, column or tool on a path in the design's body that has one. */
function designId(path: string, design: unknown): string | undefined {
  const body = record(record(design).body);
  let at: unknown = path.startsWith("body") ? body : { rows: body.rows, headers: body.headers, footers: body.footers };
  let id: string | undefined;
  const steps = path.startsWith("body") ? path.slice(4) : path;
  for (const [, index, key] of steps.matchAll(STEP)) {
    at = index === undefined ? record(at)[key] : Array.isArray(at) ? at[Number(index)] : undefined;
    const own = record(record(record(at).values)._meta).htmlID;
    if (typeof own === "string" && own) id = own;
  }
  if (path === "body") {
    const own = record(record(body.values)._meta).htmlID;
    if (typeof own === "string" && own) id = own;
  }
  return id;
}

/** The id of the last node on a path in the element that has one, the root's only for the root itself. */
function nodeId(path: string, root: Node | undefined): string | undefined {
  let at: Node | Child | undefined = root;
  // The root's own id is of what's said of the root: an element with none has none (its path says which it is).
  let id = /^root\.children\[/.test(path) ? undefined : root?.id;
  for (const [, index, key] of path.slice(4).matchAll(STEP)) {
    if (key !== undefined) {
      if (key !== "children") return id;
      continue;
    }
    at = typeof at === "object" && at ? at.children?.[Number(index)] : undefined;
    if (typeof at !== "object" || !at) return id;
    if (at.id) id = at.id;
  }
  return id;
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
