/**
 * A page's content flowed onto as many pages as it needs: from its blocks as written (what can split, and how) and as
 * measured at full height (../plan.ts's MeasuredPage), a Plan of which part of which block goes on which page. Pure.
 *
 * - A block of text is split between its lines, keeping at least two on each side (orphans and widows), never after a
 *   line that ends in a word broken by a hyphen. One taller than its room on a page of its own (a Section's padding
 *   above it taken off) is split as it fits, however few its lines.
 * - A stack of blocks (a Section, a Column, a List) is split between and inside them; a table between its rows, with
 *   its header rows on top of each page it goes on to and its footer rows at the foot of each. Its footer rows stay
 *   together, with its last row above them, so no page has its header and its footer only: a table that would leave one
 *   there goes on whole, where it fits on a page. A stack that's cut has its top edge on its first part only, its
 *   bottom edge on its last (paint.ts slices its style); what it ends with goes on with that edge where the edge
 *   doesn't fit below it.
 * - A Row taller than a page is split by its columns, whatever they are (Columns, texts, Rows): each goes on to the next
 *   page in its own place, as wide as it was measured, split its own way; one that has ended, or can't start on a page,
 *   keeps its room there empty. One that fits on a page goes on to the next whole, as side-by-side blocks read best
 *   together.
 * - Anything else stays whole: an image, a drawing, a Button, a block with a set height. One taller than a page stays
 *   where it starts and is cut off there (it would be on any page).
 * - A heading isn't left last on a page: it goes on with what follows it, and a Section or a Column it opens with it.
 * - A block placed whole carries its lines, as measured (a block of text's; a table cell's, a Button's, a Link's or a
 *   list item's own text's), and the blocks in it that carry theirs, however deep and whatever holds them, so the print
 *   HTML draws each line where the PDF does: a browser's own line breaks can differ by a word.
 *
 * What's fitted first: the content (each page takes at least one block, or part of one), then orphans and widows,
 * then keeping a heading with what follows.
 */
import type { Block, Page, Style } from "./model";
import { isWhole, type MeasuredBlock, type MeasuredLine, type MeasuredPage, type PlannedLine, type PlannedPage, type PlannedPart } from "../plan";
import { ROUNDING } from "./visible";

/** How far past the room a block may end and still fit: the engine lays out in 32-bit floats. */
const SLACK = 0.01;
/**
 * The least room a page needs for its content to go on to more pages, in points: with less, beside a header and a footer
 * that take the page, no page after it would show any of it either, so it's all on the one page, which says it's cut off.
 */
export const LEAST_ROOM = 6;
/** Lines a block of text keeps on each side of a page's end. */
const ORPHANS = 2;
const WIDOWS = 2;
/** How many lines a page gives up at most so that it doesn't end in a word broken by a hyphen. */
const HYPHENS = 3;

/** A block still to be placed: whole, or what's left of it after a page. */
interface Piece {
  block: Block;
  measured: MeasuredBlock;
  /** Nothing of it has been placed yet. */
  whole: boolean;
  /** Its parts placed so far. */
  parts: number;
  /** A block of text that can be split: the first of its lines left. */
  text?: { from: number };
  /**
   * A stack's blocks left (a table's rows), in order; and a table's header rows, which each page it goes on to repeats
   * on top, and its footer rows, which each repeats at its foot.
   */
  children?: Piece[];
  header?: Piece[];
  footer?: Piece[];
  /** A Row whose columns go on side by side, each its own way. */
  row?: boolean;
  /** A Row's column that has ended on a page before: it keeps its room, empty. */
  ended?: boolean;
  /** The blocks in one that stays whole (a Row at its middle, a Layer, a table's row): it's drawn with them, each with its lines. */
  inside?: Piece[];
}

const number = (value: unknown): number => (typeof value === "number" ? value : 0);
const edgeTop = (style: Style) => number(style.paddingTop) + number(style.borderTopWidth);
const edgeBottom = (style: Style) => number(style.paddingBottom) + number(style.borderBottomWidth);
const gapOf = (style: Style) => number(style.gap);
const styleOf = (block: Block) => ("style" in block ? block.style : {});

/** The blocks with a path in a block, the nearest ones: through the boxes and links with none it's drawn with. */
function within(block: Block): Block[] {
  if (block.kind !== "box" && block.kind !== "link") return [];
  return block.children.flatMap((child) => (child.path !== undefined ? [child] : within(child)));
}

