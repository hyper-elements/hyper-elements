/**
 * A Document's pages as planned, as plain data that names no engine and no output:
 *
 * - Measured: what's measured of each block at its width (its box, and a block of text's lines with the characters
 *   each holds), in points. Made from an engine's layout (src/pdf/measure.ts) or by a measurer that doesn't draw.
 * - Plan: which part of which block goes on which page, each part of a block of text with its lines as measured
 *   (src/pdf/flow.ts makes it). The PDF writer paints a Plan, and so does the print HTML (`render(design, { plan })`):
 *   the same pages, each split text's lines as they were measured.
 */

/** A line of a block of text: its characters in the block's text, and where it is (from its page's top), in points. */
import type { ResolvedNode } from "./resolve";

export interface MeasuredLine {
  /** Its first character, and the character after its last; `next`, where the next line starts (after a line break that ends this one). */
  start: number;
  end: number;
  next: number;
  /** It ends in a word broken by a hyphen. */
  hyphenated: boolean;
  top: number;
  height: number;
  /** Room added to each space between its words, in points: less where its engine squeezed it into its box, more where it justified it. */
  wordSpacing: number;
  /** The same for a browser, where it draws its words another width (their digits kerned otherwise). */
  printed?: number;
  /** How far it runs past its box, in points: a word wider than its box, which its engine doesn't break. None where it fits. */
  over?: number;
  /** An image in it is taller than it as a browser shows it (or may be: its file's shape isn't known). */
  tall?: true;
}

/** A block of the design, measured at its width: its box from its page's top left, in points. */
export interface MeasuredBlock {
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** A block of text's lines, where they match its text. */
  lines?: MeasuredLine[];
  /** Where what's seen of it ends, from its page's top, less the empty room under it (-Infinity: nothing of it is seen). */
  seen?: number;
}

/** A page's blocks, measured, and the room its content has: below its header, above its footer. */
export interface MeasuredPage {
  room: { top: number; bottom: number };
  blocks: MeasuredBlock[];
}

/** A line of a block of text on a page, as measured: its characters in the block's text, its height, and its spacing. */
export interface PlannedLine {
  start: number;
  end: number;
  /** It ends in a word broken by a hyphen, which is drawn after it. */
  hyphenated: boolean;
  /** Room added to each space between its words, in points (less where it was squeezed into its box, more where justified). */
  wordSpacing: number;
  /** The same for a browser, where it draws its words another width (their digits kerned otherwise). */
  printed?: number;
  height: number;
  /** How far it runs past its box, in points: a word wider than its box, which its engine doesn't break. None where it fits. */
  over?: number;
  /** An image in it is taller than it as a browser shows it (or may be: its file's shape isn't known). */
  tall?: true;
}

/** A part of a block on a page: the whole block, or what of it fits there. */
export interface PlannedPart {
  path: string;
  /** Which part of its block, from 0: a block on one page is part 0. */
  part: number;
  /** Whether it has its block's top edge (its first part) and its bottom edge (its last). */
  first: boolean;
  last: boolean;
  /**
   * A block of text's lines on this page, each as it was measured: drawn line by line, they can't break otherwise. A
   * TableCell's, a Button's, a Link's and a ListItem's own text's are theirs (a ListItem's paragraphs, beside the Lists
   * in it, one after another, a line break between).
   */
  lines?: PlannedLine[];
  /**
   * A stack's blocks (or a table's rows, or a Row's columns) on this page, each a part; in any other block (a Row at its
   * middle, a Layer, a ListItem), the blocks in it, where one has lines: drawn in their places in it.
   */
  children?: PlannedPart[];
  /**
   * A Row's column with nothing on this page (it has ended, or starts on the next): it keeps its room across the Row,
   * so the others stay in their places, and draws nothing (no edge, no background). It isn't its block's first part or
   * its last, and carries the number its block's next part has.
   */
  empty?: boolean;
  /**
   * How wide it's drawn, in points: a Row's child's or a Link's part whose block has no width of its own (it's as wide
   * as what it holds), or another than its Row gave it. So it keeps its place across the Row on each page.
   */
  width?: number;
}

/** A page as planned: the page as written it goes on from (its paper, margins, background), and the parts on it. */
export interface PlannedPage {
  from: number;
  parts: PlannedPart[];
  /**
   * How far past the page's foot, in points, each block that ends past it goes, by its path, where nothing's seen past it (a
   * Section's bottom padding, a spacer): its PDF cuts that room off, and the print HTML leaves it out.
   */
  past?: Record<string, number>;
  /**
   * Its PageHeader and its PageFooter, with their lines as measured on it (each with its page numbers): where a browser
   * breaks one into a line more, the page's content has less room than its PDF's. None where they hold no text.
   */
  header?: PlannedPart;
  footer?: PlannedPart;
  /**
   * What's drawn on it, as a hash (its page model as painted: its content, header and footer with its numbers, its
   * paper): the same where nothing on it changed since the last plan, so a page view keeps the page it drew.
   */
  hash?: string;
}

