/**
 * A block of text split between two of its lines, where a page ends: its runs cut at a character, from the lines the
 * engine laid out. The engine reports each line's characters, less the block's line breaks and with a hyphen where a
 * word is broken; they're matched against the runs' text as drawn (transformed), and each line's end taken back to its
 * character in the runs' own text, where they're cut: an uppercase "Straße" is drawn "STRASSE", one character longer.
 * Where they don't match (a run the engine draws otherwise) the block isn't split. A line with words written right to left, or in a text that runs right to left, is reported as it's drawn, its
 * characters in the order they're seen and its brackets mirrored: it's matched by its characters, in any order.
 */
import type { Run, Style } from "./model";

/** What an image in a line counts as: one character, the object replacement character, as the engine lays it out. */
const OBJECT = "￼";

/** A soft hyphen: where a word may be broken. The engine never draws one: a word broken there ends in a hyphen of its own. */
const SOFT_HYPHEN = "\u00ad";

/** A word joiner: where a line may not break. It isn't handed to the engine (laidText()). */
const WORD_JOINER = "\u2060";

/**
 * A run's text as the engine is handed it: a tab (between cells copied from a spreadsheet), or a line or paragraph separator
 * (U+2028, U+2029: what some apps write for a line break where they copy text), as the space a browser draws for one, and no
 * word joiners. react-pdf would leave out a tab, and the first separator in each run, joining the words beside it, and draw a
 * box for the other separators, in a font without them.
 */
export const laidText = (text: string): string => text.replace(/[\t\u2028\u2029]/g, " ").replace(/\u2060/g, "");

/** A letter of a script written right to left: Hebrew, Arabic, Syriac, Thaana, N'Ko and the rest to U+08FF, their presentation forms, and those past U+FFFF. */
export const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

/**
 * The runs' text as the engine lays it out, with its transform (inherited from `transform`, the run's own over it) and
 * without its soft hyphens and word joiners, and where each of its characters is in the runs' own text (`source`: -1 for one past the
 * first that a character became).
 */
function textOf(runs: Run[], transform: unknown, out: { text: string[]; source: number[]; at: number }): boolean {
  for (const run of runs) {
    if (typeof run === "string") {
      const laid = laidText(run);
      const whole = transformed(laid, transform);
      const drawn = whole.split(SOFT_HYPHEN).join("");
      if (drawn.length === run.length && whole.length === run.length && laid.length === run.length) {
        for (let i = 0; i < run.length; i++) out.source.push(out.at + i);
      } else if (!mapped(run, transform, drawn, out)) return false;
      out.text.push(drawn);
      out.at += run.length;
    } else if (run.kind === "image") {
      out.text.push(OBJECT);
      out.source.push(out.at);
      out.at += 1;
    } else if (!textOf(run.runs, (run.style as Style).textTransform ?? transform, out)) return false;
  }
  return true;
}

/** Lowercase text with each "ς" (a "Σ" that ends a word) as the "σ" a "Σ" is alone: the one letter cased by those around it. */
const alone = (text: string) => text.replace(/ς/g, "σ");

/**
 * Where each character of a run drawn at another length (`drawn`) is in the run: each of its characters transformed
 * alone, each of what it became at it, and a soft hyphen or a word joiner at nothing. False where that isn't `drawn`.
 */
function mapped(run: string, transform: unknown, drawn: string, out: { source: number[]; at: number }): boolean {
  const pieces: string[] = [];
  const source: number[] = [];
  // The unit before it, as laid out.
  let before = " ";
  for (let i = 0; i < run.length; ) {
    if (run[i] === WORD_JOINER) {
      i++;
      continue;
    }
    const code = run.codePointAt(i)!;
    const width = code > 0xffff ? 2 : 1;
    // Capitalized: a character (a UTF-16 unit, as its pattern reads one) at the run's start or after a space.
    const piece = transform === "capitalize" ? (/\S/.test(run[i]) && /\s/.test(before) ? run[i].toUpperCase() + run.slice(i + 1, i + width) : laidText(run.slice(i, i + width))) : transformed(laidText(run.slice(i, i + width)), transform);
    i += width;
    before = run[i - 1];
    if (piece === SOFT_HYPHEN) continue;
    pieces.push(piece);
    for (let j = 0; j < piece.length; j++) source.push(j === 0 ? out.at + i - width : -1);
  }
  const joined = pieces.join("");
  if (joined !== drawn && (transform !== "lowercase" || alone(joined) !== alone(drawn))) return false;
  // One by one: spread, each is an argument of the call, and a long run has more than a call can take.
  for (const at of source) out.source.push(at);
  return true;
}

