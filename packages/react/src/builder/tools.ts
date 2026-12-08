/**
 * A block as the builder's tool for it: its fields written exactly as the builder stores them (over the tool's
 * defaults, design.ts), what the tool has no field for as hidden properties, its place's spacing in its
 * `containerPadding` and its place's alignment in its `textAlign`.
 */
import { phoneSidesDiffer } from "./spacing";
import { linkParts, Menu as MenuDefinition, Social as SocialDefinition, videoParts, type Json, type LinkValue, type Node, type ResolvedNode } from "@hyper-elements/core";
import { block, type Block } from "./design";
import { drawnFrom } from "./drawn-from";
import { hiddenOf, merge } from "./hide";
import { hidesPart, holdsImage, listJson, paragraphJson, runsHtml } from "./runs";
import { thumbnailOf } from "./locked";
import { intoMarkup } from "./paint";
import { builderTableNode, TABLE_FIELDS, tableValues } from "./table";
import { withParagraphMargin } from "./text";
import { builderBorder, builderFont, builderLink, cssLineHeight, cssPx, cssSides, encode, fieldLineHeight, type Values } from "./values";

type Sides = { top: number; right: number; bottom: number; left: number };
type TextAlign = "left" | "center" | "right" | "justify";

/** What an HTML block is in the builder. */
export const LOCKED = "it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)";
/** What an HTML block in a Document needs said: the builder's document mode draws and exports one from editor 1.544.0. */
export const NOT_DRAWN_BY_OLDER_EDITORS = "editor versions before 1.544.0 keep it in a document but don't draw or export it";

/** What a block needs from the template it's in. */
export interface Place {
  at(path: string): ResolvedNode;
  report: string[];
  put<T extends { values: Values }>(made: T, values?: Values): T;
  sayLeftOut(tool: string, node: Node, path: string, fields: readonly string[]): void;
  /**
   * An HTML block of the node's own markup; `readBack` where fromDesign() reads the block back as the node itself (a
   * Document's Menu or Video): the block holds the node's id, so its markup is drawn without it, and the markup fills
   * its block, as the node fills its place.
   */
  locked(node: Node, path: string, why: string, around: Sides, readBack?: boolean): Block;
  stack(node: Node, path: string, around: Sides): Block[];
  /** The text styles a block takes from its parents that the root's don't give it. */
  textAround(path: string): Record<string, Json>;
}

const ZERO: Sides = { top: 0, right: 0, bottom: 0, left: 0 };
const add = (a: Sides, b: Partial<Sides>): Sides => ({ top: a.top + (b.top ?? 0), right: a.right + (b.right ?? 0), bottom: a.bottom + (b.bottom ?? 0), left: a.left + (b.left ?? 0) });
const padding = (node: { style?: Record<string, Json> }): Sides => (node.style?.padding as Sides | undefined) ?? ZERO;
const ALIGN: Record<string, TextAlign> = { start: "left", center: "center", end: "right", stretch: "left" };
/** Where something of its own size sits in a stack: its alignItems, else its text's alignment. */
export const alignIn = (stack: ResolvedNode): TextAlign => (stack.style.alignItems ? ALIGN[String(stack.style.alignItems)] : stack.text.textAlign);
const length = (value: Json | undefined) => (value === undefined ? undefined : typeof value === "number" ? cssPx(value) : String(value));

/** A text block with a box of its own: its padding is inside the box, apart from its place's spacing. */
const TEXT_BOX = ["backgroundColor", "border", "borderRadius", "width", "maxWidth"];
/** Why a text block with part of it hidden on a device is an HTML block (runs.ts, `hidesPart`). */
const HIDDEN_PART = "part of a text hidden on phones or on desktops (words, a link, a list item) isn't something the builder's text holds";
/**
 * A Row's child without the sizes its Row took already to give it its column (its width, and a limit that's a share of
 * the Row; its flex is drawn nowhere but in a Row), as core draws a Row's child in its cell: what a Document's Menu and
 * Video are drawn and read back with there, in the Column fromDesign() gives them.
 */
