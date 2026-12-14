/**
 * Component definitions: one per component, the source of its props, styles,
 * children, targets, support in each output and editors. Types, validation,
 * the support pass and property discovery are all read from these.
 */
import type { EditorKind, InputOf, Kind, OutputOf } from "./kinds";
import type { Json, Node } from "./model";

/** What a component is, for the nesting rules: a component belongs to one or more. */
export type Category = "root" | "section" | "layout" | "block" | "inline" | "shape";

/** The outputs Elements renders. */
export type Target = "email" | "web" | "print" | "pdf" | "image";

export const TARGETS: readonly Target[] = ["email", "web", "print", "pdf", "image"];

/** The roots a template can have: each decides the output (`render()` writes an Email's HTML, a Page's, …). */
export type RootName = "Email" | "Page" | "Document" | "Canvas";

export const ROOT_NAMES: readonly RootName[] = ["Email", "Page", "Document", "Canvas"];

/** What a style is about, for the guide and `describeComponents()`: the group it's listed in. */
export type StyleGroup = "Layout" | "Size" | "Position" | "Spacing" | "Typography" | "Background" | "Border" | "Effects";

export const STYLE_GROUPS: readonly StyleGroup[] = ["Layout", "Size", "Position", "Spacing", "Typography", "Background", "Border", "Effects"];

export interface PropSpec<K extends Kind<any, any> = Kind<any, any>, R extends boolean = boolean> {
  kind: K;
  required?: R;
  label: string;
  description?: string;
  /**
   * How to fill it well, in plain English, for whoever (or whatever agent) gives its value: never enforced, only shown
   * (`describeComponents()`, a template's `describe()` and its `check()`'s review items). `description` says what it is.
   */
  guidance?: string;
  /**
   * The roots it may be given under (default: every root its component goes in). Under another root it's a
   * `prop/not-supported` error naming these.
   */
  roots?: readonly RootName[];
  /** Used where the prop isn't given (not written into the document). */
  default?: OutputOf<K>;
  /** Editors may change it (default true). */
  editable?: boolean;
  /**
   * The editor of a property of a team's own, where the prop is one (`defineProperty()`: `currency({ symbol: "$" })` is
   * the prop, with this). Set by the property, not written: a prop of `prop`'s helpers is edited with its kind's
   * editor. The value is its kind's either way; an app with no editor by the property's name shows the kind's.
   */
  editor?: EditorUse<OutputOf<K>>;
  /** How each output shows it: required for every output its component renders to (a test checks). */
  support?: SupportByTarget;
}

/**
 * The editor of a property of a team's own on one prop: its name, the kind of value it edits (by that kind's editor),
 * and its options as this prop has them. It's data: the editor's control is each editing app's, by this name.
 */
export interface EditorUse<V = any> {
  readonly name: string;
  readonly edits: EditorKind;
  readonly options: { readonly [name: string]: Json };
  /**
   * Type only: the value it edits, so a prop of another kind doesn't take it. A method, so a kind with no value of its
   * own (a template's slot, whose value is `never`) is still a prop.
   */
  _edits?(value: V): void;
}

/** The property of a team's own a prop is, where it's one: its name, and its options as the prop has them. */
export function propertyOf(spec: PropSpec): { name: string; options: { readonly [name: string]: Json } } | undefined {
  const { editor } = spec;
  return editor === undefined ? undefined : { name: editor.name, options: editor.options };
}

/** A style's or prop's support, by output. */
export type SupportByTarget = Partial<Record<Target, Support | readonly Support[]>>;

/**
 * Where what an output shows of a style or prop is known from: the output's writer itself, which turns it into markup
 * the output shows (checked in Chromium, for email with and without <style>); CSS written as is, which browsers show as
 * asked; or assumed, not yet checked. What email clients do with the HTML isn't declared here: it's the email-clients
 * plugin's (plan email-client-models, D9).
 */
export type SupportSource = "writer" | "css" | "assumed";

/**
 * How an output shows a style or prop, or some of its values (`values`, or
 * `when` the value, on a node with such props, is such): as asked (`full`);
 * not quite as asked (`partial`: what it shows); or not at all (`none`: what it
 * does instead). Read by the support pass every output runs: `partial` is a
 * note, `none` a warning; one `assumed` is only ever a note.
 */
