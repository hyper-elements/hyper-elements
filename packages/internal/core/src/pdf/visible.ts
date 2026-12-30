/**
 * How far down a page what's seen of its content goes: its words, pictures, borders and filled boxes, not the empty
 * room under them (the space below a line's letters, a Section's bottom padding, an empty Text, a spacer). A page fits
 * where all that's seen of it does: what's past its foot is empty, so it's no reason for another page.
 */
import type { Block, Page, PlacedBlock, PlacedPage, Run, Style } from "./model";

/** How far below its baseline a line's letters go at most, of how far above it they do. */
const DESCENT = 0.25;

const number = (value: unknown): number => (typeof value === "number" ? value : 0);
const written = (runs: Run[]): boolean => runs.some((run) => (typeof run === "string" ? run.trim() !== "" : run.kind === "image" || written(run.runs)));

/** Whether a color shows (as parseColor() writes it): not one wholly see-through. */
const shows = (color: unknown): boolean => color !== undefined && color !== "transparent" && !/^rgba\(.*, 0\)$/.test(String(color));
/** Whether a box's border on a side shows. */
const lined = (style: Style, side: "Top" | "Right" | "Bottom" | "Left"): boolean => number(style[`border${side}Width`]) > 0 && shows(style[`border${side}Color`] ?? "black");

/** Something seen in a block that isn't placed on its own (an unnamed box's fill): its block, to its bottom. */
const SOMEWHERE = Infinity;
const NOTHING = -Infinity;

/** Where the last of a block's lines with something in it ends, its letters' descent with it. */
function wordsEnd({ boxes, y, height }: PlacedBlock): number {
  // Its words aren't placed line by line (or none of them is drawn): anywhere in it.
  if (!boxes) return y + height;
  for (let i = boxes.length - 1; i >= 0; i--) {
    const line = boxes[i];
    if (!line.blank && line.text.trim()) return line.top + Math.min(line.height, line.ascent * (1 + DESCENT));
  }
  return NOTHING;
}

/**
 * Where what's seen of each of some blocks ends, from the page's top, by their paths (-Infinity: nothing of it is), the
 * blocks in them too.
 */
export function visibleEnds(blocks: readonly Block[], placed: ReadonlyMap<string, PlacedBlock>): Map<string, number> {
  const out = new Map<string, number>();
  const visit = (block: Block): number => {
    const at = block.path !== undefined ? placed.get(block.path) : undefined;
    let end = NOTHING;
    if (block.kind === "text") {
      // Its own fill and its borders, to its box's end.
      const { style } = block;
      if (shows(style.backgroundColor) || lined(style, "Bottom") || lined(style, "Left") || lined(style, "Right")) end = SOMEWHERE;
      else if (at) end = written(block.runs) ? wordsEnd(at) : NOTHING;
      // The text of the block it's in, which has its lines; any other (a list's marker) is beside those.
    } else if (block.kind === "image" || block.kind === "drawing") end = SOMEWHERE;
    else {
      const { style, children } = block;
      const own = at && children.some((child) => ofIt(child, block.path)) ? wordsEnd(at) : NOTHING;
      end = Math.max(own, ...children.map(visit));
      // A fill is seen to its box's end where the box is a thing of its own (a Button, a band of a set height), not where
      // it's the paper its content is on (a Section's), which ends where the page does.
      const paper = block.kind === "box" && style.height === undefined && (block.splits !== undefined || children.every((child) => child.kind === "text" && child.of === block.path));
      if (lined(style, "Bottom") || (!children.length && lined(style, "Top")) || (shows(style.backgroundColor) && !paper)) end = SOMEWHERE;
      // Its marker alone (an empty list item's).
      else if (end === NOTHING && at && children.some(marked)) end = SOMEWHERE;
    }
    if (at) {
      if (end === SOMEWHERE) end = at.y + at.height;
      out.set(block.path!, end);
    }
    return end;
  };
  blocks.forEach(visit);
  return out;
}

/** Whether a block is, or holds in boxes with no path, a text of the block with this path. */
const ofIt = (block: Block, path: string | undefined): boolean => (block.kind === "text" ? block.of !== undefined && block.of === path && written(block.runs) : block.kind === "box" && block.path === undefined && block.children.some((child) => ofIt(child, path)));

/** Whether a block has words that are no block's text: a list item's marker. */
const marked = (block: Block): boolean => (block.kind === "text" ? block.path === undefined && block.of === undefined && written(block.runs) : block.kind === "box" && block.path === undefined && block.children.some(marked));

/** Where what's seen of a page's content ends, from the page's top: its room's top where nothing is. */
export function visibleEnd(page: Page, { room, blocks }: PlacedPage): number {
  const placed = new Map(blocks.map((block) => [block.path, block]));
  return Math.max(room.top, ...visibleEnds(page.content, placed).values());
}

/** How far past its room a page's content may be seen and still fit it, in points: a page that fits, give or take its engine's rounding, is drawn as it always was. */
export const ROUNDING = 0.5;
