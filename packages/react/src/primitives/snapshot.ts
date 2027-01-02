/**
 * What is checked is what is rendered: a design collected once and captured as inert data (`snapshot()`), which every
 * entry point takes in place of an element and never collects again. Slot content, the code an agent wrote, runs
 * once, on its own (`captureFragment()`), and is spliced in at its mark (`slotMark()`); a preflight sees each slot's
 * captured content before anything is read or expanded, so a refused component's render never runs.
 *
 * A capture holds owned plain data only (strings, numbers, booleans, null, plain objects and arrays, each read once):
 * a getter can't give one value to a check and another to a writer, and nothing the agent wrote runs after it.
 */
import React from "react";
import { checkDocument, CUSTOM_TYPE, ElementsError, elementOf, givenIndex, Registry, setGivenIndex, type CustomDefinition, type Diagnostic, type Json } from "@hyper-elements/core";
import { boundFields, collectNodes, leftOut, SLOT_MARK, SNAPSHOT, withFields, type CollectedTemplate, type JsonNode, type SnapshotData } from "./collect";
import { collectingPrimitives, recordPrimitive } from "./collect";
import { FRAGMENT_LIMITS } from "./limits";
import { BUILT_IN_KEYS, OWN_KEYS, TYPES_OF_TAGS } from "./collect-data";

// ─── Captures ───────────────────────────────────────────────────────────────

/** A captured node: what a component was given, as plain data. */
export interface CapturedNode {
  type: string;
  id?: string;
  field?: string;
  props?: { [key: string]: Json };
  style?: { [key: string]: Json };
  mobile?: { [key: string]: Json };
  hover?: { [key: string]: Json };
  hidden?: { mobile?: boolean; desktop?: boolean };
  displayCondition?: { before: string; after: string; label?: string; description?: string; type?: string };
  variant?: Json;
  tokens?: { [key: string]: Json };
  theme?: { [key: string]: Json };
  children: Array<CapturedNode | string>;
}

/** Content collected on its own and captured: plain JSON, which can be stored and sent, and read back with `readFragment()`. */
export interface FragmentCapture {
  kind: "hyper-elements.fragment";
  version: 1;
  nodes: Array<CapturedNode | string>;
  /** What collecting it found (markup, an async component): a capture with an error is never read. */
  diagnostics: Diagnostic[];
  /** Nothing was collected, for a reason its diagnostics give. */
  aborted: boolean;
  /**
   * Each child's index among its parent's children as given, by its path in the capture
   * ("fragment[0].children[2]"), where joining text and dropping blanks moved it. Diagnostics count children as given.
   * Where the last of the content was dropped, the place after its last node says how many children were given, which
   * what follows the content in a design is counted past: `["a", null]` is `{ "fragment[1]": 2 }`.
   */
  given?: { [path: string]: number };
}

/**
 * A node as data, as an editor holds one: its type (an element's, or its JSX tag: "Text", "Document.Page",
 * "acme.Card"), its props as JSX gives them (`id`, `style` and `hidden` are its own keys, and on a built-in `variant`,
 * `tokens`, `theme` and `field`), and its children: nodes and text, where numbers are text and `null`, `undefined`,
 * booleans and "" are nothing, as in JSX.
 */
export interface FragmentData {
  type: string;
  props?: { [key: string]: unknown };
  /**
   * Its own keys beside its type, as a capture's nodes have them, so what `captureFragment()` returns can be captured
   * again. One given in `props` too is the one in `props`.
   */
  id?: string;
  field?: string;
  style?: { [key: string]: unknown };
  mobile?: { [key: string]: unknown };
  hover?: { [key: string]: unknown };
  hidden?: { mobile?: boolean; desktop?: boolean };
  displayCondition?: { before: string; after: string; label?: string; description?: string; type?: string };
  variant?: unknown;
  tokens?: { [key: string]: unknown };
  theme?: { [key: string]: unknown };
  children?: FragmentChild | readonly FragmentChild[];
}

export type FragmentChild = FragmentData | string | number | boolean | null | undefined | readonly FragmentChild[];

/** The custom components a capture made in this process registered, held off its JSON, for a check by identity. */
const DEFINITIONS = Symbol.for("hyper-elements.fragment.definitions");
const NODE_KEYS = ["type", "id", "field", "props", "style", "mobile", "hover", "hidden", "displayCondition", "variant", "tokens", "theme", "children"];
const MAX_DEPTH = FRAGMENT_LIMITS.depth;
const MAX_BYTES = FRAGMENT_LIMITS.bytes;
/** What a fragment deeper than its limit is told (the place is the diagnostic's path). */
const TOO_DEEP = `A fragment is at most ${MAX_DEPTH} levels deep, counting its elements and the lists and objects in their values`;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * The places in the root that hold values of their own, by what each of their keys is ("*" any other): what's wrong in
 * one leaves out only it, and the rest is read. Anywhere else is a value, left out whole as reading it does: a box
 * (`{ top: NaN, left: 20 }`) without its top would be another box. Followed down with the value, never by its path.
 */
