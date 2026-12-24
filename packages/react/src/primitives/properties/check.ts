/**
 * `checkValue()`: whether what a field holds is a value its prop takes, as an editing app checks what its user typed
 * before it keeps it. Data, as the helpers are: it imports only the engine, so every editing app checks a field the
 * same way, with the same words.
 */
import type { Json, PropSpec } from "@hyper-elements/core";

/** What a field holds, checked: the prop's value (none, where the field is empty), or why the prop doesn't take it. */
export type CheckedValue = { readonly ok: true; readonly value: Json | undefined } | { readonly ok: false; readonly message: string };

/** Whether a prop lists the empty text among the values it may be (`prop.choice(["", "urgent"])`): there it's a value. */
export const listsEmpty = (spec: PropSpec): boolean => ((spec.kind.jsonSchema() as { enum?: unknown[] }).enum ?? []).includes("");

/** A number as it's written in decimal, with an exponent maybe: what a number's field holds. */
export const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;

/** A list's, an object's or a list of blocks' spec, with what it's made of, as `prop`'s helpers keep it. */
type Made = PropSpec & { item?: PropSpec; fields?: Record<string, PropSpec>; blocks?: Record<string, PropSpec> };
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** Whether a part given as `value` is an empty text where its spec needs one: none, as a field left empty is. */
const hollow = (spec: PropSpec | undefined, value: unknown): boolean => value === "" && !!spec?.required && !listsEmpty(spec);

/**
 * Where a list, an object or a list of blocks (`value`, which its kind takes) has an empty text for a part one of its
 * items needs, said as its field says it ("item 1, Name: is needed"): such a part is none, as a field left empty is, so
 * the value isn't one its prop takes. None where it has no such part. A part whose prop lists the empty text is that
 * text.
 */
export function emptyNeeded(spec: PropSpec, value: unknown, where: string[] = []): string | undefined {
  const made = spec as Made;
  const needed = (at: string[]) => `${at.join(", ")}: is needed`;
  if (isObject(value) && made.fields) {
    for (const [key, field] of Object.entries(made.fields)) {
      const at = [...where, field.label ?? key];
      if (hollow(field, value[key])) return needed(at);
      const inner = emptyNeeded(field, value[key], at);
      if (inner) return inner;
    }
  }
  if (Array.isArray(value) && (made.item || made.blocks)) {
    for (const [index, item] of value.entries()) {
      const at = [...where, `${made.blocks ? "block" : "item"} ${index + 1}`];
      const type = made.blocks && isObject(item) && typeof item.type === "string" && Object.prototype.hasOwnProperty.call(made.blocks, item.type) ? made.blocks[item.type] : undefined;
      const of = made.blocks ? type : made.item;
      if (hollow(of, item)) return needed(at);
      const inner = of ? emptyNeeded(of, item, at) : undefined;
      if (inner) return inner;
    }
  }
  return undefined;
}

/**
 * Checks what a field holds (`held`, as its user left it) against the prop it edits (`spec`, an element's
 * `definition.props.price`): `{ ok: true, value }` with the prop's value to keep, or `{ ok: false, message }` with why it isn't
 * one (`"expected a number from 0, not -5"`), to show at the field while its user is still at it, keeping the value
 * the field had. An empty field is the prop not given, which one its element needs isn't, unless the empty text is
 * one of the values its prop lists, and so is an empty text that an item of a list or an object needs (`"item 1,
 * Name: is needed"`). A number's field holds
 * its digits as text, which are the number when they're one as it's written in decimal ("12.5", "-3", "1e3"; not
 * "0x10"). A number that isn't one (`NaN`, as `Number("1e")` gives) isn't a number.
 *
 *     checkValue(Product.definition.props.price, "-5") // { ok: false, message: "expected a number from 0, not -5" }
 */
export function checkValue(spec: PropSpec, held: unknown): CheckedValue {
  if (held === undefined || held === null || (held === "" && !listsEmpty(spec))) return spec.required ? { ok: false, message: "is needed" } : { ok: true, value: undefined };
  if (typeof held === "number" && !Number.isFinite(held)) return { ok: false, message: "isn't a number" };
  const given = spec.kind.editor === "number" && typeof held === "string" && DECIMAL.test(held.trim()) ? Number(held) : held;
  const parsed = spec.kind.parse(given);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const empty = emptyNeeded(spec, parsed.value);
  return empty ? { ok: false, message: empty } : { ok: true, value: parsed.value as Json };
}
