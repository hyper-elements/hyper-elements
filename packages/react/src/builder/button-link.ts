/**
 * A paragraph holding only a link drawn as a button, as the builder's editor keeps one a user styled so (its padding,
 * or `display: inline-block`, with a background, a border and corners): a Button, which every client draws as one.
 * A link in text can't hold a box (classic Outlook draws no padding or background on one), so Elements has no such
 * styles on a Link. Its words, link, title, label and more attributes are the Button's; its paragraph's alignment its
 * place. What a Button doesn't hold (a shadow, a transition, a margin) is said, left out; a gradient is drawn in its
 * first color.
 */
import { border as borderKind, Link, parseColor, type Json, type Node } from "@hyper-elements/core";
import { decode } from "./read-runs";
import { px, sides, type Sides } from "./read-values";
import { placeAcross, startOf, ZERO, type Context } from "./reading";
import { declarations, styleOf, type TextPart } from "./text";

const BORDER = borderKind();
/** What a Button's text holds besides words. */
const BUTTON_RUNS = new Set(["Span", "MergeTag", "LineBreak"]);
/** The paragraph's text styles a Button takes: what its words are drawn in (its color is the link's). */
const WORDS = new Set(["fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textTransform"]);
/** A color in a gradient: its first stop's. */
const STOP = /(#[0-9a-f]{3,8}\b|(?:rgb|rgba|hsl|hsla)\([^)]*\)|\b[a-z]+\b)/gi;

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

/** A size that limits nothing, by its property: a link with it is as wide and as high as its words. */
const UNSIZED: Record<string, RegExp> = { "": /^auto$/i, "min-": /^(auto|0(px|%)?)$/i, "max-": /^(none|100%)$/i };

/**
 * Whether a declaration of a link's draws it where or as large as no Button is: not displayed in its line, a size of
 * its own, out of its place, or its words too small to show.
 */
function shaped(name: string, value: string): boolean {
  const plain = value.replace(/\s*!\s*important\s*$/i, "").trim();
  if (name === "display") return !/^inline(-block)?$/i.test(plain);
  const size = /^(min-|max-)?(width|height|inline-size|block-size)$/.exec(name);
  if (size) return !UNSIZED[size[1] ?? ""].test(plain);
  if (name === "font-size") return parseFloat(plain) === 0 || (px(plain) ?? 1) < 1;
  return (name === "position" && !/^(static|relative)$/i.test(plain)) || (name === "float" && !/^none$/i.test(plain));
}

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
 * `blockDir` is its block's direction, which a paragraph may say again, and `context` says which side its stack starts its text on, where a Button is with no place of its own.
 */
export function buttonLink(part: TextPart, text: Record<string, Json>, align: string, phone: Record<string, Json>, blockDir: string, context: Pick<Context, "mode" | "dir">): ButtonLink | undefined {
  const runs = (part.node.children ?? []).filter((run) => typeof run !== "string" || run.trim() !== "");
  const link = runs[0];
  // (A heading is one still, and a Button has no place for its paragraph's own background, indent or a direction not its block's.)
  if (!part.block || part.node.type !== "Text" || part.indent || part.node.style?.backgroundColor !== undefined || (part.node.props?.dir ?? blockDir) !== blockDir || runs.length !== 1 || typeof link === "string" || link.type !== "Link") return undefined;
  if ((link.children ?? []).some((run) => typeof run !== "string" && !BUTTON_RUNS.has(run.type))) return undefined;
  // One with no words draws an empty box: a Button of it would be no more, and its URL alone in the plain text.
  if (!labelled(link)) return undefined;
  const tag = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i.exec(part.block.html);
  const css = tag ? decode(styleOf(tag[1]), []) : "";
  const own = Object.entries(declarations(css));
  // One that isn't seen stays markup, which keeps it so: a Button would show it.
  if (own.some(([name, value]) => (name === "visibility" && !/^visible\b/i.test(value)) || (name === "opacity" && parseFloat(value) === 0))) return undefined;
  // One in a shape a Button doesn't have (as wide as its paragraph, its words placed in it) stays markup.
  if (own.some(([name, value]) => shaped(name, value))) return undefined;
  // A box: padding, or displayed as one.
  if (!own.some(([name, value]) => /^padding(-(top|right|bottom|left))?$/.test(name) || (name === "display" && value === "inline-block"))) return undefined;
  // What the paragraph has that isn't read is all its link's style.
  const unread = new Set(own.map(([name, value]) => `${name}: ${value}`));
  if (!part.block.left.every((what) => unread.has(what))) return undefined;
  const box: Record<string, Json> = {};
  const lost: string[] = [];
  let padding: Sides | undefined;
  let gradient: string | undefined;
  for (const [name, value] of own) {
    // What the link's style is read as already (its color, its font, its underline).
    if (!part.block.left.includes(`${name}: ${value}`)) continue;
    const side = /^padding-(top|right|bottom|left)$/.exec(name)?.[1] as keyof Sides | undefined;
    const graded = /gradient\(/i.test(value);
    const plain = parseColor(value);
    if (name === "padding" && sides(value)) padding = sides(value);
    else if (side && px(value) !== undefined) padding = { ...(padding ?? ZERO), [side]: px(value)! };
    else if (name === "display" && value === "inline-block") continue;
    else if ((name === "background" || name === "background-image") && graded && firstColor(value)) {
      box.backgroundColor = firstColor(value)!;
      gradient = value;
    } else if ((name === "background" || name === "background-color") && plain.ok) box.backgroundColor = plain.value;
    else if (name === "border-radius" && px(value) !== undefined) box.borderRadius = px(value)!;
    else if (name === "border" && BORDER.parse(value).ok) box.border = (BORDER.parse(value) as { value: Json }).value;
    else lost.push(`${name}: ${value}`);
  }
  // The link's run style over the paragraph's text: drawn as the link was, in a Button's box (none where it had none).
  const { textDecoration = (Link.defaultStyle as Record<string, Json>).textDecoration, ...run } = (link.style ?? {}) as Record<string, Json>;
  const words = Object.fromEntries(Object.entries(text).filter(([key]) => WORDS.has(key)));
  const place = placeAcross(align, context);
  const hover = link.hover?.color !== undefined ? { color: link.hover.color } : undefined;
  const phonePlace = placeAcross(phone.textAlign, context);
  const mobile = {
    ...Object.fromEntries(Object.entries(phone).filter(([key]) => WORDS.has(key) && !(key in run))),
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
