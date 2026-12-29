/**
 * A Document as an engine laid it out, as Measured (../plan.ts): each block's box, and each block of text's lines
 * matched to its text. Read from where the engine placed each block once drawn (model.ts's PlacedPage).
 */
import type { MeasuredBlock, MeasuredLine, MeasuredPage } from "../plan";
import type { Block, DrawnDocument, PlacedBlock, PlacedPage, Run, ShownImage } from "./model";
import { laidText, plainText, runsLineEnds } from "./runs";
import { visibleEnds } from "./visible";

/** A length to a thousandth of a point (no negative zero). */
const thousandth = (points: number) => Math.round(points * 1000) / 1000 || 0;

/** A length in points, or a share of `room`. */
const lengthIn = (value: number | string | undefined, room: number): number | undefined => (typeof value === "string" ? (parseFloat(value) / 100) * room : value);

/** How tall a browser shows an image in a line `room` wide, in points: as if it were as tall as it's wide where its file's shape isn't known. */
function shownHeight({ width, most, height, ratio = 1, edges }: ShownImage, room: number): number {
  return (height ?? Math.min(lengthIn(width, room) ?? room, lengthIn(most, room) ?? room) * ratio) + edges;
}

/** The images among runs, by where each is in their text (plainText()). */
function imagesIn(runs: Run[], from = 0, out = new Map<number, ShownImage>()): Map<number, ShownImage> {
  for (const run of runs) {
    if (typeof run !== "string" && run.kind === "image") {
      if (run.shown) out.set(from, run.shown);
    } else if (typeof run !== "string") imagesIn(run.runs, from, out);
    from += typeof run === "string" ? run.length : plainText([run]).length;
  }
  return out;
}

/** Each block of a page, by its path: its content, header and footer, and what's in them. */
export function blocksOf(page: DrawnDocument["pages"][number]): Map<string, Block> {
  const out = new Map<string, Block>();
  const visit = (block: Block) => {
    if (block.path !== undefined) out.set(block.path, block);
    if (block.kind === "box" || block.kind === "link") block.children.forEach(visit);
  };
  [page.header, ...page.content, page.footer].forEach((block) => block && visit(block));
  return out;
}

type TextBlock = Extract<Block, { kind: "text" }>;

/** A block's texts: itself, a block of text, or the texts of its own (`of` it: a TableCell's, a Button's, a Link's, a ListItem's paragraphs), in their order. */
function textsOf(block: Block | undefined): TextBlock[] {
  if (!block || block.kind === "text") return block ? [block] : [];
  const out: TextBlock[] = [];
  const visit = (inner: Block) => {
    if (inner.path !== undefined) return;
    if (inner.kind === "text") {
      if (inner.of === block.path) out.push(inner);
    } else if (inner.kind === "box" || inner.kind === "link") inner.children.forEach(visit);
  };
  if (block.kind === "box" || block.kind === "link") block.children.forEach(visit);
  return out;
}

/**
 * A text's lines as an engine laid them out, matched to its text as drawn, each one's characters in its runs' own text
 * (where they're cut), from `offset`. Undefined where they don't match it.
 */
function linesOf(block: TextBlock, lines: NonNullable<PlacedBlock["lines"]>, offset: number): MeasuredLine[] | undefined {
  const ends = runsLineEnds(block.runs, block.style, lines.map((line) => line.text));
  if (!ends) return undefined;
  const text = plainText(block.runs);
  const justified = block.style.textAlign === "justify";
  const images = [...imagesIn(block.runs)];
  return ends.map((end, j) => {
    const line = lines[j];
    const start = j === 0 ? 0 : ends[j - 1].next;
    // Its spaces between words, less one it ends in (from its text: a line written right to left is reported
    // in the order it's drawn, where the space it ends in comes first).
    const between = (laidText(text.slice(start, end.end)).trimEnd().match(/ /g) ?? []).length;
    // Squeezed where its glyphs are wider than its room; justified to fill it but at a paragraph's end.
    const last = j === ends.length - 1 || end.next > end.end;
    const spacingFor = (natural: number, spaces: number) => (between && spaces && (natural > line.width + 0.01 || (justified && !last)) ? thousandth((line.width - natural) / spaces) : 0);
    const spacing = spacingFor(line.natural, between);
    // A browser gives the same room to other spaces than the engine: to its no-break spaces too, to spaces in a row once
    // (it draws one), and to no line separator.
    const widened = (text.slice(start, end.end).replace(/[ \t]+/g, " ").replace(/^ | $/g, "").match(/[ \u00a0]/g) ?? []).length;
    const printed = spacingFor(line.printed ?? line.natural, widened);
    const over = between ? 0 : thousandth(Math.max(0, line.natural - line.width));
    // (Taller by more than a browser's rounding, a third of a point.)
    const tall = images.some(([at, image]) => at >= start && at < end.end && shownHeight(image, line.width) > line.height + 0.375);
    // To a thousandth of a point: what's measured with or without drawing is the same (react-pdf's flexbox holds
    // a width in 32-bit floats), and a plan comes out the same wherever it's made.
    return { start: offset + start, end: offset + end.end, next: offset + end.next, hyphenated: end.hyphenated, top: line.top, height: thousandth(line.height), wordSpacing: spacing, ...(printed !== spacing ? { printed } : {}), ...(over > 0.01 ? { over } : {}), ...(tall ? { tall } : {}) };
  });
}

/**
 * A block's lines in its text: its texts' one after another, a line break between (as a page view has a ListItem's
 * paragraphs). Undefined where it has none, or one's don't match it.
 */
function blockLines(texts: TextBlock[], laid: NonNullable<PlacedBlock["textLines"]>): MeasuredLine[] | undefined {
  if (texts.length !== laid.length) return undefined;
  const out: MeasuredLine[][] = [];
  let offset = 0;
  for (const [i, text] of texts.entries()) {
    const lines = linesOf(text, laid[i], offset);
    if (!lines) return undefined;
    out.push(lines);
    offset += plainText(text.runs).length + 1;
  }
  const lines = out.flat();
  return lines.length ? lines : undefined;
}

/**
 * A document as an engine laid it out, as Measured: each block's box, and each block of text's lines matched to its
 * text (the engine reports each line's characters, less line breaks, with a hyphen where a word is broken).
 */
export function measure(document: DrawnDocument, placed: PlacedPage[]): MeasuredPage[] {
  return placed.map(({ room, blocks }, i) => {
    const written = document.pages[i] ? blocksOf(document.pages[i]) : new Map<string, Block>();
    const seen = visibleEnds(document.pages[i]?.content ?? [], new Map(blocks.map((block) => [block.path, block])));
    return {
      room,
      blocks: blocks.map(({ path, x, y, width, height, lines: own, textLines }): MeasuredBlock => {
        const found = written.get(path);
        // A block of text's lines, or a block's whose text is its own texts'.
        const lines = blockLines(textsOf(found), found?.kind === "text" ? [own ?? []] : (textLines ?? []));
        const end = seen.get(path);
        return { path, x, y, width, height, ...(lines ? { lines } : {}), ...(end !== undefined ? { seen: end } : {}) };
      }),
    };
  });
}
