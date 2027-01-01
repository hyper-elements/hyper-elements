/**
 * A text tool's HTML read back as blocks of runs, as the builder draws it. Runs are Elements 0.2's components' run parser's
 * (read-runs.ts: it fails closed), with merge tags as MergeTags. A `<p>` is a block of its own: the builder's export
 * resets a paragraph's margins (`p { margin: 0 }`, and its editor writes `margin: 0px` on each), so one has none unless
 * its own style gives it some, which are its padding. A `<ul>` or `<ol>` is a List, its padding its indent and its items' margin its gap.
 * What isn't read exactly is said in `left`, and the block is kept as its markup.
 */
import { escapeQuoted, LIST_MARKERS, withoutTags, type Child, type Json, type Node } from "@hyper-elements/core";
import type { Context } from "./reading";
import { append, decode, parseRuns, type Run } from "./read-runs";
import { color, fontWeight, px } from "./read-values";
import { mergeTagOf, TAG_END, TAG_START, textJsonHtml, TYPED_TAG, unmarked, type TagLabels } from "./text-json";
import { attributesOf, closing, OUTLOOK, tangled, tokens, VOID, withoutHidden } from "./tokens";

export interface TextPart {
  /** A Text's runs, or a List. */
  node: Node;
  /** Its margins above and below, in px. */
  margin: { top: number; bottom: number };
  /** A paragraph's indent (its `padding-inline-start`), in px. */
  indent?: number;
  /** On a heading in text, what of its style goes by its text's: its size (its share of it), its line height (its length). */
  follows?: { size?: number; line?: boolean };
  /** Where the text has blocks: the block's markup, and what of it no element holds (its share of `left`), and where it starts in the text. */
  block?: { html: string; left: string[]; at: number };
}

export const styleOf = (attrs: string) => /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs)?.slice(1).find((v) => v !== undefined) ?? "";
/** Whether a declaration's value is `!important`. */
export const IMPORTANT = /!\s*important\s*$/i;
/** A style's declarations, each name's value the one that wins: the last, or the last `!important` one (without saying so). */
export const declarations = (css: string) => {
  const out: Record<string, string> = {};
  const strong = new Set<string>();
  for (const [first, ...rest] of css.split(";").map((d) => d.split(":"))) {
    const name = first.trim().toLowerCase();
    const value = rest.join(":").trim();
    const important = IMPORTANT.test(value);
    if (!rest.length || !name || (strong.has(name) && !important)) continue;
    if (important) strong.add(name);
    // (The last said is last: a shorthand's sides go by their order.)
    delete out[name];
    out[name] = value.replace(IMPORTANT, "").trimEnd();
  }
  return out;
};
/** Whether an `!important` declaration has a later one of its name, or of its shorthand or a side of it, that it wins over. */
const contested = (css: string) => {
  /** The names after a declaration, from the last back, that aren't `!important`, and the shorthands each may be a side of. */
  const later = new Set<string>();
  const shorthands = new Set<string>();
  for (const declaration of css.split(";").reverse()) {
    const name = declaration.split(":", 1)[0].trim().toLowerCase();
    // (No property's name is longer.)
    if (!name || name.length > 64) continue;
    const wider = [...name.matchAll(/-/g)].map(({ index }) => name.slice(0, index)).filter(Boolean);
    if (IMPORTANT.test(declaration)) {
      if (later.has(name) || shorthands.has(name) || wider.some((shorthand) => later.has(shorthand))) return true;
      continue;
    }
    later.add(name);
    for (const shorthand of wider) shorthands.add(shorthand);
  }
  return false;
};
/** A tag's attributes, its quoted values whole. */
const ATTRIBUTES = `(?:[^>"']|"[^"]*"|'[^']*')*`;
/**
 * Markup in pieces, so a `<p>` is read only where it starts a tag: a comment, an element whose text isn't markup
 * (with its text), a `<p>` (its attributes), any other tag, and from a tag that never closes, the rest.
 */
const PIECES = new RegExp(
  `<!--[\\s\\S]*?(?:-->|$)|<(script|style|textarea|title|xmp|iframe|noembed|noframes|noscript|plaintext)\\b${ATTRIBUTES}>[\\s\\S]*?(?:<\\/\\1\\s*>|$)|<p(?=[\\s/>])(${ATTRIBUTES})>|<[a-zA-Z/!?]${ATTRIBUTES}>|<[a-zA-Z/!?][\\s\\S]*$`,
  "gi",
);

