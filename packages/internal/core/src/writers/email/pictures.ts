/**
 * An Email's pictures. A Canvas in an Email, and an Svg on its own there, is a PNG file the email links to: email
 * clients drop inline SVG (Gmail, Outlook, Yahoo) and `data:` images (every Gmail), and classic Outlook shows a hosted
 * SVG as a broken image (Outlook 2019 in the real client, November 2026), so every client gets the same PNG, at twice
 * its size.
 *
 * Before an Email is checked and laid out, each is cut out as a template of its own (a Canvas root, its text styles,
 * language and fonts as where it is) and put back as an Image of its file: the Email's writer, its checks and the
 * builder see an Image. `render()` draws the files after writing (finishRender), with `assets.draw`
 * (`emailImages()` from `@hyper-elements/react/image`: passed in, so nothing core imports draws).
 *
 * A file is named by the SHA-256 of the Canvas as drawn (custom components expanded, styles applied) and of what draws
 * it (`assets.draw.key`: its scale, fonts and images, and the engines' versions), never by the file's bytes: the name
 * is known before anything is drawn, so the HTML is the same everywhere, and a name always means one picture.
 *
 * `assets.url` links each picture where a host says instead (an editor's preview, a `blob:` URL of a picture it drew),
 * given the picture and its hash: the SHA-256 of what it draws alone, with nothing of what draws it, so a host names it
 * the same way whether it draws it or not. Without `assets.draw`, render() returns the pictures to draw (drawPicture()).
 */
import { reportDeclared } from "../../declared";
import { Diagnostics, type Diagnostic } from "../../diagnostics";
import { templatePathsOf, type TemplatePaths } from "../../expand";
import { asset, opaqueRgb } from "../../kinds";
import { htmlText } from "../../markup";
import { isNode, type Child, type ElementsDocument, type Json, type Node } from "../../model";
import type { Registry } from "../../registry";
import { directed, passedText, stylesOfText, toPx, type ResolvedNode, type ResolvedText } from "../../resolve";
import { holdsToken } from "../../theme";
import { utf8Encode } from "../shared/bytes";
import { sha256Hex } from "../shared/sha256";

/** A picture to draw: a Canvas as its own template, and the size it's shown at in px. */
export interface PictureSource {
  document: ElementsDocument;
  width: number;
  height: number;
}

/** A picture as a drawer gets it: its template laid out, in the layout version (LAYOUT_VERSION) the core writes. */
export interface PictureToDraw extends PictureSource {
  root: ResolvedNode;
  layout: number;
}

/**
 * Draws an Email's pictures: `emailImages()` from `@hyper-elements/react/image`. `key` is what it draws with (its scale,
 * fonts and images, the engines' versions) and goes into each file's name, so drawing with another is another file;
 * `suffix` and `extension` end the name (`6d1228f7…-2x.png`).
 */
export interface PictureDrawer {
  readonly key: string;
  readonly suffix: string;
  readonly extension: "png";
  readonly contentType: "image/png";
  /** What it says of itself, once in each render that draws a picture (an engine whose version it can't read). */
  readonly notes?: readonly Diagnostic[];
  /**
   * Draws a picture as a PNG. It's given what the picture's hash covers: no ids or alts, each link to "#",
   * and where it has no text, not the text styles, language and fonts of where it is, so one name, and one hash, is one
   * drawing.
   */
  draw(picture: PictureToDraw): Promise<{ bytes: Uint8Array; diagnostics: Diagnostic[] }>;
}

/**
 * One of an Email's pictures (a Canvas in it, or an Svg on its own), as `assets.url` gets it and as `render()` returns it
 * to draw where there's no `assets.draw`: plain data, the same after `structuredClone()` (a Worker's `postMessage()`).
 */
export interface EmailPicture {
  /**
   * The SHA-256 of what it draws (64 hex digits): the same picture has the same hash in every render, and another
   * picture another. What isn't drawn isn't in it: an id, an Image's alt, where a Link goes. A picture with text follows the text styles, language and fonts of where it is; one with none
   * doesn't, and a theme's token counts only where the picture uses it. Nothing of what draws it is in it (no scale,
   * font files or engine versions, as `draw.key` has): a file named by it alone and cached for good stays the old
   * drawing when those change.
   */
  hash: string;
  /** The size it's shown at, in px. */
  width: number;
  height: number;
  /** Its place in the template (the Canvas's or the Svg's), and its id where it has one. */
  path: string;
  nodeId?: string;
  /** What it draws, as a Canvas template of its own: what drawPicture() lays out and draws. Its hash is of this. */
  document: ElementsDocument;
}

