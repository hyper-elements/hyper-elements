/**
 * A Document as the PDF engine laid it out: where each block landed on its page, and what's past a page's room (cut
 * off), measured with the fonts the PDF is drawn in. What `layoutDocument()` returns, and what turns renderPdf's
 * `document/overflow` from an estimate (validate()'s, which has no fonts) into a measurement.
 */
import type { Plan, PlannedPart } from "@hyper-elements/core";
import { blocksOf, LEAST_ROOM, visibleEnd, type Page, type PlacedBlock, type PlacedPage } from "@hyper-elements/core/pdf";
import type { Diagnostic, ResolvedNode } from "@hyper-elements/react";
import { documentLines, type DocumentLine, type NodeTexts } from "./lines";

export type { DocumentLine, DocumentRun } from "./lines";

/** A block on a page of a Document, as the PDF draws it. Lengths are in px (96 to the inch), from its page's top left. */
export interface DocumentNode {
  path: string;
  id?: string;
  /** The template field it shows (its own `field`). */
  field?: string;
  type: string;
  /** The page it's on, from 1. A PageHeader's and a PageFooter's blocks are on every page. */
  page: number;
  /** Which part of it this is, from 0: a block that goes on to the next page has a part on each page it's on. */
  part: number;
  /** A block of text cut between pages: the characters of its text this part shows (from, and up to). */
  chars?: { start: number; end: number };
  x: number;
  y: number;
  width: number;
  height: number;
  /** A block of text's lines. */
  lines?: number;
  /**
   * With its lines (a paginator's `layout: true`): its text as its PDF draws it (`text`), and each of its lines on this
   * page, with where a caret goes between its characters (`lineBoxes`). A ListItem's, a TableCell's and a Button's own
   * text is theirs. Offsets are in `text`, in UTF-16 code units.
   */
  text?: string;
  lineBoxes?: DocumentLine[];
  /** Where it's past its page's room (the page less its margins, header and footer), which cuts it off: some of it, or all. */
  cut?: "some" | "all";
}

export interface DocumentPage {
  /** The page's number, from 1. */
  page: number;
  /** The paper, in px. */
  width: number;
  height: number;
  /** The room its content has: below its header and above its footer, in px from its top. */
  room: { top: number; bottom: number };
}

export interface DocumentLayout {
  pages: DocumentPage[];
  /** Each block that draws a node of the design, page by page, in the order drawn (a block before those inside it). */
  nodes: DocumentNode[];
  /** Laid out for some of its pages only (a paginator's `layout: { pages }`): those pages, whose nodes it has. */
  only?: number[];
  /** renderPdf()'s diagnostics: a page whose content doesn't fit says so, measured. */
  diagnostics: Diagnostic[];
}

/** A PDF point in px: a point is 1/72 of an inch, a px 1/96. */
const px = (points: number) => Math.round((points / 0.75) * 100) / 100;

/**
 * How far past a page's room a block may end and still show whole, in points: half a px. A height set in whole px (a
 * page's content height, as the HTML's page box rounds it) can end a hair past a room that isn't, and nothing of it is
 * cut that shows.
 */
const SLACK = 0.375;

const inside = (path: string, of: string) => path === of || path.startsWith(`${of}.`);

/** The paths of a page's header and footer, whose blocks are drawn outside its room. */
const chrome = (page: Page) => [page.header?.path, page.footer?.path].filter((path): path is string => path !== undefined);

/** What of a block is past its page's room: undefined where it all shows. */
function cutOf(block: PlacedBlock, room: PlacedPage["room"]): DocumentNode["cut"] {
  const bottom = room.bottom + SLACK;
  if (block.lines?.length) {
    const past = block.lines.filter((line) => line.top + line.height > bottom).length;
    return past === 0 ? undefined : past === block.lines.length ? "all" : "some";
  }
  if (block.y + block.height <= bottom) return undefined;
  return block.y >= room.bottom ? "all" : "some";
}

/** The nodes of a design by path, to name what a block draws. */
function byPath(root: ResolvedNode): Map<string, ResolvedNode> {
  const out = new Map<string, ResolvedNode>();
  const visit = (node: ResolvedNode) => {
    out.set(node.path, node);
    for (const child of node.children) if (typeof child !== "string") visit(child);
  };
  visit(root);
  return out;
}

/** Each part a page's plan places, by its block's path. */
function partsOf(parts: PlannedPart[], out = new Map<string, PlannedPart>()): Map<string, PlannedPart> {
  for (const part of parts) {
    out.set(part.path, part);
    if (part.children) partsOf(part.children, out);
  }
  return out;
}

/**
 * A list item with nothing but a List in it has no line of its own: its marker is beside that List's first line, so a
 * caret in it goes at that line's start, with no characters.
 */
function withItems(nodes: DocumentNode[]): DocumentNode[] {
  return nodes.map((node, i) => {
    if (node.type !== "ListItem" || node.lineBoxes || node.part > 0) return node;
    let first: DocumentLine | undefined;
    for (let j = i + 1; !first && j < nodes.length && nodes[j].page === node.page && inside(nodes[j].path, node.path); j++) first = nodes[j].lineBoxes?.[0];
    if (!first) return node;
    const { y, height, baseline } = first;
    const rtl = first.runs[0]?.rtl;
    return { ...node, text: "", lineBoxes: [{ start: 0, end: 0, x: rtl ? first.x + first.width : first.x, width: 0, y, height, baseline, runs: [] }] };
  });
}

