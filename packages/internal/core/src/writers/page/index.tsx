/**
 * Page HTML (`<Page>`) from a laid-out template: one element per node, its
 * styles inline, flexbox for the root, Rows and Columns. The only stylesheet
 * is what inline styles can't do: phone overrides, hiding, hover, and fonts.
 *
 * Each component is written by its own file here (Button.tsx, Row.tsx, …), in
 * JSX that writes strings (../jsx.ts), from one props object (context.ts);
 * `layout.tsx` and `styles.tsx` are what they share.
 */
import type { Diagnostic } from "../../diagnostics";
import { holdsBlocks, type ResolvedDocument, type ResolvedNode } from "../../resolve";
import { Fragment, h, Html, withStylesheet } from "../jsx";
import { blockMapOf, markBlock, withBlockMarks, writeMarked, type BlockMap, type BlockMarks } from "../shared/block-map";
import { utf8Bytes } from "../shared/bytes";
import { Stylesheet } from "../shared/classes";
import { attrs, css, escapeAttr, escapeText, inheritedText, mobileTextOf, styleAttr, type Declarations, type PhoneText } from "../shared/css";
import { pageDeclarations } from "../../css-serialize";
import { fontFaces } from "../shared/fonts";
import { isNode, type PageOptions, type Props, type Component } from "./context";
import type { PartOptions } from "../shared/part";
import { alignSelf, inRow, layerPlacement, pageLayout, rowPlacement } from "./layout";
import { Box } from "./Box";
import { classesFor } from "./styles";
import { Button } from "./Button";
import { Column } from "./Column";
import { Divider } from "./Divider";
import { Heading } from "./Heading";
import { HtmlBlock } from "./Html";
import { Image } from "./Image";
import { LineBreak } from "./LineBreak";
import { Link } from "./Link";
import { List } from "./List";
import { ListItem } from "./ListItem";
import { MergeTag } from "./MergeTag";
import { Page } from "./Page";
import { Text } from "./Text";
import { Row } from "./Row";
import { Layer } from "./Layer";
import { Document, documentCss } from "./Document";
import { PageNumber } from "./PageNumber";
import { Canvas } from "./Canvas";
import { Svg } from "./Svg";
import { Section } from "./Section";
import { Span } from "./Span";
import { Table } from "./Table";
import { TableCell } from "./TableCell";
import { TableRow } from "./TableRow";
import { Video } from "./Video";

export type { PageOptions } from "./context";

export interface PageHtml {
  /** The whole document, from `<!DOCTYPE html>`. */
  html: string;
  /** What goes in `<head>`: meta tags, the title, the stylesheet. */
  head: string;
  /** What goes in `<body>`. */
  body: string;
  /** The `<body>`'s own style (the window's background), for a page that embeds `body`. */
  bodyStyle: string;
  /** With `blockMap`, where each block is in `html`. */
  blocks?: BlockMap;
}

/** At and below this window width a Page is on a phone, unless its `breakpoints` say otherwise. */
export const PAGE_PHONE_WIDTH = 480;

/** The window width at and below which a Page's phone styles apply: its `breakpoints.mobile`, or 480. */
export function pagePhoneWidth(root: ResolvedNode): number {
  const mobile = (root.props.breakpoints as { mobile?: number } | undefined)?.mobile;
  return typeof mobile === "number" ? mobile : PAGE_PHONE_WIDTH;
}

/** A Page whose phone width is at or above its content width: its phone styles apply to windows the content fills. */
export function pageBreakpoints(root: ResolvedNode): Diagnostic[] {
  const mobile = (root.props.breakpoints as { mobile?: number } | undefined)?.mobile;
  const width = typeof root.props.width === "number" ? root.props.width : undefined;
  if (root.type !== "Page" || typeof mobile !== "number" || width === undefined || mobile < width) return [];
  return [
    {
      code: "page/phone-width",
      severity: "warning",
      message: `Its phone styles apply to every window up to ${mobile}px, wider than its ${width}px content: on those, the content is at its full width with its phone styles. Set breakpoints.mobile below ${width}`,
      path: "root.props.breakpoints",
    },
  ];
}