/**
 * Where a picture's file is: called while the HTML is written, once for each picture (by its hash), with what it is.
 * With `errors: "omit"`, or for a design that's then refused, that may be one the HTML doesn't have in the end.
 * It returns the URL its Image links to: http or https, a `blob:` URL, a path, or a `data:image/…` URI. For
 * `toDesign()`, a hosted address or a `data:image/…` URI: the Unlayer builder runs in a frame on another site, which
 * can't load a `blob:` URL of your page.
 */
export type PictureUrl = (picture: EmailPicture) => string;

/** `render()`'s `assets` for an email to send: the folder its files are hosted in, and what draws them. */
export interface EmailAssetsOption {
  /** The URL the files go under (`https://cdn.example.com/email/`): each picture links to it and its file's name. */
  baseUrl: string;
  /** Draws each Canvas (and Svg) as a PNG: `emailImages({ fonts })` from `@hyper-elements/react/image`. */
  draw: PictureDrawer;
  url?: undefined;
}

/** `render()`'s `assets` where you link each picture yourself (an editor's preview), with `draw` or without. */
export interface EmailAssetsUrlOption {
  /**
   * Each picture's address, as the host has it (a `blob:` URL of one it drew, a placeholder of its size). For
   * `toDesign()`, a hosted address or a `data:` URI, not a `blob:` URL: the Unlayer builder can't load one, as it runs
   * in a frame on another site.
   */
  url: PictureUrl;
  /** Draws each picture: render() returns the files. Without it, render() returns every picture, for you to draw. */
  draw?: PictureDrawer;
  baseUrl?: undefined;
}

/**
 * `render()`'s `assets`: where the files an Email links to are, and what draws them. To send: `baseUrl` and `draw`, and
 * upload the files render() returns. To link each picture yourself: `url`.
 */
export type EmailAssets = EmailAssetsOption | EmailAssetsUrlOption;

/** A file `render()` wrote for the email to link to: upload it to `assets.baseUrl` (or where `assets.url` gave) before sending. */
export interface RenderedFile {
  /**
   * Its name under `assets.baseUrl` (`6d1228f7…-2x.png`): the first 32 digits of the SHA-256 of its picture and what
   * draws it, then the scale. It isn't made from the picture's `hash`.
   */
  name: string;
  /** Its picture's hash, as `assets.url` got it: in every file render() returns. */
  hash?: string;
  contentType: string;
  bytes: Uint8Array;
  /** The size it's shown at, in px (its pixels are twice that, at the default scale). */
  width: number;
  height: number;
}

/** A picture drawPicture() drew: its file, and what drawing it found (a font with no file, text past its edge). */
export interface DrawnPicture extends RenderedFile {
  hash: string;
  diagnostics: Diagnostic[];
}

/** A picture cut out of an Email: its file's name and its URL, what's drawn, and where it is in the template. */
export interface Picture extends EmailPicture {
  /** Its file's name as `assets.draw` names it (with none, as validate() names it). */
  name: string;
  /** What its Image links to. */
  src: string;
  /** Its place as laid out (as an Image now). */
  laidOut: string;
  /** A path in the cut-out template (a diagnostic's) as the Email template's. */
  at(path: string): string;
}

const EXAMPLE = 'render(email, { assets: { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts }) } }), with emailImages from @hyper-elements/react/image; or assets: { url: (picture) => … } to link each picture yourself';

const optionError = (message: string, path = "root"): Diagnostic => ({ code: "render/assets", severity: "error", message, path, fix: EXAMPLE });

/**
 * A URL the files can go under: http or https, a host (a name, an IPv4 address, or an IPv6 one in brackets) and a
 * port, then a path with no query or fragment, which the files' names follow (`?v=2` would put the name in the query,
 * and every image would ask for the same file). A host no browser reaches (999.999.999.999, [:::1], port 65536) isn't
 * one, nor an IPv4 address written short or in octal or hex (1.2.3, 0x7f.0.0.1): read as a browser reads it, it's
 * another address than the one written.
 */
