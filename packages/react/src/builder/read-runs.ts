/**
 * A text block's HTML (a heading's, a text's, a button's `text`) as the runs of a Text, a Heading or a Button:
 * words, Span, Link and LineBreak, drawn as the browser draws the HTML. Paragraphs (`<p>` with no margins, as legacy's
 * own are written, and `<div>`) are lines one under another; a paragraph holding only a line break is an empty line, an
 * empty one nothing. It fails closed: anything it doesn't read exactly as the browser does (markup no run holds, a
 * comment, an entity it doesn't know, a `<p>` with the browser's margins, white space between paragraphs, a link's
 * target or an attribute a run doesn't take) is said in `left`, and the block keeps its legacy HTML.
 */
import { definitionOf, relativeSize, runFontSize, textShadow, type Json } from "@hyper-elements/core";
import { holdsKept, lineHeight, LINK_TARGETS } from "./read-values";
import { attributesOf, tokens, VOID, withoutHidden } from "./tokens";

const SHADOW = textShadow();
const RUN_SIZE = runFontSize();

/** A run that isn't words: a Span, a Link or a LineBreak, as the new engine's node. */
export interface RunNode {
  type: string;
  props?: Record<string, Json>;
  style?: Record<string, Json>;
  hover?: Record<string, Json>;
  children?: Run[];
}

export type Run = RunNode | string;

/** Whether a Link's `href` is one Elements writes (not a script's or a file's): one that isn't is left out of its words. */
const written = (href: unknown) => (definitionOf("Link")!.props as Record<string, { kind: { parse(value: unknown): { ok: boolean } } }>).href.kind.parse(href).ok;

/**
 * The named entities read (as HTML names them: case matters), each the character the browser draws. Another is said in
 * `left`, as is one without its semicolon (which the browser may read as an entity, or not).
 */
const ENTITIES: Record<string, string> = {
  amp: "&", AMP: "&", lt: "<", LT: "<", gt: ">", GT: ">", quot: '"', QUOT: '"', apos: "'", nbsp: " ",
  copy: "©", COPY: "©", reg: "®", REG: "®", trade: "™", mdash: "—", ndash: "–", hellip: "…",
  lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»",
  lsaquo: "‹", rsaquo: "›", euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", para: "¶",
  middot: "·", bull: "•", deg: "°", plusmn: "±", times: "×", divide: "÷", frac12: "½",
  frac14: "¼", frac34: "¾", iexcl: "¡", iquest: "¿", shy: "­", ensp: " ", emsp: " ",
  thinsp: " ", zwnj: "‌", zwj: "‍", lrm: "‎", rlm: "‏", dagger: "†", Dagger: "‡",
  permil: "‰", larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔",
};
const ENTITY = /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g;
/** The names HTML reads without their semicolon ("&copy 2024"): another & followed by letters is text ("S&P 500"). */
const NO_SEMICOLON = (
  "AElig AMP Aacute Acirc Agrave Aring Atilde Auml COPY Ccedil ETH Eacute Ecirc Egrave Euml GT Iacute Icirc Igrave Iuml LT " +
  "Ntilde Oacute Ocirc Ograve Oslash Otilde Ouml QUOT REG THORN Uacute Ucirc Ugrave Uuml Yacute aacute acirc acute aelig " +
  "agrave amp aring atilde auml brvbar ccedil cedil cent copy curren deg divide eacute ecirc egrave eth euml frac12 frac14 " +
  "frac34 gt iacute icirc iexcl igrave iquest iuml laquo lt macr micro middot nbsp not ntilde oacute ocirc ograve ordf ordm " +
  "oslash otilde ouml para plusmn pound quot raquo reg sect shy sup1 sup2 sup3 szlig thorn times uacute ucirc ugrave uml " +
  "uuml yacute yen yuml"
).split(" ");

/**
 * Text with its entities decoded. One it doesn't read as the browser does is said in `left`: an unknown name, a name
 * without its semicolon, a number the browser reads otherwise (none, a surrogate, past Unicode, or 128 to 159, which
 * it reads as Windows-1252), or a noncharacter.
 */