const PLACES: Record<string, Readonly<Record<string, string>>> = {
  root: { props: "values", attrs: "values", style: "block", mobile: "values", hover: "values", theme: "theme" },
  values: {},
  block: { style: "block", mobile: "values", hover: "values" },
  theme: { formats: "formats", styles: "blocks", elements: "elements", components: "elements", radii: "radii", "*": "group" },
  formats: { "*": "theme" },
  blocks: { "*": "block" },
  elements: { "*": "element" },
  element: { style: "block", mobile: "values", hover: "values", variants: "blocks", by: "by" },
  by: { "*": "blocks" },
  group: { "*": "tokens" },
  tokens: { "*": "tokens" },
  radii: { "*": "radius" },
  // A radius token is a number or a shape's corners, a value: any other object is a group of them.
  radius: { "*": "radius" },
};
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
/** What a key of a place is; none outside the root, whose elements are each left out whole. */
const placeIn = (place: string | undefined, key: string): string | undefined => {
  const keys = place && has(PLACES, place) ? PLACES[place] : undefined;
  return place && ((keys && (has(keys, key) ? keys[key] : keys["*"])) ?? "value");
};
const CORNER = /^(?:top|bottom)(?:Left|Right)$/;
const isCorners = (value: object) => Object.keys(value).length > 0 && Object.keys(value).every((key) => CORNER.test(key));
/** What a value with something wrong in it is without that, as reading it has it: nothing where it's one value. */
function without(place: string | undefined, value: object, left: { [key: string]: Json }): Json | undefined {
  if (place === undefined) return left;
  if (place === "value" || (place === "radius" && isCorners(value))) return undefined;
  // A group that only what's wrong in it kept from being a token is still a group, of none.
  const reference = (place === "radius" || place === "tokens") && Object.keys(left).length === 1 && typeof left.$token === "string";
  return reference || (place === "radius" && isCorners(left)) ? {} : left;
}

/**
 * A value copied as plain data, each key read once; what isn't plain data is `jsx/value` at its path. With `deep`, a
 * value nested past the limit is that code instead (a fragment's `fragment/too-deep`).
 */
function owned(value: unknown, path: string, problems: Diagnostic[], depth = 0, deep?: string, place?: string): Json | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return value;
  } else if (value === undefined) return undefined;
  else if (depth < MAX_DEPTH && Array.isArray(value)) {
    const out: Json[] = [];
    const found = problems.length;
    for (let i = 0; i < value.length; i++) {
      const item = owned(value[i], `${path}[${i}]`, problems, depth + 1, deep, place && "value");
      out.push(item === undefined ? null : item);
    }
    return problems.length > found && place ? undefined : out;
  } else if (depth < MAX_DEPTH && isPlainObject(value)) {
    const out: { [key: string]: Json } = {};
    const found = problems.length;
    for (const key of Object.keys(value)) {
      const item = owned(value[key], `${path}.${key}`, problems, depth + 1, deep, placeIn(place, key));
      if (item !== undefined) out[key] = item;
    }
    return problems.length > found ? without(place, value, out) : out;
  }
  if (deep && depth >= MAX_DEPTH && (Array.isArray(value) || isPlainObject(value))) {
    problems.push({ code: deep, severity: "error", message: TOO_DEEP, path });
    return undefined;
  }
  const what = typeof value === "function" ? "a function" : typeof value === "number" ? String(value) : typeof value === "object" ? `${depth >= MAX_DEPTH ? "nested past 64 levels" : `a ${(value as object).constructor?.name ?? "class"} instance`}` : `a ${typeof value}`;
  problems.push({ code: "jsx/value", severity: "error", message: `A value in a design is plain data (text, numbers, lists, objects), not ${what}`, path });
  return undefined;
}

/** Collected nodes captured as plain data. With `level` (data's first is 1), held to a fragment's depth, as reading one is. */
function captureNodes(nodes: Array<JsonNode | string>, at: string, problems: Diagnostic[], level?: number): Array<CapturedNode | string> {
  const out = nodes.map((node, index) => (typeof node === "string" ? node : captureNode(node, `${at}[${givenIndex(nodes, index)}]`, problems, level)));
  out.forEach((_, index) => setGivenIndex(out, index, givenIndex(nodes, index)));
  return out;
}