/**
 * A block as a piece to place, with what it can be split by; undefined where it wasn't measured (then the page isn't
 * flowed).
 */
function pieceOf(block: Block, measured: ReadonlyMap<string, MeasuredBlock>): Piece | undefined {
  const measures = block.path !== undefined ? measured.get(block.path) : undefined;
  if (!measures) return undefined;
  const piece: Piece = { block, measured: measures, whole: true, parts: 0 };
  const splits = (block.kind === "box" || block.kind === "text" || block.kind === "link") && block.style.height === undefined ? block.splits : undefined;
  // One that stays whole, with the blocks in it, where each was measured.
  const whole = (): Piece => {
    const blocks = within(block).map((child) => pieceOf(child, measured));
    if (blocks.length && blocks.every((child): child is Piece => child !== undefined)) piece.inside = blocks;
    return piece;
  };
  // (One of fewer lines than leave two on each side is split only where it's taller than a page: Planner.lines.)
  if (splits === "lines" && measures.lines && measures.lines.length >= 2) {
    piece.text = { from: 0 };
  } else if ((splits === "children" || splits === "rows" || splits === "columns") && block.kind === "box") {
    // A stack with nothing in it can't be split: it stays whole (cut off where it's taller than a page).
    if (!block.children.length) return piece;
    const children: Piece[] = [];
    for (const child of block.children) {
      const childPiece = pieceOf(child, measured);
      // A child that wasn't measured: the stack stays whole.
      if (!childPiece) return whole();
      children.push(childPiece);
    }
    piece.children = children;
    if (splits === "columns") piece.row = true;
    if (splits === "rows") {
      // A table's header rows: those it starts with. A table of header rows only has nothing to repeat them over.
      const count = children.findIndex((child) => !(child.block.kind === "box" && child.block.repeat));
      if (count > 0) piece.header = children.slice(0, count);
      // Its footer rows: from the first after its header rows on, as the print HTML's <tfoot> holds them, where rows are
      // left above them.
      const foot = children.findIndex((child, i) => i >= Math.max(count, 0) && child.block.kind === "box" && child.block.foot);
      if (foot > Math.max(count, 0)) piece.footer = children.slice(foot);
    }
  } else return whole();
  return piece;
}

/** How tall what's left of a piece is, drawn as it would be: whole as measured, else from its parts. */
function heightOf(piece: Piece): number {
  const { measured } = piece;
  if (piece.ended) return 0;
  if (piece.whole) return measured.height;
  if (piece.text) return measured.y + measured.height - measured.lines![piece.text.from].top;
  const children = piece.children ?? [];
  const style = styleOf(piece.block);
  if (piece.row) return Math.max(0, ...children.map(heightOf)) + edgeBottom(style);
  return children.reduce((sum, child) => sum + heightOf(child), 0) + gapOf(style) * Math.max(0, children.length - 1) + edgeBottom(style);
}

/** How far down what's seen of what's left of a piece goes, drawn as it would be: heightOf() less the empty room at its end (0: nothing's seen of it). */
function seenOf(piece: Piece): number {
  const { measured } = piece;
  if (piece.ended) return 0;
  const seen = measured.seen ?? measured.y + measured.height;
  if (piece.whole) return Math.max(0, seen - measured.y);
  if (piece.text) return Math.max(0, seen - measured.lines![piece.text.from].top);
  const style = styleOf(piece.block);
  if (number(style.borderBottomWidth)) return heightOf(piece);
  const children = piece.children ?? [];
  if (piece.row) return Math.max(0, ...children.map(seenOf));
  let top = 0;
  let end = 0;
  for (const child of children) {
    const own = seenOf(child);
    if (own > 0) end = top + own;
    top += heightOf(child) + gapOf(style);
  }
  return end;
}

/**
 * The blocks of a stack that end past its page's foot, by their paths, and those in them: `over`, how far past it the
 * stack's content ends. A block that ends above it isn't one, whatever comes after it.
 */
