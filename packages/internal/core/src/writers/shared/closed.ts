/**
 * An Html block's markup, closed at its end: what it leaves open there is closed, so what follows the block isn't
 * inside it. Left open, a `<b>` makes the rest of the page bold, a `<div>` or a `<table>` takes it in, and a comment,
 * a `<style>` or a tag left unfinished swallows it.
 *
 * Read as a browser reads markup, in short: its tags as a browser's tokenizer finds them; comments, a doctype and the
 * text of a script, style or textarea skipped; void elements (`<br>`) and self-closed ones in an SVG or MathML not
 * counted. What a browser closes without an end tag is taken as closed: an element whose end tag HTML leaves optional
 * (a paragraph, a list item, a table's rows and cells) and what's open in it, when its end tag, the next of its kind or
 * what holds it comes; an SVG or MathML before the HTML that ends it. Those optional end tags aren't written. An end tag
 * closes the latest open element of its name and what's open inside it; one with none open is left as it is. What a
 * browser keeps open that this doesn't take as open (a `<b>` it opens again past a block's end) is left open, as
 * before: a closing tag is written only for what's surely open, since one for an element already closed would close
 * what holds the block. Markup with nothing left open is returned as it is.
 */
const VOID = new Set(["area", "base", "basefont", "bgsound", "br", "col", "embed", "hr", "image", "img", "input", "keygen", "link", "meta", "param", "source", "track", "wbr"]);
/** Elements whose end tag HTML leaves optional: taken as open to know what closes them, never closed here. */
const OPTIONAL = new Set(["p", "li", "dt", "dd", "option", "optgroup", "rb", "rt", "rp", "rtc", "tr", "td", "th", "thead", "tbody", "tfoot", "caption", "colgroup"]);
/** Elements whose text runs to their end tag, markup and all. */
const RAW = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"]);
/** Start tags a browser ignores in a page's body. */
const IGNORED = new Set(["html", "head", "body", "frame", "frameset"]);
/** Elements a list item's or a definition's start doesn't look past for an open one to close (HTML's "special" ones but an address, a div or a paragraph). */
const SPECIAL = new Set([
  "applet", "area", "article", "aside", "base", "basefont", "bgsound", "blockquote", "body", "br", "button", "caption", "center", "col", "colgroup", "dd", "details",
  "dir", "dl", "dt", "embed", "fieldset", "figcaption", "figure", "footer", "form", "frame", "frameset", "h1", "h2", "h3", "h4", "h5", "h6", "head", "header",
  "hgroup", "hr", "html", "iframe", "img", "input", "keygen", "li", "link", "listing", "main", "marquee", "menu", "meta", "nav", "noembed", "noframes", "noscript",
  "object", "ol", "param", "plaintext", "pre", "script", "search", "section", "select", "source", "style", "summary", "table", "tbody", "td", "template", "textarea",
  "tfoot", "th", "thead", "title", "tr", "track", "ul", "wbr", "xmp",
]);
/** Start tags that close an open paragraph. */
const CLOSES_P = new Set([
  "address", "article", "aside", "blockquote", "center", "details", "dialog", "dir", "div", "dl", "fieldset", "figcaption", "figure", "footer", "header", "hgroup",
  "main", "menu", "nav", "ol", "p", "search", "section", "summary", "ul", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "listing", "form", "table", "hr", "xmp", "li", "dd", "dt",
]);
/** What a paragraph's closing doesn't look past (HTML's button scope). */
const BUTTON_SCOPE = new Set(["applet", "caption", "html", "table", "td", "th", "marquee", "object", "template", "button"]);
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
/** A table's own parts, which a cell's or a row's start closes back to. */
const TABLE_PARTS = new Set(["table", "tbody", "thead", "tfoot", "tr"]);
const CELLS = new Set(["td", "th", "caption"]);
/** Start tags of a table's parts. */
const PARTS = new Set(["td", "th", "tr", "tbody", "thead", "tfoot", "caption", "colgroup", "col"]);
const TABLE_OR_CELL = new Set([...TABLE_PARTS, ...CELLS]);
const TEMPLATE = new Set(["template"]);
const P = new Set(["p"]);
/** Where an SVG or MathML holds HTML again. */
const INTEGRATION = new Set(["foreignobject", "desc", "title", "mi", "mo", "mn", "ms", "mtext"]);
/** HTML start tags that end an SVG or MathML they're in. */
const BREAKOUT = new Set([
  "b", "big", "blockquote", "body", "br", "center", "code", "dd", "div", "dl", "dt", "em", "embed", "h1", "h2", "h3", "h4", "h5", "h6", "head", "hr", "i", "img",
  "li", "listing", "menu", "meta", "nobr", "ol", "p", "pre", "ruby", "s", "small", "span", "strong", "strike", "sub", "sup", "table", "tt", "u", "ul", "var",
]);
/** A tag's start: `/` for an end tag, and its name. */
const START = /<(\/?)([a-zA-Z][^\s/>]*)/y;

