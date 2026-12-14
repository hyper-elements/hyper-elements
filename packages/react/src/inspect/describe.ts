/**
 * What each root takes, and the facts an editor needs about names, limits and measures, as data: read from the
 * elements' definitions, the same ones validation and the generated guide read. No React here: a host that only
 * describes the elements loads no renderer, and this loads under React Server Components' `react-server` condition.
 */
import {
  describeComponent as describeOne,
  describeComponents as describeAll,
  describeConditions,
  CUSTOM_TYPE,
  EMAIL_PHONE_MARGIN,
  ID_PATTERN,
  MIN_PHONE_WIDTH,
  PAGE_PHONE_WIDTH,
  PAPERS,
  ROOT_NAMES,
  type ComponentDescription as Described,
  type ConditionName,
  type CustomDefinition,
  type PageSize,
  type RootName,
} from "@hyper-elements/core";
import { FRAGMENT_LIMITS } from "../primitives/limits";

/** An element (a built-in one, or a custom one), with its props and styles, as `describeElements()` gives it. */
export type ElementDescription = Described & {
  /**
   * The JSX tag that writes it, where it's a built-in one: its type, but `Document.Page` for a `DocumentPage`. A custom
   * element has none here: its tag is the name it's imported as, and its `type` is what a design holds.
   */
  tag?: string;
};
/** @deprecated Renamed `ElementDescription`. */
export type ComponentDescription = ElementDescription;

/** The shape of what this entry returns: a new version is a new shape. Fields added beside the others leave it as it is. */
export const INSPECT_VERSION = 2;

/** A custom element (made with `defineElement()`), described alongside the built-in ones. */
interface WithDefinition {
  definition: CustomDefinition<any>;
}

export interface DescribeOptions {
  /** Only what this root takes, with phone styles only under a root that has phones. */
  root?: RootName;
  /** Custom elements (made with `defineElement()`), described with the built-in ones. */
  elements?: readonly WithDefinition[];
  /** @deprecated Renamed `elements`. Given with it, an element in `elements` wins over one of the same type here. */
  components?: readonly WithDefinition[];
}

export interface ConditionDescription {
  /** "mobile", "hover": the block of `style` it's written in. */
  name: ConditionName;
  /** "on phones", "on hover". */
  on: string;
  /** The roots it may be set under. */
  roots: RootName[];
}

/** A paper a Document's `size` takes. */
export interface PaperDescription {
  /** Its physical size, portrait, in `unit`. */
  width: number;
  height: number;
  /** ISO's sizes are in mm, the US's in inches. */
  unit: "mm" | "in";
  /** Its size in CSS px (96 to the inch), portrait, as a Document lays it out. */
  px: { width: number; height: number };
}

export interface ElementsDescription {
  version: typeof INSPECT_VERSION;
  /** The root it's narrowed to, if one was given. */
  root?: RootName;
  /** The roots a template can have. */
  roots: RootName[];
  /** Each element, with its props and styles: their kinds, groups, defaults and the roots that take them. */
  elements: ElementDescription[];
  /** The style blocks an element may have besides its own style, and the roots that take each. */
  conditions: ConditionDescription[];
  /** Each built-in element's JSX tag, and the type it writes in a design: `"Document.Page": "DocumentPage"`. */
  tags: Record<string, string>;
  /** Each root's type, and the JSX tag of the element that's that root: `Document: "Document"`. */
  rootTags: Partial<Record<RootName, string>>;
  /** What a name accepts, as a regular expression's source: an element's `id`, and a custom element's `type`. */
  names: { id: string; customType: string };
  /**
   * How large a captured fragment may be (`captureFragment()`, `readFragment()`): `depth` levels, counting its elements
   * and the lists and objects in their values, and `bytes` of JSON; past them it's refused with `tooDeep`'s code or
   * `tooLarge`'s.
   */
  limits: { fragment: { depth: number; bytes: number; tooDeep: string; tooLarge: string } };
  /** Each paper a Document's `size` takes, by name. */
  papers: Record<PageSize, PaperDescription>;
  /**
   * Where phone styles apply: an Email's up to its width plus `emailMargin` px (`<Email width={600}>`'s up to 620px);
   * a Page's up to its `breakpoints.mobile`, `pageBreakpoint` where it sets none, and never below `pageMinimum`.
   */
  phones: { emailMargin: number; pageBreakpoint: number; pageMinimum: number };
}

/** @deprecated Renamed `ElementsDescription`, whose list is `elements`: what `describeComponents()` returns. */
export type ComponentsDescription = Omit<ElementsDescription, "elements"> & { components: ElementDescription[] };

