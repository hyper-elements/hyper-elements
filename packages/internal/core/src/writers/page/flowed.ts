/**
 * A Document's print HTML pages as a Plan places its blocks (../../plan.ts), the same pages its PDF has: each planned
 * page's content as the nodes it shows, a part of a block cut between pages as a copy of it.
 *
 * - A stack's copy holds its blocks on that page, its top edge (padding, border, corners) on its first part only and
 *   its bottom edge on its last, with no set height. A list's goes on numbering where its last part stopped.
 * - A copy of a block of text, or of one with a text of its own (a TableCell, a Button, a Link, a ListItem), carries the
 *   lines it shows (`flowed`), which its writer draws line by line, as measured (Text.tsx). A block whole on its page
 *   that holds such blocks is a copy with theirs in their places, as are the page's header and footer. A line's text is
 *   cut from the block's by character, counted as its PDF counts them (src/pdf/runs.ts): a line break, an image in a line
 *   and each character of a merge tag or a page number as written.
 * - A text with a merge tag in it is cut where its pages are, and the browser breaks its lines: the tag's value is
 *   another length than the tag, which its PDF draws as it's written.
 * - The id of a block cut between pages is on its first part only, and a Span's or a Link's cut between lines on the
 *   first line with something of it (Document.tsx: a page's on its first sheet).
 * - A Row's column with nothing on a page (it has ended, or starts on the next) is a copy of it with its place across the
 *   Row and nothing in it, so the others stay in their places.
 * - A part that goes on to the next page fills the rest of its page (`fills`), as its PDF's does (src/pdf/paint.ts): its
 *   background and side borders down to the room's foot. A table's doesn't, as its rows would be stretched with it.
 */
import { Column } from "../../components";
import { documentPages, itemParts, pageBox } from "../../document";
import type { Json } from "../../model";
import { isWhole, type Plan, type PlannedPart } from "../../plan";
import type { ResolvedNode } from "../../resolve";
import { asWritten, capitalized } from "./measured";

export interface FlowedPage {
  /** The page as written it goes on from (a Document.Page, or a run a PageBreak ends), by its index. */
  from: number;
  content: ResolvedNode[];
  /** Its PageHeader and PageFooter, each on its PDF's lines; undefined where the plan has none of it. */
  header?: ResolvedNode;
  footer?: ResolvedNode;
}

const shown = (node: ResolvedNode) => !node.hidden?.desktop;

/** A Row's column's styles that place it across the Row (writers/page/layout.tsx's rowPlacement), all an empty part keeps. */
const PLACE = new Set(["width", "flex", "minWidth", "maxWidth"]);

/** A Document's nodes by their paths, and the paths of those in a box as wide as its text. */
interface Nodes {
  at: ReadonlyMap<string, ResolvedNode>;
  tight: ReadonlySet<string>;
}

/** Whether a node is as wide as its text: a Button, a Link, a Row's child with no share of it, a Layer's with a widest only (layout.tsx). */
const tight = (node: ResolvedNode, parent: ResolvedNode): boolean =>
  node.type === "Button" ||
  node.type === "Link" ||
  (node.style.width === undefined && ((parent.type === "Row" && (node.style.flex === "none" || node.style.flex === 0)) || (parent.type === "Layer" && node.style.maxWidth !== undefined)));

function nodesOf(root: ResolvedNode): Nodes {
  const at = new Map<string, ResolvedNode>();
  const inTight = new Set<string>();
  const visit = (node: ResolvedNode) => {
    at.set(node.path, node);
    for (const child of node.children) {
      if (typeof child === "string") continue;
      if (inTight.has(node.path) || tight(child, node)) inTight.add(child.path);
      visit(child);
    }
  };
  visit(root);
  return { at, tight: inTight };
}

type Sides<T> = Partial<Record<"top" | "right" | "bottom" | "left", T>>;

