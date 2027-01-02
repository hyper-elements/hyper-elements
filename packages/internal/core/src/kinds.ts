/**
 * Value kinds: what a prop or style property accepts, what it's normalized to,
 * the editor that edits it, and a JSON Schema of its values (for property
 * discovery). Component definitions are made of these, so types, validation
 * and editors come from one place.
 */
import { show } from "./nearest";
import type { Json } from "./model";

export type JsonSchema = { [key: string]: unknown };

/** Conceptual editors, mapped by each editor (the builder, others) to its own widgets. */
export type EditorKind =
  | "color"
  | "length"
  | "insets"
  | "border"
  | "radius"
  | "choice"
  | "fontFamily"
  | "fontFaces"
  | "items"
  | "fontWeight"
  | "lineHeight"
  | "image"
  | "link"
  | "text"
  | "number"
  | "toggle";

/** A value read, or why it isn't one: `at`, where in the value the problem is, after its own path (".href", "[1]"). */
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string; at?: string };

export interface Kind<In = unknown, Out extends Json = Json> {
  readonly name: string;
  readonly editor: EditorKind;
  /** What it accepts, in words (for messages and descriptions). */
  readonly accepts: string;
  parse(input: unknown): Parsed<Out>;
  /** Whether a value it parsed sets nothing (`breakpoints={{}}`): the prop is then left out, as if not given. */
  empty?(value: Out): boolean;
  jsonSchema(): JsonSchema;
  /**
   * For a kind whose values are lengths (or hold them: a padding's sides, a border's width): the units a length may be
   * written in, and what a bare number stands for (`px`, or `multiple`, a multiple of the font size). As data, so an
   * editor needn't read them out of `jsonSchema()`'s patterns.
   */
  readonly units?: LengthUnits;
  /** Type only: what it accepts as input. */
  readonly __in?: In;
}

/** The units a kind's lengths take: `units`, what a length written as text may end in; `bare`, what a number means. */
export interface LengthUnits {
  readonly units: readonly string[];
  readonly bare: "px" | "multiple" | null;
}

/** Lengths in px only: a number, or text ending in px. */
const PX_ONLY: LengthUnits = Object.freeze({ units: Object.freeze(["px"]), bare: "px" as const });
/** A number of px, and no text. */
const PX_NUMBER: LengthUnits = Object.freeze({ units: Object.freeze([] as string[]), bare: "px" as const });

export type InputOf<K> = K extends Kind<infer I, Json> ? I : never;
export type OutputOf<K> = K extends Kind<unknown, infer O> ? O : never;

const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });

/** Plain data copied and frozen at every depth: what a definition keeps of a default, a count or a list. */
export function deepFrozen<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map(deepFrozen)) as unknown as T;
  if (typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deepFrozen(item)]))) as T;
  }
  return value;
}
const fail = (message: string, at?: string): Parsed<never> => (at ? { ok: false, message, at } : { ok: false, message });
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A kind, frozen: no code that runs after a component uses it can swap its parse(). */
function kind<In, Out extends Json>(spec: Omit<Kind<In, Out>, "__in">): Kind<In, Out> {
  return Object.freeze(spec);
}

// ─── Numbers and lengths ────────────────────────────────────────────────────

const NUMBER = "-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";

export type LengthUnit = "px" | "%" | "pt" | "mm" | "in";
/** A length in px: a number, or a string with px. */
export type Px = number | `${number}px`;
export type LengthInput<U extends LengthUnit> = number | `${number}${U}`;
/** px as a number, any other unit as a string ("50%", "12pt"). */
export type Length = number | string;

const LENGTH = new RegExp(`^(${NUMBER})(px|%|pt|mm|in)?$`);

/** A length's value and unit, from a number (px) or a string ("12px", "50%", "12" as px). */
export function readLength(input: unknown): { value: number; unit: LengthUnit } | undefined {
  if (typeof input === "number") return Number.isFinite(input) ? { value: input, unit: "px" } : undefined;
  if (typeof input !== "string") return undefined;
  const match = LENGTH.exec(input.trim());
  return match ? { value: Number(match[1]), unit: (match[2] as LengthUnit | undefined) ?? "px" } : undefined;
}

function px(input: unknown, min: number, what: string): Parsed<number> {
  const length = readLength(input);
  if (!length || length.unit !== "px") return fail(`${what} must be a number of px or a px string ("8px"), not ${show(input)}`);
  if (length.value < min) return fail(`${what} can't be less than ${min}, not ${show(input)}`);
  return ok(length.value);
}

/** A length as a document holds it: px as a number, other units as a string. */
export type LengthOf<U extends LengthUnit> = number | `${number}${Exclude<U, "px">}`;

export function length<const U extends LengthUnit = "px">(
  givenUnits: readonly U[] = ["px"] as unknown as readonly U[],
  options: { min?: number } = {}
): Kind<LengthInput<U>, LengthOf<U>> {
  const units = Object.freeze([...givenUnits]);
  const min = options.min ?? 0;
  const accepts = `a length (${units.map((u) => (u === "px" ? "a number of px" : u)).join(", ")})`;
  return kind<LengthInput<U>, LengthOf<U>>({
    name: "length",
    editor: "length",
    accepts,
    // "12" as text is px too, as a number is (readLength), where px is taken.
    units: Object.freeze({ units, bare: units.includes("px" as U) ? ("px" as const) : null }),
    parse(input) {
      const parsed = readLength(input);
      if (!parsed) return fail(`expected ${accepts}, not ${show(input)}`);
      if (!units.includes(parsed.unit as U)) return fail(`${parsed.unit} isn't accepted here; expected ${accepts}`);
      if (parsed.value < min) return fail(`can't be less than ${min}, not ${show(input)}`);
      return ok((parsed.unit === "px" ? parsed.value : `${parsed.value}${parsed.unit}`) as LengthOf<U>);
    },
    jsonSchema: () => ({
      anyOf: [
        ...(units.includes("px" as U) ? [{ type: "number", minimum: min }] : []),
        { type: "string", pattern: `^${NUMBER}(${units.map((u) => (u === "%" ? "%" : u)).join("|")})${units.includes("px" as U) ? "?" : ""}$` },
      ],
    }),
  });
}

/** A run's font size as a document holds it: px as a number, or relative to the text around it ("1.5em", "150%"). */
export type RunFontSize = number | `${number}em` | `${number}%`;
export type RunFontSizeInput = Px | RunFontSize;

const RELATIVE = new RegExp(`^(${NUMBER})(em|%)$`);

/** A relative font size's factor ("1.5em" and "150%" are 1.5), or undefined for any other value. */
export function relativeSize(value: unknown): number | undefined {
  const match = typeof value === "string" ? RELATIVE.exec(value.trim()) : null;
  return match ? Number(match[1]) / (match[2] === "%" ? 100 : 1) : undefined;
}

/** A font size of 1px or more, or one relative to the text around it in em or % (more than 0). */
export function runFontSize(): Kind<RunFontSizeInput, RunFontSize> {
  const accepts = 'a font size: a number of px, or in em or % of the text around it ("1.5em", "150%")';
  return kind<RunFontSizeInput, RunFontSize>({
    name: "length",
    editor: "length",
    accepts,
    units: Object.freeze({ units: Object.freeze(["px", "em", "%"]), bare: "px" as const }),
    parse(input) {
      const factor = relativeSize(input);
      if (factor !== undefined) return factor > 0 ? ok(String(input).trim() as RunFontSize) : fail(`must be more than 0, not ${show(input)}`);
      return readLength(input)?.unit === "px" ? px(input, 1, "A font size") : fail(`expected ${accepts}, not ${show(input)}`);
    },
    jsonSchema: () => ({ anyOf: [{ type: "number", minimum: 1 }, { type: "string", pattern: `^${NUMBER}(px|em|%)?$` }] }),
  });
}

