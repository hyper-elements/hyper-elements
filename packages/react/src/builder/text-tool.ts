/**
 * A text or heading tool read back: a Text or Heading in the styles its fields give (those it takes anyway left
 * out) and its hidden properties, its place's spacing its padding (or, where its box has its own, a Column's around
 * it). A `<p>`, or a list, is a block of its own, its margins and indent its padding; text with what no run holds is an
 * Html block of its markup.
 */
import { Heading as HeadingDefinition, type Json, type Node } from "@hyper-elements/core";
import { color, fontWeight, font, hidden as hiddenOn, keptTag, linkStyleOf, sides, some, styled, type Sides, type Values } from "./read-values";
import { readHidden } from "./hide";
import { intoMarkup, outOfMarkup, paragraphs, repainted } from "./paint";
import { htmlProps } from "./plain-text";
import { boxOf, defined, make, obj, phoneText, placed, startOf, str, textStyle, ZERO, type Context } from "./reading";
import { oneStyle } from "./read-runs";
import { isMultiple, readText, richText, sayRichText, type TextToolName, withoutOwnMargin, withParagraphMargin } from "./text";
import { buttonLink } from "./button-link";

/** The text styles a block in a text tool sets itself; the rest of its style (a list's gap) is its box's, whose phone value is the tool's. */
const TEXT_STYLES = new Set(["color", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "textAlign"]);