/** The built-in types whose JSX tag isn't their type. */
const TAGS: Readonly<Record<string, string>> = Object.freeze({ DocumentPage: "Document.Page" });

/** A built-in's JSX tag (its type, or a member of another element's: `Document.Page`); none for a custom element. */
const tagOf = (type: string): string | undefined => (CUSTOM_TYPE.test(type) ? undefined : (TAGS[type] ?? type));

/** A description with its JSX tag, where it's a built-in. */
const tagged = (described: Described): ElementDescription => {
  const tag = tagOf(described.type);
  return tag ? { ...described, tag } : described;
};

/**
 * The core's options: the definitions of the elements given, and the root. One of a type given in `elements` is
 * taken over one of that type in `components`; two different ones of a type in the same option are refused, as before.
 */
const coreOptions = (options: DescribeOptions) => {
  const elements = (options.elements ?? []).map((element) => element.definition);
  const types = new Set(elements.map((definition) => definition.type));
  const components = (options.components ?? []).map((element) => element.definition).filter((definition) => !types.has(definition.type));
  return { components: [...elements, ...components], ...(options.root ? { root: options.root } : {}) };
};

/** A paper's size in CSS px, portrait, as `pageBox()` works it out. */
const paperPx = (paper: { width: number; height: number; unit: "mm" | "in" }) => {
  const inches = (value: number) => (paper.unit === "mm" ? value / 25.4 : value);
  return { width: Math.round(inches(paper.width) * 96 * 100) / 100, height: Math.round(inches(paper.height) * 96 * 100) / 100 };
};

/**
 * Every element a template can use (the built-in ones and those given), each with its props and styles: what
 * each takes, its group, its default, and the roots that take it. With `root`, only what that root takes. Beside them,
 * what names accept, how large a fragment may be, the papers, and where phone styles apply.
 */
export function describeElements(options: DescribeOptions = {}): ElementsDescription {
  const conditions = describeConditions(coreOptions(options));
  const elements = describeAll(coreOptions(options)).map(tagged);
  const roots = options.root ? [options.root] : [...ROOT_NAMES];
  return {
    version: INSPECT_VERSION,
    ...(options.root ? { root: options.root } : {}),
    roots,
    elements,
    conditions: options.root ? conditions.filter((condition) => condition.roots.includes(options.root!)).map((condition) => ({ ...condition, roots: [options.root!] })) : conditions,
    tags: Object.fromEntries(elements.flatMap((element) => (element.tag ? [[element.tag, element.type]] : []))),
    rootTags: Object.fromEntries(roots.map((root) => [root, tagOf(root)!])),
    names: { id: ID_PATTERN.source, customType: CUSTOM_TYPE.source },
    limits: { fragment: { depth: FRAGMENT_LIMITS.depth, bytes: FRAGMENT_LIMITS.bytes, tooDeep: FRAGMENT_LIMITS.tooDeep, tooLarge: FRAGMENT_LIMITS.tooLarge } },
    papers: Object.fromEntries(Object.entries(PAPERS).map(([name, paper]) => [name, { width: paper.width, height: paper.height, unit: paper.unit, px: paperPx(paper) }])) as Record<PageSize, PaperDescription>,
    phones: { emailMargin: EMAIL_PHONE_MARGIN, pageBreakpoint: PAGE_PHONE_WIDTH, pageMinimum: MIN_PHONE_WIDTH },
  };
}

/** The type a built-in's JSX tag writes, where it isn't the tag: `Document.Page`'s. */
const TYPES_OF_TAGS: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(TAGS).map(([type, tag]) => [tag, type])));

/**
 * One element, as `describeElements()` describes it, by its type or a built-in's JSX tag (`Document.Page`); undefined
 * where there's no such element, or `root` doesn't take it.
 */
export function describeElement(type: string, options: DescribeOptions = {}): (ElementDescription & { version: typeof INSPECT_VERSION }) | undefined {
  const described = describeOne(Object.prototype.hasOwnProperty.call(TYPES_OF_TAGS, type) ? TYPES_OF_TAGS[type]! : type, coreOptions(options));
  return described && { version: INSPECT_VERSION, ...tagged(described) };
}

/** @deprecated Renamed `describeElements()`, which gives the list as `elements`: this gives it as `components`, as before. */
export function describeComponents(options: DescribeOptions = {}): ComponentsDescription {
  // The list renamed in its place, so its keys come in the order they did.
  return Object.fromEntries(Object.entries(describeElements(options)).map(([key, value]) => [key === "elements" ? "components" : key, value])) as unknown as ComponentsDescription;
}

/** @deprecated Renamed `describeElement()`: the same function. */
export const describeComponent = describeElement;