const BASE_URL = /^https?:\/\/(\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)(?::\d{1,5})?(?:\/[^\s"'<>?#\\]*)?$/i;
const goodBase = (url: string) => {
  const found = BASE_URL.exec(url);
  if (!found) return false;
  try {
    const host = new URL(url).hostname;
    return found[1]!.startsWith("[") || host === found[1]!.toLowerCase();
  } catch {
    return false;
  }
};

/** Whether it's a drawer render() can use: emailImages()'s, or one of its shape. */
const goodDrawer = (draw: unknown): draw is PictureDrawer => {
  const d = draw as Partial<PictureDrawer> | undefined;
  return !!d && typeof d === "object" && typeof d.draw === "function" && typeof d.key === "string" && typeof d.suffix === "string" && /^[a-z0-9]+$/i.test(d.suffix) && d.extension === "png" && d.contentType === "image/png";
};

const BAD_DRAWER = "assets.draw draws each Canvas of the Email as a PNG: emailImages({ fonts }) from @hyper-elements/react/image";

/** What's wrong with `assets` as given: nothing for a well-formed option. */
export function checkAssetsOption(assets: unknown): Diagnostic[] {
  // null is no assets, as undefined is (`assets: hasPictures ? given : null`).
  if (assets === undefined || assets === null) return [];
  if (!assets || typeof assets !== "object" || Array.isArray(assets)) return [optionError(`assets takes { baseUrl, draw } or { url, draw }, not ${JSON.stringify(assets) ?? typeof assets}`)];
  const { baseUrl, draw, url } = assets as Record<string, unknown>;
  const out: Diagnostic[] = [];
  if (url !== undefined) {
    // One says where each file is: a folder they all go in, or the host for each.
    if (baseUrl !== undefined) out.push(optionError("assets takes url or baseUrl, not both: url gives each picture's address, baseUrl the folder every file goes in"));
    if (typeof url !== "function") out.push(optionError(`assets.url gives each picture's address, as a function of the picture: (picture) => string, not ${JSON.stringify(url) ?? typeof url}`));
    if (draw !== undefined && !goodDrawer(draw)) out.push(optionError(BAD_DRAWER));
    return out;
  }
  if (typeof baseUrl !== "string" || !goodBase(baseUrl)) {
    out.push(optionError(`assets.baseUrl is the folder the files are hosted in, an http or https URL with no query or fragment, which each file's name follows: not ${JSON.stringify(baseUrl) ?? typeof baseUrl}`));
  }
  // A file under baseUrl is named by what draws it too, so there's no name without draw.
  if (!goodDrawer(draw)) out.push(optionError(draw === undefined && typeof baseUrl === "string" ? "assets.baseUrl names each file by what draws it: give assets.draw too (emailImages({ fonts }) from @hyper-elements/react/image), or assets.url to link each picture yourself" : BAD_DRAWER));
  return out;
}

/** What's wrong with a drawer passed to drawPicture(): nothing for one render() takes. */
export function checkDrawer(draw: unknown): Diagnostic[] {
  return goodDrawer(draw) ? [] : [optionError(BAD_DRAWER.replace("assets.draw", "drawPicture()'s drawer"))];
}

/** A picture's URL: its name in the folder `baseUrl` is, written with or without its last "/". */
export function pictureUrl(baseUrl: string, name: string): string {
  return `${baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`}${name}`;
}

/** JSON with its keys in order: the same Canvas is the same text, however its props were written. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    return `{${entries
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** A picture's file's name: the SHA-256 of what draws it and what's drawn. */
export function pictureName(document: ElementsDocument, draw: Pick<PictureDrawer, "key" | "suffix" | "extension"> | undefined): string {
  const hash = sha256Hex(utf8Encode(`${draw?.key ?? ""}\n${canonical(document)}`)).slice(0, 32);
  return `${hash}-${draw?.suffix ?? "2x"}.${draw?.extension ?? "png"}`;
}

/**
 * The elements known to draw no text, and to size nothing by its styles: a picture of these alone is the same whatever
 * its text styles. One that isn't here counts as text, a new one until it's added. (An Svg draws shapes only.)
 */
const TEXTLESS = new Set(["Canvas", "Section", "Row", "Column", "Grid", "Layer", "Link", "Image", "Divider", "Svg"]);

const drawsText = (node: Node): boolean => !TEXTLESS.has(node.type) || (node.type !== "Svg" && (node.children ?? []).some((child) => !isNode(child) || drawsText(child)));

/** The text styles that change letters and nothing else. Not textAlign: it places blocks too. */
const LETTERS = new Set(["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textTransform"]);
const OF_TEXT = new Set(["lang", "fonts"]);

const without = (from: Record<string, Json> | undefined, keys: ReadonlySet<string>): Record<string, Json> => Object.fromEntries(Object.entries(from ?? {}).filter(([key]) => !keys.has(key)));

/** What a node carries that no picture draws: its names, its display condition, and its style under a pointer. (A Canvas takes no phone styles.) */
const UNDRAWN = new Set(["id", "field", "hover", "displayCondition"]);
/** A link's: where it goes is nothing drawn, but it has to go somewhere. */
const LINK = { href: "#", title: undefined, "aria-label": undefined, attrs: undefined };
/**
 * The props no picture draws, by element, as a drawing has them: left out, or one value where it needs one. What a
 * screen reader or a browser reads, what's for phones or print. One that isn't here counts as drawn.
 */
const UNDRAWN_PROPS: Record<string, Record<string, Json | undefined>> = {
  Canvas: { title: undefined },
  Image: { alt: undefined, title: undefined },
  Svg: { title: undefined },
  Link: LINK,
  Span: { attrs: undefined },
  Button: LINK,
  Row: { stackOnMobile: undefined },
  Grid: { stackOnMobile: undefined },
  TableRow: { footer: undefined },
  // Its title is drawn, in place of it.
  Video: { src: "https://www.youtube.com/watch?v=00000000000", thumbnail: undefined },
};

/** A node, and what's in it, with only what a picture can draw. */
function drawnNode(node: Node): Node {
  const { type, props, children } = node;
  return {
    ...(without(node as unknown as Record<string, Json>, UNDRAWN) as unknown as Node),
    props: { ...props, ...UNDRAWN_PROPS[type] } as Record<string, Json>,
    ...(children && { children: children.map((child) => (isNode(child) ? drawnNode(child) : child)) }),
  };
}

/** The node a path of a picture's document is in (none where it has no such place), with the id and field its drawing is made without (drawnNode()). */
export function nodeAt(document: ElementsDocument, path: string): Node | undefined {
  let node = document.root;
  let at: Child | undefined = node;
  for (const [, index] of (/^root((?:\.children\[\d+\])*)/.exec(path)?.[1] ?? "").matchAll(/\[(\d+)\]/g)) {
    at = isNode(at) ? at.children?.[Number(index)] : undefined;
    if (at === undefined) return undefined;
    // A piece of text is its node's.
    if (isNode(at)) node = at;
  }
  return node;
}

/**
 * A picture's document as its hash covers it: without what changes nothing in its drawing. That's what no picture draws
 * (an id, an alt, where a link goes: drawnNode()), and what the Email gives it that it doesn't use. Its theme, merged into its nodes already, is empty unless a token is
 * left in one (empty, not left out: a document with none is read as if it were written so). One with no text is
 * without its letters' styles, language and fonts. Anything else in it stays, so a copy changed there has another hash.
 */
export function drawingOf(document: ElementsDocument): ElementsDocument {
  const root = drawnNode(document.root);
  const drawn = drawsText(root) ? root : { ...root, props: without(root.props, OF_TEXT), style: without(root.style as Record<string, Json> | undefined, LETTERS) };
  return frozenCopy({ ...document, root: drawn, theme: holdsToken(root) ? document.theme : {} }) as ElementsDocument;
}

/**
 * A picture's hash: the SHA-256 of what's drawn alone (`assets.url`'s, and the pictures render() returns to draw). Its
 * file's name is of the whole document (pictureName()), as it was before there was a hash.
 */
export function pictureHash(document: ElementsDocument): string {
  return sha256Hex(utf8Encode(canonical(drawingOf(document))));
}

/**
 * A picture's document as it's hashed and drawn: plain data copied, and frozen all the way down, so what `assets.url`
 * or the host does with it can't change what's drawn under its hash. Read as its hash reads it (canonical()): what
 * isn't there in JSON (undefined) is left out, and a number JSON has no word for is null. Each value is read once, so
 * what's drawn is what's hashed. A key is the copy's own whatever its name: assigned, "__proto__" would set what the
 * copy inherits, which its hash doesn't see. Throws on anything that isn't plain data, which a document never holds.
 */
export function frozenCopy<T>(value: T): T {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return (Number.isFinite(value) ? value : null) as T;
  if (Array.isArray(value)) return Object.freeze(Array.from(value, (item) => (item === undefined ? null : frozenCopy(item)))) as T;
  const proto = typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
  if (proto !== Object.prototype && proto !== null) throw new TypeError(`A picture's document is plain data, not ${typeof value === "object" ? (proto?.constructor?.name ?? "an object") : typeof value}`);
  const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined);
  return Object.freeze(Object.fromEntries(entries.map(([key, item]) => [key, frozenCopy(item)]))) as T;
}

/**
 * What's wrong with an address `assets.url` gave, as a browser reads it: an http or https URL with `//` and a host, a
 * protocol-relative one (`//cdn.example.com/a.png`) with one, a `blob:` URL, a path, or a `data:image` URI (asset()
 * refuses other data and the schemes that run code). Without its `//`, `https:/cdn.example.com/a.png` is a path on the
 * page's own host where the page is https, and on cdn.example.com where it's http; `new URL()` alone puts the `//` in.
 */
function badPictureAddress(src: string): boolean {
  // As a URL parser reads it: tabs and line breaks dropped (`ht\ntps:/a.png` has a scheme), spaces and control characters
  // trimmed from the ends. Any other inside it stays: `https:\u0001//host` has no `//` after its scheme.
  // eslint-disable-next-line no-control-regex
  const address = src.replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address)?.[1]?.toLowerCase();
  const hosted = (base?: string) => {
    try {
      return new URL(address, base).hostname !== "";
    } catch {
      return false;
    }
  };
  if (scheme === "http" || scheme === "https") return !address.startsWith("//", scheme.length + 1) || !hosted();
  if (scheme === "blob" || scheme === "data") return false;
  if (scheme !== undefined) return true;
  return /^[/\\]{2}/.test(address) && !hosted("https://elements.invalid/");
}

type Sides = { top: number; right: number; bottom: number; left: number };
const sides = (value: Json | undefined): Sides => (value && typeof value === "object" && !Array.isArray(value) ? (value as unknown as Sides) : { top: 0, right: 0, bottom: 0, left: 0 });
const borderWidth = (border: Json | undefined, side: keyof Sides): number => {
  const line = border && typeof border === "object" && !Array.isArray(border) ? (border as Record<string, { width?: number } | undefined>)[side] : undefined;
  return line?.width ?? 0;
};

/** An Svg's box in px: its drawing, its padding and its border. */
function svgBox(node: Node): { width: number; height: number } {
  const style = (node.style ?? {}) as Record<string, Json>;
  const padding = sides(style.padding);
  const width = Number(node.props?.width ?? 0) + padding.left + padding.right + borderWidth(style.border, "left") + borderWidth(style.border, "right");
  const height = Number(node.props?.height ?? 0) + padding.top + padding.bottom + borderWidth(style.border, "top") + borderWidth(style.border, "bottom");
  return { width, height };
}

/** The props a root gives what's in it, which a Canvas cut out of it takes where it has none of its own. */
const FROM_ROOT = ["lang", "dir"] as const;

/** What a Canvas holds that the checks read: its text, its links, its merge tags. */
interface Contents {
  words: number;
  links: string[];
  mergeTags: string[];
  /** Text that reads as a sending service's merge tag (`{{name}}`, `*|FNAME|*`). */
  tagLike: string[];
  /** Text in a script written right to left, by the node it's in. */
  rightToLeft: Array<{ path: string; text: string }>;
}

/**
 * A letter of a script written right to left, which an image draws left to right, its letters reversed: Hebrew,
 * Arabic, Syriac, Thaana, N'Ko and the others in their blocks, and those past U+FFFF that Unicode keeps for scripts
 * written right to left (U+10800 to U+10FFF: Phoenician, Imperial Aramaic, Kharoshthi and others; U+1E800 to U+1EFFF:
 * Adlam, Mende Kikakui and Arabic's mathematical letters). Letters only: not their digits, which run left to right,
 * nor the punctuation and the invisible marks a number is written with (Arabic's comma, percent sign and separators,
 * and the Arabic letter mark Intl.NumberFormat puts before a sign).
 */
export const RIGHT_TO_LEFT = /(?=\p{L})[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

const TAG_LIKE = /\{\{[^}]*\}\}|\{%[^%]*%\}|\*\|[A-Za-z0-9_:]+\|\*|%%[^%\s]+%%/;

function contents(node: Node, path: string, out: Contents = { words: 0, links: [], mergeTags: [], tagLike: [], rightToLeft: [] }): Contents {
  if (node.type === "Link" || node.type === "Button") out.links.push(path);
  if (node.type === "MergeTag") out.mergeTags.push(path);
  // What a picture draws from props, as the drawer reads it (drawnText): an Html block's text, a Video's title ("Video"
  // where it has none). Words as any text's: the same alt, background and merge tag checks.
  const drawn = node.type === "Html" ? htmlText({ props: node.props ?? {} }) : node.type === "Video" ? String(node.props?.title ?? "Video") : "";
  out.words += drawn.split(/\s+/).filter(Boolean).length;
  if (TAG_LIKE.test(drawn)) out.tagLike.push(path);
  let backwards = RIGHT_TO_LEFT.test(drawn);
  if (backwards) out.rightToLeft.push({ path, text: drawn });
  node.children?.forEach((child, index) => {
    const at = `${path}.children[${index}]`;
    if (isNode(child)) contents(child, at, out);
    else if (typeof child === "string") {
      out.words += child.split(/\s+/).filter(Boolean).length;
      if (TAG_LIKE.test(child)) out.tagLike.push(at);
      // Said once for each node, at the node.
      if (!backwards && RIGHT_TO_LEFT.test(child)) {
        backwards = true;
        out.rightToLeft.push({ path, text: child });
      }
    }
  });
  return out;
}

/** Whether a background color shows: not "transparent", nor one wholly see-through (as read, rgba(r, g, b, 0)). */
const shows = (color: Json | undefined) => color !== undefined && color !== "transparent" && !/^rgba\(.*,\s*0(?:\.0+)?\s*\)$/i.test(String(color));

/** More words than this in a Canvas in an Email is body copy, which is best as Text (it shows with images off). */
const BODY_COPY_WORDS = 30;

/** A picture as a wider template's render has it at a place: what a part drawn on its own links there (PartOptions). */
export type PlacedPicture = Pick<Picture, "name" | "hash" | "src">;

/**
 * Each Canvas in an Email, and each Svg there not in a Canvas, cut out as a picture and put back as an Image of its file
 * (under `assets.baseUrl`, or where `assets.url` says; a name alone where there's no `assets`, as for validate()). The
 * document's nodes are replaced where they are; `paths` gives each Image its Canvas's place in the template. What the
 * checks say of each is in `diagnostics`, at its places in the template. `placed` gives one the wider template's
 * picture at its place, as laid out, where it gives one.
 */
export function cutOutPictures(document: ElementsDocument, registry: Registry, paths: TemplatePaths, assets?: EmailAssets, theme?: ElementsDocument["theme"], placed?: (laidOut: string) => PlacedPicture | undefined): { pictures: Picture[]; diagnostics: Diagnostic[] } {
  const pictures: Picture[] = [];
  const diagnostics: Diagnostic[] = [];
  const root = document.root;
  if (root.type !== "Email") return { pictures, diagnostics };
  // Each picture's address, by its hash: url is asked once for each, so the same picture links one address.
  const addresses = new Map<string, string>();
  const address = (picture: EmailPicture & { name: string }): { src: string } | { problem: string } => {
    if (!assets) return { src: picture.name };
    if (assets.url === undefined) return { src: pictureUrl(assets.baseUrl, picture.name) };
    const known = addresses.get(picture.hash);
    if (known !== undefined) return { src: known };
    // What it's given is frozen, its document too (the one drawn): what the host does with it changes nothing here.
    const { name: _name, ...shown } = picture;
    const given = assets.url(Object.freeze(shown));
    if (typeof given !== "string") {
      // JSON writes a URL object as its address, and a promise as {}.
      const kind = Object.prototype.toString.call(given).slice(8, -1);
      return { problem: `assets.url gave ${kind === "URL" ? "a URL object (return its href)" : kind === "Promise" ? "a promise (render() doesn't wait)" : JSON.stringify(given) ?? typeof given}, not a string, for this picture` };
    }
    const read = asset().parse(given);
    if (!read.ok || badPictureAddress(String(read.value))) return { problem: `assets.url gave ${JSON.stringify(given)} for this picture, which isn't an image URL Elements will write: an http or https URL (with // after its scheme), a blob: URL or a path (the Unlayer builder can't load either), or a data:image URI` };
    const src = String(read.value);
    addresses.set(picture.hash, src);
    return { src };
  };
  // Each picture's Image, as the pictures are (none for one a wider template's render gave).
  const images: Array<Node | undefined> = [];
  // Places as the document is now: a Canvas's inside is reported where it is in the template.
  const templatePath = templatePathsOf(document, paths);
  const rootFonts = Array.isArray(root.props?.fonts) ? (root.props!.fonts as Json[]) : [];

  const report = (diagnostic: Omit<Diagnostic, "path"> & { at: string }, nodeId?: string) => {
    const { at, ...rest } = diagnostic;
    diagnostics.push({ ...rest, path: templatePath(at), ...(nodeId ? { nodeId } : {}) });
  };

  /**
   * The text a node gives what's in it, as the resolver works it out (passedText): a picture's text starts from its
   * place's. A Link's is its words', not a picture's: it gives what it's given.
   */
  const passed = (node: Node, given: ResolvedText | undefined): ResolvedText => (node.type === "Link" && given ? given : passedText(node, registry, given));

  const cut = (node: Node, at: string, inherited: ResolvedText, dir: Json | undefined): Node => {
    const svg = node.type === "Svg";
    let width: number;
    let height: number;
    let canvas: Node;
    if (svg) {
      const box = svgBox(node);
      // Drawn on whole pixels: a fraction of one rounds up. One of no size draws nothing: an Image hidden everywhere
      // keeps its place, so what's after it is where it was (the builder finds each block by its place).
      if (!(box.width > 0) || !(box.height > 0)) {
        const none: Node = { type: "Image", props: { src: "", alt: "" }, hidden: { mobile: true, desktop: true } };
        paths.set(none, paths.get(node) ?? at);
        return none;
      }
      width = Math.ceil(box.width);
      height = Math.ceil(box.height);
      const { id: _, hidden: __, field: ___, mobile: ____, displayCondition: _____, style, props: given, ...rest } = node;
      const { flex: _f, ...own } = (style ?? {}) as Record<string, Json>;
      // It draws shapes, no text: the text styles, language and fonts around it, and its title (its alt), change
      // nothing in its picture, so they're not in it (nor in its file's name).
      const { title: _t, ...drawn } = (given ?? {}) as Record<string, Json>;
      canvas = { type: "Canvas", props: { width, height }, children: [{ ...rest, props: drawn, ...(Object.keys(own).length ? { style: own } : {}) }] };
    } else {
      // Drawn on whole pixels, as an Svg is: its file, its PNG, its Image and the builder's all say one size.
      width = Math.ceil(toPx(node.props?.width ?? 1200, null) ?? 1200);
      height = Math.ceil(toPx(node.props?.height ?? 630, null) ?? 630);
      const { id: _, hidden: __, field: ___, mobile: ____, displayCondition: _____, ...rest } = node;
      const { alt: _alt, ...props } = (node.props ?? {}) as Record<string, Json>;
      // Its place in a Row (a custom element's flex, put on what it renders) is its Image's, not its picture's.
      const { flex: _flex, ...own } = (node.style ?? {}) as Record<string, Json>;
      // Its own direction sets where its text starts, unless it's aligned (as the resolver does, in place).
      const text = directed(inherited, node.props?.dir, own.textAlign);
      canvas = { ...rest, props: { ...props, width, height }, style: { ...stylesOfText(text), ...own } };
    }
    // A Canvas's direction, language and fonts as where it is (a Row's direction, the Email's), under its own.
    const props = canvas.props as Record<string, Json>;
    if (!svg) {
      if (props.dir === undefined && dir !== undefined) props.dir = dir;
      for (const key of FROM_ROOT) if (props[key] === undefined && root.props?.[key] !== undefined) props[key] = root.props[key]!;
      const fonts = [...(Array.isArray(props.fonts) ? (props.fonts as Json[]) : []), ...rootFonts];
      if (fonts.length) props.fonts = fonts;
      else delete props.fonts;
    }

    // Read as the template was: with its theme (what's left of it in the nodes is read against it), merged already.
    // One copy, frozen: hashed, named, given to assets.url, returned to draw and drawn, all the same data.
    const cutOut: ElementsDocument = frozenCopy({ root: canvas, ...(theme !== undefined ? { theme } : {}), merged: true });
    // A part drawn on its own (the builder's HTML blocks) links the picture the wider template's render has here.
    const given = placed?.(at);
    const name = given?.name ?? pictureName(cutOut, assets?.draw);
    const hash = given?.hash ?? pictureHash(cutOut);
    // The cut-out's paths: its root is the Canvas (an Svg's is the Svg, its only child).
    const ownFonts = !svg && Array.isArray(node.props?.fonts) ? (node.props!.fonts as Json[]).length : 0;
    const inside = (path: string) => {
      // Its fonts are its own, then the Email's: one of the Email's is said where the Email gives it.
      const font = /^root\.props\.fonts(?:\[(\d+)\](.*))?$/.exec(path);
      if (font && (font[1] === undefined ? !ownFonts : Number(font[1]) >= ownFonts)) return font[1] === undefined ? path : `root.props.fonts[${Number(font[1]) - ownFonts}]${font[2]}`;
      if (!svg) return path === "root" || path.startsWith("root.") || path.startsWith("root[") ? `${at}${path.slice(4)}` : at;
      return path.startsWith("root.children[0]") ? `${at}${path.slice("root.children[0]".length)}` : at;
    };
    // Its address is given after the walk, in the template's order (linkPictures).
    pictures.push({ hash, width, height, path: templatePath(at), ...(node.id ? { nodeId: node.id } : {}), document: cutOut, name, src: given?.src ?? name, laidOut: at, at: (path) => templatePath(inside(path)) });

    // What a picture can't do, said where it is: its own styles' declared limits in an email (an Svg's share of a Row),
    // as the support pass says them of what's laid out (what's in it is checked as the Canvas it is).
    const declared = new Diagnostics();
    const definition = registry.get(node.type);
    for (const [key, value] of Object.entries(node.style ?? {})) {
      const spec = (definition?.style as Record<string, { support?: { email?: Parameters<typeof reportDeclared>[5] } }> | undefined)?.[key];
      reportDeclared(declared, { type: node.type, ...(node.id ? { id: node.id } : {}), props: (node.props ?? {}) as Record<string, Json>, style: (node.style ?? {}) as Record<string, Json> }, `${at}.style.${key}`, key, value as Json, spec?.support?.email, "email");
    }
    for (const diagnostic of declared.list) diagnostics.push({ ...diagnostic, path: templatePath(diagnostic.path) });
    for (const key of Object.keys(node.mobile ?? {})) {
      report({ code: "email/canvas-mobile", severity: "warning", message: `A ${node.type}'s phone styles aren't drawn: its picture is the same on phones (shrunk to fit)`, fix: "leave its mobile styles out", at: `${at}.mobile.${key}` }, node.id);
    }
    const found = contents(node, at);
    const kind = node.type;
    const alt = svg ? (node.props?.title as string | undefined) : (node.props?.alt as string | undefined);
    const background = svg ? (node.style as Record<string, Json> | undefined)?.backgroundColor : (canvas.style as Record<string, Json>).backgroundColor;
    for (const path of found.mergeTags) {
      report({ code: "email/canvas-merge-tag", severity: "error", message: `A MergeTag in a ${kind} is drawn into its picture as written: the sending service can't fill it in`, fix: "put the MergeTag in a Text beside or over the picture", at: path }, node.id);
    }
    for (const path of found.tagLike) {
      report({ code: "email/canvas-merge-tag", severity: "warning", message: `This text in a ${kind} reads as a merge tag: it's drawn into the picture as written, and the sending service can't fill it in`, fix: "put it in a Text beside or over the picture", at: path }, node.id);
    }
    for (const { path, text } of found.rightToLeft) {
      report({ code: "image/direction", severity: "error", message: `"${text.trim().slice(0, 40)}" is in a script written right to left, which a picture draws left to right, its letters reversed`, fix: "put that text in a Text beside or over the picture", at: path }, node.id);
    }
    for (const path of found.links) {
      report({ code: "email/canvas-link", severity: "warning", message: `A link in a ${kind} is drawn into its picture: it can't be clicked`, fix: `put the ${kind} in a Link, so the picture links there`, at: path }, node.id);
    }
    if (found.words > 0 && !alt?.trim()) {
      report({ code: "email/canvas-alt", severity: "warning", message: `This ${kind} has text, and no ${svg ? "title" : "alt"}: where images don't load (classic Outlook doesn't, by default) and for screen readers, its text is lost`, fix: `give it ${svg ? "a title" : "alt"} that says what it says`, at }, node.id);
    }
    if (found.words > 0 && !shows(background)) {
      report({ code: "email/canvas-background", severity: "warning", message: `This ${kind} has text and no background: its picture is transparent, and in a dark mode its text can be dark on dark`, fix: "give it a backgroundColor", at }, node.id);
    }
    if (found.words > BODY_COPY_WORDS) {
      report({ code: "email/canvas-text", severity: "info", message: `This ${kind} holds ${found.words} words: in a picture, text doesn't show where images don't load, can't be selected or found, and scores worse with spam filters`, fix: "keep body copy in Text, and the picture for what it draws", at }, node.id);
    }

    // Its background is in its picture. The Image takes it too, for where images don't load, only where it shows the
    // same under the picture: an opaque color and square corners. A see-through one shows twice (darker), and a
    // rounded picture's corners would show it square.
    const rounded = Number((svg ? node.style : canvas.style)?.borderRadius ?? 0) !== 0;
    const underneath = typeof background === "string" && opaqueRgb(background) !== undefined && !rounded ? background : undefined;
    const image: Node = {
      ...(node.id ? { id: node.id } : {}),
      type: "Image",
      props: { src: { src: given?.src ?? name, width, height }, alt: alt ?? "" },
      style: {
        width,
        // A Canvas's place in a Row (an Svg's flex isn't drawn: it's as wide as its drawing, and said so).
        ...(!svg && node.style?.flex !== undefined ? { flex: node.style.flex } : {}),
        ...(underneath !== undefined ? { backgroundColor: underneath } : {}),
      },
      ...(node.hidden ? { hidden: node.hidden } : {}),
      // The service's tags go around the Image and its alt: they're no part of its picture.
      ...(node.displayCondition ? { displayCondition: node.displayCondition } : {}),
    };
    paths.set(image, paths.get(node) ?? at);
    images.push(given ? undefined : image);
    return image;
  };

  const visit = (node: Node, at: string, inherited: ResolvedText | undefined, around: Json | undefined) => {
    const passes = passed(node, inherited);
    // A Row's direction is what's in it's (as the root's is), unless that sets its own.
    const dir = node !== root && node.props?.dir !== undefined ? node.props.dir : around;
    if (!node.children) return;
    for (let index = node.children.length - 1; index >= 0; index--) {
      const child = node.children[index];
      if (!isNode(child)) continue;
      const path = `${at}.children[${index}]`;
      if (child.type === "Canvas" || child.type === "Svg") node.children[index] = cut(child, path, passes, dir);
      else visit(child, path, passes, dir);
    }
  };

  visit(root, "root", undefined, undefined);
  // In the template's order.
  pictures.reverse();
  images.reverse();
  // Each linked where `assets` says, in the template's order (one a wider template's render gave keeps its address).
  pictures.forEach((picture, index) => {
    const image = images[index];
    if (!image) return;
    const { laidOut: _laidOut, at: _at, src: _src, ...own } = picture;
    const linked = address(own);
    if ("problem" in linked) diagnostics.push(optionError(linked.problem, picture.path));
    else (image.props!.src as { src: string }).src = picture.src = linked.src;
  });
  return { pictures, diagnostics };
}
