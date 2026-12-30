/**
 * A block of text cut between two of its lines (src/pdf/runs.ts): its lines matched to its text as the engine laid
 * them out, and its runs cut at a character; and its part on a page drawn line by line (src/pdf/paint.ts).
 */
import type { PlannedLine } from "../src/plan";
import type { Block, Run } from "../src/pdf/model";
import { Painter } from "../src/pdf/paint";
import { drawnOffsets, lineEnds, runsLineEnds, runsText, splitRuns } from "../src/pdf/runs";

describe("a block of text's lines, matched to its text", () => {
  it("ends each where its characters end, a line break between two lines in neither", () => {
    expect(lineEnds("One two three\nfour", ["One two ", "three", "four"])).toEqual([
      { end: 8, next: 8, hyphenated: false },
      { end: 13, next: 14, hyphenated: false },
      { end: 18, next: 18, hyphenated: false },
    ]);
  });

  it("knows a line that ends in a word broken by a hyphen (the hyphen isn't in the text)", () => {
    expect(lineEnds("Supercalifragilistic words", ["Supercali-", "fragilistic words"])).toEqual([
      { end: 9, next: 9, hyphenated: true },
      { end: 26, next: 26, hyphenated: false },
    ]);
  });

  it("knows a word broken where its run ends, right before a hyphen of its own, from one that ends in that hyphen", () => {
    expect(lineEnds("A customer-facing page", ["A customer-", "-facing page"])).toEqual([
      { end: 10, next: 10, hyphenated: true },
      { end: 22, next: 22, hyphenated: false },
    ]);
    expect(lineEnds("A customer-facing page", ["A customer-", "facing page"])).toEqual([
      { end: 11, next: 11, hyphenated: false },
      { end: 22, next: 22, hyphenated: false },
    ]);
    // Two hyphens: each reading, told apart by what the next line has left.
    expect(lineEnds("a--b", ["a-", "-b"])!.map((line) => line.hyphenated)).toEqual([false, false]);
    expect(lineEnds("a--b", ["a-", "--b"])!.map((line) => line.hyphenated)).toEqual([true, false]);
    // The next line broken by a hyphen too.
    expect(lineEnds("customer-facing", ["customer-", "-fac-", "ing"])!.map((line) => line.end)).toEqual([8, 12, 15]);
  });

  it("knows a line whose letters the engine took apart: each its own characters' length", () => {
    // Bengali "\u09cb" as "\u09c7\u09be", Tamil "\u0bca" as "\u0bc6\u0bbe", Hindi "\u0958" as "\u0915\u093c".
    for (const letter of ["\u0995\u09cb", "\u0b95\u0bca", "\u0958"]) {
      const text = `${letter} ${letter} ${letter}`;
      const apart = letter.normalize("NFD");
      expect(apart).not.toBe(letter);
      expect(lineEnds(text, [`${apart} `, `${apart} ${apart}`])).toEqual([
        { end: letter.length + 1, next: letter.length + 1, hyphenated: false },
        { end: text.length, next: text.length, hyphenated: false },
      ]);
    }
    // Its marks put in their order too.
    expect(lineEnds("\u0915\u094d\u093c x", ["\u0915\u093c\u094d ", "x"])!.map((line) => line.end)).toEqual([4, 5]);
  });

  it("knows a Thai or Lao line whose sara am the engine took apart (textkit 7.1.0), or didn't", () => {
    for (const [am, apart] of [["\u0e33", "\u0e4d\u0e32"], ["\u0eb3", "\u0ecd\u0eb2"]]) {
      const text = `\u0e19${am} \u0e19\u0e49${am} \u0e19${am}`;
      const ends = [{ end: 3, next: 3, hyphenated: false }, { end: 9, next: 9, hyphenated: false }];
      expect(lineEnds(text, [`\u0e19${apart} `, `\u0e19\u0e49${apart} \u0e19${apart}`])).toEqual(ends);
      expect(lineEnds(text, [`\u0e19${am} `, `\u0e19\u0e49${am} \u0e19${am}`])).toEqual(ends);
    }
  });

  it("knows a line of numbers and signs only, reordered as its right-to-left paragraph is", () => {
    const text = "\u05e9\u05dc\u05d5\u05dd 2024 - 2025.";
    expect(lineEnds(text, [" \u05dd\u05d5\u05dc\u05e9", ".2025 - 2024"])!.map((line) => line.end)).toEqual([5, text.length]);
    // Not in a text with no such letter: it isn't reordered.
    expect(lineEnds("Year 2024 - 2025.", ["Year ", ".2025 - 2024"])).toBeUndefined();
  });

  it("matches nothing where the lines aren't the text, or don't reach its end", () => {
    expect(lineEnds("One two", ["One ", "three"])).toBeUndefined();
    expect(lineEnds("One two three", ["One ", "two "])).toBeUndefined();
  });
});