function transformed(text: string, transform: unknown): string {
  switch (transform) {
    case "uppercase":
      return text.toUpperCase();
    case "lowercase":
      return text.toLowerCase();
    case "capitalize":
      return text.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());
    default:
      return text;
  }
}

/** The runs' own text, as written: no transform, an image a character. What a part's offsets count. */
export function plainText(runs: Run[]): string {
  return runs.map((run) => (typeof run === "string" ? run : run.kind === "image" ? OBJECT : plainText(run.runs))).join("");
}

/**
 * The runs' text as drawn (transformed, without its soft hyphens), and where each of its characters, and its end, is in
 * their own text (-1 for one past the first that a character became); undefined where that can't be told.
 */
export function drawnText(runs: Run[], style: Style): { text: string; source: number[] } | undefined {
  const out = { text: [] as string[], source: [] as number[], at: 0 };
  if (!textOf(runs, style.textTransform, out)) return undefined;
  out.source.push(out.at);
  return { text: out.text.join(""), source: out.source };
}

/** The runs' text, transformed as drawn (drawnText()): undefined where that can't be told. */
export const runsText = (runs: Run[], style: Style): string | undefined => drawnText(runs, style)?.text;

/**
 * The runs' text, transformed as drawn, and, where its characters aren't where they're written (one a transform draws
 * longer, any run's, a span's own too; a soft hyphen or a word joiner, which isn't drawn), where an offset in their own text (a plan's)
 * is in it: undefined where they're the same.
 */
export function drawnOffsets(runs: Run[], style: Style): { text: string; at?: (offset: number) => number } | undefined {
  const drawn = drawnText(runs, style);
  if (!drawn || drawn.source.every((offset, i) => offset === i)) return drawn && { text: drawn.text };
  const places: number[] = [];
  drawn.source.forEach((offset, i) => {
    if (offset >= 0) places[offset] = i;
  });
  const own = plainText(runs);
  return {
    text: drawn.text,
    at: (offset) => {
      // An offset at one that isn't drawn: the character's after it.
      while (own[offset] === SOFT_HYPHEN || own[offset] === WORD_JOINER) offset++;
      // An offset inside a character (between a UTF-16 pair transformed together): that character's.
      return places[offset] ?? places[offset - 1] ?? offset;
    },
  };
}

/**
 * Where a line ends in the text (after its last character), where the next starts (after a line break that ends it),
 * and whether it ends in a word broken by a hyphen.
 */
export interface LineEnd {
  end: number;
  next: number;
  hyphenated: boolean;
}

