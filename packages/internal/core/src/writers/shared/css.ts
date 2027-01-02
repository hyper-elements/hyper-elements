/**
 * Writing markup and CSS from resolved values: escaping, and each value kind
 * as CSS. Shared by every HTML target.
 */
import type { Border, BorderSide, FontFamily, Insets, LineHeight, Radius } from "../../kinds";
import { relativeSize } from "../../kinds";
import type { Json } from "../../model";
import type { ResolvedNode, ResolvedText } from "../../resolve";

/** A width as a share of `of`, in %. */
export const share = (width: number, of: number) => `${Math.round((width / of) * 1e4) / 100}%`;

/** A Table's column as a share of the table, unless it has columns that keep their own px. */
export function columnWidth(table: ResolvedNode, width: number, index: number, total: number): number | string {
  const size = table.columnSizes?.[index] ?? "share";
  return size === "px" ? width : size === "free" ? "auto" : share(width, total);
}

export function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;");
}

/** An HTML attribute list, skipping absent values. */
export function attrs(values: Record<string, string | number | undefined | null | false>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([name, value]) => ` ${name}="${escapeAttr(String(value))}"`)
    .join("");
}

/** A value written as it is: not shortened, not rewritten (a page style's: a URL, a gradient). */
export class Verbatim {
  constructor(readonly text: string) {}
  toString(): string {
    return this.text;
  }
}

/** A style's name as CSS's property: `backgroundColor` is `background-color`. */
export const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** A declaration's value: `Verbatim` is written as it is (a page style's: a URL, a gradient), the rest with colours shortened. */
export type Declarations = Array<[string, string | number | Verbatim | undefined]>;

/** Declarations as a style attribute's text, skipping absent values. */
export function css(declarations: Declarations, important = false): string {
  return declarations
    .filter((d): d is [string, string | number | Verbatim] => d[1] !== undefined && d[1] !== "")
    .map(([property, value]) => `${property}:${value instanceof Verbatim ? value.text : shortColors(String(value))}${important ? "!important" : ""}`)
    .join(";");
}

/** `#ffffff` as `#fff` wherever it's the same color: bytes count in email (Gmail clips at 102 KB). */
export function shortColors(value: string): string {
  return value.replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3(?![0-9a-f])/gi, "#$1$2$3");
}

/** A style attribute, or nothing when there's no style. */
export function styleAttr(declarations: Declarations): string {
  const text = css(declarations);
  return text ? ` style="${escapeAttr(text)}"` : "";
}

export const px = (value: number): string => (value === 0 ? "0" : `${Math.round(value * 100) / 100}px`);

/** A length from a document (a number of px, or "50%"). */
export function length(value: Json | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  return typeof value === "number" ? px(value) : String(value);
}

export function insets(value: Json | undefined): string | undefined {
  if (!value) return undefined;
  // A Page's padding may hold rem, em or calc() sides, written as they are.
  // Sides compared as given, then written: px as today (1.001 and 1.004 are two sides, written "1px 1px"), the rest as written.
  const { top, right, bottom, left } = value as Record<keyof Insets, number | string>;
  const out = (side: number | string) => length(side) ?? "0";
  if (top === right && right === bottom && bottom === left) return out(top);
  if (top === bottom && right === left) return `${out(top)} ${out(right)}`;
  return `${out(top)} ${out(right)} ${out(bottom)} ${out(left)}`;
}

const side = (s: BorderSide) => `${px(s.width)} ${s.style} ${s.color}`;

export function border(value: Json | undefined): Declarations {
  if (!value) return [];
  const b = value as Border;
  const sides = (["top", "right", "bottom", "left"] as const).filter((key) => b[key]);
  if (sides.length === 4 && sides.every((key) => side(b[key]!) === side(b.top!))) return [["border", side(b.top!)]];
  return sides.map((key) => [`border-${key}`, side(b[key]!)]);
}

export function radius(value: Json | undefined): string | undefined {
  if (value === undefined) return undefined;
  // A Page's radius may be one to four lengths as CSS writes them ("1rem", "50%").
  if (typeof value === "string") return value;
  const r = value as Radius;
  return typeof r === "number" ? px(r) : `${px(r.topLeft)} ${px(r.topRight)} ${px(r.bottomRight)} ${px(r.bottomLeft)}`;
}

/** A font stack, as written (validated: nothing that could end a declaration). */
export function fontFamily(value: FontFamily): string {
  return value;
}

