/**
 * Custom components expanded into the primitives they're made of, before a
 * document is resolved and rendered. The document keeps them as one node
 * each; only what's rendered is expanded.
 */
import { blockOf, CONDITIONS } from "./conditions";
import { rootInside, type ComponentDefinition, type SupportByTarget, type Target } from "./define";
import { Diagnostics, type Diagnostic } from "./diagnostics";
import { isNode, type ElementsDocument, type Json, type Node } from "./model";
import { checkFragment } from "./normalize";
import { givenIndex } from "./given";
import { reportDeclared } from "./declared";
import { CUSTOM_TYPE, isCustom, propsWithDefaults, registryOf, type ComponentsOption, type CustomDefinition, type Registry } from "./registry";
import { ThemeEnvironment } from "./theme";

/** How deep custom components may expand into others: deeper is a component that contains itself. */
const MAX_DEPTH = 32;

/**
 * Each expanded node's place in the template ("root.children[4].children[1]"), for messages: a Grid's children are
 * where the template has them, not in the Rows and cells it lays them out in (which are the Grid); what a custom
 * component renders is its node, and the nodes inside it are "root.children[2](acme.Card).children[1]".
 */
export type TemplatePaths = WeakMap<Node, string>;

/** A path in an expanded document (a node's place in it, and what follows: ".props.src") as the template's. */
export function templatePathsOf(document: ElementsDocument, paths: TemplatePaths): (path: string) => string {
  const places = new Map<string, string>();
  const visit = (node: Node, at: string) => {
    places.set(at, paths.get(node) ?? at);
    node.children?.forEach((child, index) => isNode(child) && visit(child, `${at}.children[${index}]`));
  };
  visit(document.root, "root");
  return (path) => {
    // The deepest node it starts with.
    for (let at = path; at; at = at.slice(0, Math.max(at.lastIndexOf("."), at.lastIndexOf("["), 0))) {
      const place = places.get(at);
      if (place !== undefined) return place + path.slice(at.length);
    }
    return path;
  };
}

/**
 * `target`, the output the root renders to: given, what a condition takes on a component but that output doesn't
 * show under it (its definition's `conditionSupport`) is reported here, before a Grid is arranged and loses it.
 */