export function number(options: { min?: number; max?: number; integer?: boolean } = {}): Kind<number, number> {
  const { min = -Infinity, max = Infinity, integer = false } = options;
  const accepts = `${integer ? "an integer" : "a number"}${Number.isFinite(min) ? ` from ${min}` : ""}${Number.isFinite(max) ? ` to ${max}` : ""}`;
  return kind({
    name: "number",
    editor: "number",
    accepts,
    parse(input) {
      if (typeof input !== "number" || !Number.isFinite(input) || (integer && !Number.isInteger(input)) || input < min || input > max) {
        return fail(`expected ${accepts}, not ${show(input)}`);
      }
      return ok(input);
    },
    jsonSchema: () => ({
      type: integer ? "integer" : "number",
      ...(Number.isFinite(min) ? { minimum: min } : {}),
      ...(Number.isFinite(max) ? { maximum: max } : {}),
    }),
  });
}

/** A share of a Row's free width (a grow factor), or "none" to take its own size. */
export function flex(): Kind<number | "none", number | "none"> {
  return kind({
    name: "flex",
    editor: "number",
    accepts: 'a share of the free width (0 or more), or "none"',
    parse: (input) =>
      input === "none" || (typeof input === "number" && Number.isFinite(input) && input >= 0)
        ? ok(input)
        : fail(`expected a share of the free width (0 or more) or "none", not ${show(input)}`),
    jsonSchema: () => ({ anyOf: [{ type: "number", minimum: 0 }, { const: "none" }] }),
  });
}

// ─── Insets, borders, corners ───────────────────────────────────────────────

export type InsetsInput =
  | Px
  | string
  | [Px, Px]
  | [Px, Px, Px]
  | [Px, Px, Px, Px]
  | { top?: Px; right?: Px; bottom?: Px; left?: Px };
export type Insets = { top: number; right: number; bottom: number; left: number };

const SIDES = ["top", "right", "bottom", "left"] as const;

/** CSS's 1-to-4 value order: top, right, bottom, left. */
function fourSides<T>(values: T[]): [T, T, T, T] {
  const [a, b = a, c = a, d = b] = values;
  return [a, b, c, d];
}

export function insets(): Kind<InsetsInput, Insets> {
  const accepts = 'px for all sides, "8px 16px" (1 to 4 values), [v, h] or [t, r, b, l], or { top, right, bottom, left }';
  const read = (values: unknown[]): Parsed<Insets> => {
    if (values.length < 1 || values.length > 4) return fail(`expected ${accepts}`);
    const out: number[] = [];
    for (const value of values) {
      const side = px(value, 0, "each side");
      if (!side.ok) return side;
      out.push(side.value);
    }
    const [top, right, bottom, left] = fourSides(out);
    return ok({ top, right, bottom, left });
  };
  return kind({
    name: "insets",
    units: PX_ONLY,
    editor: "insets",
    accepts,
    parse(input) {
      if (typeof input === "number") return read([input]);
      if (typeof input === "string") return read(input.trim().split(/\s+/));
      if (Array.isArray(input)) return read(input);
      if (isObject(input)) {
        const extra = Object.keys(input).find((key) => !(SIDES as readonly string[]).includes(key));
        if (extra) return fail(`"${extra}" isn't a side; expected top, right, bottom or left`);
        const out = { top: 0, right: 0, bottom: 0, left: 0 };
        for (const side of SIDES) {
          if (input[side] === undefined) continue;
          const value = px(input[side], 0, side);
          if (!value.ok) return value;
          out[side] = value.value;
        }
        return ok(out);
      }
      return fail(`expected ${accepts}, not ${show(input)}`);
    },
    jsonSchema: () => {
      const side = { anyOf: [{ type: "number", minimum: 0 }, { type: "string", pattern: `^${NUMBER}(px)?$` }] };
      return {
        anyOf: [
          side.anyOf[0],
          { type: "string" },
          { type: "array", items: side, minItems: 1, maxItems: 4 },
          { type: "object", properties: Object.fromEntries(SIDES.map((s) => [s, side])), additionalProperties: false },
        ],
      };
    },
  });
}

export type BorderStyle = "solid" | "dashed" | "dotted" | "none";
export type BorderSideInput = { width?: Px; style?: BorderStyle; color?: string };
export type BorderInput =
  | string
  | BorderSideInput
  | { top?: BorderSideInput | string; right?: BorderSideInput | string; bottom?: BorderSideInput | string; left?: BorderSideInput | string };
export type BorderSide = { width: number; style: BorderStyle; color: string };
export type Border = { top?: BorderSide; right?: BorderSide; bottom?: BorderSide; left?: BorderSide };

const BORDER_STYLES: readonly BorderStyle[] = ["solid", "dashed", "dotted", "none"];

function borderSide(input: unknown): Parsed<BorderSide> {
  const out: BorderSide = { width: 1, style: "solid", color: "#000000" };
  if (typeof input === "string") {
    for (const token of input.match(/rgba?\([^)]*\)|\S+/g) ?? []) {
      if (readLength(token)) {
        const width = px(token, 0, "a border's width");
        if (!width.ok) return width;
        out.width = width.value;
      } else if ((BORDER_STYLES as readonly string[]).includes(token)) {
        out.style = token as BorderStyle;
      } else {
        const c = parseColor(token);
        if (!c.ok) return fail(`"${token}" in ${show(input)} isn't a width, a style (${BORDER_STYLES.join(", ")}) or a color`);
        out.color = c.value;
      }
    }
    return ok(out);
  }
  if (!isObject(input)) return fail(`expected "1px solid #ccc" or { width, style, color }, not ${show(input)}`);
  const extra = Object.keys(input).find((key) => !["width", "style", "color"].includes(key));
  if (extra) return fail(`"${extra}" isn't part of a border side; expected width, style or color`);
  if (input.width !== undefined) {
    const width = px(input.width, 0, "a border's width");
    if (!width.ok) return width;
    out.width = width.value;
  }
  if (input.style !== undefined) {
    if (!(BORDER_STYLES as readonly unknown[]).includes(input.style)) return fail(`a border's style is one of ${BORDER_STYLES.join(", ")}, not ${show(input.style)}`);
    out.style = input.style as BorderStyle;
  }
  if (input.color !== undefined) {
    const c = parseColor(input.color);
    if (!c.ok) return c;
    out.color = c.value;
  }
  return ok(out);
}

/** One line, as a border side: `"1px solid #eee"` or `{ width, style, color }` (a table's line between rows). */
export function line(): Kind<string | BorderSideInput, BorderSide> {
  return kind<string | BorderSideInput, BorderSide>({
    name: "line",
    units: PX_ONLY,
    editor: "border",
    accepts: '"1px solid #ccc" or { width, style, color }',
    parse: (input) => borderSide(input),
    jsonSchema: () => ({
      anyOf: [
        { type: "string" },
        {
          type: "object",
          properties: { width: { anyOf: [{ type: "number", minimum: 0 }, { type: "string" }] }, style: { enum: [...BORDER_STYLES] }, color: { type: "string" } },
          additionalProperties: false,
        },
      ],
    }),
  });
}

