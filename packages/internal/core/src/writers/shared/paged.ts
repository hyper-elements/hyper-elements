/**
 * What a PDF (a Document's) and an image (a Canvas's) can't show as a template asks, that the page writer's checks
 * don't see: a page's checks are a browser's, and a PDF or an image has no pointer and no player (phone styles are
 * already an error in a Document or a Canvas). Each
 * output's own adds what no single style or prop says, as email/support.ts does for email; the styles and props that
 * declare how a PDF or an image shows them (`support`) join when every one of them does (test/support.test.ts).
 *
 * And content that can't fit: a Canvas is a fixed size, and what doesn't fit is cut off. A Document's content goes on to
 * the next page in its PDF, but for a block that stays whole (an image, a list item, a table's row), cut off where it's
 * taller than a page; its print HTML drawn without its PDF's plan doesn't go on, which render() says (printOverflow()).
 * Text isn't measured yet (RFC 0002), so its height is an estimate from its length and size, and only content that looks
 * clearly taller is said, as an estimate.
 */
import { blockOf, CONDITIONS, shownAnywhere } from "../../conditions";
import { assetParts, type Asset } from "../../kinds";
import { documentPages, pageBox, rowSplits } from "../../document";
import { LEAST_ROOM } from "../../pdf/flow";
import { Diagnostics, type Diagnostic } from "../../diagnostics";
import { toPx, type ResolvedNode } from "../../resolve";
import { CHARACTER, characters, wrapsPastIts } from "./estimate";

const isNode = (child: ResolvedNode | string): child is ResolvedNode => typeof child !== "string";
const OUTPUT = { pdf: "a PDF", image: "an image" } as const;

/** What a PDF or an image can't show of a template, as warnings that say what it shows instead. */
export function pagedSupport(root: ResolvedNode, output: "pdf" | "image"): Diagnostic[] {
  const d = new Diagnostics();
  const where = OUTPUT[output];
  const visit = (node: ResolvedNode) => {
    if (!shownAnywhere(node)) return;
    for (const condition of CONDITIONS) {
      if (condition.paged && blockOf(node, condition)) d.warning(`${output}/unsupported`, condition.paged(node, where), `${node.path}.${condition.name}`, node.id);
    }
    if (node.type === "Video") {
      const shows = output === "pdf" ? "its thumbnail (where its file is given) or its title, linked to it" : "its title";
      d.warning(`${output}/unsupported`, `A Video isn't possible in ${where}: it has no player. It shows ${shows}`, node.path, node.id);
    }
    if (node.type === "Html") {
      d.warning(`${output}/unsupported`, `Markup isn't possible in ${where}: it has no browser. The Html block shows its plain text`, node.path, node.id);
    }
    const past = wrapsPastIts(node);
    if (past !== null) {
      d.warning(
        `${output}/unsupported`,
        `What it holds looks about ${past}px wide on one line, wider than its ${node.contentWidth}px (an estimate: text isn't measured yet), and ${where} can't wrap it onto another line: it goes past the edge`,
        node.path,
        node.id
      );
    }
    node.children.filter(isNode).forEach(visit);
  };
  visit(root);
  return d.list;
}

// ─── Fitting ───────────────────────────────────────────────────────────────

/** How much taller than its room content must look before it's said: the estimate is rough. */
const CLEARLY = 1.25;

const sides = (value: unknown) => {
  const s = (value ?? {}) as Partial<Record<"top" | "right" | "bottom" | "left", number>>;
  return { top: s.top ?? 0, bottom: s.bottom ?? 0 };
};
const lineWidth = (line: unknown) => (line && typeof line === "object" && typeof (line as { width?: unknown }).width === "number" ? (line as { width: number }).width : 0);
/** The padding and borders above and below a node's content. */
const frame = (node: ResolvedNode) => {
  const padding = sides(node.style.padding);
  const border = (node.style.border ?? {}) as Record<string, unknown>;
  return padding.top + padding.bottom + lineWidth(border.top) + lineWidth(border.bottom) + lineWidth(node.style.borderTop) + lineWidth(node.style.borderBottom);
};
/** Laid out side by side: a Row's children (a Grid's, a Menu's and a Social's, as laid out), a table row's cells, a Layer's on each other. */
const SIDE_BY_SIDE = new Set(["Row", "TableRow", "Layer"]);

