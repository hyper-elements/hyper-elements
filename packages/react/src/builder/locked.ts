/**
 * What no tool shows (a Layer, an Svg, a Table, a box in a column, a custom element, a Document's Menu or Video):
 * the new engine's own markup for it, in an HTML block of the builder's. It can be moved, duplicated or deleted there,
 * and no tool edits it (the builder's HTML field shows its markup); it comes back as an `Html` block, but a Document's Menu or Video, which comes back as itself while its
 * markup and the values it carries aren't changed (drawn-from.ts). The builder's document mode draws one from editor
 * 1.544.0.
 */
import { renderTemplate, videoParts, videoTitle, type Json, type Node } from "@hyper-elements/core";
import { block, type Block } from "./design";
import { withParagraphMargin } from "./text";
import { cssSides } from "./values";

type Sides = { top: number; right: number; bottom: number; left: number };

/**
 * An HTML block of the node's own markup, drawn at its width, with `around` its place's spacing and `inherited` the
 * text styles its ancestors give it (beyond the root's).
 */
export function lockedHtml(node: Node, width: number, root: Node, components: unknown, around: Sides, inherited: Record<string, Json> = {}, where: Where = {}): Block {
  return { ...block("html"), values: { html: renderSubtree(node, width, root, components, inherited, where), containerPadding: cssSides(around) } };
}

/** The root's text styles the builder's body holds, which come back on the root: its color, font and weight. */
const BODY_TEXT = ["color", "fontFamily", "fontWeight"];

/** Where a node is in its template, which its markup drawn on its own keeps. */
export interface Where {
  /** The template's theme (read already). */
  theme?: { [key: string]: Json };
  /** The tokens of each scope around it, outermost first. */
  scopes?: ReadonlyArray<{ [key: string]: Json }>;
  /** The alignItems of the stack it's in, which places a block of its own width (a Button) there. */
  alignItems?: Json;
  /**
   * The window's width at and below which its root is on a phone (an Email's width and 20px, a Page's breakpoint): drawn
   * narrower than its root (a block in a column), it's on a phone there all the same, its phone styles and hiding
   * switch there, and it fills its block there, as its column does.
   */
  phoneWidth?: number;
  /**
   * It's a Row's child, in its column as in its cell: drawn as the only child of a Row, which it fills, as Elements
   * draws a Row's child, taking none of the sizes its Row took already to give it its cell (core's `cell`, applied to
   * what it renders where it's a custom element). `stacksOnPhones: false` where its Row stays side by side on phones.
   */
  cell?: { stacksOnPhones: boolean };
  /**
   * It's read back as itself (a Document's Menu or Video), and then fills its place as any Menu or Video does: its
   * block has no width of its own either, so in a column an editor user moves it to the builder draws it as wide as
   * Elements will. And it's drawn in the text styles it's read back in: the root's that the builder's body holds (its
   * color, font and weight), not the root's others nor its ancestors', which don't come back around it (a text block
   * holds them itself; its tool's values hold a Menu's font, size, weight and letter spacing, tools.ts). So the builder
   * draws it as Elements draws what fromDesign() returns, and that template is written as the same design again.
   */
  fills?: boolean;
}

