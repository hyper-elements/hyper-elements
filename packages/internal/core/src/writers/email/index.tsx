/**
 * Email HTML from a laid-out template. Email clients are the hard target:
 * classic Outlook lays out with Word (no flexbox, no sizes on divs, no
 * padding on inline elements), and Gmail drops `<style>` for some accounts.
 * So:
 *
 * 1. Right without `<style>`: layout at desktop width, colors, fonts, sizes
 *    and spacing are inline. The stylesheet only adds phone overrides,
 *    hiding, hover and client resets.
 * 2. Widths are the resolver's, in px: Word sizes tables, cells and images by
 *    their attributes and ignores the sizes of divs.
 * 3. Tables for layout (`role="presentation"`, no spacing or borders),
 *    spacing as cell padding, never margins.
 * 4. Outlook-only markup only inside `<!--[if mso]>`.
 *
 * Each component is written by its own file here (Button.tsx, Row.tsx, …), in
 * JSX that writes strings (../jsx.ts), from one props object (context.ts);
 * `markup.tsx`, `layout.tsx` and `styles.tsx` are what they share. What email
 * can't do as asked is found in one pass (support.ts).
 *
 * What the editor's email has, which has a record in real inboxes, it has too: the document's doctype and head, the
 * `border-collapse` reset, and a table of the content's width that only Outlook reads.
 *
 * Choices measured against captures of real classic Outlook: a 100% table with a px `max-width` is that width in
 * Word, so a box with its own width is `width="100%" style="max-width:…"`,
 * fluid elsewhere; a cell's width includes its padding; line heights are px
 * with `mso-line-height-rule: exactly` (Word drops unitless ones). Buttons
 * are tables, not VML: Word draws a VML button's label in its own font,
 * wrapped inside the shape's fixed size.
 */
import { Diagnostics, type Diagnostic } from "../../diagnostics";
import type { ResolvedDocument, ResolvedNode } from "../../resolve";
import { Fragment, h, raw, withStylesheet, type Html } from "../jsx";
import { blockMapOf, markBlock, withBlockMarks, writeMarked, type BlockMap, type BlockMarks } from "../shared/block-map";
import { utf8Bytes } from "../shared/bytes";
import { Stylesheet } from "../shared/classes";
import { attrs, css, escapeText, inheritedText, mobileTextOf, styleAttr, type PhoneText } from "../shared/css";
import { fontFaces, fontStylesheets } from "../shared/fonts";
import { displayCondition, emailPhoneWidth, emailWidth, shown, type EmailOptions, type Props, type Component } from "./context";
import type { PartOptions } from "../shared/part";
import { roomIn, type Room } from "../shared/proportion";
import { Button } from "./Button";
import { Column } from "./Column";
import { Divider } from "./Divider";
import { Email } from "./Email";
import { Heading } from "./Heading";
import { HtmlBlock } from "./Html";
import { Image } from "./Image";
import { LineBreak } from "./LineBreak";
import { Link } from "./Link";
import { List } from "./List";
import { ListItem } from "./ListItem";
import { MergeTag } from "./MergeTag";
import { Text } from "./Text";
import { Row } from "./Row";
import { Layer } from "./Layer";
import { Section } from "./Section";
import { Span } from "./Span";
import { Table } from "./Table";
import { TableCell } from "./TableCell";
import { TableRow } from "./TableRow";
import { Video } from "./Video";
import { asWritten, phoneRun, phoneText, writesLine } from "./styles";
import { relativeSize } from "../../kinds";

export type { EmailOptions } from "./context";

/** The components, by where they go: in a stack or a Row, or inside text. (The root, `Email`, is called on its own.) */
const BLOCKS: Record<string, Component> = {
  Section,
  Row,
  Layer,
  Column,
  Text,
  Heading,
  Button,
  Link,
  Image,
  Divider,
  List,
  ListItem,
  Table,
  TableRow,
  TableCell,
  Video,
  Html: HtmlBlock,
};
const INLINES: Record<string, Component> = {
  Span,
  Link,
  Image,
  LineBreak,
  MergeTag,
};

/** Where a node is written: its parent, whether it fills its cell, the phone text styles it inherits, inside text or not. */
interface Place {
  parent: ResolvedNode;
  fill: boolean;
  mobile: PhoneText;
  inline: boolean;
  /** The width there is in its parent. */
  room: Room;
  /** Inside raised or lowered text with no line height, where none has been set since. */
  flat?: boolean;
  /** The parent's text runs right to left. */
  rtl: boolean;
  /** `false`: the parent writes its display condition. */
  condition?: false;
  /** Inside a Span with `whiteSpace: "pre-wrap"`: its text's spaces and line breaks are written to show as they are. */
  preWrap?: boolean;
}