function captureNode(node: JsonNode, at: string, problems: Diagnostic[], level?: number): CapturedNode {
  const out = { type: node.type, children: [] } as unknown as CapturedNode;
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "children") continue;
    const value = owned(node[key], `${at}.${key}`, problems, level, level === undefined ? undefined : FRAGMENT_LIMITS.tooDeep, at === "root" ? placeIn("root", key) : undefined);
    if (value !== undefined) (out as unknown as Record<string, Json>)[key] = value;
  }
  out.children = captureNodes(node.children, `${at}.children`, problems, level === undefined ? undefined : level + 1);
  return out;
}

/**
 * An element collected on its own and captured as plain data: a slot's content, ready to splice into a design, or
 * to store and send (it's JSON). Its top-level whitespace is kept. A template inside it is `template/not-root`.
 *
 * It takes the same content as data (`{ type, props, children }`, or a list of nodes and text), with the same result
 * as from JSX: text joined, blanks dropped, own keys out of props, an Html block's text as its markup, `Document.Page`
 * a DocumentPage. A type Elements doesn't know is kept, for reading it to say so (`node/unknown-type`) where it's
 * used, and each child's index as given is kept (`given`), which diagnostics count by. Data past a fragment's limits
 * (`describeElements().limits.fragment`) isn't captured: its capture is aborted, with `fragment/too-deep` or
 * `fragment/too-large`, which `readFragment()` throws.
 *
 * Anything else is a TypeError, at the top or inside the data: JSX in a list or in a node's children (elements go in a
 * Fragment), and a node whose type isn't text.
 */
export function captureFragment(element: React.ReactElement | FragmentData | readonly FragmentChild[]): FragmentCapture {
  if (!React.isValidElement(element)) {
    if (Array.isArray(element) || (isPlainObject(element) && typeof element.type === "string")) return captureData(element as FragmentData | readonly FragmentChild[]);
    throw new TypeError(`[Elements] captureFragment() takes JSX or data ({ type, props, children }), not ${element === null ? "null" : Array.isArray(element) ? "a list" : typeof element}`);
  }
  const { nodes, components, diagnostics, aborted, templates, count } = collectNodes(element, { whitespace: true });
  const problems = [...diagnostics];
  if (templates.length) problems.push({ code: "template/not-root", severity: "error", message: "A template is a whole design: content captured on its own (a slot's) can't hold one", path: "jsx" });
  const captured = captureNodes(nodes, "fragment", problems);
  const given = givenOf(captured, count);
  const capture: FragmentCapture = { kind: "hyper-elements.fragment", version: 1, nodes: captured, diagnostics: problems, aborted: !!aborted, ...(Object.keys(given).length ? { given } : {}) };
  Object.defineProperty(capture, DEFINITIONS, { value: Object.freeze([...components]) });
  produced.add(capture);
  return capture;
}

/** Text as React writes it into HTML: what an Html block's text children are as its markup. */
const escapeText = (text: string) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[c]!);

/** What data holds that isn't a node, by its place as given: JSX, or a type that isn't text (which is never printed). */
const notNode = (item: unknown, type: unknown, at: string) =>
  new TypeError(
    React.isValidElement(item)
      ? `[Elements] captureFragment() takes JSX or data, and ${at} is JSX inside data: give it all as JSX, several elements in a Fragment (<>…</>), or every element as { type, props, children }`
      : `[Elements] captureFragment() takes data as text and nodes ({ type: "Text", props, children }), and ${at}'s type is ${type === null ? "null" : typeof type}`
  );