/** A part's style: its top edge on its first part only, its bottom edge on its last, no set height on a part. */
function sliced(style: Record<string, Json>, first: boolean, last: boolean): Record<string, Json> {
  if (first && last) return style;
  const out: Record<string, Json> = { ...style };
  delete out.height;
  delete out.minHeight;
  delete out.maxHeight;
  const cut = (side: "top" | "bottom") => {
    if (out.padding && typeof out.padding === "object") out.padding = { ...(out.padding as Sides<number>), [side]: 0 } as Json;
    if (out.border && typeof out.border === "object") out.border = { ...(out.border as Sides<Json>), [side]: undefined } as Json;
    const corner = side === "top" ? ["topLeft", "topRight"] : ["bottomLeft", "bottomRight"];
    if (typeof out.borderRadius === "number") {
      const radius = out.borderRadius;
      out.borderRadius = { topLeft: radius, topRight: radius, bottomRight: radius, bottomLeft: radius };
    }
    if (out.borderRadius && typeof out.borderRadius === "object") out.borderRadius = { ...(out.borderRadius as Record<string, number>), [corner[0]]: 0, [corner[1]]: 0 };
  };
  if (!first) cut("top");
  if (!last) cut("bottom");
  return out;
}

/** A style with the width its part says, in points (plan.ts): its share of its Row, or as wide as what it holds, no more. */
function wide(style: Record<string, Json>, points: number | undefined): Record<string, Json> {
  if (points === undefined) return style;
  const { flex, minWidth, maxWidth, ...rest } = style;
  return { ...rest, width: Math.round((points / 0.75) * 1000) / 1000 };
}

/** A node and what it holds without their ids, which name what's drawn first: a table's header row on the pages it goes on to. */
const unnamed = (node: ResolvedNode): ResolvedNode => ({ ...node, id: undefined, children: node.children.map((child) => (typeof child === "string" ? child : unnamed(child))) });

/** A node's children, each of `copies` in its node's place, however deep (a ListItem's are in the Lists in it). */
const placedIn = (children: ResolvedNode["children"], copies: ReadonlyMap<string, ResolvedNode>): ResolvedNode["children"] =>
  children.map((child) => (typeof child === "string" ? child : (copies.get(child.path) ?? (child.children.length ? { ...child, children: placedIn(child.children, copies) } : child))));

/** Where the merge tags typed in a text are ("{{first_name}}"), from and up to. */
const typed = (text: string): Array<[number, number]> => (text.includes("{{") ? [...text.matchAll(/\{\{\{?[^{}\n]+\}\}\}?/g)].map((tag) => [tag.index!, tag.index! + tag[0].length]) : []);

/** An offset in a text, or, inside a merge tag typed in it, the tag's end: it's in one piece, in the part it starts in. */
const pastTag = (text: string, offset: number): number => typed(text).find(([from, to]) => offset > from && offset < to)?.[1] ?? offset;

/** Whether runs have a merge tag among them, typed or a MergeTag (in a Span or a Link too; not in a ListItem's Lists, whose items have their own lines). */
const tagged = (runs: ResolvedNode["children"]): boolean => runs.some((run) => typeof run !== "string" && shown(run) && (run.type === "MergeTag" || (run.type !== "List" && tagged(run.children)))) || runs.some((run) => typeof run === "string" && typed(run).length > 0);

