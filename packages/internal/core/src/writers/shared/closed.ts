/**
 * An Html block's markup, closed at its end: what it leaves open there is closed, so what follows the block isn't
 * inside it. Left open, a `<b>` makes the rest of the page bold, a `<div>` or a `<table>` takes it in, and a comment,
 * a `<style>` or a tag left unfinished swallows it.
 *
 * Read as a browser reads markup, in short: comments, a doctype and the text of a script, style or textarea are
 * skipped; void elements (`<br>`), self-closed ones in an SVG and those whose end tag HTML leaves optional (a
 * paragraph, a list item, a table's rows and cells) aren't counted, since the end tag of what holds them closes them;
 * an end tag closes the latest open element of its name and what's open inside it, and one with none open is left as
 * it is. Markup with nothing left open is returned as it is.
 */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "keygen", "link", "meta", "param", "source", "track", "wbr"]);
const OPTIONAL = new Set(["p", "li", "dt", "dd", "option", "optgroup", "rb", "rt", "rp", "rtc", "tr", "td", "th", "thead", "tbody", "tfoot", "caption", "colgroup", "html", "head", "body"]);
/** Elements whose text runs to their end tag, markup and all. */
const RAW = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"]);
/** A tag's start: `/` for an end tag, and its name. */
const START = /<(\/?)([a-zA-Z][^\s/>]*)/y;

/**
 * Where a tag ends (after its `>`), from after its name, as a browser reads it: a quote opens a value only right after
 * an `=`, and holds any character. -1 where it's unfinished.
 */
function tagEnd(html: string, from: number): number {
  let at = from;
  while (at < html.length) {
    const c = html[at++];
    if (c === ">") return at;
    if (c !== "=") continue;
    while (at < html.length && /\s/.test(html[at])) at++;
    const quote = html[at];
    if (quote !== '"' && quote !== "'") continue;
    const close = html.indexOf(quote, at + 1);
    if (close < 0) return -1;
    at = close + 1;
  }
  return -1;
}

const closers = (open: string[]) => open.map((name) => `</${name}>`).reverse().join("");

export function closedMarkup(html: string): string {
  const open: string[] = [];
  const foreign = () => open.includes("svg") || open.includes("math");
  let at = 0;
  for (;;) {
    const lt = html.indexOf("<", at);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) {
      // (`<!-->` and `<!--->` are empty comments.)
      const empty = /^<!---?>/.exec(html.slice(lt, lt + 6));
      if (empty) {
        at = lt + empty[0].length;
        continue;
      }
      const end = html.indexOf("-->", lt + 4);
      if (end < 0) return html + "-->" + closers(open);
      at = end + 3;
      continue;
    }
    if (html.startsWith("<![CDATA[", lt) && foreign()) {
      const end = html.indexOf("]]>", lt + 9);
      if (end < 0) return html + "]]>" + closers(open);
      at = end + 3;
      continue;
    }
    // A doctype, a processing instruction, a bogus comment: to the next `>`. Unfinished, the browser drops it.
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const end = html.indexOf(">", lt + 2);
      if (end < 0) return html.slice(0, lt) + closers(open);
      at = end + 1;
      continue;
    }
    START.lastIndex = lt;
    const tag = START.exec(html);
    // A `<` that starts no tag is text.
    if (!tag) {
      at = lt + 1;
      continue;
    }
    const end = tagEnd(html, START.lastIndex);
    // A tag left unfinished at its end: the browser drops it.
    if (end < 0) return html.slice(0, lt) + closers(open);
    const selfClosed = html.slice(START.lastIndex, end - 1).trimEnd().endsWith("/");
    at = end;
    const name = tag[2].toLowerCase();
    if (tag[1]) {
      const index = open.lastIndexOf(name);
      if (index >= 0) open.length = index;
      continue;
    }
    if (VOID.has(name) || OPTIONAL.has(name) || (selfClosed && (foreign() || name === "svg" || name === "math"))) continue;
    if (RAW.has(name) && !foreign()) {
      const ends = new RegExp(`</${name}[\\s/>]`, "ig");
      ends.lastIndex = at;
      const found = ends.exec(html);
      if (!found) return html + `</${name}>` + closers(open);
      const gt = html.indexOf(">", found.index);
      // Its end tag unfinished at the end: finished.
      if (gt < 0) return html + ">" + closers(open);
      at = gt + 1;
      continue;
    }
    open.push(name);
  }
  return open.length ? html + closers(open) : html;
}
