/**
 * Web fonts: the root's `fonts` as `@font-face` rules or stylesheet URLs, each
 * once, in the order declared. Shared by every HTML target.
 */
import { isFontStylesheet, isHttpsUrl, type FontEntry, type FontFace, type FontFormat } from "../../kinds";
import type { ResolvedNode } from "../../resolve";

/**
 * A CSS string, with what could end it or the stylesheet escaped: a quote, a backslash, `<` and `>`, and every control
 * character (`\n`, `\r` and `\f` end a CSS string; the others have no place in one).
 */
// eslint-disable-next-line no-control-regex
const cssString = (value: string) => `"${value.replace(/[\\"<>\u0000-\u001f\u007f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

/** A file's format from its extension, where the face doesn't say. */
function formatOf(face: FontFace): FontFormat | undefined {
  if (face.format) return face.format;
  const extension = /\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(face.src)?.[1].toLowerCase();
  return extension === "ttf" ? "truetype" : extension === "otf" ? "opentype" : (extension as FontFormat | undefined);
}

/** `swap`: show the text in a fallback until the font loads (browsers; email clients load fonts before they show). */
export function fontFaces(root: ResolvedNode, { swap }: { swap: boolean }): string[] {
  const faces = new Map<string, string>();
  for (const entry of (root.props.fonts as FontEntry[] | undefined) ?? []) {
    if (isFontStylesheet(entry)) continue;
    const format = formatOf(entry);
    const weight = Array.isArray(entry.weight) ? entry.weight.join(" ") : entry.weight;
    const rule = [
      `font-family:${cssString(entry.family)}`,
      `src:url(${cssString(entry.src)})${format ? ` format(${cssString(format)})` : ""}`,
      weight !== undefined ? `font-weight:${weight}` : "",
      entry.style ? `font-style:${entry.style}` : "",
      swap ? "font-display:swap" : "",
    ]
      .filter(Boolean)
      .join(";");
    faces.set(rule, `@font-face{${rule}}`);
  }
  return [...faces.values()];
}

/** Web font stylesheet URLs from the root's `fonts`, each URL once, in order declared (`https:` only). */
export function fontStylesheets(root: ResolvedNode): string[] {
  const urls = new Set<string>();
  for (const entry of (root.props.fonts as FontEntry[] | undefined) ?? []) {
    if (isFontStylesheet(entry) && isHttpsUrl(entry.stylesheet)) urls.add(entry.stylesheet);
  }
  return [...urls];
}
