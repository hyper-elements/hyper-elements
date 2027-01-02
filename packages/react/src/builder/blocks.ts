/**
 * Each of the builder's tools read back from its values alone, as the codemod writes Elements 0.2's components: its
 * component with the styles its fields give, but those equal to what it would take anyway (its defaults, what it
 * inherits from the root), and its hidden properties; a block whose spacing or alignment is its place's in a `Column`
 * around it with that padding and `alignItems`. Values are read as Elements 0.2's components read them (read-values.ts: what
 * they, and so the builder, draw), and a tool that isn't one of Elements' is left out, and said.
 */
import { Button as ButtonDefinition, Menu as MenuDefinition, Social as SocialDefinition, videoParts, type Json, type Node } from "@hyper-elements/core";
import { ButtonDefaults, DividerDefaults, HeadingDefaults, HtmlDefaults, ImageDefaults, MenuDefaults, ParagraphDefaults, SocialDefaults, TableDefaults, TextDefaults, VideoDefaults } from "./tool-defaults";
import { oneStyle, parseRuns } from "./read-runs";
import { readTable } from "./read-table";
import { color, ESCAPED, escapedTags, fontWeight, font, hidden as hiddenOn, keptTag, letterSpacing, px, serviceTag, sides, some, webLink, LINK_TARGETS, type Values } from "./read-values";
import { contentSlotWidth } from "./image-sizing";
import { readHidden } from "./hide";
import { htmlProps, linkedText, textOf } from "./plain-text";
import { alignOf, defined, make, obj, phoneText, placeAcross, placed, readRadius, str, textStyle, unless, type Context, type Slot } from "./reading";
import { DEEPEST, mergeTags, richText, sayRichText, tooDeep, withParagraphMargin } from "./text";
import { tokens } from "./tokens";
import { LONG_TAG, TAG_START } from "./text-json";
import { textTool } from "./text-tool";
import type { ReportCode } from "./report";
import { sayUnread } from "./unread";
import { conditioned, readCondition } from "./condition";
import { readBorder } from "./values";

export type { Context, Slot };

/**
 * A link as Elements', read as Elements 0.2's components read one (every shape their writers read: a URL, the builder's
 * `{ name, values, attrs }`, an email's or a phone's link with its URL in `attrs`, `{ url, target }`): its target
 * where it opens somewhere other than its own window, the URL alone otherwise. None where it has no URL; where it holds what a link here
 * can't (a class, attributes of its own, a click handler, another target), that's said (as `code`: a button's or a
 * menu item's is then "#") and it's left out.
 */
function link(value: unknown, say: Context["say"], field: string, what = "its link", code?: ReportCode): Json | undefined {
  const read = webLink(value);
  if (read === undefined) say(`${what} ${JSON.stringify(value) ?? String(typeof value)} holds what a link in Elements can't (a class, attributes or a target of its own, a click handler): left out`, code, field);
  if (!read) return undefined;
  const href = typeof read === "string" ? read : String((read as { href: unknown }).href);
  // (A double quote in a tag is encoded in the URL already.)
  if (escapedTags(href.replace(/%22/g, '"')).length) say(`${what} ${ESCAPED}`, "builder/written-otherwise", field);
  const given = obj(value);
  const target = str(obj(given.values).target) || str(obj(given.attrs).target) || ("url" in given ? str(given.target) : undefined);
  // ("_self" is where a link opens with no target.)
  return target && target !== "_self" && LINK_TARGETS.includes(target) ? { href, target } : href;
}