/** What a node's component gets. */
function propsOf(node: ResolvedNode, place: Place, options: EmailOptions & PartOptions): Props {
  const mobileText = mobileTextOf(node, place.mobile, place.parent);
  // Inside text, CSS carries the text's phone styles down to its runs: a run writes only its own. A size relative to
  // the text's is written in px, so it's the run's own on phones too.
  const ownText = mobileTextOf(node, {});
  if (mobileText.fontSize !== undefined && (relativeSize(node.style.fontSize) !== undefined || relativeSize(node.mobile?.fontSize) !== undefined)) ownText.fontSize = mobileText.fontSize;
  const rtl = node.props.dir === "rtl" || (place.rtl && node.props.dir !== "ltr");
  const flat = place.inline && !!place.flat;
  const raised = node.style.verticalAlign === "super" || node.style.verticalAlign === "sub";
  const flatInside = place.inline && (raised && node.style.lineHeight === undefined ? true : flat && !writesLine(node, place.parent, flat));
  const preWrap = node.style.whiteSpace === undefined ? !!place.preWrap : node.style.whiteSpace === "pre-wrap";
  const inside = roomIn(node, place.parent, place.room);
  const render: Props["render"] = (child, how = {}) => write(child, { parent: node, fill: how.fill ?? false, mobile: mobileText, inline: how.inline ?? false, room: inside, flat: flatInside, rtl, condition: how.condition, preWrap }, options);
  return {
    node,
    style: node.style,
    mobile: node.mobile ?? {},
    parent: place.parent,
    inherited: inheritedText(node, place.parent.text, place.mobile),
    fill: place.fill,
    inline: place.inline,
    room: place.room,
    flat,
    phoneText: place.inline ? phoneRun(node, ownText, mobileText, place.parent, place.mobile, flat) : phoneText(node, mobileText),
    phoneTextOf: (child) => phoneText(child, mobileTextOf(child, mobileText, node)),
    text: () => <>{node.children.map((child) => (typeof child !== "string" ? render(child, { inline: true }) : preWrap ? asWritten(child) : child))}</>,
    rtl,
    render,
    options,
  };
}

/**
 * What writes no element of its own, so has no place in the block map: a line break; a merge tag (its markup is the
 * template's), but where it has an id, the span that has it.
 */
const unmapped = (node: ResolvedNode) => node.type === "LineBreak" || (node.type === "MergeTag" && !node.id);
/** What marks its own block, on the element its id is on: a Section's cell, not its row. */
const MARKS_ITSELF = new Set(["Section"]);

function write(node: ResolvedNode, place: Place, options: EmailOptions & PartOptions): Html {
  if (place.inline) {
    if (!shown(node)) return raw("");
    const component = INLINES[node.type];
    if (!component) throw new Error(`[Elements] The email exporter can't render a ${node.type} inside text`);
    const html = component(propsOf(node, place, options));
    return unmapped(node) ? html : markBlock(html, node);
  }
  const component = BLOCKS[node.type];
  if (!component) throw new Error(`[Elements] The email exporter can't render a ${node.type} here (in a ${place.parent.type})`);
  const own = component(propsOf(node, place, options));
  const html = MARKS_ITSELF.has(node.type) ? own : markBlock(own, node);
  // A Section writes its own, around the row of the body table it is (text can't go between rows).
  return place.condition === false || node.type === "Section" ? html : displayCondition(node, html);
}

export interface EmailHtml {
  /** The whole email, from `<!DOCTYPE html>`. */
  html: string;
  /** What goes in `<head>`: meta tags, Outlook's settings, the title, the stylesheet. */
  head: string;
  /** What goes in `<body>`: the preview text and the email. */
  body: string;
  /** The `<body>`'s own style. */
  bodyStyle: string;
  /** The `<style>` text it wrote (its resets and rules), for a plugin's checkOutput (Gmail reads 16 KB of a `<style>`). */
  stylesheet: string;
  /** What only the written email shows. None today: email clients' size limits are the email-clients plugin's (checkOutput). */
  diagnostics: Diagnostic[];
  /** With `blockMap`, where each block is in `html`. */
  blocks?: BlockMap;
}

export { EMAIL_PHONE_MARGIN } from "./context";