const space = (c: string | undefined) => c === " " || c === "\t" || c === "\n" || c === "\f" || c === "\r";

/**
 * Where a tag ends (after its `>`), from after its name, and whether it's self-closed (`/>`), as a browser's tokenizer
 * reads it: an attribute's name runs to a space, `/`, `>` or `=` (an `=` can start one); its value, after an `=`, is
 * quoted (and holds any character) only where a quote starts it, and otherwise runs to a space or `>`. Undefined
 * where it's unfinished.
 */
function tagEnd(html: string, from: number): { end: number; selfClosed: boolean } | undefined {
  let at = from;
  for (;;) {
    while (space(html[at]) || html[at] === "/") {
      if (html[at] === "/" && html[at + 1] === ">") return { end: at + 2, selfClosed: true };
      at++;
    }
    if (at >= html.length) return undefined;
    if (html[at] === ">") return { end: at + 1, selfClosed: false };
    at++;
    while (at < html.length && !space(html[at]) && html[at] !== "/" && html[at] !== ">" && html[at] !== "=") at++;
    while (space(html[at])) at++;
    if (html[at] !== "=") continue;
    at++;
    while (space(html[at])) at++;
    const quote = html[at];
    if (quote === '"' || quote === "'") {
      const close = html.indexOf(quote, at + 1);
      if (close < 0) return undefined;
      at = close + 1;
    } else {
      while (at < html.length && !space(html[at]) && html[at] !== ">") at++;
    }
  }
}

type Open = { name: string; foreign: boolean };

const closers = (open: Open[]) =>
  open
    .filter((element) => element.foreign || !OPTIONAL.has(element.name))
    .map((element) => `</${element.name}>`)
    .reverse()
    .join("");

