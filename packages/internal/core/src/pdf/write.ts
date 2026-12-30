/**
 * A laid-out Document as pages to draw (model.ts): a page for each of its pages (the paper's size, the margins, its
 * header, content and footer), then, where the engine finds a page's content runs past it, that content flowed onto the
 * pages after it (flowDocument(), flow.ts); and each block as a box, a block of text, an image, a
 * link or a drawing, at the width the resolver gave it, so the PDF is laid out as the print HTML is. No engine is
 * named here: an engine's adapter draws what this writes (react-pdf.tsx).
 */
import { assetParts, documentPages, htmlText, itemParts, linkParts, pageBox, rowSplits, videoParts, type Asset, type BorderSide, type LinkValue, type ResolvedNode } from "../index";
import { listIndent, resized } from "../resolve";
import { imageSize } from "./image-size";
import { flowPage, linedPart } from "./flow";
import { Painter } from "./paint";
import type { MeasuredPage, Plan, PlannedPage } from "../plan";
import { blocksOf, measure } from "./measure";
import { RIGHT_TO_LEFT } from "./runs";
import type { Block, DrawnDocument, Font, Page, Picture, ShownImage, PlacedPage, Run, Shape, Style } from "./model";
import { alignSelf, borderStyle, boxStyle, flex, pt, runStyle, textStyle } from "./styles";

export interface WriteContext {
  /** The families whose files are given, lowercased (what a stack's text is drawn in where it names one). */
  families: ReadonlySet<string>;
  /** The files of those families. */
  fonts: Font[];
  /** An image's source as a data URI (nothing is fetched), or undefined where there's none. */
  image(src: string): string | undefined;
  /** When the PDF says it was made. */
  date: Date;
}

/** A Video's thumbnail: its own, else a YouTube video's (derived from its URL), or undefined (a Vimeo video's isn't). */
export const thumbnailOf = (video: ResolvedNode): string | undefined =>
  video.props.thumbnail ? assetParts(video.props.thumbnail as Asset).src : videoParts(String(video.props.src))?.thumbnail;

const shown = (node: ResolvedNode) => !node.hidden?.desktop;
/** A transparent pixel: an image's room in a line, with nothing drawn in it. */
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
/** An image file's own size, where its header can be read (image-size.ts). */
const sized = (src: string): { size?: { width: number; height: number } } => {
  const size = imageSize(src);
  return size ? { size } : {};
};
const nodes = (node: ResolvedNode) => node.children.filter((child): child is ResolvedNode => typeof child !== "string" && shown(child));
const present = <T>(items: Array<T | undefined>): T[] => items.filter((item): item is T => item !== undefined);

/**
 * A Document's pages as written: each page its content, header and footer, numbered for the pages there are.
 * `reserve`: its page numbers written as the widest they get (each `reserve`, the count of pages a plan has), so
 * they're measured as tall as they're drawn on any page (a footer, or a text, that wraps once its count grows a
 * digit); the pages are then flowed (flowDocument()'s `reserve`), which numbers each as it's drawn. `numbered`: a
 * text's page numbers written as the page it's drawn on, by its path (flowDocument()'s too), so it's measured as wide
 * as it's drawn.
 */
export function writeDocument(root: ResolvedNode, context: WriteContext, reserve?: number, numbered?: ReadonlyMap<string, { number: number; total: number }>): DrawnDocument {
  const box = pageBox(root.props);
  const { pages, header, footer } = documentPages(root);
  const total = pages.length;
  const write = new Writer(context, root);
  write.numbered = numbered;
  return {
    title: root.props.title as string | undefined,
    lang: root.props.lang as string | undefined,
    date: context.date,
    fonts: context.fonts,
    pages: pages.map(({ page, children }, index): Page => {
      write.page = reserve === undefined ? { number: index + 1, total } : { number: reserve, total: reserve };
      const content = page ?? root;
      const margin = { top: pt(box.margin.top), right: pt(box.margin.right), bottom: pt(box.margin.bottom), left: pt(box.margin.left) };
      // The room inside the margins, as react-pdf works it out (the paper's height less them, in points), less a
      // thousandth: react-pdf warns that a box taller than the room can't wrap, and Yoga lays it out in 32-bit
      // floats (A4's 769.89 points is 769.8900146). The page box's contentHeight is a whole px (1027 for 1026.52).
      write.room = Math.floor((pt(box.height) - margin.bottom - margin.top - 0.001) * 1000) / 1000;
      return {
        width: pt(box.width),
        height: pt(box.height),
        margin,
        // Paper is white: a page with no background of its own paints one, as a viewer may show a page left
        // transparent as black (in dark mode), under text that's dark.
        background: (page?.style.backgroundColor ?? root.style.backgroundColor ?? "#ffffff") as string,
        contentHeight: write.room,
        header: header && write.block(header, root),
        content: present(children.filter(shown).map((child) => write.block(child, content))),
        gap: typeof content.style.gap === "number" ? pt(content.style.gap) : undefined,
        footer: footer && write.block(footer, root),
      };
    }),
  };
}