/** A node drawn on its own by the new engine, at its width, in the root's output: its HTML, with its stylesheet. */
function renderSubtree(node: Node, width: number, root: Node, components: unknown, given: Record<string, Json>, { theme, scopes = [], alignItems, phoneWidth, cell, fills }: Where): string {
  const inherited = fills ? {} : given;
  // Nor in its theme's tokens, which a design doesn't hold: its own styles hold their values already (the theme is
  // merged in), and the template that comes back has those.
  if (fills) [theme, scopes] = [undefined, []];
  // Drawn at its width in a page at least as wide as a root can be (a Document's block as a page's), the root's text
  // styles around it, and the text styles its ancestors give it and its place in its stack, in a Column around it.
  const drawn = Math.round(width);
  // Narrower than a page can be, it has its width in a Column around it: 0px where its place has no room (a column
  // its Row leaves none), as Elements draws it there. (None where its root's margins are wider than its page, a width
  // below 0, which a template can't take: it's drawn in the narrowest page then, as the builder, whose margins are
  // narrower, has room for it.)
  // Not what fills its place (`fills`), which has no width of its block's: it's as wide as the builder's column is,
  // the one it's written in (as wide as its place) or another.
  const narrow = drawn >= 0 && drawn < 200 && !fills;
  // A Document's page numbers as the builder's tokens, which a Page can hold.
  const tokens = (n: Node): Node =>
    n.type === "PageNumber" ? { type: "MergeTag", props: { name: n.props?.total ? "page_count" : "page_number" } } : n.children ? { ...n, children: n.children.map((child) => (typeof child === "string" ? child : tokens(child))) } : n;
  const own = tokens(node);
  const inCell: Node = cell ? { type: "Row", children: [own] } : own;
  const around = { ...inherited, ...(narrow ? { width: drawn } : {}), ...(alignItems !== undefined ? { alignItems } : {}) };
  const wrapped = Object.keys(around).length > 0;
  // That Column fills its block on phones, as the page does.
  const phone = narrow && phoneWidth !== undefined ? { mobile: { width: "100%" } } : {};
  // The theme it sees where it is: the template's, with each scope around it in a Column of its tokens, read as they
  // are in place, so what a custom element in it renders is themed as it was there.
  const placed = scopes.reduceRight<Node>((inner, tokens) => ({ type: "Column", tokens, children: [inner] }), wrapped ? { type: "Column", style: around, ...phone, children: [inCell] } : inCell);
  // Its place in the page drawn: in each scope, in the Column around it, in its Row.
  const at = `root${".children[0]".repeat(1 + scopes.length + (wrapped ? 1 : 0) + (cell ? 1 : 0))}`;
  // The root's text styles, not its background: the builder draws the body's color, and its rows' and columns', behind
  // the block, so the block painting the body's over them would hide a Section's own. Nor its alignItems, which places
  // the root's own children only: the stack the block is in gives it its place (`alignItems`, above).
  const { backgroundColor: _, alignItems: _alignItems, ...rootText } = root.style ?? {};
  const rootStyle = fills ? Object.fromEntries(Object.entries(rootText).filter(([key]) => BODY_TEXT.includes(key))) : rootText;
  // Its root's direction, which its text and its place in its stack run in (a Document's too: it's drawn as a Page).
  // A Document's "auto" too: each block's is then its own text's, as the page's is its text's.
  const document = root.type === "Document";
  const dir: Record<string, Json> = root.props?.dir === "rtl" || root.props?.dir === "ltr" || (document && root.props?.dir === "auto") ? { dir: root.props.dir } : {};
  const page: Node = { type: root.type === "Email" ? "Email" : "Page", props: { width: Math.max(200, drawn), ...dir }, style: rootStyle, children: [placed] };
  // A Document's PDF can't play a video: each Video in the block as a PDF can show it, in the Video's place (its theme
  // is merged in already). So is one a custom element renders, which the template doesn't hold: core expands it, after
  // this, and gives what it renders to `rendered`.
  const shown = document ? printVideos(page) : page;
  // A Document is of one size whatever the window, and so is its block (`fixed`): no phone rules, which a narrow page
  // or window would switch on (a Menu's separators hidden at 480px of content). And its play icons let clicks through
  // to their video's link (`clicksThrough`): the page writer writes that on each icon, so the template's own markup
  // in the block is never read for it.
  const part = {
    ...(phoneWidth !== undefined ? { phoneBelow: phoneWidth } : {}),
    ...(document ? { fixed: true, clicksThrough: PLAY_ICON_SRC, rendered: printVideos } : {}),
    ...(cell ? { cell: { path: at, stacksOnPhones: cell.stacksOnPhones } } : {}),
  };
  const { head, body } = renderTemplate(theme ? { root: shown, theme, merged: true } : { root: shown }, { components: components as never }, part);
  const style = /<style>[\s\S]*?<\/style>/.exec(head)?.[0] ?? "";
  // A page's <main> is centered by its margins: in a flex box, which the builder may draw a block in, those shrink it to its words. It fills its block.
  // A Document's has its direction too (the page writer puts it on <html>, which a block has none of), so the builder
  // draws a right-to-left one's block as Elements does whatever direction the builder itself runs in.
  // What fills its place isn't kept to the page's width either: its <main>'s first declaration, left out.
  // And it's a <div> in its block: a design's blocks are parts of one page, which has one main content at most, not
  // one for each block (what the builder exports would name several to a screen reader).
  const opening = fills ? /^<main( class="[^"]*")? style="(?:max-width:\d+px;)?/ : /^<main( class="[^"]*")? style="/;
  const filled = opening.test(body) ? body.replace(opening, `<div${document && dir.dir ? ` dir="${dir.dir}"` : ""}$1 style="width:100%;`).replace(/<\/main>$/, "</div>") : body;
  return withParagraphMargin(style + filled, "margin-top:1em;margin-bottom:1em");
}