export function expandDocument(document: ElementsDocument, options?: ComponentsOption | Registry, target?: Target): { document: ElementsDocument; diagnostics: Diagnostic[]; paths: TemplatePaths } {
  const registry = registryOf(options);
  const d = new Diagnostics();
  const paths: TemplatePaths = new WeakMap();
  const taken = new Set<string>();
  const collect = (node: Node) => {
    if (node.id) taken.add(node.id);
    node.children?.forEach((child) => isNode(child) && collect(child));
  };
  collect(document.root);
  // Each node is expanded under its root's rules: the template's, or one inside it (a Canvas in an Email): `under`.
  const rootDefinition = registry.get(document.root.type);
  // The tokens each place sees: the theme's, with every enclosing scope's over them. A Page writes them as CSS custom
  // properties: its root every token, a scope those that differ there.
  const themed = document.theme !== undefined ? ThemeEnvironment.of(document.theme, "root.theme") : undefined;
  const page = document.root.type === "Page";
  const properties = (environment: ThemeEnvironment, around?: ThemeEnvironment): Record<string, string> | undefined => {
    if (!page) return undefined;
    const before = around?.customProperties();
    const out: Record<string, string> = {};
    for (const [name, value] of environment.customProperties()) if (before?.get(name) !== value) out[name] = value;
    return Object.keys(out).length ? out : undefined;
  };

  /** What a condition takes on this node's component but the output doesn't show under it. */
  const unshown = (node: Node, path: string) => {
    const declared = target && registry.get(node.type)?.conditionSupport;
    if (!declared) return;
    for (const condition of CONDITIONS) {
      const block = blockOf(node, condition);
      const byStyle: Partial<Record<string, SupportByTarget>> | undefined = declared[condition.name];
      // Hidden where the condition applies (on phones), nothing in its block shows anyway: as the support pass skips it.
      if (!block || !byStyle || (condition.hiddenKey && node.hidden?.[condition.hiddenKey])) continue;
      for (const [key, value] of Object.entries(block)) {
        reportDeclared(d, { type: node.type, id: node.id, props: node.props ?? {} }, `${path}.${condition.name}.${key}`, key, value, byStyle[key]?.[target], target);
      }
    }
  };

  /**
   * A node at `path` (its children's paths start from it), arranged first if its component arranges; it's at `self` in
   * the template. `around`: the tokens where it is; `under`: the root whose rules it's under.
   */
  const visit = (given: Node, path: string, depth: number, under: ComponentDefinition | undefined, self = path, around = themed): Node => {
    unshown(given, path);
    const environment = given.tokens ? (around ?? ThemeEnvironment.empty()).with(given.tokens, `${path}.tokens`) : around;
    const own = environment && (path === "root" ? properties(environment) : given.tokens ? properties(environment, around) : undefined);
    const arrange = registry.get(given.type)?.arrange;
    if (!arrange) return walk(given, path, self, depth, under, environment, undefined, own);
    // Its own children keep their places in the template, wherever it puts them.
    const origins = new Map<Node, string>();
    given.children?.forEach((child, index, children) => isNode(child) && origins.set(child, `${path}.children[${givenIndex(children, index)}]`));
    return walk(arrange(given, { responsive: !!(under ?? rootDefinition)?.responsive }), path, self, depth, under, environment, origins, own);
  };

  /** A node's children expanded; inside an arranged node, what it adds around the children it was given is it (`self`). */
  const walk = (node: Node, path: string, self: string, depth: number, under: ComponentDefinition | undefined, environment: ThemeEnvironment | undefined, origins?: Map<Node, string>, own?: Record<string, string>): Node => {
    const definition = registry.get(node.type)!;
    const inside = rootInside(definition, under, node !== document.root);
    const children = node.children?.map((child, index, given) => {
      if (!isNode(child)) return child;
      const at = origins ? (origins.get(child) ?? self) : `${path}.children[${givenIndex(given, index)}]`;
      const childDefinition = registry.get(child.type);
      if (childDefinition && isCustom(childDefinition)) return expandOne(child, childDefinition, definition, at, depth, inside, at, environment) ?? null;
      if (origins && !origins.has(child)) return walk(child, self, self, depth, inside, environment, origins);
      return visit(child, at, depth, inside, at, environment);
    });
    const { tokens: _, ...rest } = node;
    const out: Node = children?.length ? { ...rest, children: children.filter((child): child is NonNullable<typeof child> => child !== null) } : node.tokens ? rest : node;
    if (own) out.customProperties = own;
    paths.set(out, self);
    return out;
  };

  /**
   * A custom node at `path` expanded, under the rules of `under`; what it renders is at `self` (its own path, or the
   * custom node's that rendered it). The ids in it go after `prefix`: its own id, or the one the render it's in gave it,
   * where that render's outer box has the id of the element it's from.
   */
  const expandOne = (node: Node, definition: CustomDefinition, parent: ComponentDefinition, path: string, depth: number, under: ComponentDefinition | undefined, self = path, environment = themed, prefix: string | null = node.id ?? null): Node | undefined => {
    if (depth >= MAX_DEPTH) {
      d.error("custom/depth", `${node.type} expands into custom elements ${MAX_DEPTH} deep: does it contain itself?`, path, node.id);
      return undefined;
    }
    let raw: unknown;
    const reported: Diagnostic[] = [];
    try {
      const style = { ...(definition.defaultStyle as Record<string, Json> | undefined), ...node.style } as Record<string, Json>;
      raw = definition.expand(propsWithDefaults(definition, node.props) as never, {
        register: (custom) => registry.add(custom),
        style,
        responsive: !!under?.responsive,
        report: (diagnostic) => reported.push(diagnostic),
        theme: environment?.view() ?? {},
        ...(node.id ? { id: node.id } : {}),
      });
    } catch (error) {
      d.error("custom/render", `${node.type} failed to render: ${error instanceof Error ? error.message : String(error)}`, path, node.id);
      return undefined;
    }
    // What its render said that doesn't stop it, at its place: "root.mobile" in it is "root.children[2](acme.Card).mobile".
    const at = `${path}(${node.type})`;
    for (const diagnostic of reported) d.list.push({ ...diagnostic, path: diagnostic.path === "root" || diagnostic.path.startsWith("root.") ? at + diagnostic.path.slice(4) : at });
    if (Array.isArray(raw) || typeof raw !== "object" || raw === null) {
      d.error("custom/render", `${node.type} renders one element (a Column, a Section, …), not ${Array.isArray(raw) ? "several" : JSON.stringify(raw)}`, path, node.id);
      return undefined;
    }
    const { node: expanded, diagnostics } = checkFragment(raw, { parent, root: under, idPrefix: prefix, taken, registry, path: `${path}(${node.type})`, environment });
    for (const diagnostic of diagnostics) d.list.push(diagnostic);
    if (!expanded) return undefined;
    const renderedId = expanded.id ?? null;
    if (node.id && prefix && prefix !== node.id) followIds(expanded, `#${node.id}-`, `#${prefix}-`);
    // Its id is on the outer box of what it renders, as written (the ids in it go after it): one the render gives that
    // box is left out, said.
    if (node.id && expanded.id !== node.id) {
      if (expanded.id) d.add("id/dropped", "info", `The id "${expanded.id}" is left out: the outer box of what ${node.type} renders has the element's own id, "${node.id}"`, `${path}(${node.type}).id`, node.id);
      expanded.id = node.id;
    }
    collectIds(expanded);
    // The custom node's place in a Row and its visibility go onto what it renders; a built-in's (a Menu's, a
    // Social's) phone styles too.
    if (node.style?.flex !== undefined) expanded.style = { ...expanded.style, flex: node.style.flex };
    if (node.hidden) expanded.hidden = { ...expanded.hidden, ...node.hidden };
    // Its display condition goes around what it renders, and around that one's own: the editor's data is the outer one's.
    if (node.displayCondition) {
      const inner = expanded.displayCondition;
      expanded.displayCondition = inner ? { ...node.displayCondition, before: node.displayCondition.before + inner.before, after: inner.after + node.displayCondition.after } : node.displayCondition;
    }
    // So does a built-in's field: a Menu bound to a template field is the Row it becomes.
    if (node.field && !expanded.field && !CUSTOM_TYPE.test(node.type)) expanded.field = node.field;
    for (const condition of CONDITIONS) {
      const rendered = registry.get(expanded.type);
      for (const [key, value] of Object.entries(node[condition.name] ?? {})) {
        const spec = rendered?.style[key];
        if (rendered && spec && condition.allows(spec, key, rendered)) expanded[condition.name] = { [key]: value, ...expanded[condition.name] };
        else d.warning(`${condition.name}/not-shown`, `${node.type}'s ${key} ${condition.on} isn't shown: what it renders (a ${expanded.type}) has no ${key} ${condition.for}`, `${path}.${condition.name}.${key}`, node.id);
      }
    }
    const inner = registry.get(expanded.type)!;
    if (isCustom(inner)) return expandOne(expanded, inner, parent, `${path}(${node.type})`, depth + 1, under, self, environment, renderedId);
    return visit(expanded, `${path}(${node.type})`, depth + 1, under, self, environment);
  };

  /** Links a render makes to the ids in it from the id it's given (`#${context.id}-price`), which goes on its outer box: to those ids, which go after another. */
  const followIds = (fragment: Node, given: string, written: string) => {
    const ids = new Set<string>();
    const each = (node: Node, visit: (node: Node) => void) => {
      visit(node);
      node.children?.forEach((child) => isNode(child) && each(child, visit));
    };
    const follow = (value: Json): Json => {
      if (typeof value === "string") return value.startsWith(given) && ids.has(written + value.slice(given.length)) ? written + value.slice(given.length) : value;
      if (Array.isArray(value)) return value.map(follow);
      return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, held]) => [key, follow(held)])) : value;
    };
    each(fragment, (node) => node.id && ids.add(`#${node.id}`));
    each(fragment, (node) => node.props && (node.props = follow(node.props as Json) as Record<string, Json>));
  };

  const collectIds = (node: Node) => {
    if (node.id) taken.add(node.id);
    node.children?.forEach((child) => isNode(child) && collectIds(child));
  };

  const { theme: _, merged: __, ...rest } = document;
  return { document: { ...rest, root: visit(document.root, "root", 0, rootDefinition) }, diagnostics: d.list, paths };
}