function pastFoot(stack: Piece, over: number, out: Record<string, number> = {}): Record<string, number> {
  const { measured, whole, row } = stack;
  const children = stack.children ?? stack.inside ?? [];
  const style = styleOf(stack.block);
  const foot = measured.y + measured.height - over;
  const tallest = row ? Math.max(0, ...children.map(heightOf)) : 0;
  let below = over - edgeBottom(style);
  for (const child of [...children].reverse()) {
    const past = whole ? child.measured.y + child.measured.height - foot : row ? below - tallest + heightOf(child) : below;
    if (past > SLACK && !child.ended) {
      out[child.measured.path] = Math.round(past * 1000) / 1000;
      pastFoot(child, past, out);
    }
    if (!row) below -= heightOf(child) + gapOf(style);
  }
  return out;
}

/** A measured line as a plan's: what painting it takes. */
const planned = ({ start, end, hyphenated, wordSpacing, printed, height, over, tall }: MeasuredLine): PlannedLine => ({ start, end, hyphenated, wordSpacing, ...(printed !== undefined ? { printed } : {}), height, ...(over ? { over } : {}), ...(tall ? { tall } : {}) });

/** A Row's column with nothing on a page: its room, empty. */
const empty = (piece: Piece): PlannedPart => ({ path: piece.measured.path, part: piece.parts, first: false, last: false, empty: true });

/**
 * How wide a Row's child (or a Link) is measured to be, for a part of it to keep: where it has no width of its own (as
 * wide as what it holds, which is another width on each page), or its Row shrank it. Undefined where its own width is
 * the one it has.
 */
function widthOf(piece: Piece): number | undefined {
  const own = "fits" in piece.block && piece.block.fits ? undefined : styleOf(piece.block).width;
  return typeof own === "number" && Math.abs(own - piece.measured.width) < 0.5 ? undefined : widened(piece);
}

/**
 * A piece's measured width, a hair more (up to a fiftieth of a point): at just its width, a line that just fits could be
 * broken again. As the 32-bit float an engine's flexbox holds it in, in steps of a fiftieth that start between the
 * widths a design or a font is likely to give (at 0.01373 past one), so it's the same measured with or without drawing.
 */
const widened = ({ measured }: Piece): number => (Math.floor(Math.fround(measured.width) * 50 + 0.3137) + 1) / 50;

/**
 * A part of a Row's child, with its width where its block doesn't say it (not one that's drawn whole and stays whole: an
 * image), or where nothing of it's drawn: with no padding, its share of its Row would be another.
 */
function across(part: PlannedPart, child: Piece): PlannedPart {
  const splits = "splits" in child.block && child.block.splits !== undefined;
  const width = part.empty ? widened(child) : splits ? widthOf(child) : undefined;
  return width === undefined ? part : { ...part, width };
}

/** A Row's column once its last part is placed: it keeps its room on the pages its Row goes on to. */
const ended = (piece: Piece): Piece => ({ ...piece, whole: false, ended: true, parts: piece.parts + 1 });

/**
 * A piece placed whole: its block as written, with what draws it where its PDF does. Its lines as measured (its text's,
 * but an Html block's, whose markup the print HTML writes as it is) and the blocks in it, each whole (a stack's; any
 * other block's where one has lines in it). So the print HTML draws each line of each text where the PDF does, not where
 * the browser would break it.
 */
function entire(piece: Piece): PlannedPart {
  const { block, measured } = piece;
  const part: PlannedPart = { path: measured.path, part: 0, first: true, last: true };
  if (measured.lines?.length && !(block.kind === "text" && block.splits !== "lines")) part.lines = measured.lines.map(planned);
  if (piece.children) part.children = piece.children.map(entire);
  else {
    const inside = (piece.inside ?? []).map(entire);
    if (!inside.every(isWhole)) part.children = inside;
  }
  return part;
}

/**
 * A page's header or footer, whole, with its lines as measured on that page: undefined where it wasn't measured, or has
 * none (it's drawn as written).
 */
export function linedPart(block: Block | undefined, measured: MeasuredPage): PlannedPart | undefined {
  const piece = block && pieceOf(block, new Map(measured.blocks.map((inner) => [inner.path, inner])));
  const part = piece && entire(piece);
  return part && !isWhole(part) ? part : undefined;
}

/** What's left of a piece, as its last part: whole as written, or the part of it left (a Row's column that's ended, empty). */
function rest(piece: Piece): PlannedPart {
  const { path } = piece.measured;
  if (piece.ended) return empty(piece);
  if (piece.whole) return entire(piece);
  if (piece.text) return { path, part: piece.parts, ...(piece.block.kind === "link" ? { width: widthOf(piece) } : {}), first: false, last: true, lines: piece.measured.lines!.slice(piece.text.from).map(planned) };
  return { path, part: piece.parts, first: false, last: true, children: (piece.children ?? []).map((child) => (piece.row ? across(rest(child), child) : rest(child))) };
}

