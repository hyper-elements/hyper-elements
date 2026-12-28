/**
 * A block as the builder's tool for it: its fields written exactly as the builder stores them (over the tool's
 * defaults, design.ts), what the tool has no field for as hidden properties, its place's spacing in its
 * `containerPadding` and its place's alignment in its `textAlign`.
 */
import { phoneSidesDiffer } from "./spacing";
import { linkParts, Menu as MenuDefinition, Social as SocialDefinition, videoParts, type DisplayCondition, type Json, type LinkValue, type Node, type ResolvedNode } from "@hyper-elements/core";
import { wrapsBlocks } from "./columns";
import { sides } from "./read-values";
import { block, type Block } from "./design";
import { hiddenOf, merge } from "./hide";
import { hidesPart, holdsImage, listJson, paragraphJson, runsHtml, typedAsTag, typedNames } from "./runs";
import { intoMarkup } from "./paint";
import { textOf } from "./plain-text";
import { builderTableNode, TABLE_FIELDS, tableValues } from "./table";
import { withParagraphMargin } from "./text";
import { builderBorder, builderFont, builderLink, cssLineHeight, cssPx, cssSides, encode, fieldLineHeight, type Values } from "./values";

type Sides = { top: number; right: number; bottom: number; left: number };
type TextAlign = "left" | "center" | "right" | "justify";

/** What a block needs from the template it's in. */
/** What the builder's document mode does with an HTML block. */
export const NOT_IN_DOCUMENTS = "the builder's document mode keeps it but doesn't draw or export it, so what's in it isn't in the builder's PDF";

export interface Place {
  at(path: string): ResolvedNode;
  report: string[];
  put<T extends { values: Values }>(made: T, values?: Values): T;
  sayLeftOut(tool: string, node: Node, path: string, fields: readonly string[]): void;
  /** An HTML block of a node's own markup, under its display condition, or under `condition`, around it: its own is then in the markup. */
  locked(node: Node, path: string, why: string, around: Sides, condition?: DisplayCondition): Block;
  /** A stack's blocks, each in its display condition (around one of its own): the builder has none for a Column. */
  stack(node: Node, path: string, around: Sides): Block[];
  /** Whether a stack starts on its right: a Page's or a Document's whose text runs right to left (an Email's starts on its left). */
  startsRight(path: string): boolean;
  /** The text styles a block takes from its parents that the root's don't give it. */
  textAround(path: string): Record<string, Json>;
}

const ZERO: Sides = { top: 0, right: 0, bottom: 0, left: 0 };
const add = (a: Sides, b: Partial<Sides>): Sides => ({ top: a.top + (b.top ?? 0), right: a.right + (b.right ?? 0), bottom: a.bottom + (b.bottom ?? 0), left: a.left + (b.left ?? 0) });
const padding = (node: { style?: Record<string, Json> }): Sides => (node.style?.padding as Sides | undefined) ?? ZERO;
const ALIGN: Record<string, TextAlign> = { start: "left", center: "center", end: "right", stretch: "left" };
/** The side a place across a stack is on. */
const sideOf = (across: Json, stack: ResolvedNode, place: Place): TextAlign => ALIGN[across !== "center" && across !== "stretch" && place.startsRight(stack.path) ? (across === "start" ? "end" : "start") : String(across)];
/** Where something of its own size sits in a stack: its alignItems, else its text's alignment. */
const alignIn = (stack: ResolvedNode, place: Place): TextAlign => (stack.style.alignItems ? sideOf(stack.style.alignItems, stack, place) : stack.text.textAlign);
/** Where a Button or an Image sits in its stack: its own place there, else its stack's. (In a Row or over a Layer its own is none.) */
const placeOf = (node: Node, stack: ResolvedNode, place: Place): TextAlign => (node.style?.alignSelf !== undefined && isStack(stack) ? sideOf(node.style.alignSelf, stack, place) : alignIn(stack, place));
const isStack = (parent: ResolvedNode) => !["Row", "Grid", "Layer"].includes(parent.type);
const length = (value: Json | undefined) => (value === undefined ? undefined : typeof value === "number" ? cssPx(value) : String(value));

/** A text block with a box of its own: its padding is inside the box, apart from its place's spacing. */
const TEXT_BOX = ["backgroundColor", "border", "borderRadius", "width", "maxWidth"];
/** Why a text block with part of it hidden on a device is an HTML block (runs.ts, `hidesPart`). */
const HIDDEN_PART = "part of a text hidden on phones or on desktops (words, a link, a list item) isn't something the builder's text holds";
const boxed = (node: Node) => TEXT_BOX.some((key) => node.style?.[key] !== undefined);