export function decode(text: string, left: string[]): string {
  const out = text.replace(ENTITY, (match, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      // (Nor a noncharacter, which is no text: see values.ts's marks.)
      if (code > 0 && code <= 0x10ffff && !(code >= 0x80 && code <= 0x9f) && !(code >= 0xd800 && code <= 0xdfff) && !(code >= 0xfdd0 && code <= 0xfdef)) return String.fromCodePoint(code);
    } else if (Object.prototype.hasOwnProperty.call(ENTITIES, name)) return ENTITIES[name];
    left.push(`the entity ${match}`);
    return match;
  });
  // An & the browser may read as an entity without its semicolon: a number, or one of the names it reads so.
  const rest = text.replace(ENTITY, "");
  if (/&#(\d|[xX][0-9a-fA-F])/.test(rest) || [...rest.matchAll(/&([a-zA-Z]+)/g)].some((m) => NO_SEMICOLON.some((name) => m[1].startsWith(name)))) {
    left.push("an entity without its semicolon");
  }
  return out;
}

/** A tag's attributes as the browser reads them, quoted or not; one with no value (`hidden`) is one too. */
const attributes = (text: string, left: string[]): Record<string, string> => Object.fromEntries([...attributesOf(text)].map(([name, value]) => [name, decode(value, left)]));

const pxOf = (value: string) => (/^-?[\d.]+px$/.test(value.trim()) ? parseFloat(value) : undefined);
const WEIGHTS: Record<string, number> = { normal: 400, bold: 700 };

/** A run's underline and strike together, which a Span or a Link holds one of: the strike is a Span inside it. */
const BOTH = "underline line-through";

/**
 * A run's frame, opened: with an underline and a strike together, its underline, and a frame of a Span of its strike
 * inside it, closed with it.
 */
function opened(frame: Frame): Frame[] {
  if (frame.node?.style?.textDecoration !== BOTH) return [frame];
  const node = { ...frame.node, style: { ...frame.node.style, textDecoration: "underline" } };
  return [{ ...frame, node }, { tag: "", node: { type: "Span", style: { textDecoration: "line-through" } }, children: [], weight: frame.weight }];
}

/**
 * A `style` attribute as a run's style: the properties a Span or a Link takes (and, read for the builder, a Span's line
 * height, text shadow, white space and size in em or %, where `span`); the others are said in `left`.
 */
function runStyle(css: string | undefined, left: string[], fonts = false, span = false): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const declaration of (css ?? "").split(";")) {
    const [property, ...rest] = declaration.split(":");
    const name = property?.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (!name || !value) continue;
    // An email service's tag as a value: it's only known once it's filled in.
    if (holdsKept(value)) {
      left.push(`${name} from an email service's tag`);
      continue;
    }
    const weight = WEIGHTS[value] ?? (/^[1-9]00$/.test(value) ? Number(value) : undefined);
    if (name === "color" && !/[!;]/.test(value)) out.color = value;
    else if (name === "background-color" && !/[!;]/.test(value)) out.backgroundColor = value;
    else if (name === "font-weight" && weight !== undefined) out.fontWeight = weight;
    else if (name === "font-style" && (value === "italic" || value === "normal")) out.fontStyle = value;
    else if ((name === "text-decoration" || name === "text-decoration-line") && ["none", "underline", "line-through"].includes(value)) out.textDecoration = value;
    // Both lines: the run's underline, and a Span of its strike inside it (as `<u><s>` is read).
    else if ((name === "text-decoration" || name === "text-decoration-line") && /^(underline\s+line-through|line-through\s+underline)$/.test(value)) out.textDecoration = BOTH;
    else if (name === "text-transform" && ["none", "uppercase", "lowercase", "capitalize"].includes(value)) out.textTransform = value;
    else if (name === "font-size" && (pxOf(value) ?? 0) >= 1) out.fontSize = pxOf(value)!;
    else if (name === "letter-spacing" && pxOf(value) !== undefined) out.letterSpacing = pxOf(value)!;
    else if (name === "font-family" && fonts && !/[!;<>]/.test(value)) out.fontFamily = value.replace(/'/g, '"');
    // (A size under 1px, which hides words, is none a run takes: it's left, not dropped with its words shown.)
    // (A line height is more than 0: a run's of 0 is left.)
    else if (name === "line-height" && span && (value === "normal" || (lineHeight(value) !== undefined && parseFloat(value) > 0))) out.lineHeight = value === "normal" ? value : lineHeight(value)!;
    // A size relative to the text around it, as it's given; a shadow as CSS writes one; spaces and line breaks shown
    // as written, or not.
    else if (name === "font-size" && span && relativeSize(value) !== undefined && RUN_SIZE.parse(value).ok) out.fontSize = value;
    else if (name === "text-shadow" && span && SHADOW.parse(value).ok) out.textShadow = (SHADOW.parse(value) as { value: string }).value;
    else if (name === "white-space" && span && (value === "pre-wrap" || value === "normal")) out.whiteSpace = value;
    else left.push(`${name}: ${value}`);
  }
  return out;
}