/**
 * A Document's pages flowed: each page's content that doesn't fit going on to pages of its own after it, with the
 * page's paper, margins and background, and its header and footer numbered for the pages there are now. From the
 * pages as written (`document`) and where the engine laid them out (`placed`), measured (plan.ts), planned (flow.ts)
 * and painted (paint.ts), with the Plan and what it was made from.
 */
export function flowDocument(root: ResolvedNode, context: WriteContext, document: DrawnDocument, placed: PlacedPage[], reserve?: number, texts?: ReadonlyMap<string, { number: number; total: number }>): { document: DrawnDocument; plan: Plan; measured: MeasuredPage[] } {
  const { planned, measured } = planPages(document, placed);
  const { header, footer } = documentPages(root);
  const write = new Writer(context, root);
  // One painter for each page as written: its blocks indexed once, however many pages it goes on to.
  const painters = new Map<number, Painter>();
  const pages = planned.map(({ from, parts }, index): Page => {
    const page = document.pages[from];
    let painter = painters.get(from);
    if (!painter) painters.set(from, (painter = new Painter(blocksOf(page))));
    write.page = { number: index + 1, total: planned.length };
    write.room = page.contentHeight;
    // Its content's page numbers too, as its header's: this page's, of the pages there are now. A split text is cut where
    // it was measured with the numbers it was written with (as the print HTML cuts it), then numbered.
    const content = parts.map((part) => numbered(painter.part(part), write.page));
    return { ...page, content, header: header && write.block(header, root), footer: footer && write.block(footer, root) };
  });
  return { document: { ...document, pages }, plan: { pages: planned, fonts: [...context.families], ...(reserve !== undefined ? { numbers: reserve } : {}), ...(texts?.size ? { numbered: Object.fromEntries(texts) } : {}) }, measured };
}

/**
 * A Document's pages as written (`document`, as an engine laid them out: `placed`), planned: each page's content on as
 * many pages as it needs, each block placed whole with its lines (flow.ts). A page that fits is one page, as written.
 */
export function planPages(document: DrawnDocument, placed: PlacedPage[]): { planned: PlannedPage[]; measured: MeasuredPage[] } {
  const measured = measure(document, placed);
  const planned: PlannedPage[] = document.pages.flatMap((page, i) => {
    const pages = measured[i] ? flowPage(page, measured[i], i) : undefined;
    // A page that couldn't be planned (a block that wasn't measured) stays as it was written.
    return pages ?? [{ from: i, parts: page.content.map((block) => ({ path: block.path!, part: 0, first: true, last: true })) }];
  });
  return { planned, measured };
}

/**
 * Planned pages, each with its header and footer as measured on it: as they're drawn there (`document`, with its page
 * numbers), from where they were laid out (`placed`; a page that wasn't measured stays without).
 */
export function linedAround(planned: PlannedPage[], document: DrawnDocument, placed: ReadonlyArray<PlacedPage | undefined>): PlannedPage[] {
  return planned.map((page, i) => {
    const drawn = document.pages[i];
    const at = placed[i];
    if (!at || (!drawn?.header && !drawn?.footer)) return page;
    const [measured] = measure({ ...document, pages: [{ ...drawn, content: [] }] }, [at]);
    const header = linedPart(drawn.header, measured);
    const footer = linedPart(drawn.footer, measured);
    return { ...page, ...(header ? { header } : {}), ...(footer ? { footer } : {}) };
  });
}

/** What puts room or a line around what's in a box. */
const EDGES = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth"];

/** Those at its sides. */
const ACROSS = EDGES.filter((edge) => /Left|Right/.test(edge));

const gap = (node: ResolvedNode): Style => (typeof node.style.gap === "number" ? { gap: pt(node.style.gap) } : {});

/** A block with its page numbers (PageNumber's runs) for `page`: itself where it has none, else a copy. */
function numbered(block: Block, page: { number: number; total: number }): Block {
  const runs = (list: Run[]): Run[] => {
    let changed = false;
    const out = list.map((run): Run => {
      if (typeof run === "string" || run.kind === "image") return run;
      if (run.kind === "span" && run.page) {
        const text = String(run.page === "total" ? page.total : page.number);
        if (run.runs.length === 1 && run.runs[0] === text) return run;
        changed = true;
        return { ...run, runs: [text] };
      }
      const inner = runs(run.runs);
      if (inner === run.runs) return run;
      changed = true;
      return { ...run, runs: inner };
    });
    return changed ? out : list;
  };
  if (block.kind === "text") {
    const next = runs(block.runs);
    return next === block.runs ? block : { ...block, runs: next };
  }
  if (block.kind === "box" || block.kind === "link") {
    const children = block.children.map((child) => numbered(child, page));
    return children.every((child, i) => child === block.children[i]) ? block : { ...block, children };
  }
  return block;
}