export type Support =
  | { level: "full"; source: SupportSource }
  | {
      level: "partial" | "none";
      shows: string;
      values?: readonly Json[];
      when?: (value: Json, node: { props: Record<string, Json>; style?: Record<string, Json>; mobile?: Record<string, Json> }) => boolean;
      source: SupportSource;
      /** What to change. */
      fix?: string;
    };

export interface StyleSpec<K extends Kind<any, any> = Kind<any, any>> {
  kind: K;
  label: string;
  description?: string;
  /** Passed down to children that don't set it (text styles). */
  inherited?: boolean;
  /** May be overridden on phones (`mobile`). */
  mobile?: boolean;
  /**
   * The roots it may be set under (default: every root its component goes in). Under another root it's a
   * `style/not-supported` error naming these, in `style` and in its condition blocks alike.
   */
  roots?: readonly RootName[];
  /** The group it's listed in; default: the group of its name (`STYLE_GROUP_OF`), as a style's name is CSS's. */
  group?: StyleGroup;
  editable?: boolean;
  /** How each output shows it: required for every output its component renders to (a test checks). */
  support?: SupportByTarget;
}

export type PropSpecs = Record<string, PropSpec>;
export type StyleSpecs = Record<string, StyleSpec>;

export interface ChildrenRule {
  /** Text (strings) may be children. */
  text?: boolean;
  /** Components of these categories may be children. */
  categories?: readonly Category[];
  /** These types may be children, whatever their category. */
  types?: readonly string[];
}

export interface TargetSupport {
  /** What's different in this target, for docs and diagnostics. */
  note?: string;
}

/** A change to a node: what a composite editor writes. */
export interface NodePatch {
  props?: Record<string, Json | undefined>;
  style?: Record<string, Json | undefined>;
  hover?: Record<string, Json | undefined>;
}

/** An editor that reads and writes several props at once (a button's colors). */
export interface CompositeEditor<V = any> {
  /** The conceptual editor ("buttonColors"); editors map it to a widget. */
  editor: string;
  /** The paths it reads and writes ("style.color", "hover.backgroundColor"). */
  covers: readonly string[];
  read(node: Pick<Node, "props" | "style" | "hover">): V;
  write(value: V): NodePatch;
}

export type EditorGroup =
  | { title: string; paths: readonly string[] }
  | { title: string; composite: CompositeEditor };

/**
 * A component's definition. `H` is its hover styles' keys: a definition made with `defineComponent()` keeps the list it
 * gives (none: `readonly []`), so the types of its `style.hover` can be exactly those; the default is any of its styles.
 */
export interface ComponentDefinition<P extends PropSpecs = PropSpecs, S extends StyleSpecs = StyleSpecs, H extends readonly (keyof S & string)[] = readonly (keyof S & string)[]> {
  type: string;
  label: string;
  description: string;
  categories: readonly Category[];
  props: P;
  style: S;
  /** The component's own style, under what the author sets and over what's inherited (as a browser's defaults are). */
  defaultStyle?: { [K in keyof S]?: OutputOf<S[K]["kind"]> };
  /** Default style that depends on a prop's value (a Heading's size on its level), over `defaultStyle`. */
  defaultStyleBy?: { prop: keyof P & string; values: Record<string, { [K in keyof S]?: OutputOf<S[K]["kind"]> }> };
  /** Style keys that may be set for `hover`. */
  hover?: H;
  /**
   * The theme's tokens it reads as defaults, by style ("borderTop.color" for part of one): a root's and a scope's text
   * and background, a Button's colors. Applied where the theme (or, for a scope, the scope) defines the token.
   */
  roles?: Readonly<Record<string, string>>;
  /**
   * Styles a condition takes on this component that an output doesn't show under it, by condition, style and
   * output (a Page root's phone font size): reported when the template is expanded, before a Grid is arranged.
   */
  conditionSupport?: Partial<Record<"mobile" | "hover", Partial<Record<keyof S & string, SupportByTarget>>>>;
  children: ChildrenRule;
  /**
   * How wide it is where nothing sets its width: `stretch` fills its parent's
   * content width; `shrink` takes its own size (an image's, a button's
   * content).
   */
  sizing: "stretch" | "shrink" | "none";
  /** A root that has a phone width (Email, Page): `mobile` and `hidden` apply under it. */
  responsive?: boolean;
  /**
   * A built-in that lays its children out with other components (a Grid's Rows of Columns): its node as those,
   * before layout. Its children (and their ids) are kept as they are. `responsive`: whether the root it's under has a
   * phone width; under one that hasn't (a Canvas, in an Email too), it adds nothing for phones.
   */
  arrange?: (node: Node, where: { responsive: boolean }) => Node;
  /** Where it renders; a target left out is a diagnostic. */
  targets: Partial<Record<Target, TargetSupport>>;
  /**
   * The roots it may go in, of those whose output it renders to (default: every one whose children reach it). Under
   * another such root it's the `notAllowed` error, by default `element/not-supported` naming these; under a root
   * whose output it doesn't render to, it's `target/unsupported`, as for any component.
   *
   * A root that names roots here goes in them as a nested root (a Canvas in an Email): what's in it is under its rules,
   * not the outer root's. `rootInside` says which root's rules a node's children are under; every walk that reads
   * nodes by their root's rules asks it.
   */
  roots?: readonly RootName[];
  notAllowed?: { code: string; message: (root: string) => string };
  editor?: { groups: readonly EditorGroup[] };
}