/**
 * The CSS property a list of what a text doesn't hold (its `left`) is about, where it's one property's and nothing
 * else's: each of runStyle()'s entries is its property, ": " and its value, and no other entry starts with a name and
 * a colon.
 */
export function oneStyle(left: readonly string[]): string | undefined {
  const names = new Set(left.map((entry) => /^([^\s:]+): /.exec(entry)?.[1]));
  const [name] = names;
  return names.size === 1 ? name : undefined;
}

/** What a tag adds to the style of the text in it (`<b>` its weight: the browser's bolder than the text around it). */
function tagStyle(tag: string, weight: number, raised = false): Record<string, Json> | undefined {
  switch (tag) {
    case "sup":
    case "sub":
      return raised ? { verticalAlign: tag === "sup" ? "super" : "sub" } : undefined;
    case "b":
    case "strong":
      return { fontWeight: weight < 400 ? 400 : weight < 600 ? 700 : 900 };
    case "i":
    case "em":
      return { fontStyle: "italic" };
    case "u":
      return { textDecoration: "underline" };
    case "s":
    case "strike":
      return { textDecoration: "line-through" };
    case "span":
      return {};
  }
  return undefined;
}

type Frame = { tag: string; node: RunNode | null; children: Run[]; weight: number };

/**
 * The HTML as runs, and what in it no run holds. `weight` is the block's font weight, which a `<b>` makes bolder;
 * `links` says whether text may hold links (a button's can't: it's one), `images` whether it may hold images (a
 * Text's may). `builder` reads what the builder adapter
 * writes in a text tool's HTML besides (a run's font, `<sup>` and `<sub>`, a link's title, label and more attributes,
 * an image), which legacy draws as the browser does, and leaves out white space between its paragraphs, which it
 * doesn't draw.
 */