/** Content given as data captured as JSX's would be (see captureFragment()). */
function captureData(data: FragmentData | readonly FragmentChild[]): FragmentCapture {
  const problems: Diagnostic[] = [];
  const given: Record<string, number> = {};
  /** Children as given, flattened, with each one's index as given: blanks dropped, numbers as text, adjacent text joined. */
  const childrenOf = (list: FragmentChild | readonly FragmentChild[] | undefined): { out: Array<{ child: FragmentData | string; at: number }>; count: number } => {
    const flat: FragmentChild[] = [];
    const spread = (item: FragmentChild | readonly FragmentChild[] | undefined) => (Array.isArray(item) ? (item as readonly FragmentChild[]).forEach(spread) : flat.push(item as FragmentChild));
    spread(list);
    const out: Array<{ child: FragmentData | string; at: number }> = [];
    flat.forEach((item, at) => {
      if (item === null || item === undefined || typeof item === "boolean" || item === "") return;
      const text = typeof item === "number" ? String(item) : item;
      const last = out[out.length - 1];
      if (typeof text === "string" && typeof last?.child === "string") last.child += text;
      else out.push({ child: text as FragmentData | string, at });
    });
    return { out, count: flat.length };
  };
  /** A path in the capture as the data gives it: each index counted before blanks were dropped and text joined. */
  const asGiven = (path: string) => path.replace(/\[(\d+)\]/g, (step, index, offset: number) => `[${given[path.slice(0, offset + step.length)] ?? index}]`);
  const nodeOf = (item: FragmentData, path: string, level: number): JsonNode => {
    const name: unknown = item.type;
    if (typeof name !== "string" || React.isValidElement(item)) throw notNode(item, name, asGiven(path));
    const type = Object.prototype.hasOwnProperty.call(TYPES_OF_TAGS, name) ? TYPES_OF_TAGS[name]! : name;
    const node: JsonNode = { type, children: [] };
    if (level > MAX_DEPTH) {
      problems.push({ code: FRAGMENT_LIMITS.tooDeep, severity: "error", message: TOO_DEEP, path: asGiven(path) });
      return node;
    }
    const semantic: Record<string, unknown> = {};
    // Its own keys beside its type, as a capture's node has them.
    for (const key of NODE_KEYS) {
      if (key === "type" || key === "props" || key === "children") continue;
      const value = (item as unknown as Record<string, unknown>)[key];
      if (value !== undefined) node[key] = value;
    }
    const props = isPlainObject(item.props) ? item.props : {};
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || key === "children") continue;
      if (key === "compat") problems.push({ code: "jsx/compat", severity: "warning", message: `A <${type}>'s compat isn't a prop of a template: it's left out`, path: "jsx" });
      else if (OWN_KEYS.has(key) || (BUILT_IN_KEYS.has(key) && !CUSTOM_TYPE.test(type))) node[key] = value;
      else semantic[key] = value;
    }
    // Its children: the node's own, or its props' (as React.createElement takes them).
    const children = childrenOf(item.children !== undefined ? item.children : (props.children as FragmentChild | undefined)).out;
    if (type === "Html") {
      // An Html block's text is its markup, as React writes it.
      for (const { child } of children) if (typeof child === "string") semantic.html = `${typeof semantic.html === "string" ? semantic.html : ""}${escapeText(child)}`;
    }
    if (Object.keys(semantic).length) node.props = semantic;
    const kept = type === "Html" ? children.filter(({ child }) => typeof child !== "string") : children;
    node.children = kept.map(({ child, at }, index) => {
      const childPath = `${path}.children[${index}]`;
      if (at !== index) given[childPath] = at;
      return typeof child === "string" ? child : nodeOf(child, childPath, level + 1);
    });
    return node;
  };
  const { out: top, count } = childrenOf(Array.isArray(data) ? (data as readonly FragmentChild[]) : (data as FragmentData));
  const nodes = top.map(({ child, at }, index) => {
    if (at !== index) given[`fragment[${index}]`] = at;
    return typeof child === "string" ? child : (nodeOf(child, `fragment[${index}]`, 1) as JsonNode | string);
  });
  // How many were given, where the last were dropped or joined: what follows the content is counted past them all.
  if (count !== (top.length ? top[top.length - 1].at + 1 : 0)) given[`fragment[${top.length}]`] = count;
  // (A problem's path counts children as given.)
  givenOn(nodes as Array<CapturedNode | string>, given, "fragment");
  let capture: FragmentCapture = { kind: "hyper-elements.fragment", version: 1, nodes: captureNodes(nodes, "fragment", problems, 1), diagnostics: problems, aborted: false, ...(Object.keys(given).length ? { given } : {}) };
  // Past a limit, reading it would refuse it, so it isn't captured: one diagnostic says so, at the node too deep is in.
  const deep = problems.find((d) => d.code === FRAGMENT_LIMITS.tooDeep);
  const size = deep ? 0 : bytesOf(capture);
  const limit: Diagnostic | undefined = deep ? { ...deep, path: topOf(deep.path) } : size > MAX_BYTES ? { code: FRAGMENT_LIMITS.tooLarge, severity: "error", message: tooLarge(size), path: "fragment" } : undefined;
  if (limit) capture = { kind: "hyper-elements.fragment", version: 1, nodes: [], diagnostics: [...problems.filter((d) => d.code !== FRAGMENT_LIMITS.tooDeep), limit], aborted: true };
  givenOn(capture.nodes, capture.given, "fragment");
  Object.defineProperty(capture, DEFINITIONS, { value: Object.freeze([]) });
  produced.add(capture);
  return capture;
}

/** A fragment's children at a path in it ("fragment", a node's) told where each was given: what reading them counts by. */
function givenOn(children: Array<CapturedNode | string>, given: FragmentCapture["given"], path: string): void {
  children.forEach((child, index) => {
    const at = path === "fragment" ? `fragment[${index}]` : `${path}.children[${index}]`;
    setGivenIndex(children, index, given?.[at] ?? index);
    if (typeof child !== "string") givenOn(child.children, given, at);
  });
}