/**
 * The root whose rules a node's children are under: the node's own definition where the node is a root inside
 * another (a Canvas in an Email: see `roots`), else `around`, the root the node is under. `nested`: the node isn't
 * the template's root. Asked as a template is read (normalize.ts) and expanded (expand.ts). describe.ts lists a nested
 * root among the components of the roots it names, and what's in it among its own root's. The email writer cuts each
 * nested Canvas out as a picture (writers/email/pictures.ts).
 */
export function rootInside(definition: ComponentDefinition, around: ComponentDefinition | undefined, nested: boolean): ComponentDefinition | undefined {
  return nested && definition.categories.includes("root") ? definition : around;
}

/** Keeps the literal types of a definition's props and styles, for the derived TypeScript types. */
export function defineComponent<const P extends PropSpecs, const S extends StyleSpecs, const H extends readonly (keyof S & string)[] = readonly []>(
  definition: ComponentDefinition<P, S, H>
): ComponentDefinition<P, S, H> {
  return definition;
}

/** A prop of `kind`; the type keeps whether it's required and whether it has a default. */
export function prop<K extends Kind<any, any>, const R extends boolean = false, const D extends OutputOf<K> | undefined = undefined>(
  kind: K,
  options: Omit<PropSpec<K, R>, "kind" | "default"> & { default?: D }
): PropSpec<K, R> & { default: D } {
  return { kind, ...options } as PropSpec<K, R> & { default: D };
}

// ─── Types derived from definitions ─────────────────────────────────────────

type RequiredKeys<P extends PropSpecs> = { [K in keyof P]: Exclude<P[K]["required"], undefined> extends true ? K : never }[keyof P];
type OptionalKeys<P extends PropSpecs> = Exclude<keyof P, RequiredKeys<P>>;

/** The props a component takes, as authors write them. */
export type PropsInput<P extends PropSpecs> = { [K in RequiredKeys<P>]: InputOf<P[K]["kind"]> } & {
  [K in OptionalKeys<P>]?: InputOf<P[K]["kind"]>;
};

/** Its style, as authors write it. */
export type StyleInput<S extends StyleSpecs> = { [K in keyof S]?: InputOf<S[K]["kind"]> };

/** Its style once normalized (in a document). */
export type StyleOutput<S extends StyleSpecs> = { [K in keyof S]?: OutputOf<S[K]["kind"]> };

/** A node of this component in the template tree, before normalization. */
export type NodeInput<D extends ComponentDefinition<any, any>> = D extends ComponentDefinition<infer P, infer S>
  ? {
      type: D["type"];
      id?: string;
      props?: PropsInput<P>;
      style?: StyleInput<S>;
      mobile?: StyleInput<S>;
      hover?: StyleInput<S>;
      hidden?: { mobile?: boolean; desktop?: boolean };
      children?: Array<{ type: string; [key: string]: unknown } | string>;
    }
  : never;

export type { EditorKind };
