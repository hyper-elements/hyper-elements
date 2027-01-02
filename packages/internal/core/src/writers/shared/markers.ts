/**
 * A List's markers. A page draws them with CSS (`list-style-type`); an email, a PDF, an image and the plain text write
 * each item's marker as text, worked out here as CSS's counter styles work it out: a number out of a style's range
 * (0 in letters, 4000 in roman numerals) is a decimal number, as a browser draws it.
 */
import { LIST_MARKERS as MARKERS } from "../../components";
import type { Json } from "../../model";
import type { ResolvedNode } from "../../resolve";

export type Marker = (typeof MARKERS)[number];

const SYMBOLS: Partial<Record<Marker, string>> = { disc: "•", circle: "◦", square: "▪" };
const LATIN = "abcdefghijklmnopqrstuvwxyz";
const GREEK = "αβγδεζηθικλμνξοπρστυφχψω";
const ROMAN: Array<[number, string]> = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

/** A List's marker: its own, or its type's (a bullet's disc, a number's decimal). */
export const markerOf = (props: Record<string, Json>): Marker => (typeof props.marker === "string" && (MARKERS as readonly string[]).includes(props.marker) ? (props.marker as Marker) : props.type === "number" ? "decimal" : "disc");

/** Whether a marker counts its items (a number, a letter, a numeral) rather than drawing a symbol. */
export const counts = (marker: Marker) => SYMBOLS[marker] === undefined;

/** A number in letters (CSS's alphabetic system): 1 is a, 26 z, 27 aa. */
function alphabetic(n: number, letters: string): string {
  let out = "";
  for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / letters.length)) out = [...letters][(rest - 1) % letters.length] + out;
  return out;
}

function roman(n: number): string {
  let out = "";
  let rest = n;
  for (const [value, numeral] of ROMAN) for (; rest >= value; rest -= value) out += numeral;
  return out;
}

/** The counter for item number `n` in this marker's style, without its period. */
export function counter(marker: Marker, n: number): string {
  switch (marker) {
    case "lower-alpha":
    case "upper-alpha": {
      if (n < 1) return String(n);
      const letters = alphabetic(n, LATIN);
      return marker === "upper-alpha" ? letters.toUpperCase() : letters;
    }
    case "lower-greek":
      return n < 1 ? String(n) : alphabetic(n, GREEK);
    case "lower-roman":
    case "upper-roman": {
      if (n < 1 || n > 3999) return String(n);
      return marker === "upper-roman" ? roman(n).toUpperCase() : roman(n);
    }
    default:
      return String(n);
  }
}

/** Item number `n`'s marker as text: a symbol, or its counter and a period ("iv."). */
export const markerText = (marker: Marker, n: number): string => SYMBOLS[marker] ?? `${counter(marker, n)}.`;

/** Where a List's numbers start: its `start` in a numbered list; a bullet list counts from 1, as a browser's `<ul>` does. */
export const firstNumber = (props: Record<string, Json>): number => (props.type === "number" ? Number(props.start ?? 1) : 1);

/**
 * The Lists in a tree whose items run right to left, their markers on the right: a List's own direction, else the
 * nearest one around it (a Row's, the root's), for the writers that don't follow one down (a PDF's, an image's).
 */
export function rightToLeftLists(root: ResolvedNode): Set<ResolvedNode> {
  const out = new Set<ResolvedNode>();
  const visit = (node: ResolvedNode, around: boolean) => {
    const rtl = node.props.dir === "rtl" || (around && node.props.dir !== "ltr");
    if (node.type === "List" && rtl) out.add(node);
    for (const child of node.children) if (typeof child !== "string") visit(child, rtl);
  };
  visit(root, false);
  return out;
}