/** Each child's index as given, by its path in the capture, where it isn't its place there: what `given` holds. */
function givenOf(nodes: ReadonlyArray<CapturedNode | string>, count: number): Record<string, number> {
  const out: Record<string, number> = {};
  const visit = (children: ReadonlyArray<CapturedNode | string>, path: string) =>
    children.forEach((child, index) => {
      const at = path === "fragment" ? `fragment[${index}]` : `${path}.children[${index}]`;
      const given = givenIndex(children, index);
      if (given !== index) out[at] = given;
      if (typeof child !== "string") visit(child.children, at);
    });
  visit(nodes, "fragment");
  // How many were given, where the last were blank or joined.
  if (count > (nodes.length ? givenIndex(nodes, nodes.length - 1) + 1 : 0)) out[`fragment[${nodes.length}]`] = count;
  return out;
}

/** How many children a fragment's content was given as: its nodes, and what was dropped or joined among them. */
function givenCount(nodes: Array<CapturedNode | string>, given: FragmentCapture["given"]): number {
  const last = nodes.length ? givenIndex(nodes, nodes.length - 1) + 1 : 0;
  return Math.max(given?.[`fragment[${nodes.length}]`] ?? 0, last);
}

/** Captures this copy made or read, so a snapshot takes them as they are (with their definitions); others are read again. */
const produced = new WeakSet<object>();

/** The custom components a capture registered where it was made, if it was made in this process. */
export function fragmentDefinitions(capture: FragmentCapture): readonly CustomDefinition<any>[] {
  return ((capture as unknown as Record<symbol, unknown>)[DEFINITIONS] as readonly CustomDefinition<any>[] | undefined) ?? [];
}

/** The top-level node a place in a fragment is in (`fragment[2]`): where a fragment too deep is said to be, not the whole way down. */
const topOf = (path: string) => /^fragment\[\d+\]/.exec(path)?.[0] ?? "fragment";

/** A fragment's size: its JSON's, in UTF-8. */
const bytesOf = (json: unknown) => new TextEncoder().encode(JSON.stringify(json) ?? "").length;
const tooLarge = (size: number) => `A fragment is at most ${MAX_BYTES} bytes (8 MiB) of JSON; this one is ${size}`;

const fragmentError = (message: string, code = "jsx/fragment", path = "fragment"): never => {
  throw new ElementsError([{ code, severity: "error", message, path }]);
};

/**
 * A capture that came from elsewhere (a file, another process) checked and read: its kind and version, every node's
 * keys, every value plain data, at most 64 levels deep (`fragment/too-deep`) and 8 MiB (`fragment/too-large`). Throws an
 * `ElementsError`: with those codes for the limits, `jsx/fragment` for the rest.
 */
export function readFragment(json: unknown): FragmentCapture {
  let size = 0;
  try {
    size = bytesOf(json);
  } catch {
    fragmentError("A fragment is JSON");
  }
  if (size > MAX_BYTES) fragmentError(tooLarge(size), FRAGMENT_LIMITS.tooLarge);
  if (!isPlainObject(json) || json.kind !== "hyper-elements.fragment") fragmentError('A fragment is { kind: "hyper-elements.fragment", version: 1, nodes, diagnostics, aborted }');
  const input = json as Record<string, unknown>;
  if (input.version !== 1) fragmentError(`This Elements reads fragments of version 1, not ${JSON.stringify(input.version)}`);
  if (!Array.isArray(input.nodes) || !Array.isArray(input.diagnostics) || typeof input.aborted !== "boolean") fragmentError("A fragment has nodes, diagnostics (lists) and aborted (true or false)");
  const problems: Diagnostic[] = [];
  const node = (value: unknown, at: string, depth: number): CapturedNode | string => {
    if (typeof value === "string") return value;
    if (depth > MAX_DEPTH) fragmentError(TOO_DEEP, FRAGMENT_LIMITS.tooDeep, topOf(at));
    if (!isPlainObject(value) || typeof value.type !== "string") return fragmentError(`${at} is a node ({ type, …, children }) or text`);
    const extra = Object.keys(value).find((key) => !NODE_KEYS.includes(key));
    if (extra) fragmentError(`${at}.${extra} isn't part of a node (${NODE_KEYS.join(", ")})`);
    const out = { type: value.type, children: [] } as unknown as CapturedNode;
    for (const key of NODE_KEYS) {
      if (key === "type" || key === "children" || value[key] === undefined) continue;
      const copy = owned(value[key], `${at}.${key}`, problems, depth, FRAGMENT_LIMITS.tooDeep);
      if (copy !== undefined) (out as unknown as Record<string, Json>)[key] = copy;
    }
    if (value.children !== undefined && !Array.isArray(value.children)) fragmentError(`${at}.children is a list`);
    out.children = ((value.children as unknown[] | undefined) ?? []).map((child, i) => node(child, `${at}.children[${i}]`, depth + 1));
    return out;
  };
  const nodes = (input.nodes as unknown[]).map((child, i) => node(child, `fragment[${i}]`, 1));
  const first = problems[0];
  if (first?.code === FRAGMENT_LIMITS.tooDeep) fragmentError(first.message, first.code, topOf(first.path));
  if (first) fragmentError(first.message.replace(/^A value in a design/, `${first.path}: a value in a fragment`));
  const diagnostics = (input.diagnostics as unknown[]).map((d) => {
    const copy = owned(d, "fragment.diagnostics", problems) as unknown as Diagnostic;
    if (!isPlainObject(copy) || typeof copy.code !== "string" || typeof copy.message !== "string" || !["error", "warning", "info"].includes(copy.severity as string)) fragmentError("A fragment's diagnostics each have a code, a severity and a message");
    return { ...copy, path: typeof copy.path === "string" ? copy.path : "jsx" };
  });
  let given: FragmentCapture["given"];
  if (input.given !== undefined) {
    if (!isPlainObject(input.given)) fragmentError("A fragment's given is an object: each node's path to its index as given");
    given = {};
    for (const [path, index] of Object.entries(input.given as Record<string, unknown>)) {
      if (!/^fragment\[\d+\](?:\.children\[\d+\])*$/.test(path) || typeof index !== "number" || !Number.isInteger(index) || index < 0) {
        fragmentError(`A fragment's given maps a node's path to its index as given, not ${JSON.stringify(path)} to ${JSON.stringify(index)}`);
      }
      given[path] = index as number;
    }
  }
  const capture: FragmentCapture = { kind: "hyper-elements.fragment", version: 1, nodes, diagnostics, aborted: input.aborted as boolean, ...(given && Object.keys(given).length ? { given } : {}) };
  givenOn(capture.nodes, capture.given, "fragment");
  // Read: a snapshot takes it as it is, as it takes a capture made here.
  produced.add(capture);
  return capture;
}

