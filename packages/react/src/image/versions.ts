/**
 * What draws an Email's pictures, by its packages' names, and what's said where their installed versions can't be read
 * (an app bundled into one file). A browser's entry has its own (browser/versions.ts).
 */
import type { Diagnostic } from "@hyper-elements/react";

/** The package that draws the SVG as pixels. */
export const RESVG = "@resvg/resvg-js";

export const versionsUnread = (names: string[]): Diagnostic => ({
  code: "image/engine-version",
  severity: "warning",
  message: `${names.join(" and ")}'s installed version can't be read here (in an app bundled into one file, for example): the pictures' file names don't change with it, so a file cached for good may be another version's drawing`,
  fix: `keep ${names.join(" and ")} in node_modules beside the app, unbundled`,
  path: "root",
});