interface Taken {
  /** The part placed on this page, and how tall it's drawn. */
  part: PlannedPart;
  height: number;
  /** What's left for the next page. */
  rest?: Piece;
}

/** A heading, to keep with what follows it. */
const keptWithNext = (piece: Piece) => piece.block.kind === "text" && piece.block.keepWithNext === true;

class Planner {
  /** `room`: an empty page's, to tell whether a table's header rows and a row fit on one. */
  constructor(private readonly room: number) {}

  /**
   * What's been taken of each piece, by the room it had: a Row places its columns again to leave its bottom edge room, and
   * each Row in it does too, so without it a Row in a Row, and so on, would double the work each time.
   */
  private readonly taken = new WeakMap<Piece, Map<string, Taken | undefined>>();

  /**
   * As much of a piece as fits in `room`, which isn't all of it (the caller places a piece that fits whole). Undefined
   * where none of it fits, unless `force` (the top of an empty page), where some of it is placed even if it can't fit.
   */
  take(piece: Piece, room: number, force: boolean, fresh = force): Taken | undefined {
    if (piece.text) return this.lines(piece, room, force);
    const before = this.taken.get(piece) ?? new Map<string, Taken | undefined>();
    this.taken.set(piece, before);
    // (To a millionth of a point: the same room, come to by taking edges from it in another order, is the same.)
    const key = `${Math.round(room * 1e6)} ${force} ${fresh}`;
    if (!before.has(key)) before.set(key, this.split(piece, room, force, fresh));
    return before.get(key);
  }

  private split(piece: Piece, room: number, force: boolean, fresh: boolean): Taken | undefined {
    if (piece.row) return this.row(piece, room, force, fresh);
    if (piece.children) return this.stack(piece, room, force);
    return force ? { part: rest(piece), height: heightOf(piece) } : undefined;
  }

  /**
   * A Row's columns side by side, each as much of it as fits in `room` (split its own way), a column that has ended or
   * can't start here keeping its room empty. A Row that would fit on a page of its own goes on to the next whole, unless
   * this page holds nothing before it but headings kept with it (`fresh`), where it would leave them alone.
   */
  row(piece: Piece, room: number, force: boolean, fresh: boolean): Taken | undefined {
    if (piece.whole && !fresh && heightOf(piece) <= this.room + SLACK) return undefined;
    const style = styleOf(piece.block);
    const top = piece.whole ? edgeTop(style) : 0;
    const bottom = edgeBottom(style);
    const columns = (space: number) => {
      const parts: PlannedPart[] = [];
      const left: Piece[] = [];
      let tallest = 0;
      const place = (part: PlannedPart, height: number, next: Piece) => {
        parts.push(across(part, next));
        tallest = Math.max(tallest, height);
        left.push(next);
      };
      for (const child of piece.children!) {
        const height = heightOf(child);
        if (child.ended) place(empty(child), 0, child);
        else if (height <= space + SLACK) place(rest(child), height, ended(child));
        else {
          const taken = this.take(child, space, force);
          if (taken) place(taken.part, taken.height, taken.rest ?? ended(child));
          // A block that can't be split and is taller than any page: it's cut off wherever it goes, so it stays here.
          else if (!child.text && !child.children && height > this.room + SLACK) place(rest(child), height, ended(child));
          else place(empty(child), 0, child);
        }
      }
      return { parts, left, tallest };
    };
    let laid = columns(room - top);
    // Every column ends here, but the Row's bottom edge doesn't fit below them: placed again, leaving it room, so that
    // what doesn't fit then goes on with the edge. Where that leaves nothing less to go on (a column that can't be split
    // so), they end here, the edge past the room, as on any page.
    if (bottom > 0 && laid.left.every((child) => child.ended) && top + laid.tallest + bottom > room + SLACK) {
      const again = columns(room - top - bottom);
      const after = heightOf({ ...piece, whole: false, children: again.left });
      if (!again.parts.every((part) => part.empty) && after < heightOf(piece) - SLACK) laid = again;
    }
    const { parts, left, tallest } = laid;
    if (parts.every((part) => part.empty)) return undefined;
    const { path } = piece.measured;
    if (left.every((child) => child.ended)) return { part: { path, part: piece.parts, first: piece.whole, last: true, children: parts }, height: top + tallest + edgeBottom(style) };
    return { part: { path, part: piece.parts, first: piece.whole, last: false, children: parts }, height: top + tallest, rest: { ...piece, whole: false, parts: piece.parts + 1, children: left } };
  }