/** A text or heading tool: a Text or Heading (a `<p>`, or a list, each a block of its own). */
export function textTool(tool: "paragraph" | "heading", given: Values, context: Context, builderTool: TextToolName = tool): Node[] {
  // A heading the builder saved with no weight of its own, it draws at 400, not as a heading's bold.
  const fields = tool === "heading" && !given.fontWeight ? { ...given, fontWeight: 400 } : given;
  const blockDir = str(fields.textDirection) ?? context.dir;
  const rich = richText(fields, builderTool, blockDir);
  const { values: painted, html: plain, each } = outOfMarkup(rich.marked ?? rich.html);
  const values = { ...fields, ...painted };
  const listed = /^\s*<(ul|ol)\b/i.test(plain);
  const level = tool === "heading" ? Number(/^h([1-6])$/.exec(String(values.headingType ?? "h1"))?.[1] ?? 1) : undefined;
  const type = tool === "heading" ? "Heading" : "Text";
  const hidden = readHidden(tool, listed ? "List" : type, values, context.say);
  const taken: Record<string, Json> = tool === "heading" ? { ...(HeadingDefinition.defaultStyle as Record<string, Json>), ...(HeadingDefinition.defaultStyleBy!.values as Record<string, Record<string, Json>>)[String(level)] } : {};
  const style = { ...textStyle(values, taken, context), ...hidden.style };
  const mobile = { ...phoneText(values), ...hidden.mobile };
  sayRichText(rich, context.say);
  const html = context.safe(plain);
  const weight = fontWeight(values.fontWeight) ?? (tool === "heading" ? 700 : context.inherited.fontWeight);
  const fontSize = (style.fontSize as number | undefined) ?? (taken.fontSize as number | undefined) ?? 16;
  const lineHeight = (style.lineHeight as Json | undefined) ?? (taken.lineHeight as Json | undefined) ?? 1.5;
  const { parts, left } = readText(html, { weight, pages: context.document, fontSize, lineHeight, multiple: isMultiple(values.lineHeight), images: type === "Text", tags: rich.tags, dir: blockDir });
  /** A block's phone styles: the tool's, but the text styles the block sets itself, which it keeps on phones; a heading's size and line there go by the text's. */
  const phoneOf = ({ node, follows }: (typeof parts)[number]): Record<string, Json> => {
    const out = Object.fromEntries(Object.entries(mobile).filter(([key]) => node.style?.[key] === undefined || !TEXT_STYLES.has(key)));
    const size = (mobile.fontSize as number | undefined) ?? fontSize;
    if (follows?.size !== undefined && mobile.fontSize !== undefined) out.fontSize = Math.round(follows.size * size * 100) / 100;
    if (follows?.line && (mobile.fontSize !== undefined || mobile.lineHeight !== undefined)) {
      const line = (mobile.lineHeight ?? lineHeight) as Json;
      const multiple = isMultiple(mobile.lineHeight === undefined ? values.lineHeight : obj(obj(values._override).mobile).lineHeight);
      out.lineHeight = typeof line === "number" && !multiple ? `${Math.round(line * size * 100) / 100}px` : line;
    }
    return out;
  };
  const boxed = boxOf(hidden);
  // What each paragraph is drawn in is the paragraphs' alone: a list, a heading or a line beside them has the tool's own.
  const drawn = (part: (typeof parts)[number]) => !each || /^<p\b/i.test(part.block?.html ?? "");
  const quiet = { ...context, say: () => {} };
  const bare = each ? readHidden(tool, type, fields, quiet.say) : hidden;
  const bareStyle = each ? { ...textStyle(fields, taken, quiet), ...bare.style } : style;
  // Text of several blocks, some of them read and the others each holding what it doesn't read: each such block is an
  // Html block of its own markup, the others are read. (Not where what isn't read is the text's as a whole: rich text
  // nodes it doesn't read, an email service's tag, tags the browser puts elsewhere (tokens.ts's tangled()). Where no block is read, the text is one Html block, as it was.)
  const unread = (part: (typeof parts)[number]) => (part.block?.left.length ?? 0) > 0;
  // Its links' style where it's its own (the builder's link style), and their hover, as Elements 0.2's components read it.
  const links = linkStyleOf(values);
  // A paragraph holding only a link drawn as a button is a Button, read (button-link.ts).
  const buttons = parts.map((part) =>
    type === "Text" && unread(part) && !boxed && !rich.markup
      ? buttonLink(
          { ...part, node: { ...part.node, children: part.node.children && (styled(part.node.children as never, links.style, links.hover) as Node["children"]) } },
          { fontSize, lineHeight, ...style, ...part.node.style },
          (part.node.style?.textAlign as string | undefined) ?? str(values.textAlign) ?? (style.textAlign as string | undefined) ?? (taken.textAlign as string | undefined) ?? startOf(blockDir),
          phoneOf(part),
          blockDir,
          { text: values.lineHeight, phone: obj(obj(values._override).mobile).lineHeight },
          context
        )
      : undefined
  );
  // An email service's tag ({% if %}, <%name%>) is written as it is for the service to fill in, as today's writers do.
  const tag = keptTag(html);
  const byBlock =
    parts.some((part, i) => !unread(part) || buttons[i]) && (parts.length > 1 || buttons[0] !== undefined) && !rich.markup && !tag && parts.reduce((n, part) => n + (part.block?.left.length ?? 0), 0) === left.length;
  if (rich.markup) left.push(rich.markup);
  if (tag) left.push(tag);
  const containerPadding = sides(values.containerPadding ?? "10px") ?? ZERO;
  const phonePadding = sides(obj(obj(values._override).mobile).containerPadding);
  const id = context.id(values);
  const props = defined({ ...(level && level !== 1 ? { level } : {}), dir: str(values.textDirection), ...hidden.props });
  const visibility = { ...hiddenOn(values), ...hidden.hidden };
  // What paints it (a background, a border, padding), as CSS around its markup, but what its markup draws itself: all
  // its text's does, and a block's of it where its paragraphs do (one in a table's cell too), as they're written.
  const repaints = !!each && paragraphs(html) === paragraphs(rich.html);
  const paintOf = (values: Values, style: object, skip: boolean) => intoMarkup(Object.fromEntries(Object.entries(values).filter(([key]) => key in style && !(skip && key in painted)))).style;
  const paint = paintOf(values, hidden.style, repaints || !byBlock);
  const paints = (key: string) => key in painted || Object.keys(intoMarkup({ [key]: values[key] }).values).length === 0;
  /** What its markup can't hold, said: its links' style, its values on phones, its hidden properties. */
  const sayMarkupLoses = () => {
    if (Object.keys(links.style ?? {}).length || links.hover) context.say("its links' style isn't kept in its markup: left out", undefined, "linkStyle");
    for (const key of Object.keys(mobile)) context.say(`its ${key} on phones isn't kept in its markup: left out`, undefined, `_override.mobile.${key}`);
    for (const key of Object.keys(hidden.style)) if (!paints(key)) context.say(`its ${key} isn't kept in its markup: left out`, undefined, key);
  };
  if (left.length && !byBlock) {
    context.say(`its text has what a ${type} doesn't hold (${[...new Set(left)].join(", ")}): it's an Html block of its markup`, "builder/markup", oneStyle(left));
    sayMarkupLoses();
    return [placed(make("Html", { id, props: htmlProps(markup(context.safe(withParagraphMargin(rich.html, "margin:0")), values, level, paint), context.document) }), containerPadding, undefined, phonePadding, visibility, context)];
  }
  // A list's indent and gap, which the builder's rich text doesn't hold, over what its markup is drawn with.
  const listSpace = defined({ indent: hidden.style.indent, gap: hidden.style.gap });
  // A list toDesign() wrote has no margins of its own: its rich text can't say so.
  const margined = parts.map((part) => (part.node.type === "List" && listSpace.indent !== undefined ? { ...part, margin: { top: 0, bottom: 0 } } : part));
  const several = margined.length > 1;
  const nodes = margined.map((part, i) => {
    // The margins between parts collapse into one: the larger, above the part below.
    const above = i === 0 ? part.margin.top : Math.max(part.margin.top, margined[i - 1].margin.bottom);
    const below = i === margined.length - 1 ? part.margin.bottom : 0;
    const unread = part.block?.left ?? [];
    const button = buttons[i];
    if (byBlock && button) {
      context.say(`its text's ${ordinal(i + 1)} block, a paragraph, holds only a link drawn as a button: it's a Button`, "builder/written-otherwise");
      if (button.gradient) context.say(`its text's ${ordinal(i + 1)} block's link has a gradient background (${button.gradient}): its Button's is its first color, ${String(button.node.style!.backgroundColor)}`, "builder/written-otherwise");
      if (button.lost.length) context.say(`its text's ${ordinal(i + 1)} block's link has what a Button doesn't hold (${button.lost.join(", ")}): left out`, "builder/left-out", oneStyle(button.lost));
      return { node: several ? button.node : { ...button.node, id }, space: { top: above, bottom: below } as Partial<Sides>, html: false, box: true };
    }
    if (byBlock && unread.length) {
      // Its markup (its indent in it), its margins around it.
      const which = part.node.type === "List" ? "list" : part.node.type === "Heading" ? "heading" : "paragraph";
      context.say(`its text's ${ordinal(i + 1)} block, a ${which}, has what a ${part.node.type === "List" ? "List" : type} doesn't hold (${[...new Set(unread)].join(", ")}): that block is an Html block of its markup`, "builder/markup", oneStyle(unread));
      // Its margins, where they're read, are the space around it: none of its own in its markup.
      const { html: plainBlock, at } = part.block!;
      const block = repaints ? repainted(plainBlock, paragraphs(html.slice(0, at)), rich.html) : plainBlock;
      const own = unread.some((what) => what.endsWith("margins")) ? block : withoutOwnMargin(block);
      return { node: make("Html", { props: htmlProps(markup(context.safe(withParagraphMargin(own, "margin:0")), values, level, drawn(part) ? paint : paintOf(fields, bare.style, false)), context.document) }), space: { top: above, bottom: below } as Partial<Sides>, html: true };
    }
    // A list takes the block's text styles, as a heading in text does its own; a heading's part beside one is a
    // Text in its styles.
    const own = part.node.type === "List" || part.node.type === "Heading" ? part.node.type : type;
    // A paragraph or a list in a direction of its own is aligned as its block is (its block's alignment is the one it
    // inherits), and so is a list's item, or a list in it.
    const dir = part.node.props?.dir as string | undefined;
    const align = str(values.textAlign) ?? (style.textAlign as string | undefined) ?? (taken.textAlign as string | undefined) ?? "left";
    const turned: Record<string, Json> = dir && dir !== blockDir && part.node.style?.textAlign === undefined ? { textAlign: align } : {};
    const partStyle = { ...(drawn(part) ? style : bareStyle), ...turned, ...part.node.style, ...(own === "List" && type === "Heading" ? headingAsText(taken, style) : {}), ...(own === "List" ? listSpace : {}) };
    // A paragraph's indent is at the side its line starts.
    const start = startOf(dir ?? blockDir);
    const space = { top: above, bottom: below, [start]: part.indent ?? 0 } as Partial<Sides>;
    // (A list with no direction of its own takes its block's.)
    const partProps = own === "List" ? defined({ ...part.node.props, dir: dir ?? (blockDir !== context.dir ? blockDir : undefined) }) : defined({ ...props, ...(part.node.type === "Heading" ? { level: part.node.props!.level } : {}), dir: dir && dir !== blockDir ? dir : props.dir });
    const children = own === "List" ? alignedIn(part.node, align) : part.node.children;
    return { node: make(own, { id: i === 0 && !several ? id : undefined, props: partProps, style: partStyle, mobile: phoneOf(part), children: children && (styled(children as never, links.style, links.hover) as Node["children"]) }), space, html: false };
  });
  if (nodes.some((node) => node.html)) sayMarkupLoses();
  /** A block in a box of its own (its box's padding its own, an indent inside it), its spacing around it. */
  const indentedIn = (node: Node, space: Partial<Sides>) => (space.left || space.right ? { ...node, style: { ...node.style, padding: add((node.style?.padding as Sides | undefined) ?? ZERO, { ...ZERO, left: space.left ?? 0, right: space.right ?? 0 }) as Json } } : node);
  // A paragraph with a background of its own is in a box of its own.
  const inBox = (i: number) => (drawn(margined[i]) ? boxed : boxOf(bare)) || margined[i].node.style?.backgroundColor !== undefined;
  if (several) {
    // One block (its id, its padding, where it's hidden), as an html or table tool's: each part in it with its own
    // spacing (its margins and indent), in a Column where it's in a box of its own or an Html block.
    const children = nodes.map(({ node, space, html: kept, box }, i) => {
      const margins = { ...ZERO, top: space.top ?? 0, bottom: space.bottom ?? 0 };
      // (A Button's padding is its own: its place's spacing is a Column's around it.)
      if (kept || box || inBox(i)) return placed(kept || box ? node : indentedIn(node, space), margins, undefined, undefined, undefined, context);
      return make(node.type, { ...node, style: defined({ ...node.style, padding: some({ top: space.top ?? 0, right: space.right ?? 0, bottom: space.bottom ?? 0, left: space.left ?? 0 }) }) });
    });
    return [make("Column", { id, style: defined({ padding: some(containerPadding) }), mobile: phonePadding ? { padding: phonePadding } : undefined, hidden: visibility, children })];
  }
  return nodes.map(({ node, space, box }, i) => {
    if (box || inBox(i)) {
      // Its place's spacing (its margins and its block's padding) is a Column's around it.
      const around = { ...containerPadding, top: containerPadding.top + (space.top ?? 0), bottom: containerPadding.bottom + (space.bottom ?? 0) };
      return placed(box ? node : indentedIn(node, space), around, undefined, phonePadding, visibility, context);
    }
    const padding = some({ top: containerPadding.top + (space.top ?? 0), right: containerPadding.right + (space.right ?? 0), bottom: containerPadding.bottom + (space.bottom ?? 0), left: containerPadding.left + (space.left ?? 0) });
    return make(node.type, { ...node, style: defined({ ...node.style, padding }), mobile: defined({ ...node.mobile, padding: phonePadding }), hidden: visibility });
  });
}

