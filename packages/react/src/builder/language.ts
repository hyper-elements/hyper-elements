/**
 * A builder design in one of its languages. The builder keeps a tool's text in its other languages in the tool's
 * `_languages`, by language, over its own values (`{ fr: { text, textJson } }`). A template is in one language, so
 * fromDesign() reads the design in the one it's given: each tool's values with that language's over them.
 */
import type { Values } from "./read-values";
import { obj } from "./reading";
import { note } from "./report";

const arr = (value: unknown): unknown[] => (Array.isArray(value) ? Array.from(value) : []);

const TEXT = { fields: ["text", "textJson"], what: "text" };
/**
 * The tools that hold words, and the values those are in: one with none of them in a language is read in the design's
 * own, and that's said, whatever else (its colors, its spacing) that language gives it.
 */
const WORDED = new Map([
  ["text", TEXT],
  ["paragraph", TEXT],
  ["heading", TEXT],
  ["button", TEXT],
  ["menu", { fields: ["menu"], what: "text" }],
  ["table", { fields: ["table"], what: "text" }],
  ["html", { fields: ["html"], what: "text" }],
  ["image", { fields: ["altText"], what: "alternate text" }],
]);

/** Each tool of the design, with where it is (`rows[0].columns[1].contents[2]`). */
function* toolsOf(design: unknown): Generator<{ tool: Values; path: string; at: [string, number, number, number] }> {
  const body = obj(obj(design).body);
  for (const part of ["rows", "headers", "footers"]) {
    for (const [r, row] of arr(body[part]).entries()) {
      for (const [c, column] of arr(obj(row).columns).entries()) {
        for (const [i, tool] of arr(obj(column).contents).entries()) {
          yield { tool: obj(tool), path: `${part}[${r}].columns[${c}].contents[${i}]`, at: [part, r, c, i] };
        }
      }
    }
  }
}

/** The languages a design's tools have text in, besides its own. */
export function languagesOf(design: unknown): string[] {
  const out = new Set<string>();
  for (const { tool } of toolsOf(design)) for (const name of Object.keys(obj(obj(tool.values)._languages))) out.add(name);
  return [...out];
}

/**
 * The design in `language`: each tool's values with that language's over them (its text, its rich text and whatever
 * else it translates), its translations read. A tool with words and none in that language is in the design's own, and
 * `report` says so. A language none of its tools has is a TypeError naming those it has. The design isn't changed.
 */
export function inLanguage(design: unknown, language: string, report: string[]): unknown {
  if (typeof language !== "string" || !language) throw new TypeError(`fromDesign()'s language is a language a design's tools have text in ("fr"), not ${JSON.stringify(language) ?? String(language)}`);
  const languages = languagesOf(design);
  if (!languages.includes(language)) {
    throw new TypeError(`fromDesign()'s language "${language}" isn't one the design has text in: ${languages.length ? `it has ${languages.map((name) => `"${name}"`).join(", ")}` : "it has no translations"}`);
  }
  const body = { ...obj(obj(design).body) };
  for (const part of ["rows", "headers", "footers"]) if (Array.isArray(body[part])) body[part] = (body[part] as unknown[]).map((row) => row);
  const copied = new Set<string>();
  for (const { tool, path, at } of toolsOf(design)) {
    const values = obj(tool.values);
    if (!Object.keys(values).length) continue;
    const { _languages: translations, ...own } = values;
    const translation = obj(obj(translations)[language]);
    const given = Object.keys(translation).length > 0;
    // A text given without rich text of its own is its rich text, and rich text given without a text its text: the
    // tool's own is the other language's.
    const worded = translation.text !== undefined || translation.textJson !== undefined;
    const read = given ? { ...own, ...(worded ? { text: undefined, textJson: undefined } : {}), ...translation } : own;
    const words = WORDED.get(String(tool.type));
    // (An image with no alternate text has none to translate.)
    if (words && !words.fields.some((field) => translation[field] !== undefined) && (tool.type !== "image" || own.altText)) note(report, path, `its ${words.what} isn't in "${language}": it's in the design's own language`, "builder/written-otherwise");
    // The row, its column and the tool, copied on the way down; the rest is the design's.
    const [part, r, c, i] = at;
    const rows = body[part] as unknown[];
    const rowKey = `${part}[${r}]`;
    if (!copied.has(rowKey)) {
      rows[r] = { ...obj(rows[r]), columns: [...arr(obj(rows[r]).columns)] };
      copied.add(rowKey);
    }
    const columns = obj(rows[r]).columns as unknown[];
    const columnKey = `${rowKey}.columns[${c}]`;
    if (!copied.has(columnKey)) {
      columns[c] = { ...obj(columns[c]), contents: [...arr(obj(columns[c]).contents)] };
      copied.add(columnKey);
    }
    (obj(columns[c]).contents as unknown[])[i] = { ...tool, values: Object.fromEntries(Object.entries(read).filter(([, value]) => value !== undefined)) };
  }
  return { ...obj(design), body };
}
