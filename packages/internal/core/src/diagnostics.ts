/**
 * What validation, resolution and conversion found: one list, each entry
 * naming the node (by id where it has one) and the path to the value.
 */

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  /** Stable, for tools to match on: "prop/unknown", "layout/overflow", … */
  code: string;
  severity: Severity;
  message: string;
  /** Where in the input: `root.children[1].style.padding`. */
  path: string;
  /** The node's id, once it has one. */
  nodeId?: string;
  /** The template field the node shows (`headline`, `stories[1].image`), where it's bound to one: it or what holds it. */
  field?: string;
  /** The email clients it's about (a plugin's, such as email-clients'); absent: none in particular. */
  clients?: readonly string[];
  /** What to change. */
  fix?: string;
  /** Where to see more about it (an https URL). */
  see?: string;
  /**
   * The diagnostic this one follows from, in the same list: found only once what that one is on was left out (a
   * render with `errors: "omit"`, and `validate()`, which goes on past each error the same way). A plugin's has none.
   */
  cause?: DiagnosticCause;
  /** Where in the input, as data: `path` read, children counted as given. Absent where it isn't in the tree ("jsx"). */
  location?: DiagnosticLocation;
}

/**
 * Where a diagnostic is, as data: what `path` says, read. `root.children[2](acme.Card).children[0].style.a.b` is
 * `{ indexes: [2], within: [{ type: "acme.Card", indexes: [0] }], key: "style", property: ["a.b"] }`.
 */
export interface DiagnosticLocation {
  /** The element it's on, each child's index from the root down, counting children as given: [] is the root. */
  indexes: number[];
  /** Inside what a custom element renders: each custom element in turn, with the indexes in its render. */
  within?: Array<{ type: string; indexes: number[] }>;
  /** What of the element it's on: "props", "style", "mobile", "hover", "hidden", "displayCondition", "id", "type", "children", "variant", "tokens", "theme", "field". Absent: the element. */
  key?: string;
  /** Inside that: a prop's or a style's name, then each key or index into its value. */
  property?: Array<string | number>;
}

/** Which diagnostic another follows from: its code and path, as it is in the same list. */
export interface DiagnosticCause {
  code: string;
  path: string;
}

/** What a diagnostic may add: the email clients it's about, what to change, where to see more, what it follows from. */
export interface ClientFields {
  clients?: readonly string[];
  fix?: string;
  see?: string;
  cause?: DiagnosticCause;
}

export class Diagnostics {
  readonly list: Diagnostic[] = [];

  add(code: string, severity: Severity, message: string, path: string, nodeId?: string, extra: ClientFields = {}): void {
    const d: Diagnostic = { code, severity, message, path };
    if (nodeId !== undefined) d.nodeId = nodeId;
    if (extra.clients) d.clients = [...extra.clients];
    if (extra.fix) d.fix = extra.fix;
    if (extra.see) d.see = extra.see;
    if (extra.cause) d.cause = { ...extra.cause };
    this.list.push(d);
  }

  error(code: string, message: string, path: string, nodeId?: string, extra?: ClientFields): void {
    this.add(code, "error", message, path, nodeId, extra);
  }

  warning(code: string, message: string, path: string, nodeId?: string, extra?: ClientFields): void {
    this.add(code, "warning", message, path, nodeId, extra);
  }

  get hasErrors(): boolean {
    return this.list.some((d) => d.severity === "error");
  }
}

/** Append each new finding once. A theme is checked at every use, and drawing a picture checks it again. */
export function addDiagnosticsOnce(list: Diagnostic[], previous: Diagnostic[] = []): Diagnostic[] {
  const key = (d: Diagnostic) => JSON.stringify([d.code, d.path, d.severity, d.message, d.clients]);
  const seen = new Set(previous.map(key));
  const out = [...previous];
  for (const d of list) {
    const id = key(d);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(d);
  }
  return out;
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

/** One line per diagnostic, for error messages and logs: with the email clients it's about, what to change and how to see it, where it says. */
export function formatDiagnostics(diagnostics: readonly Diagnostic[]): string {
  return diagnostics
    .map((d) => `${d.severity} ${d.code} at ${d.path}: ${d.message}${d.clients ? ` [${d.clients.join(", ")}]` : ""}${d.fix ? ` Fix: ${d.fix}` : ""}${d.see ? ` See: ${d.see}` : ""}`)
    .join("\n");
}

/** Thrown where a template with errors can't be rendered (`validate()` lists the problems without throwing). */
export class ElementsError extends Error {
  readonly diagnostics: Diagnostic[];

  constructor(diagnostics: Diagnostic[]) {
    const errors = diagnostics.filter((d) => d.severity === "error");
    super(`[Elements] The template has ${errors.length} error${errors.length === 1 ? "" : "s"}:\n${formatDiagnostics(errors)}`);
    this.name = "ElementsError";
    this.diagnostics = diagnostics;
  }
}