export function border(): Kind<BorderInput, Border> {
  return kind({
    name: "border",
    units: PX_ONLY,
    editor: "border",
    accepts: '"1px solid #ccc", { width, style, color } for all sides, or { top, right, bottom, left } with one of those each',
    parse(input) {
      const perSide = isObject(input) && Object.keys(input).some((key) => (SIDES as readonly string[]).includes(key));
      if (!perSide) {
        const side = borderSide(input);
        return side.ok ? ok({ top: side.value, right: side.value, bottom: side.value, left: side.value }) : side;
      }
      const out: Border = {};
      for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
        if (!(SIDES as readonly string[]).includes(key)) return fail(`"${key}" isn't a side; expected top, right, bottom or left`);
        const side = borderSide(value);
        if (!side.ok) return fail(`${key}: ${side.message}`);
        out[key as (typeof SIDES)[number]] = side.value;
      }
      return ok(out);
    },
    jsonSchema: () => {
      const side = {
        anyOf: [
          { type: "string" },
          {
            type: "object",
            properties: { width: { anyOf: [{ type: "number", minimum: 0 }, { type: "string" }] }, style: { enum: [...BORDER_STYLES] }, color: { type: "string" } },
            additionalProperties: false,
          },
        ],
      };
      return { anyOf: [...side.anyOf, { type: "object", properties: Object.fromEntries(SIDES.map((s) => [s, side])), additionalProperties: false }] };
    },
  });
}

export type RadiusInput = Px | [Px, Px, Px, Px] | { topLeft?: Px; topRight?: Px; bottomRight?: Px; bottomLeft?: Px };
export type Corners = { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number };
export type Radius = number | Corners;

const CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;

export function radius(): Kind<RadiusInput, Radius> {
  const accepts = "px for every corner, [topLeft, topRight, bottomRight, bottomLeft], or { topLeft, topRight, bottomRight, bottomLeft }";
  return kind<RadiusInput, Radius>({
    name: "radius",
    units: PX_ONLY,
    editor: "radius",
    accepts,
    parse(input) {
      let values: unknown[];
      if (Array.isArray(input)) {
        if (input.length !== 4) return fail(`expected ${accepts}`);
        values = input;
      } else if (isObject(input)) {
        const extra = Object.keys(input).find((key) => !(CORNERS as readonly string[]).includes(key));
        if (extra) return fail(`"${extra}" isn't a corner; expected ${CORNERS.join(", ")}`);
        values = CORNERS.map((corner) => input[corner] ?? 0);
      } else {
        return px(input, 0, "a radius");
      }
      const out: number[] = [];
      for (const value of values) {
        const corner = px(value, 0, "a corner");
        if (!corner.ok) return corner;
        out.push(corner.value);
      }
      if (out.every((value) => value === out[0])) return ok(out[0]);
      const [topLeft, topRight, bottomRight, bottomLeft] = out;
      return ok({ topLeft, topRight, bottomRight, bottomLeft });
    },
    jsonSchema: () => {
      const corner = { anyOf: [{ type: "number", minimum: 0 }, { type: "string", pattern: `^${NUMBER}(px)?$` }] };
      return {
        anyOf: [
          ...corner.anyOf,
          { type: "array", items: corner, minItems: 4, maxItems: 4 },
          { type: "object", properties: Object.fromEntries(CORNERS.map((c) => [c, corner])), additionalProperties: false },
        ],
      };
    },
  });
}

// ─── Choices, text, flags ───────────────────────────────────────────────────

export function enumOf<const V extends readonly (string | number)[]>(given: V): Kind<V[number], V[number]> {
  // Its own copy: changing the caller's array afterwards changes nothing it accepts.
  const values = Object.freeze([...given]) as unknown as V;
  const accepts = `one of ${values.map((v) => JSON.stringify(v)).join(", ")}`;
  return kind({
    name: "enum",
    editor: "choice",
    accepts,
    parse: (input) => ((values as readonly unknown[]).includes(input) ? ok(input as V[number]) : fail(`expected ${accepts}, not ${show(input)}`)),
    jsonSchema: () => ({ enum: [...values] }),
  });
}

/** Text, at most `maxLength` long; with a `pattern`, text it finds something in (`mismatch` says what's missing). */
/**
 * What a value an Email writes as it's given (a MergeTag's tag, a display condition's) can't hold: a `<` that starts a
 * tag (a letter, `/`, `!` or `?` after it), a `<` last (the start of a tag with what's written after it), or a NUL
 * (which some readers drop, joining what's around it). A `<` before anything else is text (`{% if x < 5 %}`, `x<5`).
 */
export function markupIn(value: string): string | undefined {
  if (value.includes("\u0000")) return "holds a NUL character";
  const tag = /<[A-Za-z/!?]/.exec(value);
  if (tag) return `holds markup: "${tag[0]}" starts a tag`;
  if (value.endsWith("<")) return 'ends with "<", which starts a tag with what\'s written after it';
  return undefined;
}
/** markupIn() as a JSON Schema pattern: no `<` that starts a tag, none last, no NUL. */
const NO_MARKUP = String.raw`^(?![\s\S]*<[A-Za-z/!?])(?![\s\S]*<$)[^\u0000]*$`;

/**
 * Text. `markup: false`: text an Email writes as it's given, which can't hold markup (markupIn()); every other output
 * escapes it.
 */
export function text(given: { maxLength?: number; pattern?: RegExp; mismatch?: string; markup?: false } = {}): Kind<string, string> {
  const options = Object.freeze({ ...given });
  return kind({
    name: "text",
    editor: "text",
    accepts: options.markup === false ? "text, no markup" : "text",
    parse(input) {
      if (typeof input !== "string") return fail(`expected text, not ${show(input)}`);
      if (options.maxLength !== undefined && input.length > options.maxLength) return fail(`is longer than ${options.maxLength} characters`);
      if (options.pattern && !options.pattern.test(input)) return fail(options.mismatch ?? `doesn't match ${options.pattern.source}`);
      const markup = options.markup === false ? markupIn(input) : undefined;
      if (markup) return fail(`${markup}: it's written as it is, so it can't hold markup`);
      return ok(input);
    },
    jsonSchema: () => ({
      type: "string",
      ...(options.maxLength !== undefined ? { maxLength: options.maxLength } : {}),
      ...(options.pattern ? { pattern: options.pattern.source } : options.markup === false ? { pattern: NO_MARKUP } : {}),
    }),
  });
}

// ─── SVG transforms ─────────────────────────────────────────────────────────

/** A number in an SVG transform: 10, -2.5, .5, 1e3. */
const TRANSFORM_NUMBER = String.raw`[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?`;
/** Between a transform's numbers: a comma, white space, both, or nothing before a sign ("30-4"). */
const TRANSFORM_COMMA = String.raw`(?:\s*,\s*|\s+|(?=[-+]))`;
const transformCall = (names: string, counts: string) => String.raw`${names}\s*\(\s*${TRANSFORM_NUMBER}${counts}\s*\)`;
/** One of SVG's transforms, with the numbers it takes. */
const TRANSFORM_FUNCTION = `(?:${[
  transformCall("(?:translate|scale)", `(?:${TRANSFORM_COMMA}${TRANSFORM_NUMBER})?`),
  transformCall("rotate", `(?:${TRANSFORM_COMMA}${TRANSFORM_NUMBER}${TRANSFORM_COMMA}${TRANSFORM_NUMBER})?`),
  transformCall("skew[XY]", ""),
  transformCall("matrix", `(?:${TRANSFORM_COMMA}${TRANSFORM_NUMBER}){5}`),
].join("|")})`;
/** A list of SVG transforms, as SVG writes one. */
const TRANSFORM_LIST = new RegExp(String.raw`^\s*${TRANSFORM_FUNCTION}(?:\s*(?:,\s*)?${TRANSFORM_FUNCTION})*\s*$`);
const TRANSFORM_NUMBERS = new RegExp(TRANSFORM_NUMBER, "g");

/**
 * An SVG transform list ("translate(40 0) rotate(45 20 20)"), any way SVG spells one, kept in one spelling: each
 * function with its numbers, one space apart ("rotate(+9e1, 30 30)" is "rotate(90 30 30)"), which every engine reads
 * alike (react-pdf's doesn't read two spaces, a sign or an exponent).
 */