export interface Plan {
  pages: PlannedPage[];
  /**
   * Where its page numbers were measured as the widest they get (a count of pages grown a digit since they were
   * written): each one written as this, a split text's lines cut where they were then. Else each page's numbers were
   * those of the page it was written on, of as many as were written.
   */
  numbers?: number;
  /**
   * Each text with a page number in its content, and the numbers it was measured with: the page it's on and the count
   * of pages, as they're drawn (so it's measured as wide as it's drawn). The print HTML cuts it where it was measured.
   */
  numbered?: Record<string, { number: number; total: number }>;
  /**
   * The font families its text was measured in from their files, in lowercase: text in any other was measured in the
   * standard PDF font closest to it, as its PDF draws it. The print HTML draws each text in the family it was measured
   * in, so its lines are as wide as they were measured.
   */
  fonts?: string[];
  /**
   * The Document it was planned from: a hash of it as laid out (designPrint()). render(design, { plan }) draws a plan
   * only for the Document it was made from, so a page view's plan a keystroke old isn't drawn against what's changed.
   */
  design?: string;
}

/** A 64-bit hash being made (two 32-bit FNV-1a lanes): text added piece by piece, read as hex. */
export function hasher(): { add(text: string): void; hex(): string } {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  return {
    add(text: string) {
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193);
        b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
      }
      a = Math.imul(a ^ 0x1f, 0x01000193);
      b = Math.imul(b ^ 0x1f, 0x01000193);
    },
    hex: () => (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0"),
  };
}

/** A string longer than this (an image or a font as a data: URI) is in a design's hash as its own hash. */
const LONG = 1000;
const longIn = (value: unknown): boolean => (typeof value === "string" ? value.length > LONG : typeof value === "object" && value !== null && Object.values(value).some(longIn));

/** A string's own hash. */
export function hashOf(text: string): string {
  const hash = hasher();
  hash.add(text);
  return hash.hex();
}

/**
 * A Document as laid out, as a hash: the same for the same design, different (all but certainly) for any change to its
 * nodes, their props, styles (inherited ones too), widths or text. 64 bits of FNV-1a, as hex. `long`: a long string's own
 * hash (hashOf()), which a page view keeps from one edit to the next, so an image in the design is read once.
 */
export function designPrint(root: ResolvedNode, long: (text: string) => string = hashOf): string {
  const hash = hasher();
  const written = (value: object) => JSON.stringify(value, longIn(value) ? (_, inner) => (typeof inner === "string" && inner.length > LONG ? `#${long(inner)}` : inner) : undefined);
  const visit = (node: ResolvedNode | string) => {
    if (typeof node === "string") {
      hash.add(`"${node}`);
      return;
    }
    hash.add(node.type);
    hash.add(written(node.props));
    hash.add(written(node.style));
    // Its text styles as inherited (an alignment or a direction from above lays its text out).
    hash.add(JSON.stringify(node.text));
    if (node.hidden) hash.add(JSON.stringify(node.hidden));
    hash.add(String(node.width));
    hash.add(`(${node.children.length}`);
    node.children.forEach(visit);
  };
  visit(root);
  return hash.hex();
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const plannedLine = (line: unknown) => record(line) && typeof line.start === "number" && typeof line.end === "number" && typeof line.height === "number";
const plannedPart = (part: unknown): boolean =>
  record(part) &&
  typeof part.path === "string" &&
  typeof part.part === "number" &&
  typeof part.first === "boolean" &&
  typeof part.last === "boolean" &&
  (part.width === undefined || typeof part.width === "number") &&
  (part.lines === undefined || (Array.isArray(part.lines) && part.lines.every(plannedLine))) &&
  (part.children === undefined || (Array.isArray(part.children) && part.children.every(plannedPart)));

/** Whether a value has a Plan's shape (what paginate() and renderPdf() return): its pages, each with its parts. */
export const isPlan = (value: unknown): value is Plan =>
  record(value) && (value.fonts === undefined || (Array.isArray(value.fonts) && value.fonts.every((font) => typeof font === "string"))) && Array.isArray(value.pages) && value.pages.every((page) => record(page) && typeof page.from === "number" && Array.isArray(page.parts) && page.parts.every(plannedPart) && (page.past === undefined || (record(page.past) && Object.values(page.past).every((over) => typeof over === "number"))) && [page.header, page.footer].every((part) => part === undefined || plannedPart(part)));

/** A part that's its block whole, as written, with nothing of what draws it listed. */
export const isWhole = (part: PlannedPart) => part.first && part.last && !part.lines && !part.children;

/**
 * A part that's all of its block and of what's in it (its lines or its blocks listed, each whole): what a PDF draws as
 * written. The print HTML draws such a part's lines as listed, where the PDF has them (writers/page/flowed.ts).
 */
export const isComplete = (part: PlannedPart): boolean => part.first && part.last && !part.empty && (part.children ?? []).every(isComplete);