/** A node's height, estimated: its text's lines at its width, an image's at its ratio, its children stacked or side by side. */
function heightOf(node: ResolvedNode, available: number): number {
  if (node.hidden?.desktop) return 0;
  const set = toPx(node.style.height, null);
  if (set !== null) return set;
  const width = node.contentWidth ?? node.width ?? available;
  if (node.children.some((child) => typeof child === "string" && child.trim())) {
    const perLine = Math.max(1, Math.floor(width / (node.text.fontSize * CHARACTER)));
    return Math.ceil(characters(node) / perLine) * node.text.lineHeightPx + frame(node);
  }
  if (node.type === "Image" && node.props.src !== undefined) {
    const { width: w, height: h } = assetParts(node.props.src as Asset);
    return (w && h ? ((node.width ?? w) * h) / w : 0) + frame(node);
  }
  const children = node.children.filter(isNode).filter((child) => !child.hidden?.desktop);
  if (SIDE_BY_SIDE.has(node.type)) return Math.max(0, ...children.map((child) => heightOf(child, width))) + frame(node);
  const gap = toPx(node.style.gap, null) ?? 0;
  return children.reduce((sum, child) => sum + heightOf(child, width), 0) + gap * Math.max(0, children.length - 1) + frame(node);
}

/** The least a character takes, in ems: an i or an l, in the fonts with the narrowest. */
const NARROWEST = 0.2;
/** A text's runs of words, in it and in its Spans and Links, each in its own size: the least each takes on one line, in px. */
const runsOf = (node: ResolvedNode): Array<{ wide: number; size: number }> =>
  node.children.flatMap((child) => (typeof child !== "string" ? (child.type === "List" ? [] : runsOf(child)) : child.trim() ? [{ wide: child.length * node.text.fontSize * NARROWEST, size: node.text.fontSize }] : []));

/**
 * The least a page's header or footer can take, for saying its content has no room (heightOf() can be well over what's
 * drawn, which the rest allows for with CLEARLY): its padding, its borders, the heights set on it, its images but those in
 * a line of text, the tallest of what's side by side, and its words on as few lines as they can be, each as
 * tall as one of its smallest.
 */
function leastOf(node: ResolvedNode, available: number): number {
  if (node.hidden?.desktop) return 0;
  const set = toPx(node.style.height, null);
  if (set !== null) return set;
  if (node.type === "Image") return heightOf(node, available);
  const width = node.contentWidth ?? node.width ?? available;
  const runs = node.definition.children?.text ? runsOf(node) : [];
  const lines = Math.ceil(runs.reduce((sum, { wide }) => sum + wide, 0) / width);
  const line = lines && (node.text.lineHeightPx * Math.min(node.text.fontSize, ...runs.map(({ size }) => size))) / node.text.fontSize;
  // Of a text with no words, a Link's image only: one in another's line takes no height of its own in a PDF.
  const blocks = node.children.filter(isNode).filter((child) => !node.definition.children?.text || child.type === "List" || (node.type === "Link" && !lines));
  const heights = blocks.map((child) => leastOf(child, width));
  const inside = SIDE_BY_SIDE.has(node.type) ? Math.max(0, ...heights) : heights.reduce((sum, height) => sum + height, 0);
  return lines * line + inside + frame(node);
}

/** How tall content looks beside its room, where it looks clearly taller: "looks about 140% as tall as…", or undefined. */
const tall = (height: number, room: number, what: string): string | undefined =>
  room <= 0 || height <= room * CLEARLY ? undefined : `looks about ${Math.round((height / room) * 100)}% as tall as ${what} (an estimate: text isn't measured yet)`;

/** A Document's pages, each with the room its content has: the page less its margins, header and footer. `most`: the most it can have. */
function rooms(root: ResolvedNode) {
  const box = pageBox(root.props);
  const { pages, header, footer } = documentPages(root);
  const left = (height: typeof heightOf) => [header, footer].reduce((room, node) => (node ? room - height(node, box.contentWidth) : room), box.contentHeight);
  return { pages, room: left(heightOf), most: left(leastOf), width: box.contentWidth };
}