export function svgTransform(given: { maxLength?: number } = {}): Kind<string, string> {
  const maxLength = given.maxLength ?? 1000;
  return kind({
    name: "text",
    editor: "text",
    accepts: "text",
    parse(input) {
      if (typeof input !== "string") return fail(`expected text, not ${show(input)}`);
      if (input.length > maxLength) return fail(`is longer than ${maxLength} characters`);
      if (!TRANSFORM_LIST.test(input)) {
        return fail('isn\'t an SVG transform: give translate(x y), rotate(angle cx cy), scale(x y), skewX(angle), skewY(angle) or matrix(a b c d e f), one or more ("translate(40 0) rotate(45 20 20)")');
      }
      const calls = [...input.matchAll(/([A-Za-z]+)\s*\(([^)]*)\)/g)].map(([, name, args]) => ({ name: name!, numbers: args!.match(TRANSFORM_NUMBERS)!.map(Number) }));
      if (calls.some((call) => call.numbers.some((n) => !(Math.abs(n) < 1e9)))) return fail("has a number past a billion, which no drawing takes");
      // At most six decimals, written plainly (no exponent).
      return ok(calls.map((call) => `${call.name}(${call.numbers.map((n) => String(Number(n.toFixed(6))).replace(/^-0$/, "0")).join(" ")})`).join(" "));
    },
    jsonSchema: () => ({ type: "string", maxLength, pattern: TRANSFORM_LIST.source }),
  });
}

export function boolean(): Kind<boolean, boolean> {
  return kind({
    name: "boolean",
    editor: "toggle",
    accepts: "true or false",
    parse: (input) => (typeof input === "boolean" ? ok(input) : fail(`expected true or false, not ${show(input)}`)),
    jsonSchema: () => ({ type: "boolean" }),
  });
}

// ─── Colors ─────────────────────────────────────────────────────────────────

/** The CSS color names, with their values (transparent has none: it's no color). */
const NAMED_COLOR_VALUES: ReadonlyMap<string, string> = new Map(
  (
    "aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 " +
    "black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 " +
    "cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc " +
    "crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 " +
    "darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 " +
    "darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b " +
    "darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 " +
    "deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 " +
    "forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 " +
    "green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 " +
    "ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd " +
    "lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 " +
    "lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa " +
    "lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 " +
    "lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa " +
    "mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee " +
    "mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa " +
    "mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 " +
    "orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee " +
    "palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 " +
    "purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 " +
    "salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb " +
    "slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c " +
    "teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff " +
    "whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32"
  )
    .split(" ")
    .map((entry) => entry.split(":") as [string, string])
);
const NAMED_COLORS = new Set([...NAMED_COLOR_VALUES.keys(), "transparent"]);

/** A color as parseColor() writes it, as red, green and blue from 0 to 255 where it's opaque; undefined otherwise. */
export function opaqueRgb(color: string): [number, number, number] | undefined {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1] ?? NAMED_COLOR_VALUES.get(color);
  return hex ? ([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]) : undefined;
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d*\.?\d+%?)\s*)?\)$/i;

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

/** A color as "#rrggbb", "rgba(r, g, b, a)" when it's see-through, or a lowercase CSS name. */
export function parseColor(input: unknown): Parsed<string> {
  if (typeof input !== "string") return fail(`expected a color ("#0879a1", "rgb(…)", "rgba(…)" or a CSS name), not ${show(input)}`);
  const value = input.trim().toLowerCase();
  const hex = HEX.exec(value);
  if (hex) {
    const digits = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d).join("") : hex[1];
    if (digits.length === 6 || digits.slice(6) === "ff") return ok(`#${digits.slice(0, 6)}`);
    const alpha = Math.round((parseInt(digits.slice(6), 16) / 255) * 1000) / 1000;
    return ok(`rgba(${parseInt(digits.slice(0, 2), 16)}, ${parseInt(digits.slice(2, 4), 16)}, ${parseInt(digits.slice(4, 6), 16)}, ${alpha})`);
  }
  const rgb = RGB.exec(value);
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    if (channels.some((c) => c > 255)) return fail(`a color channel is 0 to 255 in ${show(input)}`);
    let alpha = 1;
    if (rgb[4] !== undefined) {
      alpha = rgb[4].endsWith("%") ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4]);
      if (!(alpha >= 0 && alpha <= 1)) return fail(`a color's alpha is 0 to 1 in ${show(input)}`);
    }
    return ok(alpha === 1 ? `#${channels.map(hex2).join("")}` : `rgba(${channels.join(", ")}, ${alpha})`);
  }
  if (NAMED_COLORS.has(value)) return ok(value);
  return fail(`expected a color ("#0879a1", "rgb(…)", "rgba(…)" or a CSS name), not ${show(input)}`);
}

export function color(): Kind<string, string> {
  return kind({
    name: "color",
    editor: "color",
    accepts: 'a color ("#0879a1", "rgb(…)", "rgba(…)" or a CSS name)',
    parse: parseColor,
    jsonSchema: () => ({ type: "string" }),
  });
}

// ─── Fonts ──────────────────────────────────────────────────────────────────

/** A font stack, as CSS writes it: "Inter, Arial, sans-serif". Web fonts are declared once, in the root's `fonts`. */
export type FontFamilyInput = string;
export type FontFamily = string;

/** What can't be in a font name or stack: what would end a declaration or a stylesheet. */
const FONT_UNSAFE = /[;{}<>\\\n\r]/;