/** Whether a Row's child is as wide as what it holds, not a share of the Row (resolve.ts's flexItem()). */
const takesOwnSize = ({ type, style }: ResolvedNode): boolean => style.width === undefined && (style.flex === "none" || style.flex === 0 || type === "Svg");

/**
 * Whether what a Row's child holds is as wide as it, whatever that is: with no width worked out from the child's (a
 * percentage, a most, a Table's columns, a nested Row's children, a picture or a line across it), which another would make
 * wrong.
 */
const follows = (node: ResolvedNode, top = true): boolean => {
  const { type, style, width, definition } = node;
  if (type === "Svg") return true;
  if (["Row", "Table", "Image", "Divider", "Video"].includes(type)) return false;
  if (width !== null && definition.sizing === "shrink" && style.width === undefined) return false;
  if (!top && (typeof style.width === "string" || style.maxWidth !== undefined || typeof style.minWidth === "string")) return false;
  return node.children.every((child) => typeof child === "string" || !shown(child) || follows(child, false));
};

/** Whether a Row's child is as wide as what it holds, and how wide that is isn't known before it's measured. */
const unsized = (node: ResolvedNode): boolean => node.width === null && takesOwnSize(node);

/**
 * Whether a Row with a child of a width not known (unsized()) leaves the engine to share what's left of it: where each
 * child only follows its width, with no least or most. Any other is measured first (ownSizes()).
 */
const sharing = (columns: ResolvedNode[]): boolean =>
  columns.some(unsized) && columns.every((child) => child.style.width === undefined && child.style.minWidth === undefined && child.style.maxWidth === undefined && follows(child));

/** A Row's child that shares what's left of it (sharing()), growing to its share from its edges, and a List's indent (in its items, so the engine doesn't count it itself). */
function shared(block: Block | undefined, node: ResolvedNode): Block | undefined {
  if (!block || !("style" in block) || takesOwnSize(node)) return block;
  const { style } = block;
  const indent = listIndent(node);
  // (Its edges as they're drawn: a border with no style takes no room.)
  const edges = indent ? ACROSS.reduce((sum, edge) => sum + (typeof style[edge] === "number" ? (style[edge] as number) : 0), 0) : 0;
  Object.assign(style, { width: undefined, flexGrow: typeof node.style.flex === "number" ? node.style.flex : 1, flexBasis: edges + pt(indent) });
  return block;
}

/** A node with no width worked out from its parent's, in it and what's in it: what it holds is as wide as it is. */
function loose(node: ResolvedNode): ResolvedNode {
  const { width, maxWidth, ...style } = node.style;
  const own = typeof width === "number" || node.type === "Svg" || (node.type === "Image" && width === undefined);
  return {
    ...node,
    style: { ...style, ...(typeof width === "number" ? { width } : {}), ...(typeof maxWidth === "number" ? { maxWidth } : {}) },
    width: own ? node.width : null,
    columns: null,
    children: node.children.map((child) => (typeof child === "string" ? child : loose(child))),
  };
}

/** Whether a page number is in a node. */
const hasNumber = (node: ResolvedNode): boolean => node.type === "PageNumber" || node.children.some((child) => typeof child !== "string" && hasNumber(child));

/** The Rows' children to measure before their Rows can be laid out: a page to lay out, and what's read from where it was. */
export interface OwnSizes {
  document: DrawnDocument;
  /** Whether they hold page numbers: they were measured with numbers of as many digits as `total`. */
  numbered: boolean;
  /** The Document's tree laid out again with their widths, from the page as an engine laid it out. */
  resized(placed: PlacedPage[]): ResolvedNode;
}

/**
 * The children of a Document's Rows that are as wide as what they hold (`flex: "none"`), where the Row can't leave it to
 * the engine to share what's left (sharing()): a neighbour holds a picture, a line, a Table, a Row or a share of its
 * width, which are worked out from that width. Each is laid out on its own first, no wider than its Row. Undefined where
 * there's none. `total`: the count of pages, for the numbers in them, each written as the widest of as many digits.
 */