function button(values: Values, context: Context): Node[] {
  const defaults = ButtonDefinition.defaultStyle as Record<string, Json>;
  const hidden = readHidden("button", "Button", values, context.say);
  const colors = obj(values.buttonColors);
  const base = { color: color(colors.color) ?? "transparent", backgroundColor: color(colors.backgroundColor) ?? "transparent" };
  const width = sizeOf(values.size);
  const phone = obj(obj(values._override).mobile);
  // Its width on phones: a width of its own; its own size there where it has a width on desktop can't be.
  const phoneWidth = sizeOf(phone.size);
  if (phone.size !== undefined && phoneWidth === undefined && width !== undefined && obj(phone.size).autoWidth !== false) context.say("its own size on phones, beside a width on desktop, isn't one Elements' Button takes: left out", undefined, "_override.mobile.size");
  // Its alignment on phones places the button there (today's writers' `.v-text-align`).
  const phoneAlign = str(phone.textAlign);
  const moved = phoneAlign !== undefined && phoneAlign !== (str(values.textAlign) ?? "center");
  const phonePlace = moved ? placeAcross(phoneAlign, context) : undefined;
  if (moved && !phonePlace) context.say(`its alignment on phones (${phoneAlign}) isn't one Elements places a button in: left out`, undefined, "_override.mobile.textAlign");
  const style = defined({
    ...textStyle({ ...values, textAlign: undefined, color: undefined }, defaults, context),
    color: unless(base.color, defaults.color),
    backgroundColor: unless(base.backgroundColor, defaults.backgroundColor),
    width,
    padding: unless(sides(values.padding ?? "10px 20px"), defaults.padding),
    border: readBorder(values.border),
    borderRadius: unless(radiusOf(values.borderRadius ?? "4px", context.say), defaults.borderRadius),
    ...hidden.style,
  });
  const hover = defined({ color: unless(color(colors.hoverColor), base.color), backgroundColor: unless(color(colors.hoverBackgroundColor), base.backgroundColor) });
  const href = link(values.href, context.say, "href", "its link", "builder/link-unset");
  if (!href && webLink(values.href) === null) context.say('its link is empty in the builder: it\'s "#" until one is set', "builder/link-unset", "href");
  const rich = richText(values, "button", str(values.textDirection) ?? context.dir);
  sayRichText(rich, context.say);
  const labelHtml = context.safe(rich.marked ?? rich.html);
  const label = tooDeep(labelHtml) ? { children: [], left: [`markup nested more than ${DEEPEST} deep`] } : parseRuns(labelHtml, { weight: fontWeight(values.fontWeight) ?? 400, links: false, builder: true });
  if (rich.markup) label.left.push(rich.markup);
  if (label.left.length) context.say(`its label has what a Button doesn't hold (${[...new Set(label.left)].join(", ")}): left out`, undefined, oneStyle(label.left) ?? "text");
  // (A merge tag in its words is a MergeTag, written as it is.)
  const tag = keptTag(rich.html);
  if (tag) context.say(tag.startsWith(LONG_TAG) ? `its label has ${LONG_TAG}: it's written as its text, escaped` : `its label ${ESCAPED}`, "builder/written-otherwise", "text");
  const { textAlign: _label, ...phoneLabel } = phoneText(values);
  const mobile = { ...phoneLabel, ...phonePadding(values, "padding"), ...(phoneWidth !== undefined && phoneWidth !== width ? { width: phoneWidth } : {}), ...(phonePlace ? { alignSelf: phonePlace } : {}), ...hidden.mobile };
  const node = make("Button", { id: context.id(values), props: { href: href ?? "#", ...hidden.props }, style, mobile, hover, children: mergeTags(label.children, false, rich.tags, labelHtml.includes(TAG_START)) });
  return [placed(node, sides(values.containerPadding ?? "10px"), str(values.textAlign) ?? "center", sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

/** Says where text holds an email service's tag (<%name%>, {% if %}), which Elements writes escaped: the service can't fill it in. */
function tagged(text: string, what: string, say: Context["say"], field?: string): void {
  if (serviceTag(text)) say(`${what} ${ESCAPED}`, "builder/written-otherwise", field);
}

/** A button's width (its `size`): px or a share, where it isn't its own size. */
function sizeOf(value: unknown): Json | undefined {
  const size = obj(value);
  if (size.autoWidth !== false || size.width === undefined) return undefined;
  return px(size.width) ?? (typeof size.width === "string" && size.width.trim().endsWith("%") ? size.width.trim() : undefined);
}

const phonePadding = (values: Values, key: string) => defined({ padding: sides(obj(obj(values._override).mobile)[key]) });

function image(values: Values, context: Context, slot?: Slot): Node[] {
  const src = obj(values.src);
  const url = str(src.url);
  if (!url) {
    context.say("an image with no URL in the builder: left out", "builder/block-left-out");
    return [];
  }
  const hidden = readHidden("image", "Image", values, context.say);
  const asset = typeof src.width === "number" && src.width > 0 && typeof src.height === "number" && src.height > 0 ? { src: url, width: src.width, height: src.height } : url;
  const style = defined({ ...imageWidth(src), ...phoneCap(src, values, slot), ...hidden.style });
  const phone = obj(obj(obj(values._override).mobile).src);
  const mobile = defined({ ...(Object.keys(phone).length ? imageWidth({ ...src, ...phone }) : {}), ...hidden.mobile });
  const phoneAlign = str(obj(obj(values._override).mobile).textAlign);
  if (phoneAlign !== undefined && phoneAlign !== (str(values.textAlign) ?? "center")) context.say(`its alignment on phones (${phoneAlign}) isn't one Elements can place it in there: left out`, undefined, "_override.mobile.textAlign");
  const alt = str(values.altText) ?? "";
  const node = make("Image", { props: defined({ src: asset, ...(alt ? { alt } : {}), ...hidden.props }), style, mobile });
  const href = link(values.action, context.say, "action");
  const linked = href ? make("Link", { props: { href }, children: [node] }) : node;
  const withId = context.id(values) ? { ...linked, id: context.id(values) } : linked;
  return [placed(withId, sides(values.containerPadding ?? "10px"), str(values.textAlign) ?? "center", sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

/**
 * Where a row's columns stack, today's image writer keeps an image with a share of its place no wider on phones than
 * that share of its place on desktop (its maximum is in px): the template's maximum, so it's no wider there either.
 */
function phoneCap(src: Values, values: Values, slot: Slot | undefined): Record<string, Json> {
  const share = typeof src.maxWidth === "string" && /^\s*\d*\.?\d+%\s*$/.test(src.maxWidth) ? parseFloat(src.maxWidth) : undefined;
  if (src.autoWidth !== false || share === undefined || !slot || slot.cells.length < 2 || !slot.stacks) return {};
  const border = obj(values.imageBorder);
  const borders = (px(border.borderLeftWidth) ?? 0) + (px(border.borderRightWidth) ?? 0);
  const room = contentSlotWidth({ bodyValues: slot.body, rowValues: slot.row, rowCells: slot.cells, columnIndex: slot.index, columnValues: slot.column, containerPadding: values.containerPadding ?? "10px" }) - borders;
  return room > 0 ? { maxWidth: Math.round(((room * share) / 100) * 100) / 100 } : {};
}

/** An image's width: none where it takes its own size, else its share of its place. */
function imageWidth(src: Values): Record<string, Json> {
  // (Without its size, the builder draws one as wide as its place, Elements at its own size: toDesign() says so.)
  if (src.autoWidth !== false) return {};
  const given = typeof src.maxWidth === "string" && src.maxWidth.trim().endsWith("%") ? src.maxWidth.trim() : px(src.maxWidth);
  return given === undefined ? {} : { width: given };
}

/** A divider's width: px, or a share of its place. */
const lineWidth = (value: unknown): Json | undefined => px(value) ?? (typeof value === "string" && /^\s*\d*\.?\d+%\s*$/.test(value) ? value.trim() : undefined);

function divider(values: Values, context: Context): Node[] {
  const hidden = readHidden("divider", "Divider", values, context.say);
  const line = obj(values.border);
  const borderTop = { width: px(line.borderTopWidth) ?? 1, style: str(line.borderTopStyle) ?? "solid", color: str(line.borderTopColor) ?? "#BBBBBB" };
  const width = values.width === undefined || values.width === "100%" ? undefined : lineWidth(values.width);
  const node = make("Divider", {
    id: context.id(values),
    style: defined({ borderTop: unless(borderTop, { width: 1, style: "solid", color: "#bbbbbb" }), width, padding: some(sides(values.containerPadding ?? "10px")), ...hidden.style }),
    mobile: defined({ padding: sides(obj(obj(values._override).mobile).containerPadding), width: unless(lineWidth(obj(obj(values._override).mobile).width), width ?? "100%"), ...hidden.mobile }),
    hidden: { ...hiddenOn(values), ...hidden.hidden },
  });
  // A line shorter than its place sits where its parent's text is aligned.
  const align = str(values.textAlign) ?? "center";
  return [width !== undefined && align !== "left" ? make("Column", { style: { textAlign: align }, children: [node] }) : node];
}

function menu(values: Values, context: Context): Node[] {
  const defaults = MenuDefinition.defaultStyle as Record<string, Json>;
  const hidden = readHidden("menu", "Menu", values, context.say);
  const items = (Array.isArray(obj(values.menu).items) ? (obj(values.menu).items as unknown[]) : []).map(obj).map((item, i) => ({ text: str(item.text) ?? "", href: link(item.link, context.say, `menu.items[${i}].link`, `its item ${i + 1}'s link`, "builder/link-unset"), empty: webLink(item.link) === null }));
  if (!items.length || items.some((item) => item.empty)) context.say("a menu item with no link in the builder: it's \"#\" until one is set", "builder/link-unset");
  items.forEach((item, i) => tagged(item.text, "a menu item's text", context.say, `menu.items[${i}].text`));
  const size = px(values.fontSize ?? "14px");
  const style = defined({
    color: unless(color(values.linkColor), defaults.color),
    separatorColor: unless(color(values.textColor), defaults.separatorColor),
    fontFamily: unless(font(values.fontFamily), context.inherited.fontFamily),
    fontSize: unless(size, defaults.fontSize),
    fontWeight: unless(fontWeight(values.fontWeight), context.inherited.fontWeight),
    letterSpacing: letterSpacing(values.letterSpacing, size) || undefined,
    padding: unless(sides(values.padding ?? "5px 15px"), defaults.padding),
    justifyContent: unless(alignOf(values.align ?? "center"), defaults.justifyContent),
    ...hidden.style,
  });
  const props = defined({ items: items.map((item) => ({ text: item.text, href: item.href ?? "#" })) as Json, separator: str(values.separator) || undefined, layout: values.layout === "vertical" ? "vertical" : undefined, ...hidden.props });
  const phoneSize = px(obj(obj(values._override).mobile).fontSize);
  const node = make("Menu", { id: context.id(values), props, style, mobile: { ...(phoneSize !== undefined && phoneSize !== size ? { fontSize: phoneSize } : {}), ...hidden.mobile } });
  return [placed(node, sides(values.containerPadding ?? "10px"), undefined, sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

function social(values: Values, context: Context): Node[] {
  const defaults = SocialDefinition.defaultStyle as Record<string, Json>;
  const hidden = readHidden("social", "Social", values, context.say);
  const icons = (Array.isArray(obj(values.icons).icons) ? (obj(values.icons).icons as unknown[]) : []).map(obj).filter((icon) => str(icon.name) && /[A-Za-z0-9]/.test(String(icon.name)));
  if (!icons.length) {
    context.say("a social block with no icons in the builder: left out", "builder/block-left-out");
    return [];
  }
  const iconType = obj(values.icons).iconType;
  if (iconType !== undefined && iconType !== "circle" && iconType !== "rounded" && iconType !== "squared") context.say(`its icon set ${JSON.stringify(iconType)} isn't one a Social has: its circle icons`, "builder/written-otherwise", "icons.iconType");
  const props = defined({ icons: icons.map((icon) => ({ name: String(icon.name), href: str(icon.url) ? String(icon.url) : { href: "" } })) as Json, iconType: iconType === "rounded" || iconType === "squared" ? iconType : undefined, size: unless(px(values.iconSize), 32), ...hidden.props });
  const style = defined({ gap: unless(px(values.spacing), defaults.gap), justifyContent: unless(alignOf(values.align ?? "center"), defaults.justifyContent), ...hidden.style });
  const node = make("Social", { id: context.id(values), props, style, mobile: hidden.mobile });
  return [placed(node, sides(values.containerPadding ?? "10px"), undefined, sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

const VIDEO_URLS: Record<string, (id: string) => string> = { youtube: (id) => `https://www.youtube.com/watch?v=${id}`, vimeo: (id) => `https://vimeo.com/${id}` };

function video(values: Values, context: Context): Node[] {
  const value = obj(values.video);
  const url = typeof value.videoId === "string" && /^[\w-]+$/.test(value.videoId) ? (typeof value.type === "string" && Object.hasOwn(VIDEO_URLS, value.type) ? VIDEO_URLS[value.type](value.videoId) : undefined) : str(value.url);
  if (!url) {
    context.say("a video with no YouTube or Vimeo URL in the builder: left out", "builder/block-left-out");
    return [];
  }
  const hidden = readHidden("video", "Video", values, context.say);
  // Its picture, where it isn't the one a video of its kind takes anyway.
  const thumbnail: Record<string, Json> = str(value.thumbnail) && value.thumbnail !== videoParts(url)?.thumbnail ? { thumbnail: value.thumbnail as string } : {};
  const node = make("Video", { id: context.id(values), props: { src: url, ...thumbnail, ...hidden.props }, style: hidden.style, mobile: hidden.mobile });
  return [placed(node, sides(values.containerPadding ?? "10px"), str(values.textAlign) ?? "center", sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

/** A radius the builder holds; one Elements doesn't draw is said, and left out. */
function radiusOf(value: unknown, say: Context["say"]): Json | undefined {
  const read = readRadius(value);
  if (read === undefined && value !== undefined && value !== "") say(`its border radius ${JSON.stringify(value)} isn't one Elements draws: left out`, undefined, "borderRadius");
  return read;
}

/** What toDesign() wraps markup in where only the default line height needs saying: the builder's HTML block takes none, and an Html block takes it from around it. */
const DEFAULT_LINE = '<div style="line-height:1.5">';
function withoutDefaultLine(html: string): string {
  if (!html.startsWith(DEFAULT_LINE) || !html.endsWith("</div>")) return html;
  const inner = html.slice(DEFAULT_LINE.length, -"</div>".length);
  let depth = 0;
  for (const { kind, name } of tokens(inner)) {
    if (name !== "div") continue;
    depth += kind === "close" ? -1 : 1;
    if (depth < 0) return html;
  }
  return depth === 0 ? inner : html;
}

function html({ textOf: kept, ...values }: Values, context: Context): Node[] {
  const hidden = readHidden("html", "Html", values, context.say);
  const given = typeof values.html === "string" ? values.html : "";
  const written = withParagraphMargin(withoutDefaultLine(given), "margin:0");
  const markup = context.safe(written);
  let props: Record<string, Json> = { html: markup, ...hidden.props };
  // Its plain text is of the HTML it was saved with: HTML edited since has its own.
  if (kept === textOf(given)) {
    // `toSafeHtml` may have changed its words or where a link goes: its plain text is the HTML's it's written with.
    if (markup === written || linkedText(markup) === linkedText(written)) props.text = String(values.text ?? "");
    else {
      const { text: _old, ...own } = props;
      props = { ...own, ...htmlProps(markup, context.document) };
    }
  }
  else if (kept !== undefined) {
    props = htmlProps(markup, context.document);
    context.say("its HTML was edited in the builder, and its plain text was the old HTML's: it's the new one's words and links", "builder/written-otherwise");
  }
  const node = make("Html", { id: context.id(values), props });
  return [placed(node, sides(values.containerPadding ?? "10px"), undefined, sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

/** Each tool's reader. */
const READERS = new Map<string, (values: Values, context: Context, slot?: Slot) => Node[]>([
  ["text", (values, context) => textTool("paragraph", values, context, "text")],
  ["paragraph", (values, context) => textTool("paragraph", values, context)],
  ["heading", (values, context) => textTool("heading", values, context)],
  ["button", button],
  ["image", image],
  ["divider", divider],
  ["menu", menu],
  ["social", social],
  ["video", video],
  ["html", html],
  ["table", readTable],
]);

/** Each tool's defaults, which the builder gives a value its item doesn't have. */
const DEFAULTS = new Map<string, Values>([
  ["text", TextDefaults],
  ["paragraph", ParagraphDefaults],
  ["heading", HeadingDefaults],
  ["button", ButtonDefaults],
  ["image", ImageDefaults],
  ["divider", DividerDefaults],
  ["menu", MenuDefaults],
  ["social", SocialDefaults],
  ["video", VideoDefaults],
  ["html", HtmlDefaults],
  ["table", TableDefaults],
]);

/** A builder block as nodes: its component, in a Column for its place where it needs one; none for a tool Elements has no component for. */
export function readBlock(type: unknown, values: Values, context: Context, slot?: Slot): Node[] {
  const read = typeof type === "string" ? READERS.get(type) : undefined;
  if (!read) {
    context.say(`a ${typeof type === "string" ? type : "block"} of the builder's has no element in Elements: left out`, "builder/block-left-out");
    return [];
  }
  sayUnread(type as string, values, DEFAULTS.get(type as string), context.say);
  // Its display condition on what it's read as: the one node, else a Column around them (a text of several paragraphs).
  const condition = readCondition(values.displayCondition, context.say);
  return conditioned(read({ ...DEFAULTS.get(type as string), ...values }, context, slot), condition, "Column", () => true, context.say);
}