export function parseRuns(given: string, { weight = 400, links = true, builder = false, images = false }: { weight?: number; links?: boolean; builder?: boolean; images?: boolean } = {}): { children: Run[]; left: string[] } {
  const left: string[] = [];
  const html = withoutHidden(given, left);
  // A comment, a processing instruction or a declaration (`<!-- -->`, `<?php ?>`, `<![CDATA[`, and to the browser `</ b>`
  // too): the browser doesn't show it, nor is it read, with what's in it.
  const read = [...tokens(html)];
  if (read.some(({ kind }) => kind === "comment")) left.push("a comment or a processing instruction");
  const lines: Run[][] = [];
  let current: Frame = { tag: "", node: null, children: [], weight };
  const stack: Frame[] = [current];
  const top = () => stack[stack.length - 1];
  /** The runs open past `depth` end: each is its node, or what's in it. */
  const closeTo = (depth: number) => {
    while (stack.length > depth) {
      const frame = stack.pop()!;
      if (frame.node) top().children.push({ ...frame.node, children: frame.children });
      else append(top().children, frame.children);
    }
  };
  /** A paragraph ends: its runs are a line (or none, where it's empty). */
  const endParagraph = (last = false) => {
    if (stack.length > 1) left.push("a paragraph inside text that's styled");
    closeTo(1);
    const runs = tidy(current.children, left);
    // A line break that ends a paragraph doesn't start another line (unless it's all the paragraph has). Read for the
    // builder, the last paragraph's is kept: the runs end a block, which drops it again where they're written.
    if (runs.length > 1 && isBreak(runs[runs.length - 1]) && !(builder && last)) runs.pop();
    if (runs.length) lines.push(runs.length === 1 && isBreak(runs[0]) ? [] : runs);
    current = { tag: "", node: null, children: [], weight };
    stack.splice(0, stack.length, current);
  };
  /** Text not yet read: what's between two tags, a comment in it left out. */
  let words = "";
  /** Whether the last tag read was a paragraph's (opening or closing). */
  let afterParagraph = false;
  const text = (raw: string, beforeParagraph: boolean) => {
    // White space between paragraphs: the browser may draw it as a line of its own (in a run of text), or not. Read for
    // the builder, whose text tools don't keep white space as written, it's nothing, as the browser draws it there.
    if (raw && !raw.trim() && (afterParagraph || beforeParagraph)) {
      if (builder) return;
      left.push("white space between paragraphs");
    }
    // White space as written: the browser shows it as it shows legacy's, and its plain text keeps its line breaks.
    const value = decode(raw, left);
    if (value) top().children.push(value);
  };
  for (const token of read) {
    if (token.kind === "text") words += html.slice(token.start, token.end);
    // A tag that never ends (`a <b c`): the browser takes what's left for it. Nor is what's in a `<style>` text.
    if (token.odd && token.kind !== "comment") left.push(token.odd);
    if (token.odd || token.kind === "text" || token.kind === "comment") continue;
    const tag = token.name;
    text(words, tag === "p" || tag === "div");
    words = "";
    const closing = token.kind === "close";
    const attrs = attributes(token.attrs, left);
    afterParagraph = tag === "p" || tag === "div";
    if (tag === "br") {
      top().children.push({ type: "LineBreak" });
      continue;
    }
    if (tag === "p" || tag === "div") {
      endParagraph();
      // A paragraph's own style (its alignment, its spacing) isn't a run's; margins of 0 are legacy's own.
      const declarations = (attrs.style ?? "").split(";").map((d) => d.trim()).filter(Boolean);
      const zero = (d: string, side = "(-block-start|-block-end|-top|-bottom)?") => new RegExp(`^margin${side}\\s*:\\s*0(px)?$`, "i").test(d);
      const own = declarations.filter((d) => !zero(d));
      if (!closing && (own.length || Object.keys(attrs).some((name) => name !== "style"))) left.push(`<${tag}> with its own attributes`);
      // A <p> without margins of 0 above and below has the browser's (1em each): lines aren't spaced so.
      const both = declarations.some((d) => zero(d, "")) || ["(-top|-block-start)", "(-bottom|-block-end)"].every((side) => declarations.some((d) => zero(d, side)));
      if (!closing && tag === "p" && !both) left.push("a <p> with the browser's margins");
      continue;
    }
    if (closing || tag === "a") {
      // A link in a link ends the one it's in, as in the browser.
      const at = stack.map((frame) => frame.tag).lastIndexOf(tag);
      if (at > 0) closeTo(at);
      if (closing) continue;
    }
    const weightHere = top().weight;
    if (tag === "a" && links) {
      const style = runStyle(attrs.style, left, builder);
      const href = attrs.href ?? "";
      const target = attrs.target;
      // A Link writes its href, where it opens ("_blank", "_self", "_parent" or "_top") and its style (and, read
      // for the builder, its title and label): another target, or another attribute (its rel), isn't written. Read for
      // the builder, a rel of noopener and noreferrer only (the builder's editor writes one) is dropped on a link
      // opening a new window: Elements writes both on it. On one opening in its own, noopener changes nothing, but
      // noreferrer keeps the page it's on from the site it goes to: it's kept (in `attrs`), as either is on one opening
      // in its frame's parent or the whole window.
      const safeRel = builder && attrs.rel !== undefined && target !== "_parent" && target !== "_top" && (target === "_blank" ? /^\s*(noopener|noreferrer)(\s+(noopener|noreferrer))*\s*$/i : /^\s*noopener(\s+noopener)*\s*$/i).test(attrs.rel);
      // Read for the builder, its class, its `data-` attributes, a download and another rel (as its editor writes them)
      // are its more attributes (`attrs`), written as they are.
      const more = builder ? Object.fromEntries(Object.entries(attrs).filter(([name]) => name === "class" || name === "download" || (name === "rel" && !safeRel) || /^data-[\w.:-]+$/.test(name))) : {};
      const taken = ["href", "target", "style", ...(builder ? ["title", "aria-label"] : []), ...(safeRel ? ["rel"] : []), ...Object.keys(more)];
      if (!href || Object.keys(attrs).some((name) => !taken.includes(name))) left.push("a link with no href, or with attributes a Link doesn't take");
      const targeted = target !== undefined && LINK_TARGETS.includes(target);
      if (target !== undefined && !targeted) left.push(`a link opening in ${JSON.stringify(target)}`);
      const labels = builder ? Object.fromEntries((["title", "aria-label"] as const).filter((name) => attrs[name] !== undefined).map((name) => [name, attrs[name]])) : {};
      const props = { href: targeted ? { href, target } : href, ...labels, ...(Object.keys(more).length ? { attrs: more } : {}) };
      stack.push(...opened({ tag, node: { type: "Link", props, ...(Object.keys(style).length ? { style } : {}) }, children: [], weight: (style.fontWeight as number | undefined) ?? weightHere }));
      continue;
    }
    // Read for the builder, an image in a text tool's text (legacy's editor writes one, alone in its paragraph), where
    // `images` says it's a Text's, is an Image in it, its width and height as written (in px).
    if (tag === "img" && builder && images) {
      const size = (value: string | undefined) => (value !== undefined && /^\s*\d+(\.\d+)?(px)?\s*$/.test(value) ? parseFloat(value) : undefined);
      const [width, height] = [size(attrs.width), size(attrs.height)];
      const own = Object.keys(attrs).some((name) => !["src", "alt", "title", "width", "height"].includes(name)) || (attrs.width !== undefined && width === undefined) || (attrs.height !== undefined && height === undefined);
      if (!attrs.src || own) left.push("an image with attributes an Image doesn't take");
      // In a styled run: a Span holds no Image (a Link does, and the paragraph).
      if ([...stack].reverse().find((frame) => frame.node)?.node?.type === "Span") left.push("an image in a styled run");
      // In a link left out, its words are a Span, which holds no Image.
      if (stack.some((frame) => frame.node?.type === "Link" && !written(frame.node.props!.href))) left.push("an image in a link Elements doesn't write");
      const props = Object.fromEntries((["src", "alt", "title"] as const).filter((name) => attrs[name] !== undefined).map((name) => [name, attrs[name]]));
      const style = { ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) };
      top().children.push({ type: "Image", props, ...(Object.keys(style).length ? { style } : {}) });
      continue;
    }
    const own = tagStyle(tag, weightHere, builder);
    // Read for the builder, its class and `data-` attributes (a node of the editor's own, as it saves a pasted
    // element with them) are a Span's more attributes (`attrs`), written as they are.
    const more = builder ? Object.fromEntries(Object.entries(attrs).filter(([name]) => name === "class" || /^data-[\w.:-]+$/.test(name))) : {};
    if (!own || Object.keys(attrs).some((name) => name !== "style" && !(name in more))) {
      left.push(`<${tag}>`);
      if (!VOID.has(tag)) stack.push({ tag, node: null, children: [], weight: weightHere });
      continue;
    }
    const style = { ...own, ...runStyle(attrs.style, left, builder, builder) };
    const props = Object.keys(more).length ? { props: { attrs: more } } : {};
    stack.push(...opened({ tag, node: Object.keys(style).length || props.props ? { type: "Span", ...props, ...(Object.keys(style).length ? { style } : {}) } : null, children: [], weight: (style.fontWeight as number | undefined) ?? weightHere }));
  }
  text(words, false);
  closeTo(1);
  endParagraph(true);
  const children: Run[] = [];
  lines.forEach((line, index) => {
    if (index) children.push({ type: "LineBreak" });
    append(children, line);
  });
  // An empty line last: a line break there would end the line before it, so it's one more.
  if (lines.length > 1 && !lines[lines.length - 1].length) children.push({ type: "LineBreak" });
  return { children, left };
}

