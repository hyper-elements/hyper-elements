/**
 * `@hyper-elements/react/inspect`: what each root takes, and what a template holds, as data, without rendering
 * anything. For an agent's tool call or an editor: "can I use this here?" before writing, and "is each part of this
 * template allowed in its root?" after. Read from the elements' definitions, the same ones validation and the
 * generated guide read, so the three agree. Synchronous; it loads no engine, browser or network.
 *
 * Every result carries `version`: its shape changes only with a new version.
 *
 * It imports no React: describing the elements loads no renderer, and loads under React Server Components'
 * `react-server` condition. `inspect()` of JSX reads it with the main entry's collecting render, which a design written
 * with Elements' elements has loaded; a snapshot needs nothing more.
 */
import {
  componentRoots,
  givenIndex,
  located,
  Registry,
  ThemeEnvironment,
  validateTemplate,
  CONDITION_NAMES,
  CUSTOM_TYPE,
  ROOT_NAMES,
  type ConditionName,
  type Diagnostic,
  type Json,
  type PropertyDescription,
  type RootName,
  type StyleGroup,
} from "@hyper-elements/core";
// No React: what's read of a design comes from the main entry's collecting render, registered as it loads.
import type { ReactElement } from "react";
import type { Snapshot } from "../primitives/snapshot";
import { collector, snapshotData, withFound, type JsonNode } from "../primitives/collect-data";

export type { ConditionName, Diagnostic, PropertyDescription, RootName, StyleGroup };
export {
  describeComponent,
  describeComponents,
  describeElement,
  describeElements,
  INSPECT_VERSION,
  type ComponentDescription,
  type ComponentsDescription,
  type ConditionDescription,
  type DescribeOptions,
  type ElementDescription,
  type ElementsDescription,
  type PaperDescription,
} from "./describe";
import { INSPECT_VERSION } from "./describe";

export interface InspectedNode {
  /** Where it is, as diagnostics say it: "root", "root.children[2]". */
  path: string;
  type: string;
  id?: string;
  /** The template field it shows, where a template's render binds it (`headline`, `stories[1].image`). */
  field?: string;
  /** The roots its element may go in. */
  roots: RootName[];
  /** Whether the template's root takes it. */
  allowed: boolean;
  /** What it's given, as written: "props.href", "style.padding", "mobile.fontSize", "hover.color", "hidden.mobile". */
  given: string[];
  /** The problems found on it (its props, styles and blocks, and what it renders), not on its children. */
  problems: Diagnostic[];
}

/** A template's theme, as `inspect()` lists it: what an agent can refer to. */
export interface ThemeDescription {
  /** Each token, its group, and its value at the root (null where it doesn't resolve). */
  tokens: Array<{ path: string; group: string; value: Json | null }>;
  /** The roles it defines: the tokens built-in elements read ("colors.primary" for a Button). */
  roles: string[];
  /** Its named styles' names, for `style={{ apply: [...] }}`. */
  styles: string[];
  /** Each element it gives defaults: its variants' names, and the prop its `by` styles go by. */
  elements: Array<{ type: string; variants: string[]; by?: string }>;
  /** @deprecated Renamed `elements`: the same list, kept for readers of this version. */
  components: Array<{ type: string; variants: string[]; by?: string }>;
}

export interface Inspection {
  version: typeof INSPECT_VERSION;
  /** The template's theme (with its root's `formats`), or null where it has none. */
  theme: ThemeDescription | null;
  /** The template's root, or null where it has none Elements knows. */
  root: RootName | null;
  /** No errors (there may be warnings and notes), as `validate()` says. */
  valid: boolean;
  /**
   * Each element in the template, in document order, as written: one its root doesn't take is here too, with
   * `allowed: false` and its error in `problems`. Each `path` is the one diagnostics give.
   */
  nodes: InspectedNode[];
  /** Everything found, as `validate()` finds it. */
  diagnostics: Diagnostic[];
  /** The template the design's root was (its id and version), where it was one: what's inspected is the design it built. */
  template?: { id: string; version: string };
}

/**
 * What a template holds, as data: each element, what it's given, whether its root takes it, and the problems
 * found on it. It checks what `validate()` checks, without rendering.
 */
