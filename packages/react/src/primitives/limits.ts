/**
 * How large a captured fragment may be: what `readFragment()` and `captureFragment()` refuse, each with a code of its
 * own. No React here: `describeElements()` gives these, and loads none.
 */

/** A fragment's limits, and the code each refusal has. */
export const FRAGMENT_LIMITS = Object.freeze({
  /** Levels deep, counting its elements and the lists and objects in their values (a top-level node is level 1). */
  depth: 64,
  /** Its size as JSON, in UTF-8 bytes (8 MiB). */
  bytes: 8 * 1024 * 1024,
  /** The code of a fragment deeper than `depth`. */
  tooDeep: "fragment/too-deep",
  /** The code of a fragment larger than `bytes`. */
  tooLarge: "fragment/too-large",
} as const);