export function lineHeight(value: LineHeight): string {
  return typeof value === "number" ? String(value) : value;
}

const TEXT_CSS: Array<[keyof ResolvedText, string, (value: never) => string]> = [
  ["color", "color", (v: string) => v],
  ["fontFamily", "font-family", fontFamily],
  // (A Page's size in rem, em, % or calc(), and a run's relative to its text's, as written.)
  ["fontSize", "font-size", (v: number | string) => length(v)!],
  ["fontWeight", "font-weight", (v: number) => String(v)],
  ["fontStyle", "font-style", (v: string) => v],
  ["lineHeight", "line-height", lineHeight],
  ["letterSpacing", "letter-spacing", (v: number | string) => length(v)!],
  ["textAlign", "text-align", (v: string) => v],
  ["textTransform", "text-transform", (v: string) => v],
];

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * The text styles that differ from what's inherited (all of them without a
 * parent), plus those in `always` (what a browser's own styles would change:
 * a heading's size and weight, a link's color).
 */
export function textDeclarations(text: ResolvedText, parent: Partial<ResolvedText> | undefined, always: ReadonlyArray<keyof ResolvedText> = []): Declarations {
  const out: Declarations = [];
  // A text metric set in rem, em or calc() on a Page is written as it was set (its px value is the resolver's).
  // Inherited is the computed value, not the written one: "2em" in a "2em" box is twice as big, so it's written again.
  const written = (of: Partial<ResolvedText>, key: keyof ResolvedText) => (of.authored as Record<string, unknown> | undefined)?.[key];
  for (const [key, property, write] of TEXT_CSS) {
    if (!parent || always.includes(key) || !same(text[key], parent[key]) || !same(written(text, key), written(parent, key))) {
      const authored = (text.authored as Record<string, string> | undefined)?.[key];
      out.push([property, authored ?? write(text[key] as never)]);
    }
  }
  return out;
}

/** Text styles phones change above a node, as they come down to it. */
export type PhoneText = Record<string, Json>;

/** The phone text styles a node passes down: those above it that it doesn't set itself, and its own. */
export function phoneTextIn(node: ResolvedNode, above: PhoneText): PhoneText {
  const out: PhoneText = {};
  for (const [key] of TEXT_CSS) if (above[key] !== undefined && node.style[key] === undefined) out[key] = above[key];
  for (const [key] of TEXT_CSS) if (node.mobile?.[key] !== undefined) out[key] = node.mobile[key];
  return out;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * The phone text styles of a node's own text (`phoneTextIn()`), a size relative to the text around it in px: of that
 * text's phone size (its own phone size relative to its desktop one, where the text has none). A desktop size relative
 * to text with no phone size has none.
 */
export function mobileTextOf(node: ResolvedNode, inherited: PhoneText, parent?: ResolvedNode): PhoneText {
  const out = phoneTextIn(node, inherited);
  const own = relativeSize(node.mobile?.fontSize);
  const desktop = relativeSize(node.style.fontSize);
  const around = inherited.fontSize as number | undefined;
  if (own !== undefined && parent !== undefined) out.fontSize = round((around ?? parent.text.fontSize) * own);
  else if (node.mobile?.fontSize === undefined && desktop !== undefined && around !== undefined) out.fontSize = round(around * desktop);
  return out;
}

/**
 * What a node's text inherits, for `textDeclarations()`: its parent's, without a style it sets itself that it wouldn't
 * have by inheriting it. Phones change that style above it, so its parent's there is another; or it's the size of raised
 * or lowered text, which a browser makes smaller. Such a style is written even where it's its parent's on desktop.
 */
export function inheritedText(node: ResolvedNode, parent: ResolvedText, above: PhoneText): Partial<ResolvedText> {
  const raised = node.style.verticalAlign === "super" || node.style.verticalAlign === "sub";
  const own = (key: string) => node.style[key] !== undefined && ((above[key] !== undefined && node.mobile?.[key] === undefined) || (raised && key === "fontSize"));
  return Object.fromEntries(Object.entries(parent).filter(([key]) => !own(key)));
}

/** The value of a text style as CSS, for overrides (phones, hover). */
export function textValue(key: string, value: Json): string | undefined {
  const entry = TEXT_CSS.find(([k]) => k === key);
  return entry ? entry[2](value as never) : undefined;
}