/** A bracket as one of its pair: a right-to-left run's are drawn mirrored. */
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{", ">": "<", "»": "«", "›": "‹", "⁆": "⁅", "〉": "〈", "》": "《", "」": "「", "』": "『" };

/** Whether two texts have the same characters, in any order, a bracket as either of its pair. */
function sameCharacters(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const counts = new Map<string, number>();
  for (const char of a) counts.set(PAIRS[char] ?? char, (counts.get(PAIRS[char] ?? char) ?? 0) + 1);
  for (const char of b) {
    const key = PAIRS[char] ?? char;
    const count = counts.get(key);
    if (!count) return false;
    counts.set(key, count - 1);
  }
  return true;
}

/** A character and the marks on it. */
const CLUSTER = /[^]\p{M}*/uy;

/**
 * How many of the text's characters from `at` a line is, as it's written: the line itself, or the line with characters
 * taken apart, as the engine lays out an Indic script's (NFD: a Bengali "\u09cb" is two characters to it, a Hindi "\u0958"
 * a letter and its dot), and a Thai or Lao "am" (from textkit 7.1.0: "\u0e33" as "\u0e4d\u0e32", which NFD leaves as it
 * is). Undefined where they aren't the line's.
 * `starts`, where it's given, is filled with where each of those characters starts in the line.
 */
function lengthAt(text: string, at: number, line: string, starts?: number[]): number | undefined {
  if (!starts && text.startsWith(line, at)) return line.length;
  let from = at;
  for (let i = 0; i < line.length; ) {
    if (text[from] === line[i]) {
      starts?.push(i);
      from++;
      i++;
      continue;
    }
    CLUSTER.lastIndex = from;
    const cluster = CLUSTER.exec(text)?.[0];
    const apart = cluster?.normalize("NFD").replace(/[\u0e33\u0eb3]/g, (am) => am.normalize("NFKD"));
    if (!cluster || apart === cluster || !line.startsWith(apart!, i)) return undefined;
    for (let k = 0; k < cluster.length; k++) starts?.push(i + Math.min(k, apart!.length - 1));
    from += cluster.length;
    i += apart!.length;
  }
  return from - at;
}

/**
 * Where each character of a line's text starts in the line as the engine laid it out, where it took some apart
 * (lengthAt()): undefined where they're one for one. Those the line doesn't have (a space it ends in, not drawn) have
 * none.
 */
export function apartStarts(text: string, line: string): number[] | undefined {
  if (text.startsWith(line)) return undefined;
  const starts: number[] = [];
  return lengthAt(text, 0, line, starts) === undefined ? undefined : starts;
}

/** Whether the text has a hyphen at `at` that a line starts with: one the line before it doesn't end in. */
const startsWithHyphen = (text: string, at: number, line: string | undefined): boolean =>
  line !== undefined && line.startsWith("-") && lengthAt(text, at, line.replace(/(?<=.)-$/, "")) !== undefined;

/**
 * Each line's end in `text`, from the lines' characters as laid out; undefined where they don't match it. `rtl`: its text
 * runs right to left, so a line of it is reordered as drawn with no right-to-left letter in it too ("Acme Inc." has its
 * full stop on its left). So is any line of a text with such a letter: one with only "2024 - 2025." goes the way of its
 * paragraph, not of its own letters.
 */
export function lineEnds(text: string, lines: readonly string[], rtl = false): LineEnd[] | undefined {
  const ends: LineEnd[] = [];
  const reordered = rtl || RIGHT_TO_LEFT.test(text);
  let at = 0;
  for (const [i, line] of lines.entries()) {
    let hyphenated = false;
    let length = lengthAt(text, at, line);
    const broken = line.endsWith("-") ? lengthAt(text, at, line.slice(0, -1)) : undefined;
    if (broken !== undefined && (length === undefined || startsWithHyphen(text, at + broken, lines[i + 1]))) {
      // Broken by a hyphen of the engine's: the text has none there, or has one the next line starts with (a word broken
      // where a run ends, right before its own hyphen: "customer" in bold, then "-facing").
      hyphenated = true;
      length = broken;
    } else if (length === undefined) {
      // Its words reordered, as drawn.
      if (reordered && sameCharacters(line, text.slice(at, at + line.length))) length = line.length;
      else if (line.includes("-") && reordered && sameCharacters(line.replace("-", ""), text.slice(at, at + line.length - 1))) {
        hyphenated = true;
        length = line.length - 1;
      } else return undefined;
    }
    at += length;
    // A line break ends the line it's in, and isn't in any line (the engine reports a right-to-left line with it).
    const within = length > 0 && text[at - 1] === "\n";
    const end = within ? at - 1 : at;
    if (!within && text[at] === "\n") at += 1;
    ends.push({ end, next: at, hyphenated });
  }
  return at === text.length ? ends : undefined;
}

/**
 * Each line's end in the runs' own text: the lines matched to their text as drawn (lineEnds), each end taken back to its
 * character in the runs. One that ends inside what a character became ("STRAS-SE") has all of it, and the next line
 * none: a character is on one line. Undefined where they don't match.
 */
export function runsLineEnds(runs: Run[], style: Style, lines: readonly string[]): LineEnd[] | undefined {
  const drawn = drawnText(runs, style);
  const ends = drawn && lineEnds(drawn.text, lines, style.direction === "rtl");
  if (!drawn || !ends) return undefined;
  // (The text's end has a place, so there's always one on from here.)
  const at = (i: number) => {
    while (drawn.source[i] < 0) i++;
    return drawn.source[i];
  };
  const out: LineEnd[] = [];
  for (const { end, next, hyphenated } of ends) {
    out.push({ end: at(end), next: at(next), hyphenated });
  }
  return out;
}

/** The runs cut at a character of their text: what's before it and what's from it on, each run's style kept on both sides. */
export function splitRuns(runs: Run[], at: number): [Run[], Run[]] {
  const before: Run[] = [];
  const after: Run[] = [];
  let seen = 0;
  for (const run of runs) {
    const length = lengthOf(run);
    if (seen + length <= at) before.push(run);
    else if (seen >= at) after.push(run);
    else if (typeof run === "string") {
      before.push(run.slice(0, at - seen));
      after.push(run.slice(at - seen));
    } else if (run.kind !== "image") {
      const [left, right] = splitRuns(run.runs, at - seen);
      before.push({ ...run, runs: left });
      after.push({ ...run, runs: right });
    }
    seen += length;
  }
  return [before, after];
}

const lengthOf = (run: Run): number => (typeof run === "string" ? run.length : run.kind === "image" ? 1 : run.runs.reduce((sum, child) => sum + lengthOf(child), 0));