/** A block's text styles as the builder's fields, from its node as resolved (inherited ones too). */
function textFields(own: ResolvedNode): Values {
  const text = own.text;
  return {
    fontFamily: builderFont(String(text.fontFamily)),
    fontSize: cssPx(text.fontSize),
    fontWeight: text.fontWeight,
    color: text.color,
    textAlign: text.textAlign,
    lineHeight: fieldLineHeight(text.lineHeightPx / text.fontSize),
    letterSpacing: text.letterSpacing ? cssPx(text.letterSpacing) : "0px",
  };
}

/** Phone text styles the builder has fields for, and the block's phone spacing. */
function phoneText(node: Node, containerPadding?: Sides): Values {
  const m = node.mobile ?? {};
  const out: Values = {};
  if (typeof m.fontSize === "number") out.fontSize = cssPx(m.fontSize);
  if (m.lineHeight !== undefined) out.lineHeight = typeof m.lineHeight === "number" ? fieldLineHeight(m.lineHeight) : cssLineHeight(m.lineHeight);
  if (typeof m.letterSpacing === "number") out.letterSpacing = cssPx(m.letterSpacing);
  if (typeof m.textAlign === "string") out.textAlign = m.textAlign;
  if (containerPadding) out.containerPadding = cssSides(containerPadding);
  return Object.keys(out).length ? { _override: { mobile: out } } : {};
}

/** Inherited text styles a text tool has no field for, where they aren't Elements' own defaults. */
function inheritedHidden(own: ResolvedNode): Record<string, Json> {
  return { ...(own.text.fontStyle !== "normal" ? { fontStyle: own.text.fontStyle } : {}), ...(own.text.textTransform !== "none" ? { textTransform: own.text.textTransform } : {}) };
}

const TEXT_FIELDS = ["fontFamily", "fontSize", "fontWeight", "color", "textAlign", "lineHeight", "letterSpacing"].flatMap((key) => [`style.${key}`, `mobile.${key}`]);

/**
 * The tool a block is in the builder, with `around` its space in its column (its stack's gap, padding). In a Row,
 * `room` is how wide the builder draws inside its column, which is wider than Elements' where the Row has room free.
 */
