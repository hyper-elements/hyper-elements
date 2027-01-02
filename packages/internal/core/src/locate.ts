/**
 * A diagnostic's path read into data (`location`): the indexes of the element it's on, counting children as given,
 * what custom elements' renders it's inside, and the key and property it's about. Keys with dots in them ("a.b") are
 * read against the input where it's at hand; a path it can't read has no location.
 */
import type { Diagnostic, DiagnosticLocation } from "./diagnostics";
import { givenIndex } from "./given";

/** An element's own keys: what follows its path's indexes. */
const KEYS = new Set(["type", "id", "field", "props", "style", "mobile", "hover", "hidden", "displayCondition", "children", "variant", "tokens", "theme"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The child of an input node at an index as given. */
function childAt(node: unknown, index: number): unknown {
  const children = isRecord(node) ? node.children : undefined;
  if (!Array.isArray(children)) return undefined;
  const position = children.findIndex((_, at) => givenIndex(children, at) === index);
  return position < 0 ? undefined : children[position];
}

/** A path as data, read against `root`, the input's root as given, where there's one. Undefined where it isn't in the tree. */
export function locate(path: string, root?: unknown): DiagnosticLocation | undefined {
  let rest: string;
  // A template's theme at the document's top level is its root's.
  if (path === "theme" || path.startsWith("theme.")) rest = `.${path}`;
  else if (path === "root" || path.startsWith("root.") || path.startsWith("root(")) rest = path.slice(4);
  else return undefined;
  const indexes: number[] = [];
  const within: Array<{ type: string; indexes: number[] }> = [];
  let node: unknown = root;
  let into = indexes;
  for (;;) {
    const child = /^\.children\[(\d+)\]/.exec(rest);
    if (child) {
      const index = Number(child[1]);
      into.push(index);
      node = node === undefined ? undefined : childAt(node, index);
      rest = rest.slice(child[0].length);
      continue;
    }
    const custom = /^\(([^()]+)\)/.exec(rest);
    if (custom) {
      const inside = { type: custom[1], indexes: [] as number[] };
      within.push(inside);
      into = inside.indexes;
      // What a render gave isn't at hand: its keys are read from the path alone.
      node = undefined;
      rest = rest.slice(custom[0].length);
      continue;
    }
    break;
  }
  const out: DiagnosticLocation = { indexes, ...(within.length ? { within } : {}) };
  if (rest === "") return out;
  const key = /^\.([A-Za-z]+)(?=$|[.[])/.exec(rest);
  if (!key || !KEYS.has(key[1])) return undefined;
  out.key = key[1];
  rest = rest.slice(key[0].length);
  const property: Array<string | number> = [];
  let value: unknown = isRecord(node) ? node[key[1]] : undefined;
  while (rest) {
    const index = /^\[(\d+)\]/.exec(rest);
    if (index) {
      property.push(Number(index[1]));
      value = Array.isArray(value) ? value[Number(index[1])] : undefined;
      rest = rest.slice(index[0].length);
      continue;
    }
    if (rest[0] !== ".") return undefined;
    // The longest key the value has that the path goes on with: "a.b" where it's one key.
    let name: string | undefined;
    if (isRecord(value)) {
      for (const own of Object.keys(value)) {
        const next = rest[own.length + 1];
        if (rest.startsWith(`.${own}`) && (next === undefined || next === "." || next === "[") && (name === undefined || own.length > name.length)) name = own;
      }
    }
    name ??= /^\.([^.[]*)/.exec(rest)![1];
    property.push(name);
    value = isRecord(value) ? value[name] : undefined;
    rest = rest.slice(name.length + 1);
  }
  if (property.length) out.property = property;
  return out;
}

/** Diagnostics with their location, read against the input's root where it's at hand. */
export function located(diagnostics: Diagnostic[], root?: unknown): Diagnostic[] {
  return diagnostics.map((diagnostic) => {
    if (diagnostic.location) return diagnostic;
    const location = locate(diagnostic.path, root);
    return location ? { ...diagnostic, location } : diagnostic;
  });
}