/**
 * The Document as laid out: its pages, and each block on each; with the plan it was flowed by, where it was. `texts`,
 * each node's text (lines.ts's nodeTexts()): with its lines, where they were drawn with their characters.
 */
export function documentLayout(root: ResolvedNode, pages: Page[], placed: PlacedPage[], diagnostics: Diagnostic[], plan?: Plan, texts?: NodeTexts, only?: ReadonlySet<number>): DocumentLayout {
  const nodes = byPath(root);
  return {
    pages: pages.map((page, i) => ({ page: i + 1, width: px(page.width), height: px(page.height), room: { top: px(placed[i].room.top), bottom: px(placed[i].room.bottom) } })),
    nodes: withItems(placed.flatMap(({ room, blocks }, i) => {
      if (only && !only.has(i + 1)) return [];
      const outside = chrome(pages[i]);
      const planned = plan?.pages[i];
      const parts = planned ? partsOf(planned.parts) : new Map<string, PlannedPart>();
      return blocks.map((block): DocumentNode => {
        const node = nodes.get(block.path);
        const cut = outside.some((path) => inside(block.path, path)) ? undefined : cutOf(block, room);
        const planned = parts.get(block.path);
        // A block of text all on this page (no part of it goes on) is drawn as written: the lines its plan lists are its own.
        const part = planned && planned.first && planned.last ? { ...planned, lines: undefined } : planned;
        const count = block.lines?.length ?? part?.lines?.length;
        // All of it on this page (no part of it goes on): its text as this page draws it, with its page numbers.
        const own = texts?.(block.path, i, part === undefined || (part.first && part.last));
        const text = own?.text;
        const at = own?.at ?? ((offset: number) => offset);
        const lineBoxes = own && documentLines(own, block, part);
        return {
          path: block.path,
          ...(node?.id ? { id: node.id } : {}),
          ...(node?.field ? { field: node.field } : {}),
          type: node?.type ?? "",
          page: i + 1,
          part: part?.part ?? 0,
          ...(part?.lines?.length ? { chars: { start: at(part.lines[0].start), end: at(part.lines[part.lines.length - 1].end) } } : {}),
          x: px(block.x),
          y: px(block.y),
          width: px(block.width),
          height: px(block.height),
          ...(count !== undefined ? { lines: count } : {}),
          ...(lineBoxes ? { text, lineBoxes } : {}),
          ...(cut ? { cut } : {}),
        };
      });
    })),
    diagnostics,
    ...(only ? { only: [...only] } : {}),
  };
}

/**
 * Whether all that's past a page's room is empty: a line's space below its letters, a Section's padding below what's in
 * it. Not a page with nothing on it, or a block given a height past it: a box taller than its page is said.
 */
function spare(page: Page, placed: PlacedPage, content: PlacedBlock[]): boolean {
  const { room } = placed;
  const end = visibleEnd(page, placed);
  if (end <= room.top || end > room.bottom + SLACK) return false;
  const written = blocksOf({ ...page, header: undefined, footer: undefined });
  return !content.some((block) => {
    const at = written.get(block.path);
    return at && "style" in at && at.style.height !== undefined && cutOf(block, room);
  });
}

/**
 * Each page whose content runs past its room once it's flowed (what can't go on to another page), measured: said at the
 * first block cut off (the deepest one, so a long Text in a Column is named rather than the Column), with how tall the
 * content is beside its room.
 */
export function measuredOverflow(root: ResolvedNode, pages: Page[], placed: PlacedPage[]): Diagnostic[] {
  const nodes = byPath(root);
  const out: Diagnostic[] = [];
  placed.forEach(({ room, blocks }, i) => {
    const outside = chrome(pages[i]);
    const content = blocks.filter((block) => !outside.some((path) => inside(block.path, path)));
    const bottom = Math.max(room.top, ...content.map((block) => block.y + block.height));
    if (bottom <= room.bottom + SLACK || (pages[i] && spare(pages[i], placed[i], content))) return;
    let first = content.find((block) => cutOf(block, room));
    for (const block of content) if (first && block !== first && inside(block.path, first.path) && cutOf(block, room)) first = block;
    const height = room.bottom - room.top;
    const id = first && nodes.get(first.path)?.id;
    out.push({
      code: "document/overflow",
      severity: "warning",
      // A page whose header and footer take all of it (react-pdf shrinks them to share it) has no room at all: its content
      // isn't sent on to pages with none either (flow.ts).
      message:
        height >= LEAST_ROOM
          ? `Page ${i + 1}'s content is ${Math.round(((bottom - room.top) / height) * 100)}% as tall as its room, measured with its fonts, and what runs past it can't go on to the next page (an image, a list item with the Lists in it, a table row, a block with a set height and a Row whose columns sit at its middle or end stay whole). What doesn't fit is cut off, from here on`
          : `Page ${i + 1}'s header and footer take all of its height, so its content has no room and is cut off: make them shorter, or the page's margins smaller`,
      path: first?.path ?? "root",
      ...(id ? { nodeId: id } : {}),
    });
  });
  return out;
}