export function inspect(element: ReactElement | Snapshot): Inspection {
  const snapshot = snapshotData(element);
  if (!snapshot && !isElement(element)) {
    throw new TypeError(`[Elements] inspect() takes a design as JSX (<Email>…</Email>, <Page>…</Page>), not ${element === null ? "null" : typeof element}`);
  }
  const collect = collector();
  if (!snapshot && !collect) {
    throw new TypeError("[Elements] inspect() reads JSX with @hyper-elements/react's collecting render, which isn't loaded: import the design's elements from @hyper-elements/react, or pass snapshot(design)");
  }
  const { document, diagnostics: read, components, collected, fields, template, leaveOut } = snapshot ? collectedOf(snapshot) : collect!(element as object);
  // As validate() checks it: read as collected, going on past each error.
  const diagnostics = located(document && collected ? withFound(read, validateTemplate({ root: collected }, { components, leaveOut }).diagnostics, fields) : read, collected ?? undefined);
  const registry = new Registry(components);
  const rootType = document?.root.type;
  const root = rootType && (ROOT_NAMES as readonly string[]).includes(rootType) ? (rootType as RootName) : null;
  const nodes: InspectedNode[] = [];
  const visit = (node: JsonNode, path: string) => {
    const definition = registry.get(node.type);
    const roots = definition ? componentRoots(definition, registry) : [];
    nodes.push({
      path,
      type: node.type,
      ...(typeof node.id === "string" && node.id ? { id: node.id } : {}),
      ...(typeof node.field === "string" && !CUSTOM_TYPE.test(node.type) ? { field: node.field } : {}),
      roots,
      allowed: !!root && roots.includes(root),
      given: given(node),
      problems: diagnostics.filter((diagnostic) => on(diagnostic.path, path)),
    });
    (Array.isArray(node.children) ? node.children : []).forEach((child, index, children) => {
      if (child && typeof child === "object") visit(child, `${path}.children[${givenIndex(children, index)}]`);
    });
  };
  // The tree as collected, not as read: reading leaves out an element its root doesn't take (and merges text), and
  // what's listed here is every element written, at the paths diagnostics name.
  if (document && collected) visit(collected, "root");
  return { version: INSPECT_VERSION, root, theme: describeTheme(document?.theme, registry), valid: !diagnostics.some((d) => d.severity === "error"), nodes, diagnostics, ...(template ? { template } : {}) };
}

/** React's brands of an element (18's, and 19's), read with no React loaded here. */
const ELEMENT_BRANDS = new Set([Symbol.for("react.element"), Symbol.for("react.transitional.element")]);
const isElement = (value: unknown): boolean => typeof value === "object" && value !== null && ELEMENT_BRANDS.has((value as { $$typeof?: symbol }).$$typeof as symbol);

/** A snapshot's design as collected, with what its template adds (as collectTemplate() reads one). */
function collectedOf(snapshot: NonNullable<ReturnType<typeof snapshotData>>) {
  return { ...snapshot.collected, ...(snapshot.template ? { template: snapshot.template } : {}) };
}

/** A theme, as `inspect()` lists it. */
function describeTheme(theme: { [key: string]: Json } | undefined, registry: Registry): ThemeDescription | null {
  if (!theme) return null;
  const environment = ThemeEnvironment.of(theme, "root.theme");
  const tokens = environment.paths().map((path) => {
    const resolved = environment.resolve(path);
    return { path, group: path.split(".")[0], value: resolved.ok ? resolved.value : null };
  });
  const roles = [...new Set(registry.all().flatMap((definition) => Object.values(definition.roles ?? {})))].filter((path) => environment.has(path));
  const isObject = (value: unknown): value is Record<string, Json> => typeof value === "object" && value !== null && !Array.isArray(value);
  // A read theme gives each element under one of its two names: `elements`, or `components`, its name before.
  const defaults = { ...(isObject(theme.components) ? theme.components : {}), ...(isObject(theme.elements) ? theme.elements : {}) };
  const elements = Object.entries(defaults).map(([type, given]) => {
    const own = isObject(given) ? given : {};
    const by = isObject(own.by) ? Object.keys(own.by)[0] : undefined;
    return { type, variants: isObject(own.variants) ? Object.keys(own.variants) : [], ...(by ? { by } : {}) };
  });
  return { tokens, roles, styles: isObject(theme.styles) ? Object.keys(theme.styles) : [], elements, components: elements };
}

/**
 * The keys a node was given, by where they're written. A condition's block written in `style` (`style={{ mobile: { … } }}`)
 * is the condition's, as reading takes it; a custom element takes no condition, so in its style it's a style.
 */
function given(node: JsonNode): string[] {
  const keys = (prefix: string, values: unknown) => (values && typeof values === "object" && !Array.isArray(values) ? Object.keys(values).map((key) => `${prefix}.${key}`) : []);
  const style = node.style && typeof node.style === "object" && !Array.isArray(node.style) ? (node.style as Record<string, unknown>) : {};
  const lifts = !CUSTOM_TYPE.test(node.type);
  const own = Object.keys(style).filter((key) => !(lifts && CONDITION_NAMES.has(key)));
  const condition = (name: string) => [...keys(name, node[name]), ...(lifts ? keys(name, style[name]) : [])];
  const themed = ["variant", "tokens", "theme"].filter((key) => node[key] !== undefined);
  return [...keys("props", node.props), ...themed, ...own.map((key) => `style.${key}`), ...condition("mobile"), ...condition("hover"), ...keys("hidden", node.hidden)];
}

/** Whether a diagnostic's path is on a node itself (or what it renders), not on one of its children. */
function on(diagnostic: string, node: string): boolean {
  if (diagnostic === node) return true;
  if (!diagnostic.startsWith(node)) return false;
  const rest = diagnostic.slice(node.length);
  return (rest.startsWith(".") || rest.startsWith("(")) && !rest.startsWith(".children[");
}