/** A Video's thumbnail: its own, else a YouTube video's (a Vimeo video's can't be found without the network). */
export const thumbnailOf = (video: Node): Json | undefined => video.props?.thumbnail ?? videoParts(String(video.props?.src))?.thumbnail;

/** Each Video in a node as a PDF can show it. */
const printVideos = (node: Node): Node =>
  node.type === "Video" ? printedVideo(node) : node.children ? { ...node, children: node.children.map((child) => (typeof child === "string" ? child : printVideos(child))) } : node;

/** A play icon, as the builder's own video draws one on its thumbnail: here a dark round button with a white triangle. */
const PLAY_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill-opacity="0.6"/><path d="M26 20v24l20-12z" fill="#fff"/></svg>';

const PLAY_ICON_SRC = `data:image/svg+xml,${encodeURIComponent(PLAY_ICON_SVG)}`;

/**
 * The play icon, 64px wide but no wider than a quarter of the thumbnail, so a small video's isn't covered by it. It's
 * only drawn: no alternate text, so screen readers read the one link under it, and it lets clicks through to that link:
 * `pointer-events: none`, which no style of a template's gives, written by the page writer on a Document's block's
 * image of this address (the part's `clicksThrough`). The video's one link then takes a click anywhere on it.
 */
const PLAY_ICON: Node = { type: "Image", props: { src: PLAY_ICON_SRC, alt: "" }, style: { width: 64, maxWidth: "25%" } };

/**
 * A Video as a PDF can show it: its thumbnail linked to it, with a play icon in its middle, else a link with its title.
 * (Elements' own PDF and Email draw the thumbnail without the icon.) A Column takes the Video's place, with its size,
 * and what's in it fills it.
 */
function printedVideo(video: Node): Node {
  const href = String(video.props?.src);
  const title = videoTitle(video.props?.title);
  const thumbnail = thumbnailOf(video);
  const shown: Node = thumbnail
    ? thumbnailWithIcon({ type: "Link", props: { href, title }, children: [{ type: "Image", props: { src: thumbnail, alt: title }, style: { width: "100%" } }] })
    : { type: "Text", children: [{ type: "Link", props: { href }, children: [title] }] };
  return { type: "Column", ...(video.id ? { id: video.id } : {}), style: { ...video.style, alignItems: "stretch" }, ...(video.mobile ? { mobile: video.mobile } : {}), children: [shown] };
}

/**
 * A linked thumbnail with the play icon in its middle. A Link holds only text or an Image, so the icon is over it in a
 * Layer: the link fills the Layer (in a Column, which a Layer stretches to its width), and the icon, of its own size, is
 * centered on it.
 */
const thumbnailWithIcon = (link: Node): Node => ({
  type: "Layer",
  style: { alignItems: "center", justifyItems: "center" },
  children: [{ type: "Column", style: { alignItems: "stretch" }, children: [link] }, PLAY_ICON],
});