describe("a block of text's runs", () => {
  const runs: Run[] = ["Start ", { kind: "span", style: { fontWeight: 700 }, runs: ["bold ", { kind: "link", href: "https://x.test", style: {}, runs: ["link"] }] }, " end"];

  it("are its text as laid out, an image a character", () => {
    expect(runsText(runs, {})).toBe("Start bold link end");
    expect(runsText(["a", { kind: "image", src: "data:image/png;base64,", style: {} }, "b"], {})).toBe("a￼b");
  });

  it("are transformed as drawn, longer than they're written where a transform makes them so", () => {
    expect(runsText(["Straße"], { textTransform: "lowercase" })).toBe("straße");
    expect(runsText(["Straße"], { textTransform: "uppercase" })).toBe("STRASSE");
  });

  it("say where an offset in their own text is in it as drawn, where a transform changes its length", () => {
    const runs: Run[] = [{ kind: "span", style: { textTransform: "uppercase" }, runs: ["Straße 𐐨"] }, "\n100 EUR due"];
    const { text, at } = drawnOffsets(runs, {})!;
    expect(text).toBe("STRASSE 𐐀\n100 EUR due");
    // Up to "ß" the same, a character on after it; inside a pair of UTF-16 units, before it; at the end, the end.
    expect([0, 4, 5, 6, 7, 8, 9, 10, 21].map(at!)).toEqual([0, 4, 6, 7, 8, 8, 10, 11, 22]);
    expect(drawnOffsets([{ kind: "span", style: { textTransform: "uppercase" }, runs: ["Strasse"] }, "\n100"], {})).toEqual({ text: "STRASSE\n100" });
  });

  it("are read however long a run a transform changes is: its characters aren't a call's arguments", () => {
    const long = "a".repeat(130000);
    const { text, at } = drawnOffsets([`Straße ${long}`], { textTransform: "uppercase" })!;
    expect(text).toBe(`STRASSE ${long.toUpperCase()}`);
    expect(at!(130007)).toBe(130008);
  });

  it("have their lines' ends, matched as drawn, taken back to their own text, where they're cut", () => {
    // "Straße" is drawn "STRASSE": the amount's line starts at 7 in the runs, 8 as drawn.
    const runs: Run[] = [{ kind: "span", style: { textTransform: "uppercase" }, runs: ["Straße"] }, "\n100 EUR due"];
    const ends = runsLineEnds(runs, {}, ["STRASSE", "100 EUR due"]);
    expect(ends).toEqual([
      { end: 6, next: 7, hyphenated: false },
      { end: 18, next: 18, hyphenated: false },
    ]);
    expect(splitRuns(runs, ends![0].next)[1]).toEqual(["100 EUR due"]);
    // Capitalized as drawn, each word's first letter ("ß" alone is "SS"), and the block's own transform.
    expect(runsLineEnds(["ßig straße"], { textTransform: "capitalize" }, ["SSig ", "Straße"])).toEqual([
      { end: 4, next: 4, hyphenated: false },
      { end: 10, next: 10, hyphenated: false },
    ]);
    // A line that ends inside what one character became: the character is whole, on one of the two lines.
    expect(runsLineEnds(["Straße"], { textTransform: "uppercase" }, ["STRAS", "SE"])).toEqual([
      { end: 5, next: 5, hyphenated: false },
      { end: 6, next: 6, hyphenated: false },
    ]);
  });

  it("match lines with what's laid out as a space (a tab, a line or paragraph separator), or as nothing (a word joiner)", () => {
    const text = "one\u2028two \u2060three\u2029four\tfive\u2060";
    expect(runsLineEnds([text], {}, ["one two ", "three four five"])).toEqual([
      { end: 9, next: 9, hyphenated: false },
      { end: text.length, next: text.length, hyphenated: false },
    ]);
    expect(drawnOffsets([text], {})!.text).toBe("one two three four five");
  });

  it("match lines drawn without the text's soft hyphens, which the engine never draws, each offset taken back past them", () => {
    const runs: Run[] = ["Hyper\u00adtext, co\u00adop", { kind: "span", style: {}, runs: ["era\u00adtion"] }, " ends\u00ad"];
    // A line that ends at one ("co-"), a word with one in it, and one at the text's end.
    const ends = runsLineEnds(runs, {}, ["Hypertext, co-", "operation ends"]);
    expect(ends).toEqual([
      { end: 15, next: 15, hyphenated: true },
      { end: 31, next: 31, hyphenated: false },
    ]);
    expect(splitRuns(runs, ends![0].next)[1][0]).toBe("op");
    // Its text as drawn has none; an offset at one is the character's after it.
    const { text, at } = drawnOffsets(runs, {})!;
    expect(text).toBe("Hypertext, cooperation ends");
    expect([0, 4, 5, 6, 15, 31].map(at!)).toEqual([0, 4, 5, 5, 13, 27]);
    // A character it draws longer and one it doesn't draw: as long as it's written, and not the same.
    const both = drawnOffsets(["Straße\u00ad 1"], { textTransform: "uppercase" })!;
    expect(both.text).toBe("STRASSE 1");
    expect(both.at!(8)).toBe(8);
    expect(both.at!(5)).toBe(6);
  });

  it("match a lowercase text whose letters are cased by the ones around them, where another is drawn longer", () => {
    // "Σ" ending a word is "ς", not the "σ" it is alone; "İ" is two characters.
    const { text, at } = drawnOffsets(["ΟΔΟΣ İ ΣΑΣ"], { textTransform: "lowercase" })!;
    expect(text).toBe("οδος i̇ σας");
    expect([4, 5, 6, 7].map(at!)).toEqual([4, 5, 7, 8]);
    expect(runsLineEnds(["ΟΔΟΣ İ ΣΑΣ"], { textTransform: "lowercase" }, ["οδος i̇ ", "σας"])).toEqual([
      { end: 7, next: 7, hyphenated: false },
      { end: 10, next: 10, hyphenated: false },
    ]);
  });

  it("match a line with no right-to-left letter in a text that runs right to left: its last mark is drawn first", () => {
    const rtl = { direction: "rtl" };
    expect(runsLineEnds(["Acme Inc. 100 (EUR)"], rtl, [".Acme Inc ", "(100 (EUR"])).toEqual([
      { end: 10, next: 10, hyphenated: false },
      { end: 19, next: 19, hyphenated: false },
    ]);
    // Only there: elsewhere, a line with its characters in another order isn't its text.
    expect(runsLineEnds(["Acme Inc."], {}, [".Acme Inc"])).toBeUndefined();
  });

  it("cut at a character, each run's style kept on both sides", () => {
    expect(splitRuns(runs, 8)).toEqual([
      ["Start ", { kind: "span", style: { fontWeight: 700 }, runs: ["bo"] }],
      [{ kind: "span", style: { fontWeight: 700 }, runs: ["ld ", { kind: "link", href: "https://x.test", style: {}, runs: ["link"] }] }, " end"],
    ]);
    // Inside the link: the link on both sides.
    expect(splitRuns(runs, 13)[1][0]).toEqual({ kind: "span", style: { fontWeight: 700 }, runs: [{ kind: "link", href: "https://x.test", style: {}, runs: ["nk"] }] });
    expect(splitRuns(runs, 0)).toEqual([[], runs]);
    expect(splitRuns(runs, 19)).toEqual([runs, []]);
  });
});