export function renderEmail(resolved: ResolvedDocument, options: EmailOptions & PartOptions & { blockMap?: boolean } = {}): EmailHtml {
  const root = resolved.root;
  // What email can't do as asked is found before writing (prepareTemplate: emailSupport); here, only what needs the written
  // email (nothing today: email clients' size limits are the email-clients plugin's checkOutput).
  const d = new Diagnostics();
  const fonts = fontFaces(root, { swap: false });
  const fontLinks = fontStylesheets(root);
  const fontHead = fontLinks.map((href) => `<link${attrs({ rel: "stylesheet", href })}>`).join("") + (fonts.length ? `<style>${fonts.join("")}</style>` : "");
  const width = emailWidth(root);
  const phone = emailPhoneWidth(width, options);
  const background = root.style.backgroundColor as string | undefined;
  const lang = root.props.lang as string | undefined;
  const dir = root.props.dir as string | undefined;
  const title = typeof root.props.title === "string" ? root.props.title : undefined;
  const preview = typeof root.props.previewText === "string" && root.props.previewText ? root.props.previewText : undefined;
  // Gmail drops <html>'s attributes and <body>: the root's id, language, direction and background are kept on the
  // email's own box too, which is the root's block. A word too long for its line (a long link) breaks onto the next
  // rather than widening the email past a phone's screen: in a table cell too, whose width its longest word would set
  // (word-break: break-word, as legacy's cells have it).
  const opening = `<div${attrs({ id: root.id, role: "article", "aria-roledescription": "email", "aria-label": title, lang, dir })}${styleAttr([["background-color", background], ["overflow-wrap", "break-word"], ["word-break", "break-word"]])}>`;

  const write = (marks: BlockMarks | null) => {
    const sheet = new Stylesheet(options.classPrefix);
    const markup = withStylesheet(sheet, () =>
      withBlockMarks(marks, () => String(markBlock(raw(`${opening}${String(Email(propsOf(root, { parent: root, fill: false, mobile: {}, inline: false, room: { desktop: root.width, taken: 0, phones: phone >= width ? phone : undefined }, rtl: false }, options)))}</div>`), root)))
    );
    return { sheet, markup };
  };
  // With a block map, written with marks (again with another pair where the template's text holds one), which come out again.
  const { written, found } = writeMarked(options.blockMap, write, "email");
  const { sheet, markup: email } = written;

  const resets =
    "table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;border-collapse:collapse}img{-ms-interpolation-mode:bicubic}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}";
  const phoneQuery = `@media (max-width: ${phone}px)`;
  const stylesheet = resets + sheet.css(phoneQuery, `@media (min-width: ${phone + 1}px)`, options.hideBelow ? `@media (max-width: ${options.hideBelow}px)` : phoneQuery);
  const head = [
    '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="x-apple-disable-message-reformatting">',
    '<!--[if !mso]><!--><meta http-equiv="X-UA-Compatible" content="IE=edge"><!--<![endif]-->',
    '<meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">',
    '<meta name="color-scheme" content="light">',
    '<meta name="supported-color-schemes" content="light">',
    "<!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->",
    title !== undefined ? `<title>${escapeText(title)}</title>` : "",
    // Web fonts where classic Outlook doesn't read them: it then draws the next font in each stack (seen in captures of it), where a face it can't load could leave it a default.
    fontHead ? `<!--[if !mso]><!-->${fontHead}<!--<![endif]-->` : "",
    `<style>${stylesheet}</style>`,
  ].join("");

  // Preview text: shown after the subject in inbox lists, hidden in the email; the filler keeps
  // clients from adding the email's first words after it. `data-skip-in-text` marks it as the preview for tools that
  // read the HTML (React Email's and today's components mark theirs so; plain text made from the HTML leaves it out).
  const preheader = preview
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all" aria-hidden="true" data-skip-in-text="true">${escapeText(preview)}${"&#847;&zwnj;&nbsp;".repeat(30)}</div>`
    : "";
  const body = `${preheader}${email}`;
  const bodyDeclarations: Array<[string, string | undefined]> = [
    ["margin", "0"],
    ["padding", "0"],
    ["-webkit-text-size-adjust", "100%"],
    ["background-color", background],
  ];
  const bodyStyle = css(bodyDeclarations);
  const shell =
    `<!DOCTYPE HTML PUBLIC "-//W3C//DTD XHTML 1.0 Transitional //EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html${attrs({ lang, dir, xmlns: "http://www.w3.org/1999/xhtml", "xmlns:v": "urn:schemas-microsoft-com:vml", "xmlns:o": "urn:schemas-microsoft-com:office:office" })}>` +
    `<head>${head}</head><body${styleAttr(bodyDeclarations)}>`;
  const html = `${shell}${body}</body></html>`;

  return { html, head, body, bodyStyle, stylesheet, diagnostics: d.list, ...(found ? { blocks: blockMapOf(resolved, found, email, utf8Bytes(shell + preheader)) } : {}) };
}
