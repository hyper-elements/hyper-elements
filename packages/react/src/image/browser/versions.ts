/**
 * What draws an Email's pictures in a browser, and what's said of their versions there: a bundle never says them, and
 * nothing the app does in the browser can change that, so it's a note, not a warning. The browser build takes this
 * module for ../versions.ts (tsup.config.ts).
 */
import type { Diagnostic } from "@hyper-elements/react";

export const RESVG = "@resvg/resvg-wasm";

export const versionsUnread = (names: string[]): Diagnostic => ({
  code: "image/engine-version",
  severity: "info",
  message: `A browser can't read the installed versions of what draws a picture (${names.join(", ")}), so its file's name doesn't change with them. A picture linked by its hash, as in an editor's preview, isn't affected`,
  fix: "draw the files you host under assets.baseUrl on a server, with emailImages() from @hyper-elements/react/image",
  path: "root",
});