/** `list` with `more` at its end, however many (`push(...more)` runs out of stack). */
export function append<T>(list: T[], more: readonly T[]): void {
  for (const item of more) list.push(item);
}

const isBreak = (run: Run | undefined) => typeof run === "object" && run.type === "LineBreak";

/** Runs as one writes them: words side by side as one, a Span holding only a Span as one Span, empty Spans left out (one with attributes, as an icon's class, is said in `left`). */
function tidy(children: Run[], left: string[]): Run[] {
  const out: Run[] = [];
  for (const child of children) {
    if (typeof child === "string") {
      if (typeof out[out.length - 1] === "string") out[out.length - 1] = (out[out.length - 1] as string) + child;
      else if (child) out.push(child);
      continue;
    }
    const inner = child.children ? tidy(child.children, left) : undefined;
    // (Not where both set one property, as an underline around a strike: the browser draws both.)
    const overlap = (a: Record<string, Json> = {}, b: Record<string, Json> = {}) => Object.keys(a).some((key) => key in b);
    // (Not where either has more attributes: they're its element's.)
    if (child.type === "Span" && inner?.length === 1 && typeof inner[0] !== "string" && inner[0].type === "Span" && !overlap(child.style, inner[0].style) && !child.props?.attrs && !inner[0].props?.attrs) {
      out.push({ ...inner[0], style: { ...child.style, ...inner[0].style } });
    } else if (child.type === "Span" && inner && !inner.length) {
      if (child.props?.attrs) left.push("an element with attributes and nothing in it");
    } else out.push(inner ? { ...child, children: inner } : child);
  }
  return out;
}