// ─── Marks ──────────────────────────────────────────────────────────────────

/**
 * The mark a template's render sees in place of a slot's content: `snapshot()` splices the slot's captured content in
 * where it is. Anywhere else it's an error (`jsx/slot-mark`).
 */
export function slotMark(path: string): React.ReactElement {
  return React.createElement(SlotMark, { path });
}

function SlotMark({ path }: { path: string }): React.ReactElement | null {
  const collection = collectingPrimitives();
  return collection ? recordPrimitive(collection, SLOT_MARK, { path }) : null;
}

// ─── Snapshots ──────────────────────────────────────────────────────────────

/** A design collected once and captured: every entry point takes it in place of an element, and collects nothing again. */
export interface Snapshot {
  readonly kind: "hyper-elements.snapshot";
}

export interface SnapshotOptions {
  /** Each slot's content, by its path: an element (captured here, once) or a capture. */
  fragments?: Record<string, React.ReactElement | FragmentCapture>;
  /** Each slot's custom components, by path: the definitions its custom type names may resolve to (no other). */
  bind?: Record<string, readonly CustomDefinition<any>[]>;
  /**
   * Called for each slot after its content is spliced in, before anything is read or expanded: its captured host
   * (`null` where the mark was placed other than once, with `marks` the count) and the host's path. Returns diagnostics.
   */
  preflight?: (slot: string, capture: FragmentCapture, host: { node: CapturedNode; path: string } | null, marks: number) => Diagnostic[];
}

const isElement = (value: unknown): value is React.ReactElement => React.isValidElement(value);

/** Where each slot's mark is, as (parent, index) pairs, and the parent's path. */
function findMarks(node: CapturedNode, path: string, out: Map<string, Array<{ parent: CapturedNode; index: number; path: string }>>): void {
  node.children.forEach((child, index) => {
    if (typeof child === "string") return;
    if (child.type === SLOT_MARK) {
      const slot = String((child.props as { path?: unknown } | undefined)?.path ?? "");
      out.set(slot, [...(out.get(slot) ?? []), { parent: node, index, path }]);
    } else findMarks(child, `${path}.children[${givenIndex(node.children, index)}]`, out);
  });
}

/** Adjacent strings joined, as reading the tree would; each child keeps its index as given, which diagnostics count by. */
function joinText(children: Array<CapturedNode | string>): Array<CapturedNode | string> {
  const out: Array<CapturedNode | string> = [];
  children.forEach((child, index) => {
    if (typeof child === "string" && typeof out[out.length - 1] === "string") out[out.length - 1] += child;
    else {
      const given = givenIndex(children, index);
      setGivenIndex(out, out.push(child) - 1, given);
    }
  });
  return out;
}

/** A capture's content, a copy, each node at its index as the capture gives it now (its caller may have changed it). */
function contentOf(fragment: FragmentCapture): Array<CapturedNode | string> {
  const nodes = fragment.nodes.map((node) => (typeof node === "string" ? node : (JSON.parse(JSON.stringify(node)) as CapturedNode)));
  givenOn(nodes, fragment.given, "fragment");
  return nodes;
}