export function fontFamily(): Kind<FontFamilyInput, FontFamily> {
  const accepts = 'a font stack, as CSS writes it ("Inter, Arial, sans-serif")';
  return kind<FontFamilyInput, FontFamily>({
    name: "fontFamily",
    editor: "fontFamily",
    accepts,
    parse(input) {
      if (isObject(input) && "src" in input) return fail("a web font is declared once, in the root's fonts ({ family, src, weight, style }); fontFamily names it in a stack");
      if (typeof input !== "string" || !input.trim() || FONT_UNSAFE.test(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      return ok(input.trim());
    },
    jsonSchema: () => ({ type: "string", minLength: 1 }),
  });
}

/** The families of a font stack, unquoted: "'Brand Sans', Arial" is ["Brand Sans", "Arial"]. */
export function fontStack(stack: string): string[] {
  return stack
    .split(",")
    .map((family) => family.trim().replace(/^(["'])(.*)\1$/, "$2"))
    .filter(Boolean);
}

export type FontFormat = "woff2" | "woff" | "truetype" | "opentype";
const FONT_FORMATS: readonly FontFormat[] = ["woff2", "woff", "truetype", "opentype"];

export type FontFaceInput = {
  /** The name text uses for it in a fontFamily stack. */
  family: string;
  /** Its file: an http(s) URL, or a data:font URI. */
  src: string;
  /** The file's format; from its extension where not given. */
  format?: FontFormat;
  /** The weight this file draws (400, "bold"), or the range a variable font covers ("100 900" or [100, 900]). */
  weight?: FontWeightInput | number | `${number} ${number}` | readonly [number, number];
  style?: "normal" | "italic";
};
export type FontFace = { family: string; src: string; format?: FontFormat; weight?: number | [number, number]; style?: "normal" | "italic" };

export type FontStylesheet = {
  /** The name text uses for it in a fontFamily stack. */
  family: string;
  /** The stylesheet's https URL (e.g. a Google Fonts CSS URL). */
  stylesheet: string;
  /** The weights the builder offers for this font. */
  weights?: number[];
};
type FontStylesheetInput = Omit<FontStylesheet, "weights"> & { weights?: readonly number[] };
export type FontEntryInput = FontFaceInput | FontStylesheetInput;
export type FontEntry = FontFace | FontStylesheet;

/** Whether a root `fonts` entry is a stylesheet URL rather than a font file. */
export function isFontStylesheet(entry: FontEntry): entry is FontStylesheet;
export function isFontStylesheet(entry: FontEntryInput): entry is FontStylesheetInput;
export function isFontStylesheet(entry: FontEntryInput): boolean {
  return "stylesheet" in entry;
}

/** Whether `url` is an absolute `https://` URL with a host and no control characters. */
export function isHttpsUrl(url: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (!/^https:\/\//i.test(url) || /[\u0000-\u001f\u007f]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/** Web fonts: the faces or stylesheet URLs a template loads. */
/** A list of items, each an object of the given fields, all of them required (a menu's links, a line of icons). */
export function items<const F extends Record<string, Kind<any, Json>>>(
  given: F,
  noun: string
): Kind<Array<{ [K in keyof F]: InputOf<F[K]> }>, Array<{ [K in keyof F]: OutputOf<F[K]> }>> {
  const fields = Object.freeze({ ...given }) as F;
  const names = Object.keys(fields);
  const shape = `{ ${names.join(", ")} }`;
  const accepts = `a list of ${noun}s, each ${shape}`;
  return kind({
    name: "items",
    editor: "items",
    accepts,
    parse(input) {
      if (!Array.isArray(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      const out: Array<Record<string, Json>> = [];
      for (const [index, item] of input.entries()) {
        const at = `${noun} ${index + 1}`;
        if (!isObject(item)) return fail(`${at}: expected ${shape}, not ${show(item)}`);
        const extra = Object.keys(item).find((key) => !names.includes(key));
        if (extra) return fail(`${at}: "${extra}" isn't one of its fields (${names.join(", ")})`);
        const value: Record<string, Json> = {};
        for (const name of names) {
          if (item[name] === undefined) return fail(`${at}: ${name} is missing`);
          const parsed = fields[name].parse(item[name]);
          if (!parsed.ok) return fail(`${at}: ${name}: ${parsed.message}`);
          value[name] = parsed.value;
        }
        out.push(value);
      }
      return ok(out as Array<{ [K in keyof F]: OutputOf<F[K]> }>);
    },
    jsonSchema: () => ({
      type: "array",
      items: { type: "object", required: [...names], properties: Object.fromEntries(names.map((name) => [name, fields[name].jsonSchema()])), additionalProperties: false },
    }),
  });
}

/**
 * A list of values of one kind (a template's three features, its stories), with as few as `min` and as many as `max`.
 * Each item is parsed by `item`, and a problem names the item ("item 2: …").
 */
export function list<K extends Kind<any, Json>>(item: K, options: { min?: number; max?: number } = {}): Kind<Array<InputOf<K>>, Array<OutputOf<K>>> {
  const { min, max } = options;
  const counts = min !== undefined && max !== undefined ? (min === max ? `exactly ${min}` : `${min} to ${max}`) : min !== undefined ? `at least ${min}` : max !== undefined ? `at most ${max}` : "";
  const accepts = `a list of ${item.accepts}${counts ? `, ${counts} of them` : ""}`;
  return kind({
    name: "list",
    editor: "items",
    accepts,
    parse(input) {
      if (!Array.isArray(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      if (min !== undefined && input.length < min) return fail(`has ${input.length} item${input.length === 1 ? "" : "s"}; it takes ${counts}`);
      if (max !== undefined && input.length > max) return fail(`has ${input.length} items; it takes ${counts}`);
      const out: Array<OutputOf<K>> = [];
      for (const [index, value] of input.entries()) {
        const parsed = item.parse(value);
        if (!parsed.ok) return fail(`item ${index + 1}: ${parsed.message}`);
        out.push(parsed.value as OutputOf<K>);
      }
      return ok(out);
    },
    jsonSchema: () => ({ type: "array", items: item.jsonSchema(), ...(min !== undefined ? { minItems: min } : {}), ...(max !== undefined ? { maxItems: max } : {}) }),
  });
}

/** A field of an object: its kind, and whether it must be given (one with a `default` takes it where it isn't). */
export interface ObjectField {
  kind: Kind<any, Json>;
  required?: boolean;
  default?: Json;
}

/**
 * An object of named fields (a story's title, link and image), each parsed by its kind: a required one must be given,
 * one with a default takes it where it isn't, and a key that isn't a field is refused.
 */
export function object<const F extends Record<string, ObjectField>>(given: F): Kind<Record<string, unknown>, { [key: string]: Json }> {
  // Its own copies, frozen: a field's default or required flag can't change after it's made.
  const fields = Object.freeze(
    Object.fromEntries(Object.entries(given).map(([name, field]) => [name, Object.freeze({ kind: field.kind, required: field.required, default: deepFrozen(field.default) })]))
  ) as unknown as F;
  const names = Object.keys(fields);
  const accepts = `an object of ${names.length ? names.join(", ") : "no fields"}`;
  return kind({
    name: "object",
    editor: "items",
    accepts,
    parse(input) {
      if (!isObject(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      const extra = Object.keys(input).find((key) => !Object.prototype.hasOwnProperty.call(fields, key));
      if (extra) return fail(`"${extra}" isn't one of its fields (${names.join(", ")})`);
      const out: { [key: string]: Json } = {};
      for (const name of names) {
        const field = fields[name];
        let value = input[name];
        if (value === undefined) {
          if (field.default !== undefined) {
            out[name] = field.default;
            continue;
          }
          if (field.required) return fail(`${name} is missing`);
          // An omitted list or block list is empty. Parse it too, so its minimum still applies.
          if (field.kind.name !== "list" && field.kind.name !== "blocks") continue;
          value = [];
        }
        const parsed = field.kind.parse(value);
        if (!parsed.ok) return fail(`${name}: ${parsed.message}`);
        out[name] = parsed.value;
      }
      return ok(out);
    },
    jsonSchema: () => ({
      type: "object",
      properties: Object.fromEntries(names.map((name) => [name, fields[name].kind.jsonSchema()])),
      ...(names.some((name) => fields[name].required) ? { required: names.filter((name) => fields[name].required) } : {}),
      additionalProperties: false,
    }),
  });
}

/**
 * A list of blocks, each one of several types (a hero, a feature, a quote) with the counts: each item `{ type, …its
 * fields }`, parsed by its type's object kind, with `type` put back. An unknown or missing type is refused, naming them.
 */
export function blocks(given: Record<string, Kind<any, Json>>, options: { min?: number; max?: number } = {}): Kind<Array<{ type: string; [key: string]: unknown }>, Array<{ [key: string]: Json }>> {
  const types = Object.freeze({ ...given });
  const names = Object.keys(types);
  const { min, max } = options;
  const accepts = `a list of blocks, each { type, … } with type ${names.map((n) => JSON.stringify(n)).join(" or ")}`;
  return kind({
    name: "blocks",
    editor: "items",
    accepts,
    parse(input) {
      if (!Array.isArray(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      if (min !== undefined && input.length < min) return fail(`has ${input.length} block${input.length === 1 ? "" : "s"}; it takes at least ${min}`);
      if (max !== undefined && input.length > max) return fail(`has ${input.length} blocks; it takes at most ${max}`);
      const out: Array<{ [key: string]: Json }> = [];
      for (const [index, item] of input.entries()) {
        const at = `block ${index + 1}`;
        if (!isObject(item)) return fail(`${at}: expected { type, … }, not ${show(item)}`);
        const { type, ...rest } = item;
        if (typeof type !== "string" || !Object.prototype.hasOwnProperty.call(types, type)) return fail(`${at}: its type is ${names.map((n) => JSON.stringify(n)).join(" or ")}, not ${show(type)}`);
        const parsed = types[type].parse(rest);
        if (!parsed.ok) return fail(`${at} (${type}): ${parsed.message}`);
        out.push({ type, ...(parsed.value as { [key: string]: Json }) });
      }
      return ok(out);
    },
    jsonSchema: () => ({
      type: "array",
      items: {
        oneOf: names.map((name) => {
          const branch = types[name].jsonSchema() as { properties?: Record<string, unknown>; required?: string[] };
          return { type: "object", required: ["type", ...(branch.required ?? [])], properties: { type: { const: name }, ...(branch.properties ?? {}) }, additionalProperties: false };
        }),
      },
      ...(min !== undefined ? { minItems: min } : {}),
      ...(max !== undefined ? { maxItems: max } : {}),
    }),
  });
}

/** A Heading's or a Text's fitting in a Canvas: the sizes it may be drawn at, and the lines it may take. */
export type FitInput = { sizes?: readonly number[] | { min: number; max: number; step: number }; maxLines?: number };
export type Fit = { sizes?: number[]; maxLines?: number };

const MAX_FIT_SIZES = 32;

/**
 * `fit`: `sizes`, a list of px sizes or a range `{ min, max, step }` (read largest first, at most 32), and `maxLines`,
 * at least one of the two. The image entry draws the largest size that fits; without sizes it only checks the lines.
 */
export function fit(): Kind<FitInput, Fit> {
  const accepts = "{ sizes, maxLines }";
  return kind<FitInput, Fit>({
    name: "fit",
    units: PX_NUMBER,
    editor: "number",
    accepts,
    parse(input) {
      if (!isObject(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      const extra = Object.keys(input).find((key) => key !== "sizes" && key !== "maxLines");
      if (extra) return fail(`"${extra}" isn't part of fit; it takes sizes and maxLines`);
      const { sizes, maxLines } = input as { sizes?: unknown; maxLines?: unknown };
      if (sizes === undefined && maxLines === undefined) return fail("fit takes sizes, maxLines, or both");
      const out: Fit = {};
      if (maxLines !== undefined) {
        if (typeof maxLines !== "number" || !Number.isInteger(maxLines) || maxLines < 1) return fail(`maxLines is a whole number from 1, not ${show(maxLines)}`);
        out.maxLines = maxLines;
      }
      if (sizes !== undefined) {
        let list: number[];
        if (Array.isArray(sizes)) list = sizes as number[];
        else if (isObject(sizes)) {
          const { min, max, step } = sizes as { min?: unknown; max?: unknown; step?: unknown };
          if ([min, max, step].some((n) => typeof n !== "number" || !(n > 0)) || (min as number) > (max as number)) return fail("a range of sizes is { min, max, step }, each above 0, min no more than max");
          list = [];
          for (let size = max as number; size >= (min as number) - 1e-9 && list.length <= MAX_FIT_SIZES; size -= step as number) list.push(Math.round(size * 100) / 100);
        } else return fail(`sizes is a list of px sizes or { min, max, step }, not ${show(sizes)}`);
        if (!list.length || list.some((n) => typeof n !== "number" || !(n > 0))) return fail("sizes are px sizes above 0");
        const sorted = [...new Set(list)].sort((a, b) => b - a);
        if (sorted.length > MAX_FIT_SIZES) return fail(`fit tries at most ${MAX_FIT_SIZES} sizes; this gives ${sorted.length}`);
        out.sizes = sorted;
      }
      return ok(out);
    },
    jsonSchema: () => ({
      type: "object",
      properties: {
        sizes: { anyOf: [{ type: "array", items: { type: "number", exclusiveMinimum: 0 }, minItems: 1, maxItems: MAX_FIT_SIZES }, { type: "object", required: ["min", "max", "step"], properties: { min: { type: "number" }, max: { type: "number" }, step: { type: "number" } }, additionalProperties: false }] },
        maxLines: { type: "integer", minimum: 1 },
      },
      additionalProperties: false,
    }),
  });
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A calendar date, as ISO's `YYYY-MM-DD` ("2026-12-03"): a real day, with no time or time zone. */
export function date(): Kind<string, string> {
  const accepts = "a date as YYYY-MM-DD";
  return kind({
    name: "date",
    editor: "text",
    accepts,
    parse(input) {
      const match = typeof input === "string" ? DATE.exec(input) : null;
      if (!match) return fail(`expected ${accepts}, not ${show(input)}`);
      const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
      // By arithmetic, not a Date: a render reads no clock, and needs none to know February's length.
      const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
      const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
      if (days === undefined || day < 1 || day > days) return fail(`${input} isn't a day of the calendar`);
      return ok(input as string);
    },
    jsonSchema: () => ({ type: "string", format: "date" }),
  });
}

/** Whether this is an integer CSS font weight. */
export function isFontWeightNumber(weight: unknown): weight is number {
  return typeof weight === "number" && Number.isInteger(weight) && weight >= 1 && weight <= 1000;
}

export function fontFaces(): Kind<FontEntryInput[], FontEntry[]> {
  const accepts = "a list of { family, src, format, weight, style } or { family, stylesheet, weights }";
  const face = (input: unknown, index: number): Parsed<FontEntry> => {
    const at = `font ${index + 1}`;
    if (!isObject(input)) return fail(`${at}: expected { family, src, format, weight, style } or { family, stylesheet, weights }, not ${show(input)}`);
    if ("stylesheet" in input) {
      const extra = Object.keys(input).find((key) => !["family", "stylesheet", "weights"].includes(key));
      if (extra) return fail(`${at}: "${extra}" isn't part of a stylesheet font; expected family, stylesheet or weights`);
      if (typeof input.family !== "string" || !input.family.trim() || FONT_UNSAFE.test(input.family) || input.family.includes(",")) {
        return fail(`${at}: family is one font's name ("Inter"), not ${show(input.family)}`);
      }
      if (typeof input.stylesheet !== "string" || !isHttpsUrl(input.stylesheet.trim())) {
        return fail(`${at}: stylesheet is an https URL, not ${show(input.stylesheet)}`);
      }
      const out: FontStylesheet = { family: input.family.trim(), stylesheet: input.stylesheet.trim() };
      if (input.weights !== undefined) {
        if (!Array.isArray(input.weights) || !Array.from(input.weights).every(isFontWeightNumber)) {
          return fail(`${at}: weights must be a list of integers from 1 to 1000`);
        }
        out.weights = [...new Set(input.weights)].sort((a, b) => a - b);
      }
      return ok(out);
    }
    const extra = Object.keys(input).find((key) => !["family", "src", "format", "weight", "style"].includes(key));
    if (extra) return fail(`${at}: "${extra}" isn't part of a font; expected family, src, format, weight or style`);
    if (typeof input.family !== "string" || !input.family.trim() || FONT_UNSAFE.test(input.family) || input.family.includes(",")) {
      return fail(`${at}: family is one font's name ("Inter"), not ${show(input.family)}`);
    }
    if (typeof input.src !== "string" || !input.src.trim() || unsafeUrl(input.src, /^data:(font|application)\//)) {
      return fail(`${at}: src is the font file's http(s) URL (or a data:font URI), not ${show(input.src)}`);
    }
    const out: FontFace = { family: input.family.trim(), src: input.src.trim() };
    if (input.format !== undefined) {
      if (!(FONT_FORMATS as readonly unknown[]).includes(input.format)) return fail(`${at}: format is one of ${FONT_FORMATS.join(", ")}, not ${show(input.format)}`);
      out.format = input.format as FontFormat;
    }
    if (input.weight !== undefined) {
      // A range as written ("100 900"), or as parsed ([100, 900]): a font is checked again once it's been read.
      const range = typeof input.weight === "string" ? /^\s*(\d+)\s+(\d+)\s*$/.exec(input.weight) : Array.isArray(input.weight) && input.weight.length === 2 && input.weight.every(Number.isInteger) ? [null, ...input.weight] : null;
      const weight = input.weight === "normal" ? 400 : input.weight === "bold" ? 700 : input.weight;
      if (range && Number(range[1]) >= 1 && Number(range[2]) <= 1000 && Number(range[1]) <= Number(range[2])) out.weight = [Number(range[1]), Number(range[2])];
      else if (isFontWeightNumber(weight)) out.weight = weight;
      else return fail(`${at}: weight is 1 to 1000, "normal", "bold", or a range ("100 900"), not ${show(input.weight)}`);
    }
    if (input.style !== undefined) {
      if (input.style !== "normal" && input.style !== "italic") return fail(`${at}: style is "normal" or "italic", not ${show(input.style)}`);
      out.style = input.style;
    }
    return ok(out);
  };
  return kind<FontEntryInput[], FontEntry[]>({
    name: "fontFaces",
    editor: "fontFaces",
    accepts,
    parse(input) {
      if (!Array.isArray(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      const out: FontEntry[] = [];
      for (const [index, item] of input.entries()) {
        const parsed = face(item, index);
        if (!parsed.ok) return parsed;
        out.push(parsed.value);
      }
      return ok(out);
    },
    jsonSchema: () => ({
      type: "array",
      items: {
        anyOf: [
          {
            type: "object",
            required: ["family", "src"],
            properties: {
              family: { type: "string", minLength: 1 },
              src: { type: "string", minLength: 1 },
              format: { enum: [...FONT_FORMATS] },
              weight: { anyOf: [{ type: "number", minimum: 1, maximum: 1000 }, { type: "string" }, { type: "array", items: { type: "integer", minimum: 1, maximum: 1000 }, minItems: 2, maxItems: 2 }] },
              style: { enum: ["normal", "italic"] },
            },
            additionalProperties: false,
          },
          {
            type: "object",
            required: ["family", "stylesheet"],
            properties: {
              family: { type: "string", minLength: 1 },
              stylesheet: { type: "string", minLength: 1, pattern: "^https://" },
              weights: { type: "array", items: { type: "integer", minimum: 1, maximum: 1000 } },
            },
            additionalProperties: false,
          },
        ],
      },
    }),
  });
}

export type FontWeightInput = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | "normal" | "bold";

export function fontWeight(): Kind<FontWeightInput, number> {
  return kind({
    name: "fontWeight",
    editor: "fontWeight",
    accepts: '100 to 900 in hundreds, "normal" or "bold"',
    parse(input) {
      if (input === "normal") return ok(400);
      if (input === "bold") return ok(700);
      if (typeof input === "number" && input >= 100 && input <= 900 && input % 100 === 0) return ok(input);
      return fail(`expected 100 to 900 in hundreds, "normal" or "bold", not ${show(input)}`);
    },
    jsonSchema: () => ({ anyOf: [{ enum: [100, 200, 300, 400, 500, 600, 700, 800, 900] }, { enum: ["normal", "bold"] }] }),
  });
}

export type LineHeightInput = number | `${number}px` | `${number}%` | "normal";
/** One shadow: its offsets and blur in px, and its color (black where it's not given). */
const SHADOW_LENGTH = new RegExp(`^${NUMBER}(px)?$`);

/** What's between a value's commas, but those inside a color's parentheses (rgb(0, 0, 0)). */
function betweenCommas(value: string): string[] {
  const out: string[] = [];
  let from = 0;
  let depth = 0;
  for (let at = 0; at < value.length; at++) {
    if (value[at] === "(") depth++;
    else if (value[at] === ")") depth = Math.max(0, depth - 1);
    else if (value[at] === "," && !depth) {
      out.push(value.slice(from, at));
      from = at + 1;
    }
  }
  return [...out, value.slice(from)];
}

/**
 * A text shadow as CSS writes one: two or three lengths in px (its offsets and blur) and a color, before or after
 * them, several separated by commas; or "none". Held as CSS writes it, each length in px.
 */
export function textShadow(): Kind<string, string> {
  const accepts = 'a text shadow, as CSS writes one ("1px 1px 2px #000000", several separated by commas), or "none"';
  return kind<string, string>({
    name: "textShadow",
    editor: "text",
    accepts,
    parse(input) {
      if (typeof input !== "string") return fail(`expected ${accepts}, not ${show(input)}`);
      const value = input.trim();
      if (value === "none") return ok(value);
      const shadows: string[] = [];
      for (const shadow of betweenCommas(value)) {
        const parts = shadow.trim().match(/[a-z]+\([^()]*\)|[^\s]+/gi) ?? [];
        const lengths = parts.filter((part) => SHADOW_LENGTH.test(part));
        const colors = parts.filter((part) => !SHADOW_LENGTH.test(part));
        const colorFirst = colors.length === 1 && parts[0] === colors[0];
        if (lengths.length < 2 || lengths.length > 3 || colors.length > 1 || (colors.length === 1 && !colorFirst && parts[parts.length - 1] !== colors[0])) return fail(`expected ${accepts}, not ${show(input)}`);
        if (Number.parseFloat(lengths[2] ?? "0") < 0) return fail(`a shadow's blur can't be less than 0, not ${show(input)}`);
        const color = colors.length ? parseColor(colors[0]) : ok("#000000");
        if (!color.ok) return fail(`${show(colors[0])} isn't a color, in ${show(input)}`);
        shadows.push([...lengths.map((length) => `${Number.parseFloat(length)}px`), color.value].join(" "));
      }
      return ok(shadows.join(", "));
    },
    jsonSchema: () => ({ type: "string" }),
  });
}

/** A multiple of the font size (1.5), or a fixed height in px ("24px"). */
export type LineHeight = number | `${number}px` | "normal";

export function lineHeight(): Kind<LineHeightInput, LineHeight> {
  const accepts = 'a multiple of the font size (1.5), a percentage ("150%"), px ("24px") or "normal" (the font\'s own)';
  return kind<LineHeightInput, LineHeight>({
    name: "lineHeight",
    units: Object.freeze({ units: Object.freeze(["px", "%"]), bare: "multiple" as const }),
    editor: "lineHeight",
    accepts,
    parse(input) {
      if (input === "normal") return ok("normal");
      if (typeof input === "number") return input > 0 && Number.isFinite(input) ? ok(input) : fail(`expected ${accepts}, not ${show(input)}`);
      const parsed = typeof input === "string" && /^\s*-?[\d.]+\s*$/.test(input) ? undefined : readLength(input);
      if (!parsed || parsed.value <= 0 || (parsed.unit !== "px" && parsed.unit !== "%")) return fail(`expected ${accepts}, not ${show(input)}`);
      return ok(parsed.unit === "%" ? Math.round(parsed.value * 1000) / 100000 : (`${parsed.value}px` as const));
    },
    jsonSchema: () => ({ anyOf: [{ type: "number", exclusiveMinimum: 0 }, { type: "string", pattern: `^${NUMBER}(px|%)$` }, { const: "normal" }] }),
  });
}

// ─── URLs: images and links ─────────────────────────────────────────────────

/**
 * An email service's tag in a URL, as it's written or as Elements 0.2's components kept it from the writers (a mark,
 * `\uFDD0<n>\uFDD1`). Its service fills it in later, perhaps with nothing.
 */
const SERVICE_TAG = /<%[\s\S]*?%>|\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}|\uFDD0\d+\uFDD1/g;

/** A URL scheme that runs code or reads local files, after the characters browsers ignore in one, and without what a service fills in. */
function unsafeUrl(url: string, allowedData?: RegExp): boolean {
  // eslint-disable-next-line no-control-regex
  const compact = url.replace(SERVICE_TAG, "").replace(/[\u0000- \u007f-\u009f]/g, "").toLowerCase();
  if (compact.startsWith("data:")) return !allowedData || !allowedData.test(compact);
  return /^(javascript|vbscript|file):/.test(compact);
}

export type AssetInput = string | { src: string; width?: number; height?: number };
/** A URL, or one with the image's own size in px (used to size it where no width is set). */
export type Asset = string | { src: string; width?: number; height?: number };

const IMAGE_DATA = /^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml)[;,]/;

export function asset(): Kind<AssetInput, Asset> {
  const accepts = "an image URL (http, https or a data:image URI), or { src, width, height }";
  return kind<AssetInput, Asset>({
    name: "asset",
    editor: "image",
    accepts,
    parse(input) {
      const src = typeof input === "string" ? input : isObject(input) ? input.src : undefined;
      if (typeof src !== "string" || !src.trim()) return fail(`expected ${accepts}, not ${show(input)}`);
      if (unsafeUrl(src, IMAGE_DATA)) return fail(`${show(src)} isn't an image URL Elements will write`);
      if (typeof input === "string") return ok(src.trim());
      const extra = Object.keys(input as object).find((key) => !["src", "width", "height"].includes(key));
      if (extra) return fail(`"${extra}" isn't part of an image; expected src, width or height`);
      const out: { src: string; width?: number; height?: number } = { src: src.trim() };
      for (const side of ["width", "height"] as const) {
        const value = (input as Record<string, unknown>)[side];
        if (value === undefined) continue;
        if (typeof value !== "number" || !Number.isFinite(value) || !(value > 0)) return fail(`an image's ${side} is its size in px, not ${show(value)}`);
        out[side] = value;
      }
      return ok(out);
    },
    jsonSchema: () => ({
      anyOf: [
        { type: "string", minLength: 1 },
        {
          type: "object",
          required: ["src"],
          properties: { src: { type: "string", minLength: 1 }, width: { type: "number", exclusiveMinimum: 0 }, height: { type: "number", exclusiveMinimum: 0 } },
          additionalProperties: false,
        },
      ],
    }),
  });
}

/**
 * Where a link opens: a new window (`_blank`), its own (`_self`), or, from a page shown in a frame, the frame's parent
 * (`_parent`) or the whole window (`_top`). Outside a frame, `_parent` and `_top` open where `_self` does.
 */
export type LinkTarget = "_blank" | "_self" | "_parent" | "_top";
const LINK_TARGETS: readonly string[] = ["_blank", "_self", "_parent", "_top"];
export type LinkInput = string | { href: string; target?: LinkTarget };
export type LinkValue = string | { href: string; target?: LinkTarget };

// ─── Videos ─────────────────────────────────────────────────────────────────

export type VideoProvider = "youtube" | "vimeo";
const YOUTUBE = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/;
const VIMEO = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/;

/**
 * A video's provider and id, and what follows from them without the network: its player's URL, and a YouTube
 * video's thumbnail (a Vimeo video's is only found by asking Vimeo).
 */
export function videoParts(url: string): { provider: VideoProvider; id: string; embed: string; thumbnail?: string } | undefined {
  const youtube = YOUTUBE.exec(url);
  if (youtube) return { provider: "youtube", id: youtube[1], embed: `https://www.youtube.com/embed/${youtube[1]}`, thumbnail: `https://img.youtube.com/vi/${youtube[1]}/0.jpg` };
  const vimeo = VIMEO.exec(url);
  if (vimeo) return { provider: "vimeo", id: vimeo[1], embed: `https://player.vimeo.com/video/${vimeo[1]}` };
  return undefined;
}

export function video(): Kind<string, string> {
  const accepts = "a YouTube or Vimeo video's https link";
  return kind<string, string>({
    name: "video",
    editor: "link",
    accepts,
    parse(input) {
      if (typeof input !== "string" || !videoParts(input.trim())) return fail(`expected ${accepts}, not ${show(input)}`);
      return ok(input.trim());
    },
    jsonSchema: () => ({ type: "string", pattern: "^https://" }),
  });
}

export function link(): Kind<LinkInput, LinkValue> {
  const accepts = "a URL (http, https, mailto, tel, a path, or a merge tag) or { href, target }";
  return kind<LinkInput, LinkValue>({
    name: "link",
    editor: "link",
    accepts,
    parse(input) {
      const href = typeof input === "string" ? input : isObject(input) ? input.href : undefined;
      // A link to nothing is { href: "" }, as a template from another format says one has no URL; a string that's empty is a mistake.
      if (typeof href !== "string" || (!href.trim() && (typeof input === "string" || href !== ""))) return fail(`expected ${accepts}, not ${show(input)}`);
      if (unsafeUrl(href)) return fail(`${show(href)} isn't a link Elements will write (scripts, data and local files aren't)`);
      if (typeof input === "string") return ok(href.trim());
      const extra = Object.keys(input as object).find((key) => !["href", "target"].includes(key));
      if (extra) return fail(`"${extra}" isn't part of a link; expected href or target`);
      const target = (input as Record<string, unknown>).target;
      if (target === undefined) return ok(href ? href.trim() : { href });
      if (typeof target !== "string" || !LINK_TARGETS.includes(target)) return fail(`a link's target is "_blank", "_self", "_parent" or "_top", not ${show(target)}`);
      return ok({ href: href.trim(), target: target as LinkTarget });
    },
    jsonSchema: () => ({
      anyOf: [
        { type: "string", minLength: 1 },
        { type: "object", required: ["href"], properties: { href: { type: "string" }, target: { enum: [...LINK_TARGETS] } }, additionalProperties: false },
      ],
    }),
  });
}

/** More attributes for an element, by name (a link's class, a `data-` attribute): not its handlers, which run scripts. */
export function attributes(): Kind<Record<string, string>, Record<string, string>> {
  const accepts = "attributes by name, each a text value (no on… handlers, href or style)";
  return kind<Record<string, string>, Record<string, string>>({
    name: "attributes",
    editor: "text",
    accepts,
    parse(input) {
      if (!isObject(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      for (const [name, value] of Object.entries(input)) {
        // Said at the attribute: the key the author wrote.
        if (!/^[a-zA-Z_:][\w:.-]*$/.test(name) || /^(on|href$|style$)/i.test(name) || typeof value !== "string") return fail(`${show(name)} isn't an attribute Elements will write, with ${show(value)}`, `.${name}`);
      }
      return ok(input as Record<string, string>);
    },
    jsonSchema: () => ({ type: "object", additionalProperties: { type: "string" } }),
  });
}

/** The narrowest a phone width may be set to. */
export const MIN_PHONE_WIDTH = 240;

/** A Page's breakpoints: `mobile`, the widest window, in px, its phone styles apply to. */
export function breakpoints(): Kind<{ mobile?: number }, { mobile?: number } & { [key: string]: Json }> {
  const accepts = `{ mobile }: the phone width in px (from ${MIN_PHONE_WIDTH})`;
  return kind<{ mobile?: number }, { mobile?: number } & { [key: string]: Json }>({
    name: "breakpoints",
    units: PX_NUMBER,
    editor: "number",
    accepts,
    parse(input) {
      if (!isObject(input)) return fail(`expected ${accepts}, not ${show(input)}`);
      const unknown = Object.keys(input).find((key) => key !== "mobile");
      if (unknown !== undefined) return fail(`${show(unknown)} isn't a breakpoint a Page has: it has mobile`);
      const { mobile } = input;
      if (mobile === undefined) return ok({});
      if (typeof mobile !== "number" || !Number.isInteger(mobile) || mobile < MIN_PHONE_WIDTH) return fail(`mobile is the widest window its phone styles apply to, an integer from ${MIN_PHONE_WIDTH}, not ${show(mobile)}`);
      return ok({ mobile });
    },
    empty: (value) => value.mobile === undefined,
    jsonSchema: () => ({ type: "object", properties: { mobile: { type: "integer", minimum: MIN_PHONE_WIDTH } }, additionalProperties: false }),
  });
}

/** A link's href and target, from either form. */
export function linkParts(value: LinkValue): { href: string; target?: LinkTarget } {
  return typeof value === "string" ? { href: value } : value;
}

/** An image's URL and own size, from either form. */
export function assetParts(value: Asset): { src: string; width?: number; height?: number } {
  return typeof value === "string" ? { src: value } : value;
}
