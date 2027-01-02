/**
 * The builder loads a web font from the URL of a stylesheet, given on each font a design names; a template has font
 * files. So each family's @font-face rules are written as a stylesheet, in a data URI. The builder offers a web font's
 * own weights only from a `weights` list on it (without one, 400, 700 and from its 1.547.0 the block's own weight), and
 * before 1.547.0 put a selected block at a weight it doesn't offer back to 400, so each font also lists the weights its
 * faces have and its blocks are at, with 400 and 700. A Table's header, content and footer fonts get the list too,
 * which the builder reads from 1.547.0 on. Before, it reads a table's three weight fields from a `fontFamily` the table
 * tool has no field for, so a table gets one too (see tableFont). A block names a root's font in any case, as CSS
 * matches family names. Reading a design, a root's fonts come back from its hidden property, not from these.
 */
import type { FontStylesheet } from "@hyper-elements/core";
import type { Design } from "./design";

/** A face of a root's `fonts`, as the body's hidden property holds it. */
export type Face = { family: string; src: string; format?: string; weight?: number | string | number[]; style?: string };

/** A font entry of a root's `fonts`: either a font file face or a stylesheet URL. */
export type FontDeclaration = Face | FontStylesheet;

/** The keys of the fonts a design names: a text tool's, and a table's header, content and footer fonts. */
const FONT_KEY = /^(fontFamily|(header|content|footer)FontFamily)$/;

/** Whether a design's key holds a font: `fontFamily`, `headerFontFamily`, `contentFontFamily` or `footerFontFamily`. */
export const isFontKey = (key: string | undefined): key is string => key !== undefined && FONT_KEY.test(key);

/** A family's name as fonts match: ignoring case, as CSS does, so `geist` names a root's Geist. */
export const familyKey = (name: unknown) => String(name).toLowerCase();

/** The key of the weight that goes with a font: `fontWeight` with `fontFamily`, `headerFontWeight` with `headerFontFamily`. */
const weightKey = (fontKey: string) => fontKey.replace(/Family$/, "Weight");

/** The weights the builder offers for a font with no `weights`: a list keeps them, so it never offers fewer. */
const BUILDER_WEIGHTS = [400, 700];

/** A stylesheet of a family's faces, as a data URI. */
export const fontStylesheet = (family: string, faces: Face[]): string => {
  const rules = faces.map(
    (face) => `@font-face{font-family:'${family.replace(/'/g, "\\'")}';src:url(${face.src})${face.format ? ` format('${face.format}')` : ""};font-weight:${[face.weight ?? 400].flat().join(" ")};font-style:${face.style ?? "normal"}}`
  );
  return `data:text/css;charset=utf-8,${encodeURIComponent(rules.join(""))}`;
};

/**
 * The weights a face covers that a block can be at (100 to 900, in hundreds): its one weight, or each hundred in its
 * range (`[100, 900]` or `"100 900"`). A face with no weight is 400; one at a weight between hundreds (450) covers none.
 */
export const faceWeights = (weight: Face["weight"]): number[] => {
  const named: Record<string, number> = { normal: 400, bold: 700 };
  const [from, to = from] = [weight ?? 400].flat().flatMap((one) => String(one).trim().split(/\s+/)).map((one) => named[one] ?? Number(one));
  const weights: number[] = [];
  for (let each = Math.max(100, Math.ceil(from / 100) * 100); each <= Math.min(900, to); each += 100) weights.push(each);
  return weights;
};

/** A family's `weights`, as the builder takes them: 400, 700, those its faces cover and those its blocks are at, in order. */
export const fontWeights = (faces: Face[], used: Iterable<number> = []): number[] =>
  [...new Set([...BUILDER_WEIGHTS, ...faces.flatMap((face) => faceWeights(face.weight)), ...used])].sort((a, b) => a - b);