/**
 * Markup's paragraphs with the margin they draw with, where markup crosses between the builder and an Html block: the
 * builder's stylesheet has `p{margin:0}`, a browser's own is 1em above and below. `css` (no spaces or quotes) goes
 * first in a paragraph's style, so its own declarations still win over it, as they do over a stylesheet; a `margin`
 * of its own needs nothing. Only a tag that is a paragraph changes, and what's added has no quote to end a value
 * with. Where markup is sanitized, this comes before it.
 */
export function withParagraphMargin(html: string, css: string): string {
  return html.replace(PIECES, (piece, _raw, attrs: string | undefined) => {
    if (attrs === undefined) return piece;
    const own = /(?:^|[\s/])style\s*=\s*(["']?)/i.exec(attrs);
    if (!own) return `<p style=${css}${attrs.startsWith("/") ? " " : ""}${attrs}>`;
    if (!own[1] || declarations(styleOf(attrs)).margin !== undefined) return piece;
    const at = own.index + own[0].length;
    return `<p${attrs.slice(0, at)}${css};${attrs.slice(at)}>`;
  });
}

/**
 * A block's markup (a paragraph, heading or list, its tag first) with no margins of its own: `margin:0` last in its
 * style, after what it gives itself. For a block read as an Html block of its own, whose margins are already the space
 * around it. A style without quotes is left as it is (its editor writes none).
 */
export function withoutOwnMargin(html: string): string {
  return html.replace(new RegExp(`^<(p|ul|ol|h[1-6])(?=[\\s/>])(${ATTRIBUTES})>`, "i"), (tag, name: string, attrs: string) => {
    const own = /(?:^|[\s/])style\s*=\s*(["'])/i.exec(attrs);
    if (!own) return /(?:^|[\s/])style\s*=/i.test(attrs) ? tag : `<${name} style="margin:0"${attrs}>`;
    const end = attrs.indexOf(own[1], own.index + own[0].length);
    // (Over a margin of its own that's !important too.)
    return `<${name}${attrs.slice(0, end)};margin:0${/!\s*important/i.test(attrs) ? "!important" : ""}${attrs.slice(end)}>`;
  });
}

/** The direction an element says it's in, where it's one of `taken`. */
const directionOf = (attrs: string, taken = /^(ltr|rtl)$/): string | undefined => {
  const dir = attributesOf(attrs).get("dir")?.trim().toLowerCase();
  return dir !== undefined && taken.test(dir) ? dir : undefined;
};

/** The attributes of a tag (their names, with or without a value), but its style, where that's what styleOf() reads. */
const attributeNames = (attrs: string) => [...attributesOf(attrs)].filter(([name, value]) => name !== "style" || value !== styleOf(attrs)).map(([name]) => name);

/** A margin's length in px (0, px, or ems of the text's size); undefined for anything else. */
const length = (value: string, fontSize: number): number | undefined => {
  const em = /^(\d*\.?\d+)em$/.exec(value.trim());
  if (em) return Number(em[1]) * fontSize;
  const read = px(value);
  return read !== undefined && read >= 0 ? read : undefined;
};

/** The margins above and below that a block's declarations give it (`given` where they don't), or null where one isn't read (a side margin, a length it doesn't take). */
function margins(d: Record<string, string>, given: number, fontSize: number): { top: number; bottom: number } | null {
  const out = { top: given, bottom: given };
  for (const [name, value] of Object.entries(d)) {
    if (!name.startsWith("margin")) continue;
    const values = value.split(/\s+/).map((v) => length(v, fontSize));
    if (values.some((v) => v === undefined) || !values.length) return null;
    const [a, b = a, c = a, e = b] = values as number[];
    if (name === "margin") {
      if (values.length > 4 || b !== 0 || e !== 0) return null;
      out.top = a;
      out.bottom = c;
    } else if (name === "margin-block") {
      if (values.length > 2) return null;
      out.top = a;
      out.bottom = b;
    } else if (name === "margin-top" || name === "margin-block-start") out.top = a;
    else if (name === "margin-bottom" || name === "margin-block-end") out.bottom = a;
    else if (values.length > 1 || a !== 0) return null;
  }
  return out;
}

/**
 * Text with merge tags as MergeTags, each with its label and sample from `tags` (the editor's, by name or tag): a
 * `{{name}}` by its name; a `{{ … }}` with a fallback or filters, and a merge tag of the editor's in another syntax
 * (`*|FNAME|*`, a key of `tags` that isn't a name), by its tag, where a MergeTag takes it (it holds no markup and isn't
 * too long). `marked`: the runs mark where the editor's are, so only those have its labels, and the same characters typed
 * beside one are text. A Document's page tokens as PageNumbers, where `pages`.
 */
export function mergeTags(runs: Run[], pages: boolean, tags: Record<string, TagLabels> = {}, marked = false): Child[] {
  const others = Object.keys(tags).filter((key) => !/^[\w.-]+$/.test(key) && !key.startsWith("{{"));
  const editors = marked ? [`${TAG_START}((?:(?!${TAG_START}|${TAG_END})[\\s\\S])*)${TAG_END}`] : others.map((tag) => tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const found = new RegExp([...editors, TYPED_TAG].join("|"), "g");
  return runs.flatMap((run): Child[] => {
    if (typeof run !== "string") return [{ ...(run as Node), ...(run.children ? { children: mergeTags(run.children, pages, tags, marked) } : {}) }];
    const out: Child[] = [];
    let last = 0;
    for (const match of run.matchAll(found)) {
      const editors = marked ? match[1] : undefined;
      const tag = mergeTagOf(editors ?? match[0]);
      // One a MergeTag doesn't take stays text.
      if (!tag) continue;
      if (match.index! > last) out.push(unmarked(run.slice(last, match.index)));
      const name = "name" in tag ? tag.name : undefined;
      const key = "name" in tag ? tag.name : tag.tag;
      const labels = (!marked || editors !== undefined) && Object.hasOwn(tags, key) ? tags[key] : {};
      if (pages && (name === "page_number" || name === "page_count")) out.push({ type: "PageNumber", ...(name === "page_count" ? { props: { total: true } } : {}) });
      else out.push({ type: "MergeTag", props: { ...tag, ...labels } });
      last = match.index! + match[0].length;
    }
    if (last < run.length) out.push(unmarked(run.slice(last)));
    return out;
  });
}

/** The builder's tools with text. */
export type TextToolName = "text" | "paragraph" | "heading" | "button";

/**
 * A tool's text as the builder's exporter writes it. A paragraph (its rich-text tool), a heading and a button are
 * written from their rich text (`textJson`, what its editor saves) where they have one, through text-json.ts; a text
 * (its older tool) from its `text`, which the editor writes from the rich text each time it saves a design, and from
 * its rich text only where it has no `text`. A heading's or a button's lines are each a `<span>` in its direction (its
 * alignment nothing on a span): unwrapped where that's the block's own.
 */
export function richText(values: Record<string, unknown>, tool: TextToolName, dir: string): RichText {
  const text = typeof values.text === "string" ? values.text : undefined;
  if (typeof values.textJson !== "string" || (tool === "text" && text)) return { html: text ?? "" };
  const { html, marked, unread, lost, tags } = textJsonHtml(values.textJson, dir);
  const kept = lost.length ? { lost } : {};
  const labeled = Object.keys(tags).length ? { tags } : {};
  // A node the editor saves that isn't read is never dropped: its `text` (the editor's own export of it), else its
  // markup as written, without that node.
  const nodes = unread.join(", ");
  const labels = Object.values(tags).some((labels) => Object.keys(labels).length);
  if (unread.length && text) return { html: text, said: `its rich text has nodes Elements doesn't read (${nodes}): its text, the builder's export of it, is read`, ...(labels ? { lost: [...lost, "its merge tags' labels and samples, which its text doesn't hold"] } : kept), ...labeled };
  // A heading's or a button's text its rich text doesn't hold is what the editor shows: on loading a design it drops
  // rich text its `text` isn't the export of (one an older editor changed, or rich text it never wrote).
  if ((tool === "heading" || tool === "button") && text !== undefined && shownOf(text) !== shownOf(html)) return { html: text };
  const lines = (written: string) => (tool === "heading" || tool === "button" ? unwrapLines(written, dir) : written);
  return { html: lines(html), ...(marked === undefined ? {} : { marked: lines(marked) }), ...(unread.length ? { markup: `rich text nodes Elements doesn't read (${nodes}), left out of it` } : {}), ...kept, ...labeled };
}

/** Where a link starts and ends among shownOf()'s words: characters no text holds. */
const LINK_START = "\uE000";
const LINK_END = "\uE001";
/** A line break among them. */
const BREAK = "\uE002";

/**
 * What the editor's export of rich text and Elements' own share, though their markup differs: markup's words, without
 * its tags or entities, one space where white space or a block is between them, each line break and each link's start
 * and end marked among them (a space or a break at a link's edge counted outside it); and its links' attributes (where
 * they go, how they open, their titles), but their style. (The editor compares its own export with `text` whole.)
 */
export const shownOf = (html: string) => {
  const markup = escapeQuoted(html);
  const marked = markup.replace(/<\s*br\b[^>]*>/gi, BREAK).replace(/<\s*(?:\/?(?:p|div|h[1-6]|ul|ol|li))\b[^>]*>/gi, " ").replace(/<a\b[^>]*>/gi, LINK_START).replace(/<\/a\s*>/gi, LINK_END);
  const words = decode(withoutTags(marked), [])
    .replace(new RegExp(`${LINK_START}([\\s${BREAK}]+)`, "g"), `$1${LINK_START}`)
    .replace(new RegExp(`([\\s${BREAK}]+)${LINK_END}`, "g"), `${LINK_END}$1`);
  const links = [...markup.matchAll(/<a\b([^>]*)>/gi)].map((tag) =>
    [...tag[1].matchAll(/([^\s"'=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)]
      .map(([, name, ...given]) => [name.toLowerCase(), decode(given.find((value) => value !== undefined)!, [])])
      .filter(([name, value]) => value && name !== "style")
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const shown = words.replace(new RegExp(`\\s*${BREAK}\\s*`, "g"), BREAK).replace(/\s+/g, " ").trim();
  // (An empty paragraph's placeholder break is no words.)
  return JSON.stringify([shown.split(BREAK).join("") ? shown : "", links]);
};

/** A tool's text as HTML, what's said about it, and why it's kept as markup, where it is. */
export interface RichText {
  html: string;
  /** The HTML with each of the editor's merge tags marked, where its rich text has any: what its runs are read from. */
  marked?: string;
  said?: string;
  markup?: string;
  /** What its rich text holds that Elements doesn't, left out. */
  lost?: string[];
  /** Its merge tags' labels and samples, by name, for their MergeTags. */
  tags?: Record<string, TagLabels>;
}

/** Says what's said of a tool's text, and what of its rich text is left out. */
export function sayRichText(rich: RichText, say: Context["say"]): void {
  if (rich.said) say(rich.said, "builder/written-otherwise");
  if (rich.lost?.length) say(`${rich.lost.join("; ")}: left out`);
}

/** Spans each holding a line in the block's direction, their words in a row (as inline spans are drawn); the HTML as it is otherwise. */
function unwrapLines(html: string, dir: string): string {
  let out = "";
  let at = 0;
  const OPEN = /<span dir="(ltr|rtl|auto)"(?: style="text-align: (?:left|center|right|justify|start|end);")?>/y;
  while (at < html.length) {
    OPEN.lastIndex = at;
    const open = OPEN.exec(html);
    if (!open || open[1] !== dir) return html;
    const end = closing(html, "span", OPEN.lastIndex);
    if (!end) return html;
    out += html.slice(OPEN.lastIndex, end.start);
    at = end.end;
  }
  return out;
}

/** How deep markup may nest to be read as runs: deeper than any text's, shallow enough to read and draw. */
export const DEEPEST = 64;

/** Whether markup nests deeper than DEEPEST (reading it as runs, and drawing them, would run out of stack). */
export function tooDeep(html: string): boolean {
  // By name: an element is open to its reader until an end of its own, whatever else ends around it.
  const open = new Map<string, number>();
  let depth = 0;
  for (const { kind, name, odd } of tokens(html)) {
    const count = open.get(name) ?? 0;
    if (kind === "close" && count) {
      open.set(name, count - 1);
      depth--;
    } else if (kind === "open" && !odd && !VOID.has(name)) {
      open.set(name, count + 1);
      if (++depth > DEEPEST) return true;
    }
  }
  return false;
}

/** Whether the HTML has blocks of its own (a `<p>`, a list) rather than lines. */
const BLOCK = /^(p|ul|ol|h[1-6])$/;
const blocky = (html: string) => [...tokens(html)].some(({ kind, name }) => kind === "open" && BLOCK.test(name));
const P_STYLES = new Set(["line-height", "text-align", "padding-inline-start", "background-color"]);

/**
 * The HTML as parts, each a block, and what isn't read. `cell` reads a paragraph as a table cell's, as toDesign() writes
 * one: its font size (px) and color its own. `multiple`: its line height is written as one. `images` reads an image
 * in a paragraph as an Image in its Text (a text tool's). `tags` are its merge tags' labels and samples, by name, which
 * the HTML marks where it's read from rich text.
 * `listIndent` is a list's indent where its style gives none: the browser's 40px, or a List's own 24px in a table cell
 * toDesign() wrote, whose rich text can't say it. `dir` is the direction of the text around it.
 */
export function readText(given: string, { weight = 400, pages = false, links = true, fontSize = 16, lineHeight = 1.5 as Json, multiple = false, cell = false, images = false, tags = {} as Record<string, TagLabels>, listIndent = EDITOR_INDENT, dir = "ltr" } = {}): { parts: TextPart[]; left: string[] } {
  const left: string[] = [];
  // (A cell has no markup of its own to keep what's hidden in.)
  const deep = tooDeep(given);
  const html = cell && !deep ? withoutHidden(given, left) : given;
  if (deep) return { parts: [], left: [`markup nested more than ${DEEPEST} deep`] };
  const runs = (inner: string, bold = weight, image = false): Child[] => {
    const read = parseRuns(inner, { weight: bold, links, builder: true, images: images && image });
    append(left, read.left);
    return mergeTags(read.children, pages, tags, html.includes(TAG_START));
  };
  // Said of the text, not of a block of it: all of it is then its markup.
  const whole = tangled(html);
  if (whole && whole !== OUTLOOK) left.push(whole);
  const NONE = { top: 0, bottom: 0 };
  if (!blocky(html)) return { parts: [{ node: { type: "Text", children: runs(html, weight, true) }, margin: NONE }], left };
  const parts: TextPart[] = [];
  let inline = "";
  /**
   * A block read from its markup, with what of it isn't read. An empty paragraph is nothing, but one with what a Text
   * doesn't hold (a class of its own) is still a block, its markup (not in a table cell, whose paragraphs are lines).
   */
  const read = (markup: string, start: number, part: () => TextPart | undefined) => {
    const from = left.length;
    const got = part();
    const block = { html: unmarked(markup), left: left.slice(from), at: start };
    if (got) parts.push({ ...got, block });
    else if (block.left.length && !cell) parts.push({ node: { type: "Text", children: [] }, margin: NONE, block });
  };
  const flush = () => {
    if (inline.trim()) read(inline, at, () => ({ node: { type: "Text", children: runs(inline, weight, true) }, margin: NONE }));
    inline = "";
  };
  // The top level: `<p>`s, headings and lists as blocks, what's between them as lines. A block inside another element
  // (a paragraph in a table's cell) is that element's, whole; only a bare `<div>` or `<span>` is nothing of its own.
  let at = 0;
  let inside = 0;
  for (const { kind, name: tag, attrs, start, end: opened, odd } of tokens(html)) {
    if (start < Math.max(at, inside) || kind !== "open" || odd) continue;
    if (!BLOCK.test(tag)) {
      if (!VOID.has(tag) && !(/^(div|span)$/.test(tag) && !attributesOf(attrs).size)) inside = closing(html, tag, opened)?.end ?? html.length;
      continue;
    }
    inline += html.slice(at, start);
    // (One that never closes ends with the text, as written where no other block starts in it.)
    const closed = closing(html, tag, opened);
    if (!closed && (!/^(p|h[1-6])$/.test(tag) || blocky(html.slice(opened)))) left.push(`a <${tag}> that isn't closed`);
    const end = closed ?? { start: html.length, end: html.length };
    const inner = html.slice(opened, end.start);
    flush();
    const markup = html.slice(start, end.end);
    if (tag === "p") read(markup, start, () => readParagraph(attrs, inner, (html) => runs(html, weight, true), fontSize, left, cell));
    else if (tag[0] === "h") read(markup, start, () => readHeading(Number(tag[1]), attrs, inner, runs, fontSize, lineHeight, multiple, left));
    else read(markup, start, () => readList(tag, attrs, cell ? inner : outlookItems(inner), runs, fontSize, left, listIndent, dir));
    at = end.end;
  }
  inline += html.slice(at);
  flush();
  // (A comment for Outlook in a list is nothing, but where some of the text is its markup, it's in it.)
  if (whole === OUTLOOK && left.length && !left.includes(OUTLOOK)) left.push(whole);
  return { parts, left };
}

/** A heading's size and margins in the browser's stylesheet, in ems of its parent's size and of its own, h1 to h6. */
const HEADING_SIZES = [2, 1.5, 1.17, 1, 0.83, 0.67];
const HEADING_MARGINS = [0.67, 0.83, 1, 1.33, 1.67, 2.33];
/** A line height without a unit: a multiple of the text's size. */
const MULTIPLE = /^\s*(?=.*[1-9])\d*\.?\d+\s*$/;
/** Whether a line height is a multiple (`1.5`): what's inside goes by its own size, where a percentage's a length there. */
export const isMultiple = (value: unknown) => typeof value === "number" || (typeof value === "string" && MULTIPLE.test(value));
const HEADING_STYLES = new Set(["font-size", "font-weight", "line-height", "text-align", "color"]);
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * The space above and below a block of text as the builder's editor draws it, which writes no margins of its own for a
 * list (the browser's 1em) or a heading (the browser's for its level), and none for a paragraph. `size`: its font size.
 */
export const editorMargin = (type: string, size: number, level = 1): number => (type === "List" ? size : type === "Heading" ? round(HEADING_MARGINS[level - 1] * size) : 0);
/** A list's indent as the builder's editor draws it: the browser's. */
export const EDITOR_INDENT = 40;

/**
 * An `<h1>` to `<h6>` in text (the builder's editor writes one in its own style) as a Heading of its level, drawn as the
 * browser draws it there: in bold, its size its level's share of the text's, its margins its level's, its line as tall
 * as the text's (a percentage is the text's size's, inherited as a length; a multiple is its own size's), but where its style says otherwise.
 */
function readHeading(level: number, attrs: string, inner: string, runs: (html: string, weight?: number) => Child[], fontSize: number, lineHeight: Json, multiple: boolean, left: string[]): TextPart {
  const d = declarations(styleOf(attrs));
  const size = d["font-size"] === undefined ? round(HEADING_SIZES[level - 1] * fontSize) : length(d["font-size"], fontSize);
  if (size === undefined) left.push(`a heading's font size ${d["font-size"]}`);
  const own = size ?? fontSize;
  const weight = d["font-weight"] === undefined ? 700 : fontWeight(d["font-weight"]);
  if (weight === undefined) left.push(`a heading's font weight ${d["font-weight"]}`);
  const css: Record<string, Json> = { fontSize: own, fontWeight: weight ?? 700 };
  const height = d["line-height"];
  if (height !== undefined) {
    const share = /^(\d*\.?\d+)%$/.exec(height);
    if (share) css.lineHeight = Number(share[1]) / 100;
    else if (MULTIPLE.test(height)) css.lineHeight = Number(height);
    else if (px(height) !== undefined) css.lineHeight = `${px(height)}px`;
    else left.push(`a heading's line height ${height}`);
  } else css.lineHeight = typeof lineHeight === "number" && !multiple ? `${round(lineHeight * fontSize)}px` : lineHeight;
  if (d["text-align"] !== undefined) css.textAlign = d["text-align"];
  if (d.color !== undefined) {
    const value = color(d.color);
    if (value) css.color = value;
    else left.push(`a heading's color ${d.color}`);
  }
  const margin = margins(d, editorMargin("Heading", own, level), own);
  if (!margin) left.push("a heading's margins");
  const dir = directionOf(attrs, /^(ltr|rtl|auto)$/);
  if (Object.keys(d).some((name) => !HEADING_STYLES.has(name) && !name.startsWith("margin")) || attributeNames(attrs).some((name) => name !== "dir")) left.push("a heading with attributes of its own");
  return { node: { type: "Heading", props: { level, ...(dir ? { dir } : {}) }, style: css, children: runs(inner, weight ?? 700) }, margin: margin ?? { top: 0, bottom: 0 }, follows: { size: /px\s*$/.test(d["font-size"] ?? "") ? undefined : own / fontSize, line: height === undefined } };
}

/** A `<p>` as a Text: its line height, alignment, direction, indent and background its own, its margins none but its style's. */
function readParagraph(attrs: string, inner: string, runs: (html: string) => Child[], fontSize: number, left: string[], cell = false): TextPart | undefined {
  const d = declarations(styleOf(attrs));
  const own: Record<string, Json> = {};
  // `!important` makes an earlier declaration win over a later one: it stays markup.
  if (contested(styleOf(attrs))) left.push("a paragraph's style with !important");
  if (d["line-height"] !== undefined) {
    const height = /^(\d*\.?\d+)%$/.exec(d["line-height"]);
    if (height) own.lineHeight = Number(height[1]) / 100;
    else if (MULTIPLE.test(d["line-height"])) own.lineHeight = Number(d["line-height"]);
    else if (px(d["line-height"]) !== undefined) own.lineHeight = `${px(d["line-height"])}px`;
    else left.push(`a paragraph's line height ${d["line-height"]}`);
  }
  if (cell && d["font-size"] !== undefined) {
    const size = /px\s*$/.test(d["font-size"]) ? px(d["font-size"]) : undefined;
    if (size !== undefined && size > 0) own.fontSize = size;
    else left.push(`a paragraph's font size ${d["font-size"]}`);
  }
  if (cell && d.color !== undefined) {
    const value = color(d.color);
    if (value) own.color = value;
    else left.push(`a paragraph's color ${d.color}`);
  }
  if (d["text-align"] !== undefined) own.textAlign = d["text-align"];
  // Its background, which its editor draws behind its words and indent (its margins and its block's padding outside).
  // (None, or a transparent one, is no background.)
  const background = color(d["background-color"]);
  if (background) own.backgroundColor = background;
  const indent = d["padding-inline-start"] === undefined ? 0 : length(d["padding-inline-start"], fontSize);
  if (indent === undefined) left.push(`a paragraph's indent ${d["padding-inline-start"]}`);
  const margin = margins(d, 0, fontSize);
  if (!margin) left.push("a paragraph's margins");
  const dir = directionOf(attrs, /^(ltr|rtl|auto)$/);
  const other = Object.keys(d).filter((name) => !P_STYLES.has(name) && !name.startsWith("margin") && !(cell && (name === "font-size" || name === "color")));
  if (other.length || attributeNames(attrs).some((name) => name !== "dir") || (attributesOf(attrs).has("dir") && !dir)) left.push("a paragraph with attributes of its own");
  const children = runs(inner);
  // An empty paragraph is nothing; one with only a line break, a line of its height.
  if (!children.length && ![...tokens(inner)].some(({ kind, name }) => kind === "open" && name === "br")) return undefined;
  const node: Node = { type: "Text", ...(dir ? { props: { dir } } : {}), ...(Object.keys(own).length ? { style: own } : {}), children: children.length ? children : ["\u200b"] };
  return { node, margin: margin ?? { top: 0, bottom: 0 }, ...(indent ? { indent } : {}) };
}

/**
 * A list's markup with its items for Outlook alone as everyone's, where it has a merge tag or a link: an Html block
 * of it would leave the tag unfilled, and the link's address out of the plain text.
 */
const outlookItems = (inner: string) => (/\{\{|<a\s/i.test(inner) ? inner.replace(/<!--\[if[^\]<>]*\]>(\s*<li[\s>](?:(?!<!--)[\s\S])*?)<!\[endif\]-->/gi, "$1") : inner);

/**
 * A `<ul>` or `<ol>` as a List: its padding its indent (the browser's 40px), its items' margin above its gap, its
 * margins the browser's but where its style says otherwise; an item's direction and alignment its own. An item
 * showing no marker that holds only a list (how the builder's editor nests one) is that list, in the item before it.
 * Its markers (CSS's list-style-type) and direction its own, `around` the direction it takes without one.
 * A list between items is the item before's. What a List doesn't hold (what else is between its items, other markers, other attributes) is said in `left`.
 */
function readList(tag: string, attrs: string, inner: string, runs: (html: string) => Child[], fontSize: number, left: string[], given: number, around: string): TextPart {
  const d = declarations(styleOf(attrs));
  const indent = px(d["padding-left"] ?? d.padding ?? `${given}px`);
  if (indent === undefined) left.push(`a list's indent ${d["padding-left"]}`);
  // Its markers, where they aren't its tag's; its direction.
  const marker = d["list-style-type"]?.toLowerCase();
  const markers = marker !== undefined && marker !== (tag === "ol" ? "decimal" : "disc") ? marker : undefined;
  if (markers !== undefined && !(LIST_MARKERS as readonly string[]).includes(markers)) left.push(`a list's markers ${marker}`);
  const direction = directionOf(attrs);
  if (attributesOf(attrs).has("dir") && !direction) left.push("a list's direction");
  if (Object.keys(d).some((name) => !["padding-left", "padding", "list-style-type"].includes(name) && !name.startsWith("margin")) || attributeNames(attrs).some((name) => name !== "dir" && (name !== "start" || tag !== "ol"))) left.push("a list with attributes of its own");
  const written = tag === "ol" ? attributesOf(attrs).get("start") : undefined;
  const start = /^\s*\+?(\d+)/.exec(written ?? "")?.[1];
  // (One that's no number is none, as in the browser.)
  if (/^\s*-\d/.test(written ?? "")) left.push(`a list that starts at ${written!.trim()}`);
  const items: Node[] = [];
  let gap: number | undefined;
  let at = 0;
  /** The direction its items take without one of their own. */
  const inherited = direction ?? around;
  /** A list in the direction it was in, where the item it's nested in now has another. */
  const inDirection = (list: Node, was: string, item: Node): Node => (was !== ((item.props?.dir as string | undefined) ?? inherited) && list.props?.dir === undefined ? { ...list, props: { ...list.props, dir: was } } : list);
  /** What's between items, not yet read: a line of its own, as the browser draws it. (A comment there is nothing.) */
  let between = "";
  /** Whether it has more than white space. */
  let some = false;
  const line = () => {
    if (some) {
      left.push("what's between a list's items");
      items.push({ type: "ListItem", children: runs(between) });
    }
    between = "";
    some = false;
  };
  for (const { kind, name, attrs: itemAttrs, start: opens, end: opened, odd } of tokens(inner)) {
    if (opens < at) continue;
    // Items for Outlook alone.
    if (odd === OUTLOOK && /<li[\s/>]/i.test(inner.slice(opens, opened))) left.push(OUTLOOK);
    if (kind === "open" && /^(li|ul|ol)$/.test(name)) line();
    const before = items[items.length - 1];
    const nests = kind === "open" && (name === "ul" || name === "ol") && before;
    if (kind !== "open" || (name !== "li" && !nests)) {
      if (kind === "comment" || (kind === "close" && !some)) continue;
      const piece = inner.slice(opens, opened);
      between += piece;
      some ||= !!piece.trim();
      continue;
    }
    const closed = closing(inner, name, opened);
    if (!closed) left.push(nests ? "a list that isn't closed" : "a list item that isn't closed");
    const end = closed ?? { start: inner.length, end: inner.length };
    at = end.end;
    const body = inner.slice(opened, end.start);
    if (nests) {
      (before.children as Child[]).push(inDirection(readList(name, itemAttrs, body, runs, fontSize, left, given, inherited).node, inherited, before));
      continue;
    }
    const li = declarations(styleOf(itemAttrs));
    // The direction it's in: its own, its list's, or what its list is in.
    const dir = directionOf(itemAttrs);
    const here = dir ?? inherited;
    if (Object.keys(li).some((name) => !["margin-top", "text-align", "list-style-type"].includes(name)) || attributeNames(itemAttrs).some((name) => name !== "dir")) left.push("a list item with attributes of its own");
    // Its words and the lists in it, in their order.
    const children: Child[] = [];
    let from = 0;
    /** How many elements are open around what's next: a list in one isn't only its item's. */
    let within = 0;
    for (const nested of tokens(body)) {
      if (nested.start < from) continue;
      if (nested.kind === "close") within = Math.max(0, within - 1);
      if (nested.kind !== "open" || VOID.has(nested.name)) continue;
      if (nested.name !== "ul" && nested.name !== "ol") {
        within++;
        continue;
      }
      if (within) left.push("a list inside text that's styled");
      const words = body.slice(from, nested.start);
      if (words) append(children, runs(words));
      const close = closing(body, nested.name, nested.end);
      from = close?.end ?? body.length;
      children.push(readList(nested.name, nested.attrs, body.slice(nested.end, close?.start), runs, fontSize, left, given, here).node);
      if (!close) left.push("a list that isn't closed");
    }
    if (from < body.length) append(children, runs(body.slice(from)));
    if (li["list-style-type"] !== undefined) {
      // An item with no marker holding only a list: that list, nested in the item before it.
      const only = children.filter((child) => typeof child !== "string" || child.trim());
      if (li["list-style-type"] === "none" && only.length === 1 && typeof only[0] !== "string" && only[0].type === "List" && before) {
        (before.children as Child[]).push(inDirection(only[0], here, before));
        continue;
      }
      left.push(`a list item's marker ${li["list-style-type"]}`);
    }
    const space = px(li["margin-top"] ?? "0px") ?? 0;
    if (items.length) gap ??= space;
    const align = li["text-align"];
    // Its direction where it isn't the one it would take (the editor sets its list's and its own).
    items.push({ type: "ListItem", ...(dir && dir !== inherited ? { props: { dir } } : {}), ...(align ? { style: { textAlign: align } } : {}), children });
  }
  line();
  const own: Record<string, Json> = {};
  if (indent !== undefined && indent !== 24) own.indent = indent;
  if (gap) own.gap = gap;
  const props: Record<string, Json> = {};
  if (tag === "ol") props.type = "number";
  if (tag === "ol" && start && Number(start) !== 1) props.start = Number(start);
  if (markers !== undefined && (LIST_MARKERS as readonly string[]).includes(markers)) props.marker = markers;
  if (direction) props.dir = direction;
  const node: Node = { type: "List", ...(Object.keys(props).length ? { props } : {}), ...(Object.keys(own).length ? { style: own } : {}), children: items };
  // A list has the browser's margins (1em above and below) but where its style says otherwise.
  const margin = margins(d, editorMargin("List", fontSize), fontSize);
  if (!margin) left.push("a list's margins");
  return { node, margin: margin ?? { top: fontSize, bottom: fontSize } };
}