/** The components. (The root, `Page`, is called on its own.) */
const COMPONENTS: Record<string, Component> = {
  Section,
  Row,
  Column,
  Box,
  Layer,
  // A Document's header and footer, and a page, are stacks in their box.
  PageHeader: Column,
  PageFooter: Column,
  DocumentPage: Column,
  PageNumber,
  Svg,
  Text,
  Heading,
  Span,
  Link,
  Button,
  Image,
  Divider,
  LineBreak,
  MergeTag,
  List,
  ListItem,
  Table,
  TableRow,
  TableCell,
  Video,
  Html: HtmlBlock,
};

/** An Image, or a Link around Images only. */
const isPicture = (child: ResolvedNode | string): boolean => isNode(child) && (child.type === "Image" || (child.type === "Link" && child.children.every(isPicture)));

/** What a node is in: its parent, whose text runs right to left (`rtl`), the phone text styles above it (`above`), and whether that's a line of text (`inline`). */
interface Place {
  parent: ResolvedNode;
  rtl: boolean;
  above: PhoneText;
  inline: boolean;
}

/** What a node's component gets. `root`: the template's. */
function propsOf(node: ResolvedNode, place: Place, placement: Declarations, options: PageOptions & PartOptions, root: ResolvedNode): Props {
  const { parent } = place;
  const rtl = node.props.dir === "rtl" || (place.rtl && node.props.dir !== "ltr");
  // A Text holds a line, and a Link in one; a TableCell, or a Link on its own, where it has more than pictures, else blocks.
  const line = !!node.definition.children.text && ((node.type !== "Link" && node.type !== "TableCell") || place.inline || !node.children.every(isPicture));
  const above = mobileTextOf(node, place.above, parent);
  const render: Props["render"] = (child, childPlacement) => write(child, { parent: node, rtl, above, inline: line }, childPlacement, options, root);
  return {
    node,
    style: node.style,
    parent,
    inherited: inheritedText(node, parent.text, place.above),
    inline: place.inline,
    root,
    placement,
    classes: (pad) => classesFor(node, parent, place.above, pad),
    children: () => {
      // Text and the runs in it; else the nodes it lays out, each placed by its layout.
      if (node.definition.children.text && !holdsBlocks(node)) return <>{node.children.map((child) => (typeof child === "string" ? child : render(child, [])))}</>;
      const placeOf = (child: ResolvedNode): Declarations => {
        // A flex row or a grid its page styles make it: each child keeps no width from its longest word (Decision 7), and
        // in a flex row its `flex` share is CSS's `<n> 1 0%` ("none": its own size), as in a Row.
        // A Row whose page styles make it a grid or a column places its children as any container does.
        const layout = pageLayout(node);
        const row = inRow(node);
        if (layout && !row) {
          const share = child.style.flex;
          const flex: Declarations = layout !== "flex" || share === undefined ? [] : share === "none" || share === 0 ? [["flex", "0 0 auto"]] : [["flex", `${share} 1 0%`]];
          return [...flex, ...(child.style.minWidth === undefined ? ([["min-width", "0"]] as Declarations) : [])];
        }
        const own = row ? rowPlacement(child, node) : node.type === "Layer" ? layerPlacement(child) : alignSelf(child, node, rtl);
        return (node.type === "Box" || node.type === "Row") && !row && child.style.minWidth === undefined && !own.some(([property]) => property === "min-width") ? [...own, ["min-width", "0"]] : own;
      };
      return <>{node.children.filter(isNode).map((child) => render(child, placeOf(child)))}</>;
    },
    rtl,
    render,
    options,
  };
}

/**
 * What writes no element of its own, so has no place in the block map: a line break; a merge tag (its markup is the
 * template's) and a page number, but where it has an id, the span that has it.
 */
const unmapped = (node: ResolvedNode) => node.type === "LineBreak" || ((node.type === "MergeTag" || node.type === "PageNumber") && !node.id);

function write(node: ResolvedNode, place: Place, placement: Declarations, options: PageOptions & PartOptions, root: ResolvedNode): Html {
  const component = COMPONENTS[node.type];
  if (!component) throw new Error(`[Elements] The page exporter can't render a ${node.type}`);
  // Page styles first, in the element's opening tag as written; then its block mark, just after the tag name.
  const html = withPageStyles(component(propsOf(node, place, placement, options, root)), node);
  return unmapped(node) ? html : markBlock(html, node);
}