/**
 * Each page of a Document with content and no room for it, or less than its PDF goes on to more pages with (flow.ts): it's
 * all cut off there, text too. Whether there's none: in px, LEAST_ROOM is in points.
 */
function noRoom({ pages, most, width }: ReturnType<typeof rooms>, d: Diagnostics): boolean {
  if (most >= LEAST_ROOM / 0.75) return false;
  pages.forEach(({ page, children }, i) => {
    if (children.some((child) => heightOf(child, width) > 0))
      d.warning(
        "document/overflow",
        `Page ${i + 1}'s margins, header and footer look as tall as the page (an estimate: text isn't measured yet), so its content has no room and is cut off: make them smaller`,
        page?.path ?? children[0].path
      );
  });
  return true;
}

/**
 * The blocks in a block that stay whole where it goes on to the next page, as its PDF's pages do (src/pdf/flow.ts): all
 * but a text (split between its lines), a Section, a Column, a List and a Table (between what they hold) and a Row that
 * goes on by its columns.
 */
function staysWhole(node: ResolvedNode): ResolvedNode[] {
  if (node.hidden?.desktop) return [];
  if (toPx(node.style.height, null) !== null) return [node];
  const children = node.children.filter(isNode);
  switch (node.type) {
    case "Text":
    case "Heading":
      return [];
    case "Link":
      return children.some((child) => child.definition.categories.includes("inline")) || children.length < node.children.length ? [] : [node];
    case "Section":
    case "Column":
    case "List":
    case "Table":
      return children.flatMap((child) => staysWhole(child));
    case "Row":
      return rowSplits(children.filter((child) => !child.hidden?.desktop), node.style) ? children.flatMap((child) => staysWhole(child)) : [node];
    default:
      return [node];
  }
}

/**
 * Content that looks clearly taller than what it's on, and is cut off there: a Canvas's, and a Document's blocks that
 * can't go on to the next page.
 */
export function overflow(root: ResolvedNode): Diagnostic[] {
  const d = new Diagnostics();
  if (root.type === "Document") {
    const laid = rooms(root);
    if (noRoom(laid, d)) return d.list;
    const { pages, room, width } = laid;
    for (const { children } of pages) {
      for (const node of children.flatMap((child) => staysWhole(child))) {
        const looks = tall(heightOf(node, width), room, "a page's room");
        if (looks) d.warning("document/overflow", `This ${node.type} ${looks}, and it stays whole: it can't go on to the next page. What doesn't fit is cut off`, node.path, node.id);
      }
    }
  } else if (root.type === "Canvas") {
    const looks = tall(heightOf(root, Number(root.props.width)) - frame(root), Number(root.props.height) - frame(root), "its room");
    if (looks) d.warning("canvas/overflow", `The Canvas's content ${looks}. What doesn't fit is cut off`, "root");
  }
  return d.list;
}

/** Each page of a Document whose content looks clearly taller than it, where its print HTML is drawn without a plan: what doesn't fit is on no page. */
export function printOverflow(root: ResolvedNode): Diagnostic[] {
  const d = new Diagnostics();
  const laid = rooms(root);
  if (noRoom(laid, d)) return d.list;
  const { pages, room, width } = laid;
  pages.forEach(({ page, children }, i) => {
    const gap = toPx((page ?? root).style.gap, null) ?? 0;
    const height = children.reduce((sum, child) => sum + heightOf(child, width), 0) + gap * Math.max(0, children.length - 1) + (page ? frame(page) : 0);
    const looks = tall(height, room, "its room");
    if (looks)
      d.warning(
        "document/overflow",
        `Page ${i + 1}'s content ${looks}, and print HTML drawn without a plan doesn't go on to the next page. What doesn't fit is cut off: draw it with its PDF's pages (render()'s plan option, the plan renderPdf() or paginate() returns), or split it with a PageBreak`,
        page?.path ?? children[0]?.path ?? "root"
      );
  });
  return d.list;
}