const inColumn = (node: Node): Node => {
  const style = Object.fromEntries(Object.entries(node.style ?? {}).filter(([key, value]) => key !== "width" && !(key === "maxWidth" && typeof value === "string" && value.trim().endsWith("%"))));
  if (Object.keys(style).length === Object.keys(node.style ?? {}).length) return node;
  const { style: _style, ...rest } = node;
  return Object.keys(style).length ? { ...rest, style } : rest;
};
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
  if (parent.type === "Row" && (node.type === "Menu" || node.type === "Video") && place.at("root").type === "Document") {
    const filling = inColumn(node);
    if (filling !== node) return blockTool(filling, path, parent, around, place, room);
  }
  const own = place.at(path);
  const id = meta(node.id, TOOLS[node.type]);
  const hiding = { hideOnMobile: node.hidden?.mobile || undefined, hideOnDesktop: node.hidden?.desktop || undefined };
  const lost: string[] = [];
  const said = () => {
    if (lost.length) place.report.push(`${path}: the builder's text holds no ${[...new Set(lost)].join(", ")}: left out`);
  };
  switch (node.type) {
    case "Heading":
    case "Text":
    case "List": {
      if (holdsImage(node)) return place.locked(node, path, "an Image in a run of text isn't something the builder's text holds", around);
      if (hidesPart(node)) return place.locked(node, path, HIDDEN_PART, around);
      const box = boxed(node);
      const containerPadding = box ? around : add(padding(node), around);
      const tool = node.type === "Heading" ? "heading" : "paragraph";
      place.sayLeftOut(tool, node, path, [...TEXT_FIELDS, "style.padding", "mobile.padding", "props.dir", "props.level", "props.type", "props.start", "style.gap", "style.indent"]);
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
        const textJson = listJson(node, lost);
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
      place.sayLeftOut("button", node, path, [...TEXT_FIELDS.filter((p) => p !== "style.textAlign" && p !== "mobile.textAlign"), "props.href", "style.backgroundColor", "hover.color", "hover.backgroundColor", "style.width", "mobile.width", "style.padding", "mobile.padding", "style.border", "style.borderRadius"]);
      const text = runsHtml(node, lost);
      said();
      // Its colors are the button's own field (buttonColors).
      const { color: _color, ...fields } = textFields(own);
      const values: Values = {
        ...fields,
        textAlign: alignIn(parent),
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
      const phoneBox: Values = { ...(node.mobile?.padding ? { padding: cssSides(node.mobile.padding as Sides) } : {}), ...(node.mobile?.width !== undefined ? { size: { autoWidth: false, width: length(node.mobile.width) } } : {}) };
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
        const hiddenHolder = { hideOnMobile: node.hidden?.mobile || undefined, hideOnDesktop: node.hidden?.desktop || undefined };
        return place.put(block("paragraph", hiddenHolder), { ...textFields(parent), textAlign: alignIn(parent), textJson, containerPadding: cssSides(around) });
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
      place.sayLeftOut("image", imageNode, imagePath, ["props.src", "props.alt", "style.width", "mobile.width"]);
      const src = image.props.src as string | { src: string; width?: number; height?: number };
      const parts = typeof src === "string" ? { src } : src;
      if (!parts.width && image.style.width === undefined) place.report.push(`${imagePath}: an image without its size (its src's width and height) takes its own size, and in the builder its column's width`);
      const action = linked ? builderLink(node.props!.href as LinkValue) : { name: "web", values: { href: "", target: "_blank" } };
      const values: Values = {
        src: { url: parts.src, ...(parts.width ? { width: parts.width } : {}), ...(parts.height ? { height: parts.height } : {}), ...imageWidth(image) },
        altText: String(image.props.alt ?? ""),
        action,
        textAlign: alignIn(parent),
        containerPadding: cssSides(around),
        ...meta(imageNode.id ?? node.id, "image"),
      };
      const phone = phoneImage(imageNode);
      const imageHiding = { hideOnMobile: (node.hidden?.mobile || imageNode.hidden?.mobile) || undefined, hideOnDesktop: (node.hidden?.desktop || imageNode.hidden?.desktop) || undefined };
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
      const all = merge(values, hiddenOf("menu", node));
      if (place.at("root").type === "Document") {
        // Drawn in the font, size, weight and letter spacing its values hold, its own or what it inherits: they come
        // back on the Menu, where what's around it doesn't give them.
        const held = { fontFamily: String(style.fontFamily ?? text.fontFamily), fontSize: Number(style.fontSize ?? text.fontSize), fontWeight: Number(style.fontWeight ?? text.fontWeight), letterSpacing: Number(style.letterSpacing ?? text.letterSpacing ?? 0) };
        return drawnAs({ ...node, style: { ...node.style, ...held } }, path, "a Menu isn't a tool of the builder's document mode", around, "menu", all, place);
      }
      return place.put(block("menu", hiding), all);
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
        textAlign: alignIn(parent),
        containerPadding: cssSides(around),
        ...id,
      };
      const all = merge(values, hiddenOf("video", node));
      if (place.at("root").type === "Document") {
        // A PDF can't play one: it's drawn as its linked thumbnail with a play icon (locked.ts), where the builder's video was.
        const drawn = thumbnailOf(node) ? "its thumbnail with a play icon, linked to it" : "a link with its title (it has no thumbnail)";
        return drawnAs(node, path, `a Video isn't a tool of the builder's document mode: ${drawn}`, around, "video", all, place);
      }
      return place.put(block("video", hiding), all);
    }
    case "Html":
      place.sayLeftOut("html", node, path, ["props.html"]);
      if (place.at("root").type === "Document") place.report.push(`${path}: an Html block: ${NOT_DRAWN_BY_OLDER_EDITORS}`);
      return place.put(block("html", hiding), merge({ html: inText(withParagraphMargin(String(node.props?.html ?? ""), "margin-top:1em;margin-bottom:1em"), place.textAround(path)), containerPadding: cssSides(around), ...id }, hiddenOf("html", node)));
    case "PageBreak":
      return place.put(block("page_break"));
    case "Table": {
      const { node: table, note, drawn } = builderTableNode(node, path, place, parent, room);
      // In a Row, alignItems places its columns up and down: the table sits at the start of its column, as Elements'.
      const values = tableValues(table, path, place, parent.type === "Row" ? "left" : alignIn(parent));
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
      const phone = plain ? Object.keys(node.mobile ?? {}).flatMap((key) => (key === "gap" ? [] : key !== "padding" ? [key] : phoneSidesDiffer(node) ? ["padding at its sides"] : [])) : [];
      // A hidden Column as fromDesign() writes one around a hidden block's own space (a padding and a gap, blocks only in
      // it) is its blocks, each hidden where it is: their padding holds its space, which goes with them. Any other hidden
      // one (an id, an alignment, a text style, a phone value, a Column in it) is an HTML block, which holds it all.
      if (plain && (!node.hidden || (node.type === "Column" && wrapsBlocks(node)))) {
        if (phone.length) place.report.push(`${path}: the builder has no phone values for a plain ${node.type} (${phone.join(", ")}): left out`);
        const blocks = place.stack(node, path, around);
        if (node.hidden) for (const made of blocks) made.hiding = { hideOnMobile: made.hiding.hideOnMobile || node.hidden.mobile || undefined, hideOnDesktop: made.hiding.hideOnDesktop || node.hidden.desktop || undefined };
        return blocks;
      }
      return place.locked(node, path, `a ${node.type} isn't a tool of the builder's`, around);
    }
  }
}

