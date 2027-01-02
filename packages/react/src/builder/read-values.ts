/**
 * A design's values as Elements 0.2's components read them, which is how the builder draws them: lengths, sides, colors,
 * borders, line heights, weights, fonts, alignments and links (as the new engine's), email services' tags, the id an
 * author gave a part, where it's hidden, and a text tool's link style. fromDesign() reads designs with these; today's
 * components' lowering (src/compat) reads them with the same.
 */
import { escapeQuoted, markupIn, type Json } from "@hyper-elements/core";
import type { Run } from "./read-runs";
import { isLongTag, LONG_TAG, TYPED_TAG } from "./text-json";

export type Values = Record<string, any>;

/** Where a link in Elements opens (a Link's `href.target`). */
export const LINK_TARGETS: readonly string[] = ["_blank", "_self", "_parent", "_top"];
export type Sides = { top: number; right: number; bottom: number; left: number };

/** px from 12, "12" or "12px"; undefined for anything else. */
export const px = (value: unknown): number | undefined => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  const match = typeof value === "string" ? /^\s*(-?[\d.]+)\s*(px)?\s*$/.exec(value) : null;
  return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : undefined;
};

/** "10px 20px" (1 to 4 values in px) as four sides; undefined for anything else. */
export function sides(value: unknown): Sides | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return { top: value, right: value, bottom: value, left: value };
  const parts = String(value).trim().split(/\s+/).map(px);
  if (parts.length > 4 || parts.some((part) => part === undefined)) return undefined;
  const [top, right = top, bottom = top, left = right] = parts as number[];
  return { top, right, bottom, left };
}

export const color = (value: unknown) => (typeof value === "string" && value !== "" && value !== "transparent" ? value : undefined);
export const some = (s: Sides | undefined) => (s && (s.top || s.right || s.bottom || s.left) ? s : undefined);

/**
 * A legacy border (`borderTopWidth`, …) as the new engine's, side by side; sides of no width left out. A side with no
 * color is in `color`: legacy's column draws it transparent, a button in its text's color (CSS's own).
 */
export function border(values: Values = {}, color = "transparent"): Json | undefined {
  const out: Record<string, Json> = {};
  for (const side of ["Top", "Right", "Bottom", "Left"]) {
    const width = px(values[`border${side}Width`]);
    if (!width) continue;
    out[side.toLowerCase()] = { width, style: values[`border${side}Style`] || "solid", color: values[`border${side}Color`] || color };
  }
  return Object.keys(out).length ? out : undefined;
}

/** A legacy line height ("140%", 1.4, "1.4", "24px") as the new engine's; undefined for anything else. */
export function lineHeight(value: unknown): number | string | undefined {
  if (typeof value === "number") return value > 0 ? value : undefined;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (/^\d*\.?\d+(px|%)$/.test(text)) return text;
  const multiple = /^(\d*\.?\d+)(em)?$/.exec(text);
  return multiple && Number(multiple[1]) > 0 ? Number(multiple[1]) : undefined;
}

/** A legacy font weight (400, "700", "bold") as the new engine's: 100 to 900 in hundreds; undefined for others. */
export function fontWeight(value: unknown): number | undefined {
  if (value === "bold") return 700;
  if (value === "normal") return 400;
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isInteger(number) && number >= 100 && number <= 900 && number % 100 === 0 ? number : undefined;
}

/** A font: legacy's `{ label, value }`, or a stack. */
export const font = (value: unknown): string | undefined =>
  typeof value === "string" ? value || undefined : value && typeof value === "object" && typeof (value as { value?: unknown }).value === "string" ? (value as { value: string }).value || undefined : undefined;

/**
 * The body's font, as a stack Elements takes: toDesign() writes it as the builder's exporters quote a family, in ' with
 * an apostrophe in it escaped (`'Brother\'s Hand', Arial`), which isn't one, so such a family goes back in " quotes.
 * A quote left open is matched to the stack's end and kept as it is: left to fail, the search would start again at each
 * escaped apostrophe in it, which takes the square of their number.
 */