/** The node a part shows: as written, or a copy of it with the part's blocks or lines; `page`, the numbers it was measured with. */
function copy(part: PlannedPart, nodes: Nodes, page: { number: number; total: number }, numbered?: Plan["numbered"]): ResolvedNode | undefined {
  let node = nodes.at.get(part.path);
  if (!node) return undefined;
  if (part.width !== undefined) node = { ...node, style: wide(node.style, part.width) };
  if (isWhole(part)) return node;
  const wraps = part.lines !== undefined && tagged(node.children);
  // Drawn line by line, its capitals are its PDF's.
  if (part.lines && !wraps) node = asWritten({ ...node, children: capitalized(node.children, node) });
  // A Row's column with nothing on this page: its place across the Row (its width or share), and nothing drawn (an Image or
  // a Table there would be, with nothing in it).
  if (part.empty) return { ...node, type: "Column", definition: Column, id: undefined, style: Object.fromEntries(Object.entries(node.style).filter(([key]) => PLACE.has(key))), children: [] };
  const base: ResolvedNode = { ...node, id: part.first ? node.id : undefined, style: sliced(node.style, part.first, part.last), ...(part.last || node.type === "Table" ? {} : { fills: true as const }) };
  // Its page numbers as it was measured with them: its own (Plan's `numbered`), else its page's.
  if (part.lines) base.flowed = { lines: part.lines, page: numbered?.[part.path] ?? page, ...(wraps ? { tagged: true as const } : {}), ...(nodes.tight.has(part.path) ? { tight: true as const } : {}) };
  if (!part.children) return part.lines ? base : node;
  const children = part.children.map((child) => copy(child, nodes, page, numbered)).filter((child): child is ResolvedNode => child !== undefined);
  // All of it on this page: as written, each block its part lists in its place.
  if (part.first && part.last) return { ...base, children: placedIn(node.children, new Map(children.map((child) => [child.path, child]))) };
  // A table's header rows again on the pages it goes on to, and its footer rows on the pages before its end: drawn
  // without their ids.
  if (node.type === "Table" && (!part.first || !part.last)) return { ...base, children: children.map((row) => ((row.props.header && !part.first) || (row.props.footer && !part.last) ? unnamed(row) : row)) };
  if (node.type === "List" && children.length) {
    // An ordered list goes on numbering from its first item on this page.
    const index = node.children.filter((child): child is ResolvedNode => typeof child !== "string" && shown(child)).findIndex((item) => item.path === children[0].path);
    if (index > 0) return { ...base, props: { ...node.props, start: Number(node.props.start ?? 1) + index }, children };
  }
  return { ...base, children };
}

/** Whether nothing's seen of a block: a Text with no words, a box of such blocks, neither filled nor bordered. */
const blank = ({ type, style, children }: ResolvedNode): boolean =>
  ["Text", "Heading", "Section", "Column"].includes(type) && !style.backgroundColor && !style.border && children.every((child) => (typeof child === "string" ? !child.trim() : blank(child)));

/** A blank block's place, as tall as nothing: as wide as it was in a Row (`across`), and the ids in it, for the links to them. */
const place = (node: ResolvedNode, across: boolean): ResolvedNode => {
  const { top: _, bottom: __, ...sides } = (node.style.padding ?? {}) as Sides<number>;
  const style = Object.fromEntries(Object.entries(node.style).filter(([key]) => PLACE.has(key)));
  return {
    ...node,
    type: "Column",
    definition: Column,
    style: across ? { ...style, padding: { ...sides, top: 0, bottom: 0 } as Json } : style,
    ...(across ? {} : { ends: 0 }),
    children: node.children.flatMap((child) => (typeof child === "string" || (!across && !named(child)) ? [] : [place(child, across)])),
  };
};
const named = (node: ResolvedNode): boolean => node.id !== undefined || node.children.some((child) => typeof child !== "string" && named(child));

/** The blocks that are boxes of others, one under another or side by side. */
const BOXES = new Set(["Section", "Column", "Row", "List"]);

/**
 * A page's blocks without the room they have past its foot, with nothing seen in it (`past`, those that end there:
 * plan.ts), so its sheet ends where its PDF's page does (Chromium goes on to another for a bottom padding that doesn't
 * fit): a blank block left out (its id kept), a box down to the foot with no bottom padding, and the room under a last
 * line's letters taking none. A table's cells give up only as much as is past it, as a table doesn't grow back to the
 * foot. As they are where `parent` places its blocks down it (they'd move).
 */
