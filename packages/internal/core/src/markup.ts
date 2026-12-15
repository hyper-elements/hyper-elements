/**
 * The words of markup an Html block holds, for what can't show markup: the plain-text version, a PDF, an image. Not a
 * browser: what a browser hides (a style sheet, a script, a comment, which holds Outlook's own markup) is left out, a
 * block ends its line, a table's cells are a space apart, and the entities text uses most are read; everything else is
 * its words as written.
 */

/** What no words are in. */
export const DROPPED = /<(style|script|head|title|template)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi;
/** Tags that end a line (a block, a cell's row, a line break). */
const LINE = /<\s*(br|\/?(p|div|h[1-6]|li|ul|ol|tr|table|blockquote|section|article|header|footer|pre))\b[^>]*>/gi;
/** The end of a table's cell: its words and the next cell's are apart. */
const CELL = /<\s*\/\s*(td|th)\s*>/gi;
const TAG = /<[^>]*>/g;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•", middot: "·", euro: "€", pound: "£" };

const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] !== "#") return Object.prototype.hasOwnProperty.call(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : match;
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

/**
 * Markup whose tags each end at their first `>`, as the patterns here and in the builder's adapter read them: the `<` and
 * `>` in an attribute's quoted value as `lt` and `gt`. (Their entities are the same value; a character each keeps every
 * position.) A tag ends where a browser ends it; where none would (a quote that never closes), at its first `>`, so the
 * words after it are kept. A `<` after the last `>` starts no tag: it's text. One pass, whatever the markup.
 */
export function escapeQuoted(html: string, lt = "&lt;", gt = "&gt;"): string {
  const open = /<\/?[a-z][^\s/>]*/gi;
  // An attribute's `=` and its value (a quote elsewhere is a character), or the tag's end.
  const value = /[^\s/>]\s*=\s*(?:("[^"]*"|'[^']*')|[^\s>]*)|>/g;
  let out = "";
  let at = 0;
  for (let tag = open.exec(html); tag; tag = open.exec(html)) {
    let read = "";
    let from = at;
    value.lastIndex = open.lastIndex;
    let part = value.exec(html);
    for (; part && part[0] !== ">"; part = value.exec(html)) {
      read += html.slice(from, part.index) + (part[1] ? part[0].replace(/</g, lt).replace(/>/g, gt) : part[0]);
      from = value.lastIndex;
    }
    if (!part) break;
    out += read + html.slice(from, value.lastIndex);
    at = open.lastIndex = value.lastIndex;
  }
  const last = html.lastIndexOf(">") + 1;
  return out + html.slice(at, last) + html.slice(last).replace(/</g, lt);
}

/** Markup without its tags. (None is looked for after the last `>`, from each `<` to the end.) */
export function withoutTags(html: string): string {
  const last = html.lastIndexOf(">") + 1;
  return html.slice(0, last).replace(TAG, "") + html.slice(last);
}

/** Markup's words, a line for each block, blank lines between none. */
export function markupText(html: string): string {
  const text = decode(withoutTags(escapeQuoted(html.replace(DROPPED, "")).replace(LINE, "\n").replace(CELL, " ")));
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t\r\f\v\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** An Html block's plain text: its own, else its markup's words. */
export function htmlText(node: { props: Record<string, unknown> }): string {
  return (typeof node.props.text === "string" ? node.props.text : markupText(String(node.props.html ?? ""))).trim();
}