describe("a block of text's part drawn line by line", () => {
  // A paragraph of 1,000 items, each followed by a blank line (two line breaks, the second in a larger size): its first
  // 40 lines on a page.
  const path = "root.children[0]";
  const runs: Run[] = [];
  const lines: PlannedLine[] = [];
  for (let item = 0, at = 0; item < 1000; item++) {
    const word = `Item ${item}`;
    runs.push(word, "\n", { kind: "span", style: { fontSize: 24 }, runs: ["\n"] });
    lines.push({ start: at, end: at + word.length, height: 18, wordSpacing: 0, hyphenated: false });
    at += word.length + 1;
    lines.push({ start: at, end: at, height: 36, wordSpacing: 0, hyphenated: false });
    at++;
  }
  const part = { path, part: 0, first: true, last: false, lines: lines.slice(0, 40) };

  it("draws a blank line as the line break after it, a space in its style, as tall as it was measured", () => {
    const painted = new Painter(new Map([[path, { kind: "text", path, style: {}, runs } as Block]])).part(part);
    const [, blank] = painted.kind === "box" ? painted.children : [];
    expect(blank).toEqual({ kind: "text", of: path, style: { height: 36 }, runs: [{ kind: "span", style: { fontSize: 24 }, runs: [" "] }] });
    const [first, , second] = painted.kind === "box" ? painted.children : [];
    expect([first, second].map((line) => line.kind === "text" && line.runs)).toEqual([["Item 0"], ["Item 1"]]);
  });

  it("reads the paragraph's runs once for the page, not again for each blank line", () => {
    let reads = 0;
    const counted = new Proxy(runs, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    new Painter(new Map([[path, { kind: "text", path, style: {}, runs: counted } as Block]])).part(part);
    // 3,000 runs; reading them again for each of the 20 blank lines is 63,000 reads.
    expect(reads).toBeLessThan(2 * runs.length);
  });
});
