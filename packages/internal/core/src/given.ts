/**
 * Where each node was among its parent's children as given, where reading moved it: text joined, blanks and what
 * couldn't be read dropped. Diagnostics count children as given, so a path names the child the author wrote, in every
 * stage, and leaving an element out (a render that leaves out what has errors) moves no other element's path.
 */
const GIVEN = new WeakMap<object, number>();

/** A child's index as given: where it was before a read moved it, or `at`, where it is. */
export function givenIndex(child: unknown, at: number): number {
  return typeof child === "object" && child !== null ? (GIVEN.get(child) ?? at) : at;
}

/** A node read from a child given at `given`, now at `at`. */
export function setGivenIndex(node: object, given: number, at: number): void {
  if (given !== at) GIVEN.set(node, given);
  else GIVEN.delete(node);
}

/** A copy of a node keeps its place as given. */
export function keepGivenIndex(from: object, to: object): void {
  const given = GIVEN.get(from);
  if (given !== undefined) GIVEN.set(to, given);
}