  /** A block of text's lines that fit: two at least, leaving two at least, not after a hyphen; with `force`, one at least. */
  lines(piece: Piece, room: number, force: boolean): Taken | undefined {
    const { measured } = piece;
    const { from } = piece.text!;
    const lines = measured.lines!;
    // Too few lines to leave two on each side: it goes on to the next page whole, where it fits on one. Taller than a
    // page, or than what's left of a page it starts (a Section's padding above it), it's split as it fits rather than
    // cut off.
    if (!force && from === 0 && lines.length < ORPHANS + WIDOWS && heightOf(piece) <= this.room + SLACK) return undefined;
    const top = from === 0 ? measured.y : lines[from].top;
    // Its first part's top edge, where its lines were measured from inside its padding only: its engine sets a block of
    // text's lines over its top border, which a part drawn line by line has above them (paint.ts).
    const lead = from === 0 ? Math.max(0, edgeTop(styleOf(piece.block)) - (lines[0].top - measured.y)) : 0;
    const bottom = (to: number) => lines[to - 1].top + lines[to - 1].height - top + lead;
    const fits = (to: number) => bottom(to) <= room + SLACK;
    let to = -1;
    // The most lines that fit (they're as tall as they go on: found by halves), then back from there past a line broken
    // by a hyphen, two lines left at least: past a few, where so many in a row are broken that the page would end far
    // above its foot, all that fit.
    let low = from + ORPHANS;
    let high = lines.length - WIDOWS;
    if (low <= high && fits(low)) {
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (fits(middle)) low = middle;
        else high = middle - 1;
      }
      for (let end = low; end >= from + ORPHANS && end >= low - HYPHENS; end--) {
        if (!lines[end - 1].hyphenated) {
          to = end;
          break;
        }
      }
      if (to < 0 && low - HYPHENS > from + ORPHANS) to = low;
    }
    if (to < 0 && force) {
      // Fitting comes first: as many lines as fit, one at least.
      to = from + 1;
      while (to + 1 < lines.length && fits(to + 1)) to += 1;
    }
    if (to < 0) return undefined;
    // A Link's part is as wide as all of it, whichever lines it has.
    const width = piece.block.kind === "link" ? widthOf(piece) : undefined;
    const wide = width === undefined ? {} : { width };
    // Forced to take its last line (a page with less room than a line): its last part, nothing left to go on.
    if (to >= lines.length) return { part: { path: measured.path, part: piece.parts, ...wide, first: from === 0, last: true, lines: lines.slice(from).map(planned) }, height: bottom(lines.length) };
    return {
      part: { path: measured.path, part: piece.parts, ...wide, first: from === 0, last: false, lines: lines.slice(from, to).map(planned) },
      height: bottom(to),
      rest: { ...piece, whole: false, parts: piece.parts + 1, text: { from: to } },
    };
  }

  /** A stack's blocks that fit, the one the page ends in split; a heading that would end the page goes on with what follows. */
  stack(piece: Piece, room: number, force: boolean): Taken | undefined {
    const style = styleOf(piece.block);
    const top = piece.whole ? edgeTop(style) : 0;
    const gap = gapOf(style);
    const children = piece.children!;
    const header = piece.header ?? [];
    const footer = piece.footer ?? [];
    // A table's footer rows go at the foot of each page it goes on to, where they, its header rows and its tallest row fit
    // on a page: each row above them leaves them room.
    const footHeight = footer.reduce((sum, row) => sum + heightOf(row) + gap, 0);
    const headHeight = header.reduce((sum, row) => sum + heightOf(row) + gap, 0);
    const repeatFoot =
      footer.length > 0 && headHeight + footHeight + Math.max(0, ...children.filter((child) => !footer.includes(child) && !header.includes(child)).map(heightOf)) <= this.room + SLACK;
    // What's placed: each child placed whole (with its piece, to move it on again) or the part of one.
    const placed: Array<{ part: PlannedPart; height: number; whole?: Piece }> = [];
    const used = () => top + placed.reduce((sum, entry, i) => sum + entry.height + (i ? gap : 0), 0);
    /** Whether nothing's placed but a table's header rows. */
    const headed = () => placed.every((entry) => entry.whole !== undefined && header.includes(entry.whole));
    // A table's last row before its footer rows is placed with them and its bottom edge, or goes on with them: alone on a
    // page under its header rows, they'd foot nothing. Where they fit on a page together, and something's left on this
    // one: a row of the table, or what's above it, the table then going on whole.
    const last = children.findIndex((child) => footer.includes(child)) - 1;
    const footed = (row: Piece) => (!headed() || !force) && (headed() ? top : 0) + headHeight + heightOf(row) + footHeight + edgeBottom(style) <= this.room + SLACK;
    let left: Piece[] = [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const height = heightOf(child);
      const foot = i === last && !header.includes(child) && footed(child) ? footHeight + edgeBottom(style) : repeatFoot && !footer.includes(child) ? footHeight : 0;
      const free = room - used() - (placed.length ? gap : 0);
      // The first row at the top of a page that fits there only without the footer rows below it goes without them, rather
      // than leave them there with no row.
      const space = foot && force && height > free - foot + SLACK && height <= free + SLACK && headed() ? free : free - foot;
      // The last block placed whole ends the stack on this page: its bottom edge goes below it, here.
      const edge = i === children.length - 1 ? edgeBottom(style) : 0;
      if (height <= space - edge + SLACK) {
        placed.push({ part: rest(child), height, whole: child });
        continue;
      }
      // Fresh: nothing's placed before it on this page but headings kept with what follows.
      const fresh = force && placed.every((entry) => entry.whole !== undefined && keptWithNext(entry.whole));
      const first = force && placed.length === 0;
      // A last block that fits only without the edge below it is split leaving the edge room, so that what's left of it
      // goes on with the edge. One that doesn't fit either way is split as it would be: the stack doesn't end here.
      const within = edge > 0 && height <= space + SLACK;
      let part = this.take(child, within ? space - edge : space, first, fresh);
      // At the top of a page, with nothing above it but a table's header rows (which go on with what's left of it): where
      // it can't be split so (nothing of it goes on before the edge), it ends here, its edge past the room, as on any page.
      const top = force && placed.every((entry) => entry.whole !== undefined && header.includes(entry.whole));
      if (within && top && (!part || (part.rest && heightOf(part.rest) >= height - SLACK))) part = { part: rest(child), height };
      if (part) {
        placed.push({ part: part.part, height: part.height });
        left = part.rest ? [part.rest, ...children.slice(i + 1)] : children.slice(i + 1);
      } else if (!child.text && !child.children && height > this.room + SLACK) {
        // A block that can't be split and is taller than any page: it's cut off wherever it goes, so it stays where it
        // starts rather than leaving this page short.
        placed.push({ part: rest(child), height, whole: child });
        left = children.slice(i + 1);
      } else left = children.slice(i);
      break;
    }
    // A heading (or headings) that would end the page goes on with what follows, where something else stays, and where
    // they fit a page with it: a run of headings with nothing else after it, or longer than a page, fills this one.
    const heading = (entry: (typeof placed)[number] | undefined) => entry?.whole !== undefined && keptWithNext(entry.whole);
    const next = left.findIndex((child) => !keptWithNext(child));
    let run = left.slice(0, Math.max(next, 0)).reduce((sum, child) => sum + heightOf(child) + gap, 0);
    for (let i = placed.length - 1; heading(placed[i]); i--) run += placed[i].height + gap;
    const goOn = next >= 0 && run <= this.room + SLACK;
    // (All of this page headings: the last one only.)
    if (goOn && placed.every(heading) && force) {
      if (placed.length > 1) left = [placed.pop()!.whole!, ...left];
    } else if (goOn) while (placed.length > 1 && heading(placed[placed.length - 1])) left = [placed.pop()!.whole!, ...left];
    // Where they go on without it (it's too tall to be on a page with them), a table's footer rows go on together.
    if (left.length && left.every((child) => footer.includes(child)) && headHeight + footHeight + edgeBottom(style) <= this.room + SLACK) {
      const rows = placed.filter((entry) => !entry.whole || !footer.includes(entry.whole));
      if (rows.some((entry) => !entry.whole || !header.includes(entry.whole))) left = [...placed.splice(rows.length).map((entry) => entry.whole!), ...left];
    }
    // A table whose header rows alone would end the page goes on whole.
    if (left.length && placed.every((entry) => entry.whole && header.includes(entry.whole)) && !force) return undefined;
    // A Section or a Column that would end the page with the headings it opens with goes on whole, with them.
    if (goOn && placed.length && placed.every(heading) && !force) return undefined;
    if (!placed.length) return undefined;
    // A table that goes on: its footer rows at this page's foot too, below a row of it.
    if (repeatFoot && left.length && !footer.includes(left[0]) && !headed() && used() + footHeight <= room + SLACK) for (const row of footer) placed.push({ part: rest(row), height: heightOf(row), whole: row });
    // A table that goes on: its header rows again on top, where they and a row fit on a page.
    if (header.length && left.length && !header.includes(left[0])) {
      if (headHeight + heightOf(left[0]) <= this.room + SLACK) left = [...header, ...left];
    }
    const height = used();
    const { path } = piece.measured;
    const parts = placed.map((entry) => entry.part);
    if (!left.length) return { part: { path, part: piece.parts, first: piece.whole, last: true, children: parts }, height: height + edgeBottom(style) };
    return { part: { path, part: piece.parts, first: piece.whole, last: false, children: parts }, height, rest: { ...piece, whole: false, parts: piece.parts + 1, children: left } };
  }
}