/**
 * A node's children with each slot's content in place of its mark, counted as given: the content's from the mark's
 * place, and what follows past everything its slot was given, what capturing it dropped or joined too.
 */
function spliced(children: Array<CapturedNode | string>, slots: ReadonlyMap<number, FragmentCapture>): Array<CapturedNode | string> {
  const out: Array<CapturedNode | string> = [];
  let past = 0;
  children.forEach((child, index) => {
    const at = givenIndex(children, index) + past;
    const fragment = slots.get(index);
    if (!fragment) {
      setGivenIndex(out, out.push(child) - 1, at);
      return;
    }
    const nodes = contentOf(fragment);
    past += givenCount(nodes, fragment.given) - 1;
    nodes.forEach((node, i) => {
      const given = at + givenIndex(nodes, i);
      setGivenIndex(out, out.push(node) - 1, given);
    });
  });
  return out;
}

/** A path in a design with its slots' marks in it, as the path once each slot's content is in its mark's place. */
function movedBy(marks: ReadonlyMap<string, ReadonlyArray<{ parent: CapturedNode; index: number; path: string }>>, fragments: ReadonlyMap<string, FragmentCapture>): (path: string) => string {
  /** By the parent's path: each mark's place among its children as given, and how many more its content is than one. */
  const at = new Map<string, Array<[place: number, more: number]>>();
  for (const [slot, places] of marks) {
    const fragment = fragments.get(slot);
    if (!fragment) continue;
    const more = givenCount(contentOf(fragment), fragment.given) - 1;
    for (const { parent, index, path } of places) at.set(path, [...(at.get(path) ?? []), [givenIndex(parent.children, index), more]]);
  }
  return (path) => {
    if (!at.size || !path.startsWith("root")) return path;
    let parent = "root";
    return path.replace(/\.children\[(\d+)\]/g, (step, index: string) => {
      const past = (at.get(parent) ?? []).reduce((sum, [place, more]) => (place < Number(index) ? sum + more : sum), 0);
      parent += step;
      return `.children[${Number(index) + past}]`;
    });
  };
}

/**
 * A design collected once and captured as inert data, its slots' content spliced in at their marks: what every entry
 * point (`render()`, `validate()`, `prepare()`, `inspect()`, `renderImage()`, `renderPdf()`) takes in place of the
 * element, without collecting it again.
 */