/** The side text in a direction starts at. */

/** A list's children, those in a direction of their own aligned as the list is (`align`) where that isn't where they start. */
function alignedIn(node: Node, align: string): Node["children"] {
  return node.children?.map((child) => {
    if (typeof child === "string" || (child.type !== "ListItem" && child.type !== "List")) return child;
    const own = child.style?.textAlign as string | undefined;
    const turned = own === undefined && child.props?.dir !== undefined && startOf(child.props.dir) !== align;
    return { ...child, ...(turned ? { style: { ...child.style, textAlign: align } } : {}), children: alignedIn(child, own ?? align) };
  });
}

/** 1st, 2nd, 3rd, 4th… */
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

const add = (a: Sides, b: Sides): Sides => ({ top: a.top + b.top, right: a.right + b.right, bottom: a.bottom + b.bottom, left: a.left + b.left });

/** A heading's text styles for a list in it (which has no heading defaults of its own). */
const headingAsText = (taken: Record<string, Json>, style: Record<string, Json>) => defined({ fontSize: style.fontSize ?? taken.fontSize, fontWeight: style.fontWeight ?? taken.fontWeight, lineHeight: style.lineHeight ?? taken.lineHeight });

/** A text block's markup with the styles its tool draws it in and what paints it (`paint`, CSS), for an Html block: a heading's in its tag (h1 to h6), without its margins. */
function markup(html: string, values: Values, level: number | undefined, paint: string): string {
  const css = defined({
    margin: level ? "0" : undefined,
    "font-family": font(values.fontFamily),
    "font-size": str(values.fontSize),
    "font-weight": values.fontWeight === undefined ? undefined : String(fontWeight(values.fontWeight) ?? ""),
    color: color(values.color),
    "line-height": str(values.lineHeight),
    "text-align": str(values.textAlign),
    "letter-spacing": str(values.letterSpacing),
  });
  const declarations = Object.entries(css).filter(([, v]) => v !== "").map(([k, v]) => `${k}:${v}`).concat(paint || []).join(";").replace(/"/g, "'");
  const tag = level ? `h${level}` : "div";
  const dir = ["ltr", "rtl", "auto"].includes(values.textDirection) ? ` dir="${values.textDirection}"` : "";
  return `<${tag}${dir} style="${declarations}">${html}</${tag}>`;
}