export function ownSizes(root: ResolvedNode, context: WriteContext, total: number): OwnSizes | undefined {
  const found: Array<{ node: ResolvedNode; row: ResolvedNode }> = [];
  // Those to read, and how many of them each holds: a px more for each, as each is rounded up.
  const inside = new Map<string, number>();
  const visit = (node: ResolvedNode, within: string[]) => {
    const columns = nodes(node);
    const measured = node.type === "Row" && node.contentWidth !== null && !sharing(columns);
    for (const child of columns) {
      const own = measured && unsized(child);
      if (own) {
        if (!within.length) found.push({ node: child, row: node });
        inside.set(child.path, 0);
        for (const path of within) inside.set(path, inside.get(path)! + 1);
      }
      visit(child, own ? [...within, child.path] : within);
    }
  };
  visit(root, []);
  if (!found.length) return undefined;
  const write = new Writer(context, root);
  write.loose = true;
  write.page = { number: total, total };
  const numbered = found.some(({ node }) => hasNumber(node));
  const content = (numbered ? ["0", "4", "8"] : [undefined]).flatMap((digit) => {
    write.digit = digit;
    return found.map(({ node, row }): Block => {
      const block = write.block(loose(node), row, true);
      if (block && "style" in block) Object.assign(block.style, { alignSelf: "flex-start", flexShrink: 0 });
      return { kind: "box", style: { width: pt(row.contentWidth!), flexDirection: "column", flexShrink: 0 }, children: present([block]) };
    });
  });
  const width = Math.max(...found.map(({ row }) => pt(row.contentWidth!)));
  const page: Page = { width, height: 14400, margin: { top: 0, right: 0, bottom: 0, left: 0 }, background: "#ffffff", contentHeight: 14399, content };
  return {
    document: { date: context.date, fonts: context.fonts, pages: [page] },
    numbered,
    resized(placed) {
      const sizes = new Map<string, number>();
      for (const { path, width } of placed[0]?.blocks ?? []) {
        const more = inside.get(path);
        // Whole px, no less: at just its width, a line could be broken by a rounding.
        if (more !== undefined) sizes.set(path, Math.max(sizes.get(path) ?? 0, Math.ceil(width / 0.75 + 0.02) + more));
      }
      return resized(root, sizes);
    },
  };
}

const LETTER = /\p{L}/u;

/**
 * The direction "auto" gives a node: its text's first letter's, as a browser finds it (passing over what has a
 * direction of its own); undefined where it has no letter.
 */