export function blockTool(node: Node, path: string, parent: ResolvedNode, around: Sides, place: Place, room?: number): Block | Block[] {
  const own = place.at(path);
  const id = meta(node.id, TOOLS[node.type]);
  const hiding = { hideOnMobile: node.hidden?.mobile || undefined, hideOnDesktop: node.hidden?.desktop || undefined, displayCondition: node.displayCondition };
  const lost: string[] = [];
  const said = () => {
    if (lost.length) place.report.push(`${path}: the builder's text holds no ${[...new Set(lost)].join(", ")}: left out`);
  };
  const sayTyped = () => {
    for (const tag of typedNames(node)) place.report.push(`${path}: ${typedAsTag(tag)}`);
  };
  switch (node.type) {
    case "Heading":
    case "Text":
    case "List": {
      if (holdsImage(node)) return place.locked(node, path, "an Image in a run of text isn't something the builder's text holds", around);
      if (hidesPart(node)) return place.locked(node, path, HIDDEN_PART, around);
      sayTyped();
      const box = boxed(node);
      const containerPadding = box ? around : add(padding(node), around);
      const tool = node.type === "Heading" ? "heading" : "paragraph";
      place.sayLeftOut(tool, node, path, [...TEXT_FIELDS, "style.padding", "mobile.padding", "props.dir", "props.level", "props.type", "props.start", "props.marker", "style.gap", "style.indent"]);
      const values: Values = {
        ...textFields(own),
        containerPadding: cssSides(containerPadding),
        ...(node.type === "Heading" ? { headingType: `h${own.props.level ?? 1}` } : {}),
        ...(node.props?.dir ? { textDirection: node.props.dir } : {}),
        ...id,
      };
      const phonePadding = !box && node.mobile?.padding ? add(node.mobile.padding as Sides, around) : undefined;
      const extra = merge(phoneText(node, phonePadding), hiddenOf(tool, node, box ? [] : ["style.padding"], inheritedHidden(own)));
      if (node.type === "List") {
        // A list's indent and gap are no part of the builder's rich text: hidden properties.
        const space = { indent: cssPx(typeof node.style?.indent === "number" ? node.style.indent : 24), gap: cssPx(typeof node.style?.gap === "number" ? node.style.gap : 0) };
        const textJson = listJson(node, lost, own.text.textAlign);
        said();
        return place.put(block(tool, hiding), merge(merge(values, extra), { ...space, textJson }));
      }
      const { style, values: rest } = intoMarkup(merge(values, extra));
      const written = tool === "heading" ? { text: style ? `<span style="display:block;${style.replace(/"/g, "'")}">${runsHtml(node, lost)}</span>` : runsHtml(node, lost) } : { textJson: paragraphJson(node, lost, style) };
      said();
      return place.put(block(tool, hiding), { ...rest, ...written });
    }
    case "Button": {
      if (hidesPart(node)) return place.locked(node, path, "part of a button's label hidden on phones or on desktops isn't something the builder's button holds", around);
      const style = own.style;
      const { href, target } = linkParts(own.props.href as LinkValue);
      const color = own.text.color;
      const background = (style.backgroundColor as string | undefined) ?? "transparent";
      place.sayLeftOut("button", node, path, [...TEXT_FIELDS.filter((p) => p !== "style.textAlign" && p !== "mobile.textAlign"), "props.href", "style.backgroundColor", "hover.color", "hover.backgroundColor", "style.width", "mobile.width", "style.padding", "mobile.padding", "style.border", "style.borderRadius", ...(isStack(parent) ? ["style.alignSelf", "mobile.alignSelf"] : [])]);
      sayTyped();
      const text = runsHtml(node, lost);
      said();
      // Its colors are the button's own field (buttonColors).
      const { color: _color, ...fields } = textFields(own);
      const values: Values = {
        ...fields,
        textAlign: placeOf(node, parent, place),
        href: { name: "web", values: { href: href || "#", target: target ?? "_self" } },
        buttonColors: { color, backgroundColor: background, hoverColor: (own.hover?.color as string | undefined) ?? color, hoverBackgroundColor: (own.hover?.backgroundColor as string | undefined) ?? background },
        size: style.width !== undefined ? { autoWidth: false, width: length(style.width) } : { autoWidth: true, width: "100%" },
        padding: cssSides(padding(own)),
        border: builderBorder(style.border as never),
        borderRadius: style.borderRadius !== undefined ? encode("radius", style.borderRadius) : "0px",
        containerPadding: cssSides(around),
        text,
        ...id,
      };
      // Its phone values: its text's, its padding and its width (its size there).
      const phoneBox: Values = { ...(node.mobile?.padding ? { padding: cssSides(node.mobile.padding as Sides) } : {}), ...(node.mobile?.width !== undefined ? { size: { autoWidth: false, width: length(node.mobile.width) } } : {}), ...(node.mobile?.alignSelf !== undefined && isStack(parent) ? { textAlign: sideOf(node.mobile.alignSelf, parent, place) } : {}) };
      const phone = merge(phoneText({ ...node, mobile: { ...node.mobile, textAlign: undefined } as never }), Object.keys(phoneBox).length ? { _override: { mobile: phoneBox } } : {});
      // Its label's alignment, where it isn't a button's own (centered).
      const inner = own.style.textAlign !== undefined && own.style.textAlign !== "center" ? { buttonTextAlign: own.style.textAlign } : {};
      return place.put(block("button", hiding), merge(merge(values, phone), { ...hiddenOf("button", node, ["style.textAlign"], inheritedHidden(own)), ...inner }));
    }
    case "Image":
    case "Link": {
      // A Link holding only an Image is the builder's image with its link (`action`).
      const linked = node.type === "Link";
      const images = linked ? (node.children ?? []).filter((c): c is Node => typeof c !== "string") : [];
      if (linked && !images.some((child) => child.type === "Image")) {
        if (hidesPart(node)) return place.locked(node, path, HIDDEN_PART, around);
        // A Link of words on its own: a text block holding it, placed where the Link sits.
        const holder: Node = { type: "Text", children: [node] };
        place.sayLeftOut("paragraph", { type: "Link", style: { ...node.style, color: undefined, textDecoration: undefined } as never, props: {} }, path, ["style.flex"]);
        const textJson = paragraphJson(holder, lost, "");
        said();
        return place.put(block("paragraph", hiding), { ...textFields(parent), textAlign: alignIn(parent, place), textJson, containerPadding: cssSides(around) });
      }
      if (linked && (images.length !== 1 || (node.children ?? []).some((c) => typeof c === "string" && c.trim()))) {
        return place.locked(node, path, "a Link around more than an Image isn't a tool of the builder's", around);
      }
      const imageNode = linked ? images[0] : node;
      const imagePath = linked ? `${path}.children[${(node.children ?? []).indexOf(imageNode)}]` : path;
      const image = place.at(imagePath);
      if (linked) {
        place.sayLeftOut("image", node, path, ["props.href"]);
        if (node.props?.title !== undefined || node.props?.["aria-label"] !== undefined) place.report.push(`${path}: the builder's image link has no title or label: left out`);
      }
      place.sayLeftOut("image", imageNode, imagePath, ["props.src", "props.alt", "style.width", "mobile.width", ...(!linked && isStack(parent) ? ["style.alignSelf"] : [])]);
      const src = image.props.src as string | { src: string; width?: number; height?: number };
      const parts = typeof src === "string" ? { src } : src;
      if (!parts.width && image.style.width === undefined) place.report.push(`${imagePath}: an image without its size (its src's width and height) takes its own size, and in the builder its column's width`);
      const action = linked ? builderLink(node.props!.href as LinkValue) : { name: "web", values: { href: "", target: "_blank" } };
      const values: Values = {
        src: { url: parts.src, ...(parts.width ? { width: parts.width } : {}), ...(parts.height ? { height: parts.height } : {}), ...imageWidth(image, room === undefined ? undefined : room - around.left - around.right) },
        altText: String(image.props.alt ?? ""),
        action,
        textAlign: linked ? alignIn(parent, place) : placeOf(node, parent, place),
        containerPadding: cssSides(around),
        ...meta(imageNode.id ?? node.id, "image"),
      };
      const phone = phoneImage(imageNode);
      const imageHiding = { hideOnMobile: (node.hidden?.mobile || imageNode.hidden?.mobile) || undefined, hideOnDesktop: (node.hidden?.desktop || imageNode.hidden?.desktop) || undefined, displayCondition: node.displayCondition };
      return place.put(block("image", imageHiding), merge(merge(values, phone ? { _override: { mobile: { src: phone } } } : {}), hiddenOf("image", imageNode)));
    }
    case "Divider": {
      const line = own.style.borderTop as Record<string, Json> | undefined;
      place.sayLeftOut("divider", node, path, ["style.borderTop", "style.width", "mobile.width", "style.padding", "mobile.padding"]);
      const values: Values = {
        border: builderBorder({ top: (line ?? { width: 1, style: "solid", color: "#bbbbbb" }) as never }),
        width: length(own.style.width) ?? "100%",
        textAlign: parent.text.textAlign,
        containerPadding: cssSides(add(padding(node), around)),
        ...id,
      };
      const phone: Values = {};
      if (node.mobile?.width !== undefined) phone.width = length(node.mobile.width);
      if (node.mobile?.padding) phone.containerPadding = cssSides(add(node.mobile.padding as Sides, around));
      return place.put(block("divider", hiding), merge(merge(values, Object.keys(phone).length ? { _override: { mobile: phone } } : {}), hiddenOf("divider", node)));
    }
    case "Menu": {
      // A Menu's own style over its definition's.
      const style = { ...(MenuDefinition.defaultStyle as Record<string, Json>), ...node.style };
      const text = own.text;
      place.sayLeftOut("menu", node, path, ["props.items", "props.separator", "props.layout", "style.color", "style.separatorColor", "style.fontFamily", "style.fontSize", "style.fontWeight", "style.letterSpacing", "style.padding", "style.justifyContent"]);
      const items = ((node.props?.items as Array<{ text: string; href: LinkValue }>) ?? []).map(({ text: words, href }, i) => ({ key: String(i + 1), text: words, link: builderLink(href) }));
      const values: Values = {
        menu: { items },
        separator: (node.props?.separator as string | undefined) ?? "",
        layout: (node.props?.layout as string | undefined) ?? "horizontal",
        linkColor: style.color,
        textColor: style.separatorColor,
        fontFamily: builderFont(String(style.fontFamily ?? text.fontFamily)),
        fontSize: cssPx(Number(style.fontSize ?? text.fontSize)),
        fontWeight: Number(style.fontWeight ?? text.fontWeight),
        letterSpacing: cssPx(Number(style.letterSpacing ?? text.letterSpacing ?? 0)),
        padding: cssSides(style.padding as Sides),
        align: ALIGN[String(style.justifyContent ?? "center")],
        containerPadding: cssSides(around),
        ...id,
      };
      return place.put(block("menu", hiding), merge(values, hiddenOf("menu", node)));
    }
    case "Social": {
      const style = { ...(SocialDefinition.defaultStyle as Record<string, Json>), ...node.style };
      place.sayLeftOut("social", node, path, ["props.icons", "props.iconType", "props.size", "style.gap", "style.justifyContent"]);
      const icons = ((node.props?.icons as Array<{ name: string; href: LinkValue }>) ?? []).map(({ name, href }) => ({ name, url: linkParts(href).href }));
      if ((node.props?.icons as Array<{ href: LinkValue }> | undefined)?.some((icon) => linkParts(icon.href).target)) place.report.push(`${path}: the builder's social icons have no target: left out`);
      const values: Values = {
        icons: { iconType: (node.props?.iconType as string | undefined) ?? "circle", icons },
        iconSize: Number(node.props?.size ?? 32),
        spacing: Number(style.gap ?? 5),
        align: ALIGN[String(style.justifyContent ?? "center")],
        containerPadding: cssSides(around),
        ...id,
      };
      return place.put(block("social", hiding), merge(values, hiddenOf("social", node)));
    }
    case "Video": {
      const url = String(node.props?.src);
      const parts = videoParts(url);
      place.sayLeftOut("video", node, path, ["props.src"]);
      const values: Values = {
        video: parts ? { type: parts.provider, videoId: parts.id, ...(parts.thumbnail ? { thumbnail: parts.thumbnail } : {}), loading: false } : { url },
        // Where a video narrower than its place sits (legacy reads it, centered by default).
        textAlign: alignIn(parent, place),
        containerPadding: cssSides(around),
        ...id,
      };
      return place.put(block("video", hiding), merge(values, hiddenOf("video", node)));
    }
    case "Html": {
      place.sayLeftOut("html", node, path, ["props.html"]);
      if (place.at("root").type === "Document") place.report.push(`${path}: an Html block: ${NOT_IN_DOCUMENTS}`);
      const html = inText(withParagraphMargin(String(node.props?.html ?? ""), "margin-top:1em;margin-bottom:1em"), place.textAround(path));
      return place.put(block("html", hiding), merge({ html, containerPadding: cssSides(around), ...id }, { ...hiddenOf("html", node), ...(node.props?.text !== undefined ? { textOf: textOf(html) } : {}) }));
    }
    case "PageBreak":
      return place.put(block("page_break"));
    case "Table": {
      const { node: table, note, drawn } = builderTableNode(node, path, place, parent, room);
      // In a Row, alignItems places its columns up and down: the table sits at the start of its column, as Elements'.
      const values = tableValues(table, path, place, parent.type === "Row" ? "left" : alignIn(parent, place));
      // An HTML block fills its column on phones, as Elements' table fills the screen where the columns stack.
      if (typeof values === "string") return place.locked(drawn, path, values, around);
      place.sayLeftOut("table", table, path, TABLE_FIELDS);
      if (note) place.report.push(`${path}: ${note}`);
      return place.put(block("table", hiding), merge({ ...values, containerPadding: cssSides(around), ...id }, hiddenOf("table", table)));
    }
    default: {
      // A plain stack (a Column without a box of its own) is its blocks, in the same column.
      const plain = (node.type === "Column" || node.type === "Section") && !Object.keys(node.style ?? {}).some((key) => !["padding", "gap", "alignItems", ...TEXT_STYLES].includes(key));
      // Its phone padding and gap are held where its padding and gap are, on phones (spacing.ts), but its padding's sides.
      // (Its phone padding at its sides is each block's in it, below.)
      const phone = plain ? Object.keys(node.mobile ?? {}).filter((key) => key !== "gap" && key !== "padding") : [];
      // A hidden Column as fromDesign() writes one around a hidden block's own space (a padding and a gap, blocks only in
      // it) is its blocks, each hidden where it is: their padding holds its space, which goes with them. Any other hidden
      // one (an alignment, a text style, a phone value, a Column in it) is an HTML block, which holds it all.
      if (plain && (!node.hidden || (node.type === "Column" && wrapsBlocks(node)))) {
        if (phone.length) place.report.push(`${path}: the builder has no phone values for a plain ${node.type} (${phone.join(", ")}): left out`);
        const blocks = place.stack(node, path, around);
        if (node.hidden) for (const made of blocks) made.hiding = { ...made.hiding, hideOnMobile: made.hiding.hideOnMobile || node.hidden.mobile || undefined, hideOnDesktop: made.hiding.hideOnDesktop || node.hidden.desktop || undefined };
        // Its phone padding at its sides, where it's another than its padding's, in each block's phone padding (its
        // ends are given on each device as its padding's are, spacing.ts).
        if (phoneSidesDiffer(node)) {
          const [pad, onPhones] = [padding(node), node.mobile!.padding as Sides];
          for (const made of blocks) {
            const own = sides(made.values._override?.mobile?.containerPadding) ?? sides(made.values.containerPadding);
            if (own) made.values._override = { ...made.values._override, mobile: { ...made.values._override?.mobile, containerPadding: cssSides({ ...own, left: own.left - pad.left + onPhones.left, right: own.right - pad.right + onPhones.right }) } };
          }
        }
        // Its id is its first block's (as fromDesign() reads a text tool of several paragraphs: one Column, its id the
        // tool's), where that block has none of its own; else it's said. (fromDesign() keeps an id the builder named a
        // row or a column with only where the design refers to it, so it's kept here too: writeParts numbers past it.)
        if (node.id) {
          const first = blocks[0];
          if (first && !(first.values._meta as { htmlID?: string } | undefined)?.htmlID) first.values = { ...first.values, ...meta(node.id, first.tool) };
          else place.report.push(`${path}: its id ${node.id}, where its first block has one of its own or there's none: left out`);
        }
        return blocks;
      }
      return place.locked(node, path, `a ${node.type} isn't a tool of the builder's`, around);
    }
  }
}