/**
 * The node's element with its page styles (Decision 5) after its writer's own declarations, so that where the writer
 * also sets a CSS property (Column's display and flexDirection, Row's display) the authored value wins (Decision 7).
 */
function withPageStyles(element: Html, node: ResolvedNode): Html {
  const declarations = pageDeclarations(node.style, node.definition);
  if (!declarations.length) return element;
  const start = element.options.start ?? /^<[a-zA-Z][a-zA-Z0-9]*(?: [^\s="]+="[^"]*")*>/.exec(element.markup)?.[0];
  if (!start) throw new Error(`[Elements] A ${node.type}'s page styles go on its element`);
  // Its attributes in order, each a name and a double-quoted value with no quote in it (the writers escape every
  // value): only an attribute named style is its style, never text in another's value (an alt that says "style=").
  const tag = /^<[a-zA-Z][a-zA-Z0-9]*/.exec(start)![0];
  const attributes = [...start.slice(tag.length, -1).matchAll(/ ([^\s="]+)="([^"]*)"/g)].map(([, name, value]) => ({ name, value }));
  const text = escapeAttr(css(declarations));
  const own = attributes.find((attribute) => attribute.name === "style");
  if (own) own.value = `${own.value}${own.value ? ";" : ""}${text}`;
  else attributes.push({ name: "style", value: text });
  const styled = `${tag}${attributes.map(({ name, value }) => ` ${name}="${value}"`).join("")}>`;
  return new Html(styled + element.markup.slice(start.length), { ...element.options, ...(element.options.start ? { start: styled } : {}) });
}

export function renderPage(resolved: ResolvedDocument, options: PageOptions & PartOptions & { blockMap?: boolean } = {}): PageHtml {
  const root = resolved.root;
  const fonts = fontFaces(root, { swap: true });
  const document = root.type === "Document";
  const writer = document ? Document : root.type === "Canvas" ? Canvas : Page;
  const writeBody = (marks: BlockMarks | null) => {
    const sheet = new Stylesheet(options.classPrefix);
    const markup = withStylesheet(sheet, () => withBlockMarks(marks, () => String(markBlock(writer(propsOf(root, { parent: root, rtl: false, above: {}, inline: false }, [], options, root)), root))));
    return { sheet, markup };
  };
  // With a block map, written with marks (again with another pair where the template's text holds one), which come out again.
  const { written, found } = writeMarked(options.blockMap, writeBody, root.type === "Document" ? "document" : root.type === "Canvas" ? "canvas" : "page");
  const { sheet, markup: body } = written;

  // A Canvas and a Document are of a fixed size, whatever the window: no phone layout.
  const fixed = !root.definition.responsive;
  const phoneWidth = options.phoneBelow ?? pagePhoneWidth(root);
  // A desktop starts just past a phone, not a whole px wider: a window 480.5px wide (a scaled screen's) would be neither.
  const stylesheet = [...fonts, sheet.css(fixed ? null : `@media (max-width: ${phoneWidth}px)`, fixed ? null : `@media (min-width: ${phoneWidth}.02px)`), document ? documentCss(root) : ""].join("");
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    typeof root.props.title === "string" ? `<title>${escapeText(root.props.title)}</title>` : "",
    typeof root.props.description === "string" ? `<meta${attrs({ name: "description", content: root.props.description })}>` : "",
    stylesheet ? `<style>${stylesheet}</style>` : "",
  ].join("");
  // A Document's background is its pages', not the window's.
  const background = document ? undefined : (root.style.backgroundColor as string | undefined);
  const bodyStyle = css([
    ["margin", "0"],
    ["background-color", background],
  ]);
  const opening = `<!DOCTYPE html><html${attrs({ lang: root.props.lang as string | undefined, dir: root.props.dir as string | undefined })}><head>${head}</head><body${styleAttr([["margin", "0"], ["background-color", background]])}>`;
  const html = `${opening}${body}</body></html>`;
  return { html, head, body, bodyStyle, ...(found ? { blocks: blockMapOf(resolved, found, body, utf8Bytes(opening)) } : {}) };
}