/** Only a padding and a gap, and blocks in it (no Column or Section): nothing a stack of its blocks can lose. */
function wrapsBlocks(node: Node): boolean {
  const inside = (node.children ?? []).filter((child): child is Node => typeof child !== "string");
  const values = !node.id && !Object.keys(node.mobile ?? {}).length && Object.keys(node.style ?? {}).every((key) => key === "padding" || key === "gap");
  return values && inside.length > 0 && !inside.some((child) => child.type === "Column" || child.type === "Section");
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

/**
 * A Document's Menu or Video as an HTML block of its markup. Its id is the block's own, as any tool's (so it's on one
 * element, and a block whose markup is edited keeps it), and the block carries the tool's values, which fromDesign()
 * reads it back by.
 */
const drawnAs = (node: Node, path: string, why: string, around: Sides, tool: "menu" | "video", values: Values, place: Place): Block => {
  const made = place.locked(node, path, why, around, true);
  // Its font is named on the block too, which draws nothing there: the builder loads the fonts its blocks name (a web
  // font from the stylesheet fonts.ts gives each), not those their markup or what they carry does, so a Menu in a web
  // font no other block is in is drawn in it, as the builder's own menu block is.
  const font = values.fontFamily !== undefined ? { fontFamily: values.fontFamily } : {};
  return place.put(made, { ...font, ...drawnFrom(tool, values, String(made.values.html)), ...meta(node.id) });
};

/** An id the template gives a block, as the builder's (its element's id). */
const meta = (id: string | undefined, tool = "html"): Values => (id ? { _meta: { htmlID: id, htmlClassNames: `u_content_${tool}` } } : {});

const TEXT_STYLES = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform"];

/** An image's width as the builder's: its share of its place, or as wide as its own size allows. */
function imageWidth(image: ResolvedNode): Values {
  const width = image.style.width;
  if (width === undefined) return { autoWidth: true, maxWidth: "100%" };
  if (typeof width === "string" && width.endsWith("%")) return { autoWidth: false, maxWidth: width };
  const room = image.available ?? image.width ?? 0;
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