export const bodyFont = (value: unknown): string | undefined =>
  font(value)?.replace(/'((?:[^'\\]|\\[\s\S])*)\\?('|$)/g, (quoted, name: string, end: string) => (end && name.includes("\\'") ? `"${name.replace(/\\'/g, "'")}"` : quoted));

/** Letter spacing in px: legacy's em of the font size, or px. */
export function letterSpacing(value: unknown, fontSize: number | undefined): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = value.trim();
  if (/em$/.test(text)) return fontSize === undefined || !Number.isFinite(parseFloat(text)) ? undefined : Math.round(parseFloat(text) * fontSize * 1000) / 1000;
  return px(text);
}

/** Legacy's alignment (left, center, right) as a Column's alignItems. */
export const ALIGN: Record<string, "start" | "center" | "end"> = { left: "start", center: "center", right: "end" };

/**
 * A legacy link as the new engine's, read as legacy's exporters read it (normalizeLinkValue: a URL, the builder's
 * `{ name, values: { href, target }, attrs }`, or `{ url, target }`), its quotes and angle brackets encoded as legacy
 * encodes them: null where it has no URL (legacy writes no link, or `href=""`), undefined where it holds what a link
 * here can't (a target Elements doesn't write, a class or attributes of its own, a click handler).
 */
export function webLink(value: unknown): Json | null | undefined {
  const link = normalizeLinkValue(value);
  if (!link) return value === undefined || value === null ? null : undefined;
  // What legacy writes on a link besides its URL and target (its other keys, such as the builder's, it doesn't read).
  const { url, target, class: names, onClick, customAttrs } = link;
  const own = customAttrs && typeof customAttrs === "object" ? Object.values(customAttrs).some((v) => typeof v === "string" && v.trim()) : false;
  if (names || onClick || own) return undefined;
  if (url === undefined || url === null || url === "") return null;
  if (typeof url !== "string" || (target !== undefined && !LINK_TARGETS.includes(target))) return undefined;
  const href = encodedUrl(url);
  return target ? { href, target } : href;
}

/** A URL with its quotes and angle brackets encoded as legacy encodes them, an email service's tag left as it is. */
export const encodedUrl = (url: string) => url.replace(/<%[\w.]+%>|["<>]/g, (c) => (c.length > 1 ? c : encodeURIComponent(c)));

/**
 * A link in the render-value shape today's exporters read (`{ url, target, ...customAttrs }`), from any of the three
 * shapes they take: a URL, `{ url, target }`, or the builder's `{ name, values: { href, target }, attrs }` (its href and
 * target in `values` first, then in `attrs`, whose other keys are the link's own attributes). Undefined for another.
 */
function normalizeLinkValue(value: unknown): Record<string, any> | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return { url: value, target: "_blank" };
  if (typeof value !== "object") return undefined;
  const v = value as Record<string, any>;
  if ("url" in v) return v;
  if ("name" in v && ((v.values && typeof v.values === "object") || (v.attrs && typeof v.attrs === "object"))) {
    const inner = v.values && typeof v.values === "object" ? (v.values as Record<string, any>) : {};
    const attrs = v.attrs && typeof v.attrs === "object" ? (v.attrs as Record<string, any>) : {};
    const { href: attrsHref, target: attrsTarget, ...customAttrs } = attrs;
    // The builder's link types (an email, a phone, an anchor) keep their URL as a template filled in from their values,
    // which the builder fills in as it draws the link: `mailto:{{email}}?subject={{subject}}&body={{body}}`. A design
    // saved without the template has its type's own.
    const own = typeof v.name === "string" && Object.hasOwn(LINK_TEMPLATES, v.name) ? LINK_TEMPLATES[v.name] : undefined;
    const template = typeof attrsHref === "string" && attrsHref.includes("{{") ? attrsHref : own && !attrsHref && !inner.href ? own : undefined;
    if (template) return { url: filledLink(template, inner, own), target: inner.target || attrsTarget || "_blank", ...customAttrs };
    // `||`, not `??`: the builder's default is `values: { href: "" }`, which `attrs`' href is read past.
    return { url: inner.href || attrsHref || "", target: inner.target || attrsTarget || "_blank", ...customAttrs };
  }
  return undefined;
}

/** The placeholders that are a link's URL field, whatever its type's name: one with no value is no URL, as the builder reads it. Any other is the email service's merge tag. */
const URL_FIELDS = ["href", "url", "custom"];

/** The URL template of each of the builder's own link types that keeps its URL as its values (its web link keeps `href`). */
const LINK_TEMPLATES: Record<string, string> = {
  email: "mailto:{{email}}?subject={{subject}}&body={{body}}",
  phone: "tel:{{phone}}",
  sms: "sms:{{phone}}",
  anchor: "#{{href}}",
};

/**
 * A link's URL template filled in from its values, as the builder fills it in: a value after the template's `?` or
 * `&` URI-encoded (its braces kept, so a merge tag stays one), an email's empty fields left out, and no `?` or `&` at
 * the end. A placeholder with no value is left as it is: a URL that's only `{{unsubscribe_url}}` is that merge tag,
 * and one that's only a URL field's (`{{href}}`, an anchor's `#{{href}}`) is no link. One that's a field of the
 * builder's own link type (`own`, its template: an email's subject, a phone's number) is empty, as where its value is
 * "", and an email, a phone or a text message to nobody and saying nothing is no link.
 */
function filledLink(template: string, values: Record<string, any>, own = ""): string {
  const text = (value: unknown) => (typeof value === "number" ? String(value) : value && typeof value === "object" && "value" in value ? String((value as { value: unknown }).value ?? "") : typeof value === "string" ? value : "");
  // (Half of an emoji, which text cut short can end in, can't be encoded: it's the character a browser draws for it.)
  const encoded = (value: string) => Array.from(value.replace(/\p{Surrogate}/gu, "\ufffd"), (c) => (c === "{" || c === "}" ? c : encodeURIComponent(c))).join("");
  const query = template.indexOf("?");
  const amp = template.search(/&(?!amp;)/);
  let unset = false;
  let url = template.replace(/\{\{(\w+)\}\}/g, (placeholder, key: string, at: number) => {
    if (!Object.hasOwn(values, key)) {
      if (!URL_FIELDS.includes(key)) return own.includes(placeholder) ? "" : placeholder;
      unset = true;
      return placeholder;
    }
    const value = text(values[key]);
    return (query >= 0 && at > query) || (amp >= 0 && at > amp) ? encoded(value) : value;
  });
  if (url.startsWith("mailto:")) url = url.replace(/([?&]?)(\w+)=(&|$)/g, "$1");
  url = url.replace(/[?&]$/, "");
  // A link that's only a URL field with no value is none; one whose value is a merge tag (`{{url}}`) is that tag.
  // (An anchor's `#` with nothing after it is none; a URL that's `#` is one, as written.)
  return (url === "#" && template.startsWith("#")) || (own && /^(mailto|tel|sms):$/.test(url.trim())) || (unset && /^#?\{\{\w+\}\}$/.test(url)) ? "" : url;
}

/**
 * Whether text holds an email service's tag that the new engine would write otherwise than legacy: <%name%>, a Liquid
 * tag ({% if orders > 1 %}), or a merge tag holding what it escapes ({{ a > b }}, {{ name | default: "x" }}). A plain
 * merge tag ({{name}}) is written as it is.
 */
export const serviceTag = (text: string): boolean => text.includes("<%") || text.includes("{%") || escapedTags(text).length > 0;

/** What's said of an email service's tag Elements writes escaped. */
export const ESCAPED = "has an email service's tag, which the builder's exporters keep as written and Elements writes escaped: the service won't fill it in";
/** The merge tags in text that Elements would write escaped as text, or as a URL: those holding a quote, an ampersand or an angle bracket. */
export const escapedTags = (text: string): string[] => text.match(/\{\{[^}]*[<>&"'][^}]*\}\}/g) ?? [];

/**
 * Why HTML read into runs is kept as its markup for a tag it holds, where it is. A merge tag in its words, in any
 * syntax, is a MergeTag, written as it is, where a MergeTag takes it. Not one holding markup, nor one too long; nor one
 * in a tag's attribute (a link's URL), which is no MergeTag and would be written escaped; nor another tag of the
 * service's ({% if %}, <%name%>).
 */
export function keptTag(html: string): string | undefined {
  const merged = typedTags(html);
  if (html.includes("<%") || html.includes("{%") || merged.some((tag) => markupIn(tag)) || tagInAttribute(html)) return "an email service's tag, kept as written";
  return merged.some(isLongTag) ? `${LONG_TAG}, kept as written` : undefined;
}
/** Whether words written as text, not as their markup, change a tag of the service's: <%name%>, {% if total > 100 %} (not {% if vip %}), or a merge tag holding markup. */
export const tagChanged = (html: string): boolean =>
  html.includes("<%") ||
  html.split("{%").slice(1).some((part) => /[<>&]/.test(part.split("%}", 1)[0].replace(/&(quot|#39|apos);/g, "'"))) ||
  typedTags(html).some((tag) => markupIn(tag));
const typedTags = (html: string): string[] => (html.match(new RegExp(TYPED_TAG, "g")) ?? []).map((tag) => tag.replace(/&(lt|gt|quot|#39|apos|amp);/g, (_, name: string) => ENTITIES[name]));
const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", amp: "&" };

/** Whether an attribute of HTML's tags (a link's URL) holds a merge tag Elements would write escaped. */
export const tagInAttribute = (html: string): boolean => (escapeQuoted(html).match(/<[a-zA-Z][^>]*>/g) ?? []).some((tag) => escapedTags(tag).length > 0);

/**
 * Whether text holds what Elements 0.2's lowering kept of an email service's tag, a mark it wrote as `\uFDD0<n>\uFDD1`:
 * a value holding one is only known once the tag is filled in.
 */
export const holdsKept = (text: string): boolean => text.includes("\uFDD0");

/**
 * Where a block, column or row is hidden: on desktop, or on phones, by its overrides (legacy reads only these: a flat
 * `hideDesktop` or `hideMobile` in its values hides nothing).
 */
export function hidden(values: Values): { mobile?: boolean; desktop?: boolean } | undefined {
  const desktop = !!values._override?.desktop?.hideDesktop;
  const mobile = !!values._override?.mobile?.hideMobile;
  return desktop || mobile ? { ...(desktop ? { desktop } : {}), ...(mobile ? { mobile } : {}) } : undefined;
}

/**
 * The style legacy gives a block's links where it doesn't take the body's: their color, and no underline where it
 * says none; and under the pointer, where that's another (its hover color, its hover underline).
 */
export function linkStyleOf(values: Values): { style?: Record<string, Json>; hover?: Record<string, Json> } {
  const style = values.linkStyle;
  if (!style || style.inherit !== false) return {};
  const filled = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  const color = filled(style.linkColor);
  const underline = style.linkUnderline !== false;
  const hoverColor = filled(style.linkHoverColor);
  const hoverUnderline = typeof style.linkHoverUnderline === "boolean" ? style.linkHoverUnderline : underline;
  const hover = {
    ...(hoverColor && hoverColor !== color ? { color: hoverColor } : {}),
    ...(hoverUnderline !== underline ? { textDecoration: hoverUnderline ? "underline" : "none" } : {}),
  };
  return { style: { ...(color ? { color } : {}), ...(underline ? {} : { textDecoration: "none" }) }, ...(Object.keys(hover).length ? { hover } : {}) };
}

/** The links among runs in the block's link style (in what a link doesn't set itself), and under the pointer. */
export function styled(runs: Run[], style: Record<string, Json> | undefined, hover: Record<string, Json> = {}): Run[] {
  if (!Object.keys(style ?? {}).length && !Object.keys(hover).length) return runs;
  return runs.map((run) => {
    if (typeof run === "string") return run;
    const children = run.children && styled(run.children, style, hover);
    if (run.type === "Link") return { ...run, style: { ...style, ...run.style }, ...(Object.keys(hover).length ? { hover: { ...hover, ...run.hover } } : {}), ...(children ? { children } : {}) };
    return children ? { ...run, children } : run;
  });
}