function firstLetter(node: ResolvedNode): "ltr" | "rtl" | undefined {
  for (const child of node.children) {
    if (typeof child === "string") {
      for (const char of child) if (LETTER.test(char)) return RIGHT_TO_LEFT.test(char) ? "rtl" : "ltr";
    } else if (shown(child) && child.props.dir === undefined) {
      const found = firstLetter(child);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * The paths of the nodes whose text runs right to left: a direction of their own (a block's, a Row's, the root's), or
 * their parent's; "auto", their text's first letter's.
 */
function rightToLeft(root: ResolvedNode): Set<string> {
  const out = new Set<string>();
  const visit = (node: ResolvedNode, inherited: "ltr" | "rtl") => {
    const own = node.props.dir;
    const direction = own === "rtl" || own === "ltr" ? own : own === "auto" ? (firstLetter(node) ?? "ltr") : inherited;
    if (direction === "rtl") out.add(node.path);
    for (const child of node.children) if (typeof child !== "string") visit(child, direction);
  };
  visit(root, "ltr");
  return out;
}

class Writer {
  page = { number: 1, total: 1 };
  /** A page's room inside its margins, in points. */
  room = Infinity;
  /** Where a text's page numbers are written as the page it's drawn on (writeDocument()'s `numbered`), by its path. */
  numbered?: ReadonlyMap<string, { number: number; total: number }>;

  /** The numbers a page number in `path` is written with: its text's (or a block's around it) where they're given, else this page's. */
  numbersAt(path: string): { number: number; total: number } {
    for (let at = path; this.numbered; ) {
      const given = this.numbered.get(at);
      if (given) return given;
      const up = at.replace(/\.children\[\d+\]$/, "");
      if (up === at) break;
      at = up;
    }
    return this.page;
  }

  /** Written to be measured (ownSizes()): each Row's child as wide as what it holds. */
  loose = false;
  /** The digit page numbers are written in (ownSizes()). */
  digit?: string;

  private readonly rtl: Set<string>;
  /**
   * Whether the block being written is as wide as what it holds, not as its parent: over a Layer that places what's laid
   * over it (justifyItems), or in a Row with `flex: "none"`, and what's in it, down to a block with a width of its own.
   */
  private shrunk = false;

  constructor(
    private readonly context: WriteContext,
    root: ResolvedNode
  ) {
    this.rtl = rightToLeft(root);
  }

  /**
   * A node's text styles, with its direction where it runs right to left. react-pdf takes a paragraph's direction from
   * its first run and hands it down to nothing, so a block of text and each run in it carry it.
   */
  text(node: ResolvedNode): Style {
    return { ...textStyle(node, this.context.families), ...this.direction(node) };
  }

  direction(node: ResolvedNode): Style {
    return this.rtl.has(node.path) ? { direction: "rtl" } : {};
  }

  /** A block in a stack (or a Row, `row`), at the width the resolver gave it, with the node's path. */
  block(node: ResolvedNode, parent: ResolvedNode, row = false): Block | undefined {
    const drawn = this.draw(node, parent, row);
    if (drawn) drawn.path = node.path;
    if (drawn && row && node.width !== null && takesOwnSize(node) && (drawn.kind === "box" || drawn.kind === "text" || drawn.kind === "link")) drawn.fits = true;
    return drawn;
  }

  draw(node: ResolvedNode, parent: ResolvedNode, row: boolean): Block | undefined {
    const placed: Style = row
      ? // Shrinks: widths in whole pixels can add up to a little more than the Row. Every react-pdf draws it so: to
        // 4.9.0, it took a `flexShrink` of 0 as 1 too, and from 4.9.1 it takes it as 0.
        { width: node.width !== null ? pt(node.width) : undefined, flexShrink: 1, flexGrow: 0, alignSelf: node.definition.sizing === "shrink" ? flex(parent.style.alignItems ?? "start") : undefined }
      : { alignSelf: alignSelf(node, parent), width: node.width !== null && (node.style.width !== undefined || node.style.maxWidth !== undefined || node.definition.sizing === "shrink") ? pt(node.width) : undefined };
    return this.within(placed.width === undefined && (row || this.shrunk), () => this.drawn(node, placed));
  }

  /** What `write` writes, in a block as wide as what it holds (`shrunk`) or not. */
  private within<T>(shrunk: boolean, write: () => T): T {
    const outer = this.shrunk;
    this.shrunk = shrunk;
    const out = write();
    this.shrunk = outer;
    return out;
  }

  private drawn(node: ResolvedNode, placed: Style): Block | undefined {
    switch (node.type) {
      case "Text":
      case "Heading":
        return { kind: "text", splits: "lines", ...(node.type === "Heading" ? { keepWithNext: true } : {}), style: { ...this.text(node), ...boxStyle(node), ...placed }, runs: this.runs(node) };
      case "Button":
        return {
          kind: "link",
          href: linkParts(node.props.href as LinkValue).href,
          style: { ...placed, textDecoration: "none" },
          children: [{ kind: "box", style: { ...boxStyle(node), width: node.width !== null ? pt(node.width) : undefined }, children: [{ kind: "text", of: node.path, style: { ...this.text(node), textAlign: "center" }, runs: this.runs(node) }] }],
        };
      case "Image":
        return this.image(node, placed);
      case "Link": {
        // A Link of words (a Menu's links too) is a run of text, its own (`of` it, as a Button's: where a caret goes in
        // it); one holding an Image, that image.
        const words = node.children.some((child) => typeof child === "string" || child.definition.categories.includes("inline"));
        return {
          kind: "link",
          ...(words ? { splits: "lines" as const } : {}),
          href: linkParts(node.props.href as LinkValue).href,
          style: { ...placed, textDecoration: "none" },
          children: words ? [{ kind: "text", of: node.path, style: this.text(node), runs: this.runs(node) }] : present(nodes(node).map((child) => this.block(child, node))),
        };
      }
      case "Divider": {
        const line = node.style.borderTop as BorderSide | undefined;
        return { kind: "box", style: { ...boxStyle(node), ...placed, width: node.width !== null ? pt(node.width) : undefined }, children: [{ kind: "box", style: borderStyle(line ? { top: line } : undefined), children: [] }] };
      }
      case "Row": {
        // A Row goes on to the next page by what's in it, each in its own place (its width as it's measured), where they
        // sit at its top or are stretched down it and don't wrap.
        const columns = nodes(node);
        const splits = rowSplits(columns, node.style);
        // One as wide as what it holds, with no width known (`flex: "none"`): what's left of it is the others', shared as the
        // engine measures it (where what they hold has widths worked out from that, it was measured first: ownSizes()).
        const shares = !this.loose && sharing(columns);
        return {
          kind: "box",
          ...(splits ? { splits: "columns" as const } : {}),
          style: { ...boxStyle(node), ...placed, flexDirection: "row", ...gap(node), alignItems: flex(node.style.alignItems ?? "start"), justifyContent: flex(node.style.justifyContent) },
          children: present(columns.map((child) => (shares ? shared(this.block(child, node, true), child) : this.block(child, node, true)))),
        };
      }
      case "Layer":
        return this.layer(node, placed);
      case "List":
        return this.list(node, placed);
      case "Table":
        return this.table(node, placed);
      case "Video":
        return this.video(node, placed);
      case "Html":
        // A PDF can't draw markup: its plain text (validate() says so).
        // Its markup, in the print HTML, can't be cut between lines: it stays whole.
        return { kind: "text", style: { ...this.text(node), ...placed }, runs: [htmlText(node)] };
      case "Svg":
        return this.svg(node, placed);
      case "Section":
      case "Column":
      case "PageHeader":
      case "PageFooter":
        return { kind: "box", ...(node.type === "Section" || node.type === "Column" ? { splits: "children" as const } : {}), style: { ...boxStyle(node), ...placed, flexDirection: "column", ...gap(node), justifyContent: flex(node.style.justifyContent) }, children: present(nodes(node).map((child) => this.block(child, node))) };
      default:
        // Every block a Document takes is a case above (a test checks): one without a case fails rather than disappears.
        throw new Error(`[Elements] The PDF writer draws no ${node.type}`);
    }
  }

  /** A block of text's children: its words and runs (Span, Link, a line break, a merge tag, a page number). */
  runs(node: ResolvedNode, direction: Style = this.direction(node)): Run[] {
    return present(
      node.children.map((child): Run | undefined => {
        if (typeof child === "string") return child;
        if (!shown(child)) return undefined;
        switch (child.type) {
          case "LineBreak":
            return "\n";
          case "MergeTag":
            return `{{${child.props.name}}}`;
          case "PageNumber": {
            // Marked, so a page its text goes on to numbers it (flowDocument()).
            const numbers = this.numbersAt(node.path);
            const number = String(child.props.total ? numbers.total : numbers.number);
            return { kind: "span", style: {}, runs: [this.digit?.repeat(number.length) ?? number], page: child.props.total ? "total" : "number" };
          }
          case "Link":
            return { kind: "link", href: linkParts(child.props.href as LinkValue).href, style: { ...runStyle(child, this.context.families), ...direction }, runs: this.runs(child, direction) };
          case "Image": {
            // In a line, an image the PDF can't draw (an SVG) keeps its room, left empty: one character of the line, as
            // the print HTML a plan draws counts it (and draws the image there).
            const image = this.image(child, {}, undefined, true);
            const drawn: Picture = image.kind === "image" ? image : { kind: "image", src: BLANK, style: { width: image.style.width, height: image.style.height } };
            return { ...drawn, shown: this.shown(child, drawn) };
          }
          default:
            return { kind: "span", style: { ...runStyle(child, this.context.families), ...direction }, runs: this.runs(child, direction) };
        }
      })
    );
  }

  /** How the print HTML shows an image in a line of text. */
  private shown({ props, style, width }: ResolvedNode, { src, style: drawn }: Picture): ShownImage {
    const given = assetParts(props.src as Asset);
    // A browser reads the file's shape; what the design says of it is what's known of one that isn't read here.
    const file = (src === BLANK ? undefined : sized(src).size) ?? (given.width && given.height ? { width: given.width, height: given.height } : undefined);
    const length = (value: unknown) => (typeof value === "number" ? pt(value) : typeof value === "string" ? value : undefined);
    const wide = width ?? style.width ?? file?.width ?? given.width;
    return {
      width: length(wide),
      most: length(style.maxWidth) ?? "100%",
      height: typeof style.height === "number" ? pt(style.height) : undefined,
      ratio: file && file.height / file.width,
      edges: Number(drawn.borderTopWidth ?? 0) + Number(drawn.borderBottomWidth ?? 0),
    };
  }

  /** An Image; one the PDF can't draw (an SVG), its alt text in a box of its size, as a browser shows one it can't. */
  image(node: ResolvedNode, placed: Style, cover?: number, inline = false): Picture | Block {
    const { src, width, height } = assetParts(node.props.src as Asset);
    const drawn = node.width ?? width;
    const style: Style = { ...placed, ...boxStyle(node), width: drawn !== undefined && drawn !== null ? pt(drawn) : undefined };
    if (cover !== undefined) Object.assign(style, { width: "100%", height: pt(cover), objectFit: "cover" });
    else if (typeof node.style.height !== "number" && drawn && width && height) style.height = pt((drawn * height) / width);
    const source = this.context.image(src);
    // Its file's size, where its height isn't given: what an engine sizes it by.
    const size = source && style.height === undefined ? sized(source) : {};
    // A block with no width of its own given or known: as wide as its file, no wider than its maxWidth, or else its parent
    // (as the print HTML and a browser show it). Without a width, react-pdf draws it 0 tall.
    if (source && size.size && style.width === undefined && cover === undefined && !inline) {
      // A share of its parent's width, worked out here where that's known (in a Link, the engine takes it of the Link's own).
      const share = node.style.maxWidth;
      const most = typeof share === "string" && share.endsWith("%") && node.available !== null && !this.shrunk ? (parseFloat(share) / 100) * node.available : share;
      const file = pt(size.size.width);
      Object.assign(style, typeof most === "number" ? { width: Math.min(file, pt(most)) } : { width: file, maxWidth: most ?? "100%" });
    }
    if (source && size.size && !inline && cover === undefined && typeof style.width === "number") {
      const ratio = size.size.width / size.size.height;
      // One that may be taller than its page keeps its file's shape, and is cut off there: react-pdf would squash it to fit.
      // (Its width over its ratio, by its aspectRatio; one with edges, or no wider than its parent, in a box that has them, as Yoga takes it of its box, and before it narrows it.)
      if (style.width / ratio > this.room - 10) {
        if (style.maxWidth === undefined && !EDGES.some((edge) => style[edge])) return { kind: "image", src: source, style: { ...style, aspectRatio: ratio }, ...size };
        const { objectFit, ...outer } = style;
        return { kind: "box", style: { ...outer, flexDirection: "column", overflow: "hidden" }, children: [{ kind: "image", src: source, style: { width: "100%", aspectRatio: ratio, objectFit }, ...size }] };
      }
    }
    if (source) return { kind: "image", src: source, style, ...size };
    const alt = String(node.props.alt ?? "");
    return { kind: "box", style: { ...style, objectFit: undefined, overflow: "hidden" }, children: alt ? [{ kind: "text", style: this.text(node), runs: [alt] }] : [] };
  }

  /** A Layer: its first child in place, the others over it, each in the Layer's whole box, placed by its alignment. */
  layer(node: ResolvedNode, placed: Style): Block {
    const [base, ...over] = nodes(node);
    const height = typeof node.style.height === "number" ? node.style.height : undefined;
    const under = base && (base.type === "Image" && height !== undefined ? this.image(base, {}, height) : this.block(base, node));
    return {
      kind: "box",
      style: { ...boxStyle(node), ...placed, position: "relative", overflow: node.style.borderRadius !== undefined ? "hidden" : undefined },
      children: present([
        under,
        ...over.map((child): Block => ({
          kind: "box",
          style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "column", justifyContent: flex(node.style.alignItems ?? "start"), alignItems: flex(node.style.justifyItems ?? "stretch") },
          children: present([this.within((node.style.justifyItems ?? "stretch") !== "stretch", () => this.block(child, node))]),
        })),
      ]),
    };
  }

  list(node: ResolvedNode, placed: Style): Block {
    const indent = typeof node.style.indent === "number" ? node.style.indent : 24;
    const start = Number(node.props.start ?? 1);
    return {
      kind: "box",
      splits: "children",
      style: { ...boxStyle(node), ...placed, flexDirection: "column", ...gap(node) },
      children: nodes(node).map((item, i): Block => {
        // Its marker in its indent, on the side its text starts (the right, written right to left), as the HTML's list
        // draws it; its number written left to right ("1."), as on a page written either way.
        const rtl = this.rtl.has(item.path);
        const marker: Block = { kind: "text", style: { ...textStyle(item, this.context.families), width: pt(indent), textAlign: rtl ? "right" : "left" }, runs: [node.props.type === "number" ? `${start + i}.` : "•"] };
        // Its text laid out at the room beside its marker: with a basis of its own, react-pdf's flexbox would lay it out
        // as wide as the item first and keep those lines, past the page's right margin.
        const text: Block = { kind: "box", style: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: "column" }, children: this.itemParts(item) };
        if (!this.shrunk) return { kind: "box", path: item.path, style: { flexDirection: "row" }, children: rtl ? [text, marker] : [marker, text] };
        // A List as wide as what it holds is as wide as its texts, so there they have that basis, and their item is only
        // the room beside its marker: its indent is padding, and its marker, over it, takes no room.
        const beside: Block = { kind: "box", style: { width: 0 }, children: [rtl ? marker : { ...marker, style: { ...marker.style, marginLeft: pt(-indent) } }] };
        const own: Block = { ...text, style: { flexGrow: 1, flexShrink: 1, flexDirection: "column" } };
        return { kind: "box", path: item.path, style: { flexDirection: "row", [rtl ? "paddingRight" : "paddingLeft"]: pt(indent) }, children: rtl ? [own, beside] : [beside, own] };
      }),
    };
  }

  /** A list item's text and the Lists in it, in their order: each run of text a paragraph, each List under it. */
  itemParts(item: ResolvedNode): Block[] {
    // Its own text is the item's (`of` it), a paragraph or more beside the Lists in it. In a List as wide as what it holds
    // it's laid out before the List has a width, so it's as wide as its own lines, on the side they're aligned to.
    const side = this.shrunk ? { center: "center", right: "flex-end" }[String(item.text.textAlign)] : undefined;
    const parts = itemParts(item);
    // One with nothing in it has a line of its own text, empty, as an empty Text has: as tall as its marker's.
    return (parts.length ? parts : [{ text: [] }]).flatMap((part): Block[] =>
      "text" in part ? [{ kind: "text", of: item.path, style: { ...this.text(item), ...(side ? { alignSelf: side } : {}) }, runs: this.runs({ ...item, children: part.text }) }] : shown(part.list) ? [this.list(part.list, {})] : []
    );
  }

  table(node: ResolvedNode, placed: Style): Block {
    const columns = node.columns ?? null;
    const cellPadding = node.style.cellPadding as { top: number; right: number; bottom: number; left: number } | undefined;
    const rowBorder = node.style.rowBorder as BorderSide | undefined;
    const rows = nodes(node);
    return {
      kind: "box",
      splits: "rows",
      style: { ...boxStyle(node), ...placed, flexDirection: "column" },
      children: rows.map((row, r): Block => {
        let column = 0;
        return {
          kind: "box",
          path: row.path,
          ...(row.props.header ? { repeat: true } : {}),
          ...(row.props.footer ? { foot: true } : {}),
          style: { flexDirection: "row", ...boxStyle(row), ...(r < rows.length - 1 && rowBorder ? borderStyle({ bottom: rowBorder }) : {}) },
          children: nodes(row).map((cell): Block => {
            const span = Math.max(1, Number(cell.props.colSpan ?? 1));
            const width = columns ? columns.slice(column, column + span).reduce((sum, w) => sum + w, 0) : undefined;
            column += span;
            const padding = cellPadding ? { paddingTop: pt(cellPadding.top), paddingRight: pt(cellPadding.right), paddingBottom: pt(cellPadding.bottom), paddingLeft: pt(cellPadding.left) } : {};
            return {
              kind: "box",
              path: cell.path,
              style: { ...padding, ...boxStyle(cell), width: width !== undefined ? pt(width) : undefined, flexGrow: width === undefined ? 1 : 0 },
              children: [{ kind: "text", of: cell.path, style: { ...this.text(cell), ...(row.props.header ? { fontWeight: 700 } : {}) }, runs: this.runs(cell) }],
            };
          }),
        };
      }),
    };
  }

  /** An Svg: its box in points, its shapes in its viewBox's units. */
  svg(node: ResolvedNode, placed: Style): Block {
    const { width, height, viewBox } = node.props as { width: number; height: number; viewBox?: string };
    const paint = (value: unknown) => (value === "transparent" ? "none" : (value as string | undefined));
    const KINDS: Record<string, Shape["kind"]> = { Rect: "rect", Circle: "circle", Ellipse: "ellipse", Line: "line", Polygon: "polygon", Path: "path" };
    // A group with what it holds; a shape with its geometry, transform and paint.
    const drawn = (shape: ResolvedNode): Shape[] =>
      shape.type === "G"
        ? [{ kind: "g", attributes: { transform: shape.props.transform as string | undefined }, children: nodes(shape).flatMap(drawn) }]
        : KINDS[shape.type]
          ? [
              {
                kind: KINDS[shape.type]!,
                attributes: { ...(shape.props as Record<string, string | number>), fill: paint(shape.style.fill), stroke: paint(shape.style.stroke), strokeWidth: shape.style.strokeWidth as number | undefined, opacity: shape.style.opacity as number | undefined },
              },
            ]
          : [];
    const shapes = nodes(node).flatMap(drawn);
    return {
      kind: "box",
      style: { ...boxStyle(node), ...placed, width: undefined },
      children: [{ kind: "drawing", width: pt(width), height: pt(height), viewBox: viewBox ?? `0 0 ${width} ${height}`, style: {}, shapes }],
    };
  }

  /** A Video: its thumbnail linked to it where its bytes are given, else a link with its title. */
  video(node: ResolvedNode, placed: Style): Block {
    const src = String(node.props.src);
    const thumbnail = thumbnailOf(node);
    const image = thumbnail ? this.context.image(thumbnail) : undefined;
    return {
      kind: "link",
      href: src,
      style: { ...placed, textDecoration: "none" },
      children: [image ? { kind: "image", src: image, style: { width: node.width !== null ? pt(node.width) : undefined }, ...sized(image) } : { kind: "text", style: this.text(node), runs: [String(node.props.title ?? "Video")] }],
    };
  }
}