export function snapshot(element: React.ReactElement, options: SnapshotOptions = {}): Snapshot {
  if (!isElement(element)) throw new TypeError(`[Elements] snapshot() takes a design as JSX, not ${element === null ? "null" : typeof element}`);
  const { nodes: top, components, diagnostics: said, aborted, templates, wrong } = collectNodes(element);
  const diagnostics: Diagnostic[] = [...said];
  const done = (collected: CollectedTemplate): Snapshot => brand(collected);
  if (templates.length) {
    diagnostics.push({ code: "template/not-root", severity: "error", message: "snapshot() takes a design; a design whose root is a template is check()ed by @hyper-elements/react/template", path: "jsx" });
    return done({ document: null, diagnostics, components, collected: null });
  }
  if (top.length !== 1 || typeof top[0] === "string") {
    if (!aborted) diagnostics.push({ code: "jsx/root", severity: "error", message: top.length ? "A design renders one root (an Email, a Page, a Document or a Canvas) and nothing beside it" : "The JSX rendered no Elements root (an Email, a Page, a Document or a Canvas)", path: "jsx" });
    return done({ document: null, diagnostics, components, collected: null });
  }
  const leaveOut = leftOut(top[0], wrong);
  const markup = new Set([...wrong.values()].flat());
  const root = captureNode(top[0], "root", diagnostics);
  // An error on an element of the design's own leaves it out where the design is written without what has errors. One on
  // the root's own values, or HTML where an element goes, leaves out only that: the rest is read either way.
  const readPast = new Set<Diagnostic>();
  for (const d of diagnostics) {
    if (d.severity !== "error") continue;
    const path = markup.has(d) ? undefined : elementOf(d.path);
    if (path) leaveOut.push({ path, cause: { code: d.code, path: d.path } });
    if (d.code === "jsx/markup" || d.path.startsWith("root") || (markup.has(d) && leaveOut.some((each) => each.cause.code === d.code && each.cause.path === d.path))) readPast.add(d);
  }
  const stops = (d: Diagnostic) => d.severity === "error" && !readPast.has(d);
  // Each slot's content captured once, on its own.
  const fragments = new Map<string, FragmentCapture>();
  for (const [slot, given] of Object.entries(options.fragments ?? {})) {
    fragments.set(slot, isElement(given) ? captureFragment(given) : produced.has(given) ? given : readFragment(given));
  }
  const marks = new Map<string, Array<{ parent: CapturedNode; index: number; path: string }>>();
  findMarks(root, "root", marks);
  for (const slot of marks.keys()) {
    if (!fragments.has(slot)) diagnostics.push({ code: "jsx/slot-mark", severity: "error", message: `The mark for the slot ${slot || "(unnamed)"} has no content: snapshot() is given none for it`, path: "jsx" });
  }
  // Splice each slot's content in at its mark.
  const byParent = new Map<CapturedNode, Map<number, FragmentCapture>>();
  for (const [slot, at] of marks) {
    const fragment = fragments.get(slot);
    if (fragment) for (const { parent, index } of at) byParent.set(parent, (byParent.get(parent) ?? new Map()).set(index, fragment));
  }
  // What the design's own elements were found at moves with them, past what the slots before them were given.
  const moved = movedBy(marks, fragments);
  for (const d of diagnostics) d.path = moved(d.path);
  for (const each of leaveOut) Object.assign(each, { path: moved(each.path), cause: { ...each.cause, path: moved(each.cause.path) } });
  for (const [parent, slots] of byParent) parent.children = spliced(parent.children, slots);
  const joinAll = (node: CapturedNode) => {
    node.children = joinText(node.children);
    for (const child of node.children) if (typeof child !== "string") joinAll(child);
  };
  joinAll(root);
  // Each slot: what collecting it found (at the slot's field), and the preflight on its captured host.
  let refused = false;
  for (const [slot, fragment] of fragments) {
    const at = marks.get(slot) ?? [];
    // Each a copy: the snapshot keeps it, and the capture stays its caller's to change.
    for (const d of fragment.diagnostics) diagnostics.push({ ...d, ...(d.clients ? { clients: [...d.clients] } : {}), ...(d.path === "jsx" || d.path.startsWith("fragment") ? { path: `values.${slot}` } : {}) });
    if (fragment.aborted || fragment.diagnostics.some((d) => d.severity === "error")) refused = true;
    if (options.preflight) {
      const host = at.length === 1 ? { node: at[0].parent, path: moved(at[0].path) } : null;
      const found = options.preflight(slot, fragment, host, at.length);
      diagnostics.push(...found);
      if (found.some((d) => d.severity === "error")) refused = true;
    } else if (at.length !== 1) {
      diagnostics.push({ code: "jsx/slot-mark", severity: "error", message: `The slot ${slot}'s mark is placed ${at.length} times: once, in the node that holds its content`, path: "jsx" });
      refused = true;
    }
  }
  if (refused || diagnostics.some(stops)) return done({ document: null, diagnostics, components, collected: root as unknown as JsonNode });
  // The definitions read: the design's own, and for each slot only those it's bound to (a custom component the slot
  // defined itself is never read in place of the template's).
  const definitions = new Map<string, CustomDefinition<any>>();
  for (const definition of components) definitions.set(definition.type, definition);
  for (const [slot, fragment] of fragments) {
    const bound = options.bind?.[slot];
    for (const definition of bound ?? fragmentDefinitions(fragment)) {
      const known = definitions.get(definition.type);
      if (known && known !== definition) {
        diagnostics.push({ code: "custom/duplicate", severity: "error", message: `Two different custom elements are named ${definition.type}: the design's and the slot ${slot}'s`, path: `values.${slot}` });
      } else definitions.set(definition.type, definition);
    }
  }
  const collected = root as unknown as JsonNode;
  if (diagnostics.some(stops)) return done({ document: null, diagnostics, components: [...definitions.values()], collected });
  const read = checkDocument({ root: collected }, new Registry([...definitions.values()]));
  const fields = boundFields(collected, "root", new Map());
  return done({ document: read.document, diagnostics: withFields([...diagnostics, ...read.diagnostics], fields), components: [...definitions.values()], collected, fields, ...(leaveOut.length ? { leaveOut } : {}) });
}

/** A collected design branded as a snapshot: every copy of Elements reads it by the shared symbol. */
function brand(collected: CollectedTemplate, extra: Partial<SnapshotData> = {}): Snapshot {
  const out = { kind: "hyper-elements.snapshot" as const };
  Object.defineProperty(out, SNAPSHOT, { value: Object.freeze({ collected, ...extra }) });
  return Object.freeze(out);
}

/** A snapshot with what a template adds to it: its id and version, and its required rules not yet decided. */
export function withTemplate(snap: Snapshot, extra: Pick<SnapshotData, "template" | "pending">): Snapshot {
  const data = (snap as unknown as Record<symbol, SnapshotData>)[SNAPSHOT];
  return brand({ ...data.collected, ...(extra.template ? { template: extra.template } : {}) }, extra);
}