function ended(blocks: ResolvedNode["children"], parent: ResolvedNode, past: Readonly<Record<string, number>>): ResolvedNode["children"] {
  if (parent.style.justifyContent && parent.type !== "Row") return blocks;
  return blocks.flatMap((node) => {
    if (typeof node === "string" || past[node.path] === undefined) return [node];
    if (blank(node)) return parent.type === "Row" || named(node) ? [place(node, parent.type === "Row")] : [];
    // Its bottom border is seen, so it's at the foot, give or take a rounding.
    if ((node.style.border as Sides<Json> | undefined)?.bottom) return [node];
    // In px, a point being 4/3 of one, and up to a whole one: a browser rounds a table's rows so.
    const over = Math.ceil(past[node.path] / 0.75);
    const padding = (node.style.padding ?? {}) as Sides<number>;
    // Where a Row places it (at its top, middle or end), it isn't stretched to the foot: it gives up as much as is past it.
    if (BOXES.has(node.type) && parent.type === "Row" && (parent.style.alignItems ?? "stretch") !== "stretch") {
      const { height } = node.style;
      const style = { ...node.style, ...(typeof height === "number" ? { height: Math.max(0, height - over) } : {}), ...(padding.bottom ? { padding: { ...padding, bottom: Math.max(0, padding.bottom - over) } as Json } : {}) };
      return [{ ...node, style, children: ended(node.children, node, past) }];
    }
    if (BOXES.has(node.type)) return [{ ...node, style: sliced(node.style, true, false), fills: true as const, children: ended(node.children, node, past) }];
    const under = Math.max(0, over - (padding.bottom ?? 0));
    if (node.type === "Text" || node.type === "Heading") return [{ ...node, style: sliced(node.style, true, false), ends: under }];
    // An item that ends in a List ends where that does (it's measured with it, so it says how far past the foot both are).
    if (node.type === "ListItem") {
      const list = lastList(node);
      return [list ? { ...node, children: ended(node.children, node, { ...past, [list.path]: past[node.path] }) } : { ...node, ends: over }];
    }
    if (node.type === "Table") return [{ ...node, children: ended(node.children, node, past) }];
    if (node.type === "TableRow") return [{ ...node, style: typeof node.style.height === "number" ? { ...node.style, height: Math.max(0, node.style.height - over) } : node.style, children: ended(node.children, node, past) }];
    if (node.type === "TableCell") return [{ ...node, style: padding.bottom ? { ...node.style, padding: { ...padding, bottom: Math.max(0, padding.bottom - over) } as Json } : node.style, ends: under }];
    return [node];
  });
}

/** The List a ListItem ends in, if it does. */
function lastList(item: ResolvedNode): ResolvedNode | undefined {
  const last = itemParts(item).slice(-1)[0];
  return last && "list" in last ? last.list : undefined;
}

/** Blocks with less room under them on their sheet (`under`, px) than their last text runs past the foot: it's lifted by the rest. */
const lifted = (node: ResolvedNode, under: number): ResolvedNode => ({
  ...node,
  ...(node.ends !== undefined && node.ends > under ? { lifts: node.ends - under } : {}),
  children: node.children.map((child) => (typeof child === "string" ? child : lifted(child, under))),
});

/** A Document's pages as its plan places its blocks. */
export function flowedPages(root: ResolvedNode, plan: Plan): FlowedPage[] {
  const nodes = nodesOf(root);
  // The numbers each page as written was measured with: its own, of as many as were written.
  const doc = documentPages(root);
  const written = doc.pages;
  const total = written.length;
  return plan.pages.map(({ from, parts, past, header, footer }, index) => {
    const numbers = plan.numbers === undefined ? { number: from + 1, total } : { number: plan.numbers, total: plan.numbers };
    // A header's and a footer's: those it's drawn with.
    const drawn = { number: index + 1, total: plan.pages.length };
    const content = parts.map((part) => copy(part, nodes, numbers, plan.numbered)).filter((node): node is ResolvedNode => node !== undefined);
    // Under its content, its bottom margin; or a footer, which is on the sheet whole.
    const under = footer || doc.footer ? Infinity : pageBox(root.props).margin.bottom;
    return {
      from,
      content: past
        ? ended(content, written[from]?.page ?? root, past).flatMap((node) => (typeof node === "string" ? [] : [under === Infinity ? node : lifted(node, under)]))
        : content,
      header: header && copy(header, nodes, drawn),
      footer: footer && copy(footer, nodes, drawn),
    };
  });
}

/** How many characters a run counts for, as the PDF counts them; `numbers`, the page numbers it was measured with. */
export function lengthOf(child: ResolvedNode | string, numbers: { number: number; total: number }): number {
  if (typeof child === "string") return child.length;
  if (!shown(child)) return 0;
  switch (child.type) {
    case "LineBreak":
    case "Image":
      return 1;
    case "MergeTag":
      return `{{${child.props.name}}}`.length;
    case "PageNumber":
      return String(child.props.total ? numbers.total : numbers.number).length;
    default:
      return child.children.reduce((sum: number, run) => sum + lengthOf(run, numbers), 0);
  }
}