/** The weights the blocks in each family are at, the body's among them, by its familyKey. One with none is at 400. */
function weightsUsed(design: Design, families: Set<string>): Map<string, Set<number>> {
  const used = new Map<string, Set<number>>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const values = value as Record<string, unknown>;
    for (const [key, held] of Object.entries(values)) {
      const label = isFontKey(key) ? (held as { label?: unknown } | null)?.label : undefined;
      const name = typeof label === "string" ? familyKey(label) : "";
      const weight = values[weightKey(key)];
      if (families.has(name) && typeof weight === "number") used.set(name, (used.get(name) ?? new Set<number>()).add(weight));
      walk(held);
    }
  };
  walk(design);
  return used;
}

/** A table's header, content and footer fonts. */
const TABLE_FONT_KEYS = ["contentFontFamily", "headerFontFamily", "footerFontFamily"];

/**
 * The `url` of a table's own font: a stylesheet with nothing in it. A builder before 1.547.0 only checks that this font
 * has a url before it offers its `weights`, and nothing loads it: the builder loads and exports a font from its `value`,
 * @unlayer/exporters' PDF from its `label` or `value`, and this font has neither. So a copy of the font's own stylesheet
 * would only make the design bigger (a face given as a data URI is copied whole).
 */
const EMPTY_STYLESHEET = "data:text/css,";

/**
 * A table's own `fontFamily`: before 1.547.0 the builder reads the table's header, content and footer weight fields from
 * it. That field takes a font's `weights` where the font has a `url`, so this is only those: an empty stylesheet (see
 * EMPTY_STYLESHEET) and every part's weights, and selecting the table puts none of the three back to 400 or 700. It
 * names no font (no `value` or `label`): the builder's text toolbar writes a table's named font onto a cell's words when
 * one word's font is changed, and its export links it. A table with no web font (one with `weights`, which only a root's
 * fonts have) gets none, as a text block in one gets no list.
 */
function tableFont(values: Record<string, unknown>): { url: string; weights: number[] } | undefined {
  const web = TABLE_FONT_KEYS.map((key) => values[key]).filter((font): font is { weights: number[] } => !!(font as { weights?: unknown } | undefined)?.weights);
  const parts = TABLE_FONT_KEYS.map((key) => values[weightKey(key)]).filter(Number.isFinite) as number[];
  return web.length ? { url: EMPTY_STYLESHEET, weights: fontWeights([], [...web.flatMap((font) => font.weights), ...parts]) } : undefined;
}

/**
 * A design with each font the root's `fonts` has carrying its stylesheet (`url`) and its `weights`. A design with no
 * fonts comes back as it was.
 */
export function withWebFonts(design: Design): Design {
  const entries = (design.body.values as { fonts?: FontDeclaration[] }).fonts;
  if (!entries?.length) return design;
  const families = new Set(entries.map(({ family }) => familyKey(family)));
  const used = weightsUsed(design, families);
  const fonts = new Map(
    [...families].map((name) => {
      const own = entries.filter((entry) => familyKey(entry.family) === name);
      const files = own.filter((entry): entry is Face => !("stylesheet" in entry));
      if (files.length) return [name, { url: fontStylesheet(files[0].family, files), weights: fontWeights(files, used.get(name)) }];
      const stylesheet = own.find((entry): entry is FontStylesheet => "stylesheet" in entry)!;
      return [name, { url: stylesheet.stylesheet, weights: fontWeights([], [...(stylesheet.weights ?? []), ...(used.get(name) ?? [])]) }];
    })
  );
  const walk = (value: unknown, key?: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => walk(item));
    if (!value || typeof value !== "object") return value;
    const copy = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    const font = isFontKey(key) ? fonts.get(familyKey((value as { label?: unknown }).label)) : undefined;
    // Each font its own list, so editing one in place doesn't edit the family's others.
    if (font) return { ...copy, ...font, weights: [...font.weights] };
    const own = TABLE_FONT_KEYS.some((part) => part in copy) && !("fontFamily" in copy) && tableFont(copy);
    return own ? { ...copy, fontFamily: own } : copy;
  };
  return walk(design) as Design;
}