/**
 * A page's content as planned pages, from its blocks as written and as measured at full height, its content's room
 * that tall; `from`, the page's index. Undefined where a block wasn't measured. Where all that's seen of it fits as its
 * engine laid it out (give or take its rounding), it's one page, each block whole on it with its lines, whatever the
 * Document's other pages do.
 */
export function flowPage(page: Page, measured: MeasuredPage, from: number): PlannedPage[] | undefined {
  const byPath = new Map(measured.blocks.map((block) => [block.path, block]));
  const pieces: Piece[] = [];
  for (const block of page.content) {
    const piece = pieceOf(block, byPath);
    if (!piece) return undefined;
    pieces.push(piece);
  }
  const room = measured.room.bottom - measured.room.top;
  // The page's content as a stack of its own: its gap between, no edges.
  const top = measured.room.top;
  const bottom = Math.max(top, ...pieces.map((piece) => piece.measured.y + piece.measured.height));
  const stack: Piece = {
    block: { kind: "box", splits: "children", style: { gap: page.gap }, children: page.content },
    measured: { path: "", x: 0, y: top, width: 0, height: bottom - top },
    whole: true,
    parts: 0,
    children: pieces,
  };
  const seen = Math.max(measured.room.top, ...pieces.map((piece) => piece.measured.seen ?? piece.measured.y + piece.measured.height));
  if (room < LEAST_ROOM || seen <= measured.room.bottom + ROUNDING) {
    const past = room < LEAST_ROOM ? {} : pastFoot(stack, bottom - measured.room.bottom);
    return [{ from, parts: pieces.map(entire), ...(Object.keys(past).length ? { past } : {}) }];
  }
  let left: Piece | undefined = stack;
  const planner = new Planner(room);
  const pages: PlannedPage[] = [];
  // Each page takes a block or a line of what's left at least, so no plan needs more pages than there are of both.
  // Past that, planning has gone round without placing anything (a fault here): what's left is cut off on the last page,
  // as content too tall for one is, rather than planned without end.
  const most = measured.blocks.reduce((sum, block) => sum + 1 + (block.lines?.length ?? 0), 1);
  while (left) {
    if (heightOf(left) <= room + SLACK || pages.length >= most) {
      pages.push({ from, parts: rest(left).children ?? left.children!.map(rest) });
      left = undefined;
    } else {
      const taken = planner.take(left, room, true);
      // Nothing of it could be placed (a fault here): what's left is cut off on this page rather than lost. Nor is there a
      // page after this one for what's empty (an empty Text, a spacer at the end): it would be blank.
      if (!taken || (taken.rest && !seenOf(taken.rest))) {
        pages.push({ from, parts: rest(left).children ?? left.children!.map(rest), ...(taken && seenOf(left) <= room + ROUNDING ? { past: pastFoot(left, heightOf(left) - room) } : {}) });
        break;
      }
      pages.push({ from, parts: taken.part.children! });
      left = taken.rest;
    }
  }
  return pages;
}
