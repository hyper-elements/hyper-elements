/**
 * A paragraph holding only a link drawn as a button, as the builder's editor keeps one a user styled so (its padding,
 * or `display: inline-block`, with a background, a border and corners): a Button, which every client draws as one.
 * A link in text can't hold a box (classic Outlook draws no padding or background on one), so Elements has no such
 * styles on a Link. Its words, link, title, label and more attributes are the Button's; its paragraph's alignment its
 * place. What a Button doesn't hold (a shadow, a transition, a margin) is said, left out; a gradient is drawn in its
 * first color.
 */
import { border as borderKind, Button, Link, parseColor, Span, type Json, type Node } from "@hyper-elements/core";
import { decode } from "./read-runs";
import { px, sides, type Sides } from "./read-values";
import { lineHeight, placeAcross, readRadius, startOf, ZERO, type Context } from "./reading";
import { declarations, isMultiple, styleOf, type TextPart } from "./text";

const BORDER = borderKind();
/** What a Button's text holds besides words. */
const BUTTON_RUNS = new Set(["Span", "MergeTag", "LineBreak"]);
/** The paragraph's text styles a Button takes: what its words are drawn in (its color is the link's). */
const WORDS = new Set(["fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textTransform"]);
/** A color in a gradient: its first stop's. */
const STOP = /(#[0-9a-f]{3,8}\b|(?:rgb|rgba|hsl|hsla)\([^()]*\)|\b[a-z]+\b)/gi;

/** A gradient's first color, where it has one. */
function firstColor(gradient: string): string | undefined {
  const inside = gradient.slice(gradient.search(/gradient\(/i) + "gradient(".length, Math.max(0, gradient.lastIndexOf(")")));
  for (const match of inside.matchAll(STOP)) {
    const parsed = parseColor(match[1]);
    if (parsed.ok && match[1].toLowerCase() !== "to") return parsed.value;
  }
  return undefined;
}

/** Whether a link shows words: text that isn't only spaces (a non-breaking or a zero-width one too), or a merge tag. */
const labelled = (node: Node): boolean => (node.children ?? []).some((run) => (typeof run === "string" ? /[^\s\u200B-\u200D\u2060]/.test(run) : run.type === "MergeTag" || labelled(run)));

/** What limits no size: a link with it is as wide and as high as its words. */
const UNSIZED: Record<string, RegExp> = { "": /^auto$/i, "min-": /^(auto|0(px|%)?)$/i, "max-": /^(none|100%)$/i };
/** What a link keeps its size, its place and its words' look without: how it's shadowed, moves, is pointed at, or is spaced from what's around it. */
const LEFT_OUT =
  /^(margin(-.+)?|(-webkit-|-moz-|-o-)?transition(-.+)?|cursor|z-index|vertical-align|overflow(-.+)?|white-space|word-break|word-wrap|hyphens|text-align|touch-action|(-webkit-|-moz-|-ms-)?user-select|(-webkit-|-moz-)?appearance|(-webkit-|-moz-)?box-sizing|(-webkit-|-ms-)?text-size-adjust|-webkit-tap-highlight-color|-webkit-font-smoothing|-moz-osx-font-smoothing|mso-(?!hide).+)$/;

/** Whether a declaration a Button doesn't hold can be left out, the link still as large, where it was and as it was: any other (a side's border, a size of its own, padding in em) makes it none. */
function leaves(name: string, value: string): boolean {
  const size = /^(min-|max-)?(width|height|inline-size|block-size)$/.exec(name);
  if (size) return UNSIZED[size[1] ?? ""].test(value);
  // (A shadow inside it, or a line around it, can be all its edge is.)
  if (/^(-webkit-|-moz-)?box-shadow$/.test(name)) return !/\binset\b/i.test(value);
  if (/^(outline|text-shadow|border-style)$/.test(name)) return /^(0(px)?|none)$/i.test(value);
  if (name === "letter-spacing") return /^normal$/i.test(value);
  if (/^border(-(top|right|bottom|left))?(-width)?$/.test(name)) return /^(0(px)?|none)$/i.test(value);
  if (name === "display") return /^inline$/i.test(value);
  if (name === "position") return /^(static|relative)$/i.test(value);
  if (name === "float" || name === "transform" || name === "filter" || name === "background-image") return /^none$/i.test(value);
  if (name === "visibility") return /^visible$/i.test(value);
  if (name === "opacity") return parseFloat(value) >= (/%\s*$/.test(value) ? 90 : 0.9);
  return LEFT_OUT.test(name);
}

/** Whether a Button, or a run in it, takes a value of a style. */
function takes(key: string, value: Json, of: { style: unknown } = Button): boolean {
  const styles = of.style as Record<string, { kind: { parse(value: unknown): { ok: boolean } } } | undefined>;
  return !!(Object.hasOwn(styles, key) && styles[key]?.kind.parse(value).ok);
}
/** Whether its words keep every style they have: one left out (a color as hsl()) would leave them in the Button's. */
const keepsWords = (node: Node): boolean =>
  (node.children ?? []).every((run) => typeof run === "string" || (Object.entries(run.type === "Span" ? (run.style ?? {}) : {}).every(([key, value]) => takes(key, value as Json, Span)) && keepsWords(run)));
/** Whether its words are on more lines than one: a break at their end starts none. */
const holdsBreak = (node: Node, last = true): boolean =>
  (node.children ?? []).some((run, i, all) => typeof run !== "string" && (run.type === "LineBreak" ? !last || i < all.length - 1 : holdsBreak(run, last && i === all.length - 1)));

export interface ButtonLink {
  node: Node;
  /** The link's style a Button doesn't hold, as CSS. */
  lost: string[];
  /** A gradient background, drawn in its first color. */
  gradient?: string;
}

/**
 * The paragraph's Button, where it holds only a link drawn as a box, and nothing else it doesn't read. `text` is the
 * paragraph's text styles (its size and line height, which a Button has its own of), `align` its alignment, `phone` its
 * values on phones: its words' are the Button's where the link has none of its own, its alignment there its place.
 * `blockDir` is its block's direction and `context` has the design's, which a Button's words are in: it has none of its own,
 * so a link in another stays markup. `lines` is its tool's line heights as they're written, on phones too: a percentage
 * is the text's size's, whatever size its link is.
 */
export function buttonLink(part: TextPart, text: Record<string, Json>, align: string, phone: Record<string, Json>, blockDir: string, lines: { text: unknown; phone: unknown }, context: Pick<Context, "mode" | "dir">): ButtonLink | undefined {
  const runs = (part.node.children ?? []).filter((run) => typeof run !== "string" || run.trim() !== "");
  const link = runs[0];
  // (A heading is one still, and a Button has no place for its paragraph's own background, indent or direction.)
  if (!part.block || part.node.type !== "Text" || part.indent || part.node.style?.backgroundColor !== undefined || blockDir !== context.dir || (part.node.props?.dir ?? blockDir) !== blockDir || runs.length !== 1 || typeof link === "string" || link.type !== "Link") return undefined;
  if ((link.children ?? []).some((run) => typeof run !== "string" && !BUTTON_RUNS.has(run.type))) return undefined;
  // One with no words draws an empty box: a Button of it would be no more, and its URL alone in the plain text.
  if (!labelled(link)) return undefined;
  const tag = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i.exec(part.block.html);
  const css = tag ? decode(styleOf(tag[1]), []) : "";
  const own = Object.entries(declarations(css));
  // One whose words are too small to see stays markup, which keeps it so.
  if (own.some(([name, value]) => name === "font-size" && (parseFloat(value) === 0 || (px(value) ?? 1) < 1))) return undefined;
  // A box: padding, or displayed as one.
  if (!own.some(([name, value]) => /^padding(-(top|right|bottom|left))?$/.test(name) || (name === "display" && value === "inline-block"))) return undefined;
  // What the paragraph has that isn't read is all its link's style.
  const unread = new Set(own.map(([name, value]) => `${name}: ${value}`));
  if (!part.block.left.every((what) => unread.has(what))) return undefined;
  const box: Record<string, Json> = {};
  const lost: string[] = [];
  let padding: Sides | undefined;
  let gradient: string | undefined;
  let line: Json | undefined;
  /** Its background's color and its image's, each the last said of it, as a browser draws them. */
  let painted: Json | undefined;
  let image: string | undefined;
  for (const [name, value] of own) {
    if (name === "background" || name === "background-color" || name === "background-image") {
      const graded = name !== "background-color" && /gradient\(/i.test(value) && !/url\(/i.test(value) && firstColor(value) !== undefined;
      const plain = name === "background-image" ? undefined : parseColor(value);
      if (!graded && !plain?.ok && !(name !== "background-color" && /^none$/i.test(value))) return undefined;
      if (name !== "background-image") painted = plain?.ok ? plain.value : undefined;
      if (name !== "background-color") image = graded ? value : undefined;
      continue;
    }
    // What the link's style is read as already (its color, its font, its underline).
    if (!part.block.left.includes(`${name}: ${value}`)) continue;
    const side = /^padding-(top|right|bottom|left)$/.exec(name)?.[1] as keyof Sides | undefined;
    if (name === "padding" && sides(value)) padding = sides(value);
    else if (side && px(value) !== undefined) padding = { ...(padding ?? ZERO), [side]: px(value)! };
    else if (name === "display" && value === "inline-block") continue;
    else if (name === "border-radius" && readRadius(value) !== undefined) box.borderRadius = readRadius(value)!;
    else if (/^(-webkit-|-moz-)border-radius$/.test(name) && own.some(([other]) => other === "border-radius")) continue;
    else if (name === "border" && BORDER.parse(value).ok) box.border = (BORDER.parse(value) as { value: Json }).value;
    else if (name === "line-height" && lineHeight(value) !== undefined) line = lineHeight(value);
    // One drawn in a way a Button isn't (as wide as its paragraph, its box its borders', not seen) stays markup, as it was.
    // (A side it takes off the border it has all around is a shape of its own too.)
    else if (leaves(name, value) && !(box.border !== undefined && /^border-/.test(name))) lost.push(`${name}: ${value}`);
    else return undefined;
  }
  if (image !== undefined) gradient = image;
  const background = image !== undefined ? firstColor(image) : painted;
  if (background !== undefined) box.backgroundColor = background;
  // (A shadow can be all the edge it has.)
  const edged = own.some(([name, value]) => name === "border" && !/^(0(?![\d.])|none\b)/i.test(value));
  if (!edged && (background === undefined || /^(transparent|rgba\(.*, 0\))$/.test(String(background))) && own.some(([name, value]) => name.endsWith("box-shadow") && !/^none$/i.test(value))) return undefined;
  // Its words are in the middle of a Button, line by line.
  if (holdsBreak(link) && (own.find(([name]) => name === "text-align")?.[1] ?? align) !== "center") return undefined;
  // The link's run style over the paragraph's text: drawn as the link was, in a Button's box (none where it had none).
  const { textDecoration = (Link.defaultStyle as Record<string, Json>).textDecoration, ...drawn } = (link.style ?? {}) as Record<string, Json>;
  const run: Record<string, Json> = { ...drawn, ...(line !== undefined ? { lineHeight: line } : {}) };
  // (Its text's font, which the words' styles have: nothing around a Button has it.)
  if (/^(inherit|unset)$/i.test(String(run.fontFamily))) delete run.fontFamily;
  delete run.backgroundColor;
  // A value a Button doesn't take (a color as hsl(), `inherit`) would be left out, and its own default drawn: it stays markup.
  if (Object.entries({ ...run, ...box }).some(([key, value]) => !takes(key, value)) || !keepsWords(link)) return undefined;
  // On a line of text the background is as high as its font, whatever its line height.
  if (line !== undefined && !own.some(([name, value]) => name === "display" && value === "inline-block") && !(padding?.top || padding?.bottom)) return undefined;
  const sized = run.fontSize !== undefined;
  /** A line height its words inherit: a length where it's a percentage, of the text's size, and they have their own. */
  const inherited = (height: Json, written: unknown, size: unknown): Json => (sized && typeof height === "number" && written !== undefined && !isMultiple(written) ? `${Math.round(height * Number(size) * 100) / 100}px` : height);
  const paragraph = /^\s*<p\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i.exec(part.block.html);
  const written = (paragraph && declarations(styleOf(paragraph[1]))["line-height"]) ?? lines.text;
  const words = Object.fromEntries(Object.entries(text).filter(([key]) => WORDS.has(key)));
  if (words.lineHeight !== undefined) words.lineHeight = inherited(words.lineHeight, written, text.fontSize);
  const place = placeAcross(align, context);
  const hover = link.hover?.color !== undefined ? { color: link.hover.color } : undefined;
  const phonePlace = placeAcross(phone.textAlign, context);
  // A percentage it inherits goes by the text's size on phones too.
  const phoneLine = sized && phone.fontSize !== undefined && phone.lineHeight === undefined && !("lineHeight" in run) && text.lineHeight !== undefined ? inherited(text.lineHeight, written, phone.fontSize) : undefined;
  const mobile = {
    ...Object.fromEntries(
      Object.entries(phone)
        .filter(([key]) => WORDS.has(key) && !(key in run))
        .map(([key, value]) => [key, key === "lineHeight" ? inherited(value, lines.phone, phone.fontSize ?? text.fontSize) : value])
    ),
    ...(phoneLine !== undefined && phoneLine !== words.lineHeight ? { lineHeight: phoneLine } : {}),
    ...(phonePlace && phonePlace !== (place ?? placeAcross(startOf(context.dir), context)) ? { alignSelf: phonePlace } : {}),
  };
  const node: Node = {
    type: "Button",
    props: link.props ?? {},
    style: {
      ...words,
      color: (Link.defaultStyle as Record<string, Json>).color,
      backgroundColor: "transparent",
      padding: padding ?? ZERO,
      borderRadius: 0,
      ...run,
      ...(textDecoration !== "none" ? { textDecoration } : {}),
      ...box,
      ...(place && align !== startOf(context.dir) ? { alignSelf: place } : {}),
    } as Record<string, Json>,
    ...(Object.keys(mobile).length ? { mobile } : {}),
    ...(hover ? { hover } : {}),
    children: link.children ?? [],
  };
  return { node, lost, ...(gradient ? { gradient } : {}) };
}