export function closedMarkup(html: string): string {
  const open: Open[] = [];
  const top = () => open[open.length - 1];
  /** The latest open element of these names, not looking past those `until` names: its index, or -1. */
  const latest = (names: Set<string>, until: Set<string>) => {
    for (let index = open.length - 1; index >= 0; index--) {
      if (open[index].foreign) return -1;
      if (names.has(open[index].name)) return index;
      if (until.has(open[index].name)) return -1;
    }
    return -1;
  };
  const closeP = () => {
    const p = latest(P, BUTTON_SCOPE);
    if (p >= 0) open.length = p;
  };
  let at = 0;
  for (;;) {
    const lt = html.indexOf("<", at);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) {
      // (`<!-->` and `<!--->` are empty comments; `--!>` ends one too.)
      const empty = /^<!---?>/.exec(html.slice(lt, lt + 6));
      if (empty) {
        at = lt + empty[0].length;
        continue;
      }
      const end = /--!?>/g;
      end.lastIndex = lt + 4;
      const found = end.exec(html);
      if (!found) return html + "-->" + closers(open);
      at = found.index + found[0].length;
      continue;
    }
    if (html.startsWith("<![CDATA[", lt) && top()?.foreign) {
      const end = html.indexOf("]]>", lt + 9);
      if (end < 0) return html + "]]>" + closers(open);
      at = end + 3;
      continue;
    }
    // A doctype, a processing instruction, a bogus comment (an end tag's `</` with no name after it): to the next
    // `>`. Unfinished, the browser keeps it out of sight. (`</>` is nothing.)
    if (html[lt + 1] === "!" || html[lt + 1] === "?" || (html[lt + 1] === "/" && lt + 2 < html.length && !/[a-zA-Z]/.test(html[lt + 2]))) {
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
    const ended = tagEnd(html, START.lastIndex);
    // A tag left unfinished at its end: the browser drops it.
    if (!ended) return html.slice(0, lt) + closers(open);
    at = ended.end;
    const name = tag[2].toLowerCase();
    if (tag[1]) {
      // A heading's end tag closes any heading.
      const index = HEADINGS.has(name) ? latest(HEADINGS, new Set()) : open.map((element) => element.name).lastIndexOf(name);
      if (index >= 0) open.length = index;
      continue;
    }
    // In an SVG or MathML (not where it holds HTML again): its elements, until an HTML one ends it.
    if (top()?.foreign && !INTEGRATION.has(top().name)) {
      if (!BREAKOUT.has(name)) {
        if (!ended.selfClosed) open.push({ name, foreign: true });
        continue;
      }
      while (top()?.foreign && !INTEGRATION.has(top().name)) open.pop();
    }
    if (name === "svg" || name === "math") {
      if (!ended.selfClosed) open.push({ name, foreign: true });
      continue;
    }
    if (IGNORED.has(name)) continue;
    // What follows a plaintext is all its text: nothing closes it.
    if (name === "plaintext") return html;
    // In a table's own parts (not in a cell or a caption): a cell or a row starts after closing what's open in the
    // last row, a table's section or a table after closing what's open in the table, and a table after closing it.
    const part = latest(TABLE_OR_CELL, TEMPLATE);
    if (PARTS.has(name)) {
      // Outside a table of its markup, the browser leaves it out (or, in an Email's cell, ends the cell: as the markup says).
      if (part < 0) continue;
      if (CELLS.has(open[part].name)) open.length = part;
      const names = open.map((element) => element.name);
      const row = names.lastIndexOf("tr");
      const section = Math.max(names.lastIndexOf("tbody"), names.lastIndexOf("thead"), names.lastIndexOf("tfoot"));
      const table = names.lastIndexOf("table");
      if (table < 0) continue;
      if (name === "td" || name === "th") open.length = Math.max(row, section, table) + 1;
      else if (name === "tr") open.length = Math.max(section, table) + 1;
      else open.length = table + 1;
    } else if (name === "table" && part >= 0 && TABLE_PARTS.has(open[part].name)) {
      open.length = open.map((element) => element.name).lastIndexOf("table");
    } else if (name === "li" || name === "dd" || name === "dt") {
      const items = name === "li" ? new Set(["li"]) : new Set(["dd", "dt"]);
      const unless = new Set([...SPECIAL].filter((special) => !items.has(special)));
      const item = latest(items, unless);
      if (item >= 0) open.length = item;
      closeP();
    } else if (CLOSES_P.has(name)) {
      closeP();
      if (HEADINGS.has(name) && HEADINGS.has(top()?.name ?? "") && !top().foreign) open.pop();
    }
    if (VOID.has(name)) continue;
    if (RAW.has(name)) {
      const ends = new RegExp(`</${name}[\\s/>]`, "ig");
      ends.lastIndex = at;
      const found = ends.exec(html);
      if (!found) return html + `</${name}>` + closers(open);
      const done = tagEnd(html, found.index + 2 + name.length);
      // Its end tag unfinished at the end: finished.
      if (!done) return html.slice(0, found.index) + `</${name}>` + closers(open);
      at = done.end;
      continue;
    }
    open.push({ name, foreign: false });
  }
  return open.length ? html + closers(open) : html;
}