/** The tool each block is, for its id's class (`u_content_text`). */
/** Markup in the text styles it takes from around it: the builder's HTML block has none of its own, and an edit there leaves them. */
function inText(html: string, text: Record<string, Json>): string {
  const px = (value: Json) => (typeof value === "number" ? `${value}px` : String(value));
  const css = Object.entries(text).flatMap(([key, value]): string[] => {
    if (value === undefined || value === null) return [];
    if (key === "fontSize" || key === "letterSpacing") return [`${key === "fontSize" ? "font-size" : "letter-spacing"}:${px(value)}`];
    const property = ({ color: "color", fontFamily: "font-family", fontWeight: "font-weight", fontStyle: "font-style", lineHeight: "line-height", textAlign: "text-align", textTransform: "text-transform" } as Record<string, string>)[key];
    return property ? [`${property}:${String(value).replace(/"/g, "'")}`] : [];
  });
  return css.length ? `<div style="${css.join(";")}">${html}</div>` : html;
}

const TOOLS: Record<string, string> = { Heading: "heading", Text: "paragraph", List: "paragraph", Button: "button", Image: "image", Link: "image", Divider: "divider", Menu: "menu", Social: "social", Video: "video", Html: "html", Table: "table" };

/** An id the template gives a block, as the builder's (its element's id). */
const meta = (id: string | undefined, tool = "html"): Values => (id ? { _meta: { htmlID: id, htmlClassNames: `u_content_${tool}` } } : {});

const TEXT_STYLES = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform"];

/**
 * An image's width as the builder's: its share of its place, or as wide as its own size allows. `column`: how wide the
 * builder draws inside the column it's in, where that's its own (a Row's child): its place there, not the Row.
 */
function imageWidth(image: ResolvedNode, column?: number): Values {
  const width = image.style.width;
  if (width === undefined) return { autoWidth: true, maxWidth: "100%" };
  if (typeof width === "string" && width.endsWith("%")) return { autoWidth: false, maxWidth: width };
  const room = column ?? image.available ?? image.width ?? 0;
  const drawn = image.width ?? 0;
  return { autoWidth: false, maxWidth: room > 0 ? `${Math.round((drawn / room) * 10000) / 100}%` : "100%" };
}

/** An image's width on phones, as the builder's phone value: its share of its place there. */
function phoneImage(node: Node): Values | undefined {
  const width = node.mobile?.width;
  if (width === undefined) return undefined;
  if (typeof width === "string" && width.endsWith("%")) return width === "100%" ? { autoWidth: true, maxWidth: "100%" } : { autoWidth: false, maxWidth: width };
  return { autoWidth: false, maxWidth: length(width) };
}