/** A run that counts as one piece: a line break, an image, a merge tag, a page number. */
const atomic = (child: ResolvedNode): boolean => child.type === "LineBreak" || child.type === "Image" || child.type === "MergeTag" || child.type === "PageNumber";

type Runs = Array<ResolvedNode | string>;
type Numbers = { number: number; total: number };

/**
 * A block of text's runs between two of its characters, a line's: strings cut, a Span or a Link kept around its part, a
 * run that counts as one piece (a line break, an image, a merge tag, a page number) whole, in the part it starts in. The
 * PDF can break a merge tag longer than its line between lines; the print HTML has it once, on the first of them.
 *
 * A Span's or a Link's id is on the first of its parts there is, so once, wherever its lines go: one that starts with a
 * line break has it on the line after, and one with nothing to draw (empty, or line breaks only) is there empty, on the
 * line it's at.
 */
export function runsBetween(children: Runs, from: number, to: number, numbers: Numbers): Runs {
  // What's at a line's end: the line break after it, whose place is this line's. The last line has all that's left.
  const next = breakAt(children, to, numbers) ? to + 1 : to;
  return cut(children, from, to, next >= children.reduce((sum: number, child) => sum + lengthOf(child, numbers), 0) ? Infinity : next, numbers);
}

function cut(children: Runs, from: number, to: number, next: number, numbers: Numbers): Runs {
  const out: Runs = [];
  let at = 0;
  for (const child of children) {
    const start = at;
    at += lengthOf(child, numbers);
    if (start >= next) break;
    if (typeof child === "string") {
      if (at > from && start < to) {
        const piece = child.slice(pastTag(child, Math.max(0, from - start)), pastTag(child, to - start));
        if (piece) out.push(piece);
      }
    } else if (atomic(child)) {
      if (at > start && start >= from && start < to) out.push(child.type === "Image" ? { ...child, inLine: true } : child);
    } else if (at >= from && shown(child)) {
      const inside = cut(child.children, from - start, to - start, next - start, numbers);
      if (inside.length) out.push({ ...child, id: drawn(child.children, from - start, numbers) ? undefined : child.id, children: inside });
      else if (start >= from && anchor(child, numbers)) out.push({ ...child, children: [] });
    }
  }
  return out;
}

/** Whether a Span or a Link has an id and nothing to draw: only a place, for a link to it. */
const anchor = (child: ResolvedNode, numbers: Numbers): boolean => child.id !== undefined && !drawn(child.children, Infinity, numbers);

/** Whether the lines before a character have anything of these runs on them: not line breaks, which are on none. */
function drawn(children: Runs, before: number, numbers: Numbers): boolean {
  let at = 0;
  for (const child of children) {
    const start = at;
    at += lengthOf(child, numbers);
    if (start >= before) return false;
    if (typeof child === "string" ? /[^\n]/.test(child.slice(0, before - start)) : atomic(child) ? at > start && child.type !== "LineBreak" : shown(child) && (drawn(child.children, before - start, numbers) || anchor(child, numbers))) return true;
  }
  return false;
}

/** Whether a block of text's character `offset` is a line break. */
export function breakAt(children: Runs, offset: number, numbers: Numbers): boolean {
  let at = 0;
  for (const child of children) {
    const start = at;
    at += lengthOf(child, numbers);
    if (offset < at) return typeof child === "string" ? child[offset - start] === "\n" : child.type === "LineBreak" || (!atomic(child) && breakAt(child.children, offset - start, numbers));
  }
  return false;
}

/** Whether a block of text's character `offset` is inside a run that counts as one piece (a merge tag), past its start. */
export function insideAtomic(children: Array<ResolvedNode | string>, offset: number, numbers: { number: number; total: number }): boolean {
  let at = 0;
  for (const child of children) {
    const length = lengthOf(child, numbers);
    const start = at;
    at += length;
    if (offset <= start) return false;
    if (offset < at && typeof child === "string") return pastTag(child, offset - start) !== offset - start;
    if (offset < at && typeof child !== "string") return atomic(child) || insideAtomic(child.children, offset - start, numbers);
  }
  return false;
}
