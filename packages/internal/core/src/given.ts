/**
 * Where each child was among its parent's children as given, where reading moved it: text joined, blanks and what
 * couldn't be read dropped. Diagnostics count children as given, so a path names the child the author wrote, in every
 * stage, and leaving an element out (a render that leaves out what has errors) moves no other element's path.
 *
 * Every copy of core in a process shares one map, as each built entry has its own copy: a design the main entry captured
 * counts the same in `@hyper-elements/react/inspect` and `/template`.
 */
type Given = WeakMap<object, number | Map<number, number>>;
const KEY = Symbol.for("hyper-elements.given-indexes");
/** An element's index by its node, which keeps it in any list; a text's, which has no identity, by the list it's in and its place there. */
const GIVEN: Given = ((globalThis as Record<symbol, unknown>)[KEY] ??= new WeakMap()) as Given;

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/** The index as given of the child now at `at`: where it was before a read moved it, or `at`. */
export function givenIndex(children: readonly unknown[], at: number): number {
  const child = children[at];
  const given = isObject(child) ? GIVEN.get(child) : (GIVEN.get(children) as Map<number, number> | undefined)?.get(at);
  return typeof given === "number" ? given : at;
}

/** Says the child now at `at` was given at `given`. */
export function setGivenIndex(children: readonly unknown[], at: number, given: number): void {
  const child = children[at];
  if (isObject(child)) {
    if (given !== at) GIVEN.set(child, given);
    else GIVEN.delete(child);
    return;
  }
  const texts = GIVEN.get(children) as Map<number, number> | undefined;
  if (given === at) texts?.delete(at);
  else if (texts) texts.set(at, given);
  else GIVEN.set(children, new Map([[at, given]]));
}

/** A copy of a node, or of a list of children, keeps what's known of it. */
export function keepGivenIndex(from: object, to: object): void {
  const given = GIVEN.get(from);
  if (given !== undefined) GIVEN.set(to, typeof given === "number" ? given : new Map(given));
}
