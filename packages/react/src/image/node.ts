/**
 * The image entry as Node loads it (its exports' "node" condition): the same entry, with a require made from this
 * module's own URL to read the drawing engines' versions with. An ES module on Node before 20.16 has no other (no
 * process.getBuiltinModule), and a picture's file name changes with those versions, so without it its name would
 * differ from the CommonJS build's. The other builds stay free of node:module and import.meta, for bundlers.
 */
import { createRequire } from "node:module";
import { readVersionsWith } from "./engines";

try {
  readVersionsWith(createRequire(import.meta.url));
} catch {
  // A runtime that takes the "node" condition but can't make one: the versions are read as the other builds read them.
}

export * from "./index";
