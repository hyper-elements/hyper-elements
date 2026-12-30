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
import type { ResolvedDocument, ResolvedNode } from "../../resolve";
import { Fragment, h, withStylesheet, type Html } from "../jsx";
import { blockMapOf, markBlock, withBlockMarks, writeMarked, type BlockMap, type BlockMarks } from "../shared/block-map";
import { utf8Bytes } from "../shared/bytes";
import { Stylesheet } from "../shared/classes";
import { attrs, css, escapeText, styleAttr, type Declarations } from "../shared/css";
import { fontFaces } from "../shared/fonts";
import { isNode, type PageOptions, type Props, type Component } from "./context";
import type { PartOptions } from "../shared/part";
import { alignSelf, layerPlacement, rowPlacement } from "./layout";
import { classesFor } from "./styles";
import { Button } from "./Button";
import { Column } from "./Column";
import { Divider } from "./Divider";
import { Heading } from "./Heading";
import { HtmlBlock } from "./Html";
import { Image } from "./Image";
import { inMeasuredFonts } from "./measured";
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

/** What a node's component gets. `root`: the template's. `inRtl`: its parent's text runs right to left. */
function propsOf(node: ResolvedNode, parent: ResolvedNode, placement: Declarations, options: PageOptions & PartOptions, root: ResolvedNode, inRtl = false): Props {
  const rtl = node.props.dir === "rtl" || (inRtl && node.props.dir !== "ltr");
  const render: Props["render"] = (child, childPlacement) => write(child, node, childPlacement, options, root, rtl);
  return {
    node,
    style: node.style,
    parent,
    root,
    placement,
    classes: (pad) => classesFor(node, parent, pad),
    children: () => {
      // Text and the runs in it; else the nodes it lays out, each placed by its layout.
      if (node.definition.children.text) return <>{node.children.map((child) => (typeof child === "string" ? child : render(child, [])))}</>;
      const place = (child: ResolvedNode) => (node.type === "Row" ? rowPlacement(child, node) : node.type === "Layer" ? layerPlacement(child) : alignSelf(child, node, rtl));
      return <>{node.children.filter(isNode).map((child) => render(child, place(child)))}</>;
    },
    rtl,
    render,
    options,
  };
}

/** What writes no element of its own, so has no place in the block map: a line break, a merge tag (its markup is the template's), a page number. */
const UNMAPPED = new Set(["LineBreak", "MergeTag", "PageNumber"]);

function write(node: ResolvedNode, parent: ResolvedNode, placement: Declarations, options: PageOptions & PartOptions, root: ResolvedNode, inRtl: boolean): Html {
  const component = COMPONENTS[node.type];
  if (!component) throw new Error(`[Elements] The page exporter can't render a ${node.type}`);
  // A part of a Document's block that goes on to the next page fills the rest of it (writers/page/flowed.ts).
  const placed: Declarations = node.fills ? [...placement, parent.type === "Row" ? ["align-self", "stretch"] : ["flex-grow", "1"]] : placement;
  const html = component(propsOf(node, parent, placed, options, root, inRtl));
  return UNMAPPED.has(node.type) ? html : markBlock(html, node);
}

export function renderPage(resolved: ResolvedDocument, options: PageOptions & PartOptions & { blockMap?: boolean } = {}): PageHtml {
  // Only a Document has a plan. Drawn from it, its text is in the fonts it was measured in.
  if (options.plan && resolved.root.type !== "Document") options = { ...options, plan: undefined };
  const root = options.plan ? inMeasuredFonts(resolved.root, options.plan) : resolved.root;
  const fonts = fontFaces(root, { swap: true });
  const document = root.type === "Document";
  const writer = document ? Document : root.type === "Canvas" ? Canvas : Page;
  const writeBody = (marks: BlockMarks | null) => {
    const sheet = new Stylesheet(options.classPrefix);
    const markup = withStylesheet(sheet, () => withBlockMarks(marks, () => String(markBlock(writer(propsOf(root, root, [], options, root)), root))));
    return { sheet, markup };
  };
  // With a block map, written with marks (again with another pair where the template's text holds one), which come out again.
  const { written, found } = writeMarked(options.blockMap, writeBody, root.type === "Document" ? "document" : root.type === "Canvas" ? "canvas" : "page");
  const { sheet, markup: body } = written;

  // A Canvas and a Document are of a fixed size, whatever the window: no phone layout.
  const fixed = !root.definition.responsive;
  const phoneWidth = options.phoneBelow ?? pagePhoneWidth(root);
  // A desktop starts just past a phone, not a whole px wider: a window 480.5px wide (a scaled screen's) would be neither.
  const stylesheet = [...fonts, sheet.css(fixed ? null : `@media (max-width: ${phoneWidth}px)`, fixed ? null : `@media (min-width: ${phoneWidth}.02px)`), document ? documentCss(root, options.plan !== undefined) : ""].join("");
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
