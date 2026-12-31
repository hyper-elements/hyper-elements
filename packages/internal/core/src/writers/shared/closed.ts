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
 * closes the latest open element of its name and what's open inside it; one with none open is left as it is. A
 * formatting element (a link, bold) that another element's end closes, which a browser opens again around what
 * follows (`<p><a href="…">Offer</p>`), gets its end tag too, after the rest: a browser forgets one with no element
 * open. What a browser keeps open that this doesn't take as open is left open, as before: a closing tag is written
 * only for what's surely open, since one for an element already closed would close what holds the block. Markup
 * with nothing left open is returned as it is.
 *
 * So is markup with what may be an email service's logic in it (`{% if vip %}<table>{% else %}<table class="p">{% endif
 * %}`): what's open at its end depends on the parts its service keeps. There are more such syntaxes than a list can
 * name, and closing one wrongly breaks what's around the block, so anything that isn't clearly plain counts: a brace,
 * a tag HTML doesn't have, a word such as `if` right after a sign. A value a service fills in (`{{name}}`) is read as text.
 */
/** A set of the names in a list, a space between each. */
const names = (list: string) => new Set(list.split(" "));
const VOID = names("area base basefont bgsound br col embed hr image img input keygen link meta param source track wbr");
/** Elements whose end tag HTML leaves optional: taken as open to know what closes them, never closed here. */
const OPTIONAL = names("p li dt dd option optgroup rb rt rp rtc tr td th thead tbody tfoot caption colgroup");
/** Elements whose text runs to their end tag, markup and all. */
const RAW = names("script style textarea title xmp iframe noembed noframes");
/** Start tags a browser ignores in a page's body. */
const IGNORED = names("html head body frame frameset");
/** Elements a list item's or a definition's start doesn't look past for an open one to close (HTML's "special" ones but an address, a div or a paragraph). */
const SPECIAL = names("applet area article aside base basefont bgsound blockquote body br button caption center col colgroup dd details dir dl dt embed fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input keygen li link listing main marquee menu meta nav noembed noframes noscript object ol param plaintext pre script search section select source style summary table tbody td template textarea tfoot th thead title tr track ul wbr xmp");
/** Start tags that close an open paragraph. */
const CLOSES_P = names("address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer header hgroup main menu nav ol p search section summary ul h1 h2 h3 h4 h5 h6 pre listing form table hr xmp li dd dt");
/** What an element's closing doesn't look past (HTML's scope), and a paragraph's (its button scope). */
const SCOPE = names("applet caption html table td th marquee object template");
const BUTTON_SCOPE = new Set([...SCOPE, "button"]);
const BUTTON = names("button");
const HEADINGS = names("h1 h2 h3 h4 h5 h6");
/** A table's own parts, which a cell's or a row's start closes back to. */
const TABLE_PARTS = names("table tbody thead tfoot tr");
const SECTIONS = names("table tbody thead tfoot");
const CELLS = names("td th caption");
/** Start tags of a table's parts. */
const PARTS = names("td th tr tbody thead tfoot caption colgroup col");
const TABLE_OR_CELL = new Set([...TABLE_PARTS, ...CELLS]);
const TEMPLATE = names("template");
const P = names("p");
/** Where an SVG or a MathML holds HTML again (and a MathML's `annotation-xml` of HTML). */
const ISLANDS = { svg: names("foreignobject desc title"), math: names("mi mo mn ms mtext") };
/** HTML start tags that end an SVG or MathML they're in (a font, too, with a color, a face or a size). */
const BREAKOUT = names("b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i img li listing menu meta nobr ol p pre ruby s small span strong strike sub sup table tt u ul var");
/**
 * End tags that, with none of their name open in the markup, can close what holds the block (a Page's `<div>`, an
 * Email's cell): markup with one is left as it is.
 */
const HOLDERS = names("address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer header hgroup listing main menu nav ol pre search section summary ul table tbody thead tfoot tr td th");
/** A table's tags, which close a select in it. */
const TABLE_TAGS = names("caption table tbody tfoot thead tr td th");
/**
 * Formatting elements, which a browser keeps a list of: one closed with what it's in, it opens again around the text
 * that follows, until its own end tag. A cell, a caption, an applet, an object, a marquee or a template is a marker
 * in that list: what's opened in it is forgotten when it closes.
 */
const FORMATTING = names("a b big code em font i nobr s small strike strong tt u");
const MARKERS = names("applet object marquee template td th caption");
/** Words of a service's logic, not a value's whole name (`{{else}}`, but not `{{endpoint}}`). */
const WORD = "(?!(?:else(?:if)?|elif|elsif|end(?:if|for|each|unless)?|if(?:not)?|interested)(?![\\w.$@-]))";
/** A value an email service fills in: `{{name}}`, `{{ user.name | upcase }}`, `<%= name %>`, `*|NAME|*`, `*|DATE:Y|*`, `%NAME%`. */
const VALUE = new RegExp(`\\{\\{\\{?\\s*${WORD}[\\w.$@-]+\\s*(?:\\|[^{}<>]*)?\\}\\}\\}?|<%=?\\s*${WORD}[\\w.$]+\\s*%>|\\*\\|${WORD}\\w+(?::[\\w ]+)?\\|\\*|%${WORD}[a-z]\\w*%`, "gi");
/** What may be a service's logic, in text or a tag: a sign its tags start or end with (or a mark Elements 0.2 kept one as), or a word of its after a sign. */
const LOGIC = /::\/?(?:if|else)\b|[{}\uFDD0]|\[[[#%/@$!=?*|]|\[\s*(?:if|else)\b|\*\||%%|(?:^|[^\d%])%(?![\da-f]{2})[a-z_]|[$#@](?:[a-z]+\(|(?:for\w*|while|switch|each)\s+\()|<\/?[^\sa-z\d/!<>]|[#$%&*+<@[\\\]^`{|}~«]\/?(?:if|else\w*|elif|elsif|end(?:if|for|each)?|unless)\b/i;
/** The same in a comment, which can hold Outlook's own markup and styles (`<!--[if mso]>`) and any words. */
const COMMENT_LOGIC = /\{[{%#/]|\{\s*(?:if|else)\b|\*\||%%|<[%?#]|^\s*\/?(?:if|else\w*|elif|elsif|end\s?if|unless)\b|[%#$@]\/?(?:if|else|end)/i;
/** The name of a tag of a service's: `if`, `cfelse`, `c:if`, `tmpl_if`, `xsl:when`. */
const LOGIC_NAME = /(?:if|else|when|unless)$/;
/** A tag's start: `/` for an end tag, and its name. */
const START = /<(\/?)([a-zA-Z][^\t\n\f\r />]*)/y;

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

/** An open element: its name, whether it's an SVG's or a MathML's, and whether it holds HTML again. */
type Open = { name: string; foreign?: "svg" | "math"; island?: boolean };

/** An SVG's or MathML's element in a list's places: its name is no HTML element's. */
const FOREIGN = "/";
/** Where an SVG or MathML holds HTML again, in a list's places. */
const ISLAND = "//";

/**
 * A list of open elements, the latest last, with the places of each name in it: the latest of a name is found without
 * a look through the rest, so deep markup is read in a time that goes by its length.
 */
class Elements {
  items: Open[] = [];
  private places = new Map<string, number[]>();
  private keys({ name, foreign, island }: Open) {
    return foreign ? (island ? [FOREIGN + name, ISLAND] : [FOREIGN + name]) : [name];
  }
  get length() {
    return this.items.length;
  }
  get top(): Open | undefined {
    return this.items[this.items.length - 1];
  }
  push(element: Open) {
    for (const key of this.keys(element)) {
      const places = this.places.get(key);
      if (places) places.push(this.items.length);
      else this.places.set(key, [this.items.length]);
    }
    this.items.push(element);
  }
  /** Keeps the first `length`. */
  cut(length: number) {
    // (One taken from inside has no name, and goes with what was before it.)
    while (this.items.length > length || this.top?.name === "") for (const key of this.keys(this.items.pop()!)) this.places.get(key)?.pop();
  }
  /** Takes the one at `index` out, the latest of its name: the rest keep their places. */
  take(index: number) {
    const element = this.items[index];
    for (const key of this.keys(element)) this.places.get(key)!.pop();
    this.items[index] = { name: "" };
    this.cut(this.items.length);
  }
  /** The latest of these names: its index, or -1. */
  last(names: Iterable<string>) {
    let index = -1;
    for (const name of names) {
      const places = this.places.get(name);
      if (places?.length) index = Math.max(index, places[places.length - 1]);
    }
    return index;
  }
  /** The first of a name: its index, or -1. */
  first(name: string) {
    return this.places.get(name)?.[0] ?? -1;
  }
}

/** An SVG's or MathML's element, holding HTML again or not. */
function foreignElement(name: string, foreign: "svg" | "math", attributes: string): Open {
  const island = ISLANDS[foreign].has(name) || (foreign === "math" && name === "annotation-xml" && /[\t\n\f\r /]encoding[\t\n\f\r ]*=[\t\n\f\r ]*["']?(text\/html|application\/xhtml\+xml)["'\t\n\f\r />]/i.test(attributes));
  return { name, foreign, island };
}

const closers = (open: Open[]) =>
  open
    .filter((element) => element.name && (element.foreign || !OPTIONAL.has(element.name)))
    .map((element) => `</${element.name}>`)
    .reverse()
    .join("");

export function closedMarkup(written: string): string {
  // Each value as long as it's written, in characters that start no tag and end no attribute.
  const html = written.replace(VALUE, (value) => "_".repeat(value.length));
  const open = new Elements();
  /** The browser's list of formatting elements and markers, each the element that opened it. */
  const formatting = new Elements();
  /** What's open, up to `length`: a marker that closes takes what was listed in it with it. */
  const cut = (length: number) => {
    const closed = open.items.slice(Math.max(0, length)).filter((element) => element.foreign === undefined && MARKERS.has(element.name)).length;
    for (let marker = 0; marker < closed; marker++) formatting.cut(formatting.last(MARKERS));
    open.cut(length);
  };
  /** The latest open element of a name, an SVG's or MathML's too: its index, or -1. */
  const last = (name: string) => open.last([name, FOREIGN + name]);
  /**
   * End tags for what's open, then for each formatting element that's listed and closed, which the browser would open
   * again. What's listed past a marker goes with it, as the end tags before close every marker.
   */
  const closing = () => {
    const markers = formatting.items.findIndex((entry) => MARKERS.has(entry.name));
    const still = new Set(open.items);
    const again = formatting.items.slice(0, markers < 0 ? undefined : markers).filter((entry) => entry.name && !still.has(entry));
    return closers(open.items) + again.reverse().map(({ name }) => `</${name}>`).join("");
  };
  /**
   * The latest open HTML element of these names, not looking past those `until` names or where an SVG or MathML holds
   * HTML again (as HTML's scopes don't): its index, or -1.
   */
  const latest = (names: Set<string>, until: Set<string>) => {
    const index = open.last(names);
    return index >= 0 && index >= open.last(until) && index > open.last([ISLAND]) ? index : -1;
  };
  /** The open select a browser reads tags in as a select's (most it leaves out): its index, and whether a table holds it. */
  const selecting = () => {
    const index = open.last(["select"]);
    const table = open.first("table");
    return index < 0 ? undefined : { index, table: table >= 0 && table < index };
  };
  const closeP = () => {
    const p = latest(P, BUTTON_SCOPE);
    if (p >= 0) cut(p);
  };
  let at = 0;
  for (;;) {
    const lt = html.indexOf("<", at);
    // (With the character after a `<` or `</`, which tells whose tag it starts.)
    // (An SVG's style has braces of its own, as an HTML one, skipped below, has.)
    const from = lt >= 0 && open.top?.foreign && open.top.name === "style" ? lt : at;
    if (LOGIC.test(html.slice(from, lt < 0 ? undefined : lt + (html[lt + 1] === "/" ? 3 : 2)))) return written;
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
      // (One left open that starts as Outlook's may end in another block.)
      if (COMMENT_LOGIC.test(html.slice(lt + 4, found?.index)) || (!found && html.startsWith("[if", lt + 4))) return written;
      if (!found) return written + "-->" + closing();
      at = found.index + found[0].length;
      continue;
    }
    if (html.startsWith("<![CDATA[", lt) && open.top?.foreign) {
      const end = html.indexOf("]]>", lt + 9);
      if (end < 0) return written + "]]>" + closing();
      at = end + 3;
      continue;
    }
    // An end tag's `</` at the end is text, which the end tag after it would be part of.
    if (html[lt + 1] === "/" && lt + 2 === html.length) return `${written.slice(0, lt)}&lt;/${closing()}`;
    // A doctype, a processing instruction, a bogus comment (an end tag's `</` with no name after it): to the next
    // `>`. Unfinished, the browser keeps it out of sight. (`</>` is nothing.)
    if (html[lt + 1] === "!" || html[lt + 1] === "?" || (html[lt + 1] === "/" && !/[a-zA-Z]/.test(html[lt + 2]))) {
      const end = html.indexOf(">", lt + 2);
      if (end < 0) return written.slice(0, lt) + closing();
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
    if (LOGIC.test(html.slice(lt, ended?.end)) || LOGIC_NAME.test(tag[2].toLowerCase())) return written;
    // A tag left unfinished at its end: the browser drops it.
    if (!ended) return written.slice(0, lt) + closing();
    at = ended.end;
    // Its name is a service's to fill in, in part (`<h{{level}}>`).
    if (!written.startsWith(tag[0], lt)) return written;
    const name = tag[2].toLowerCase();
    const select = selecting();
    const attributes = html.slice(START.lastIndex, at);
    // In an SVG or MathML (but for a start tag where it holds HTML again: a MathML's mglyph and malignmark aside, in its text), its own tags.
    const current = open.top;
    const foreign = !!current?.foreign && (!current.island || !!tag[1] || (current.foreign === "math" && !current.name.startsWith("annotation") && (name === "mglyph" || name === "malignmark")));
    // An HTML tag that ends it: a font with a color, face or size, and a paragraph's or a line break's end tag too.
    if (foreign && (tag[1] ? (name === "p" || name === "br") && !current!.island : BREAKOUT.has(name) || (name === "font" && /[\t\n\f\r /](color|face|size)[\t\n\f\r />=]/i.test(attributes)))) {
      while (open.top?.foreign && !open.top.island) cut(open.length - 1);
    } else if (foreign && !tag[1]) {
      if (!ended.selfClosed) open.push(foreignElement(name, current!.foreign!, attributes));
      continue;
    }
    if (tag[1]) {
      // In a select, a browser reads only its own end tags (and, in a table, a table's, which close it).
      if (select) {
        if (name === "select") {
          cut(select.index);
          continue;
        }
        if (name === "option" || name === "optgroup") {
          const index = last(name);
          if (index > select.index) cut(index);
          continue;
        }
        if (name !== "template" && !(select.table && TABLE_TAGS.has(name))) continue;
        if (name !== "template") cut(select.index);
      }
      // A heading's end tag closes any heading; a form's, the form only.
      const index = HEADINGS.has(name) ? latest(HEADINGS, new Set()) : last(name);
      // None of its name open: it may close what holds the block, which a closing tag after it would close again.
      if (index < 0 && HOLDERS.has(name)) return written;
      // A formatting element's end tag (not an SVG's `</a>`): the browser forgets the latest one past the last marker.
      if (FORMATTING.has(name) && !(index >= 0 && open.items[index].foreign)) {
        const entry = formatting.last([name]);
        if (entry > formatting.last(MARKERS)) formatting.take(entry);
      }
      if (index >= 0 && name === "form" && !open.items[index].foreign) {
        open.take(index);
      } else if (index >= 0) cut(index);
      continue;
    }
    if (select) {
      // In a select, a browser keeps an option, an option group and a rule (closing the option or group open), and a
      // script or template; another select, an input, a textarea (and, in a table, a table's tag) closes it; it leaves
      // out every other tag.
      if (name === "option" || name === "optgroup" || name === "hr") {
        while (open.top?.name === "option" || (name !== "option" && open.top?.name === "optgroup")) cut(open.length - 1);
        if (name !== "hr") open.push({ name });
        continue;
      }
      if (name === "select" || name === "input" || name === "keygen" || name === "textarea" || (select.table && TABLE_TAGS.has(name))) cut(select.index);
      if (name === "select") continue;
      else if (open.length > select.index && name !== "script" && name !== "template") continue;
    }
    if (name === "svg" || name === "math") {
      if (!ended.selfClosed) open.push({ name, foreign: name });
      continue;
    }
    if (IGNORED.has(name)) continue;
    // What follows a plaintext is all its text: nothing closes it.
    if (name === "plaintext") return written;
    // In a table's own parts (not in a cell or a caption): a cell or a row starts after closing what's open in the
    // last row, a table's section or a table after closing what's open in the table, and a table after closing it.
    const part = latest(TABLE_OR_CELL, TEMPLATE);
    if (PARTS.has(name)) {
      // Outside a table of its markup, the browser leaves it out (or, in an Email's cell, ends the cell: as the markup says).
      if (part < 0) continue;
      if (CELLS.has(open.items[part].name)) cut(part);
      if (last("table") < 0) continue;
      if (name === "td" || name === "th") cut(open.last(TABLE_PARTS) + 1);
      else if (name === "tr") cut(open.last(SECTIONS) + 1);
      else cut(last("table") + 1);
    } else if (name === "table" && part >= 0 && TABLE_PARTS.has(open.items[part].name)) {
      cut(last("table"));
    } else if (name === "li" || name === "dd" || name === "dt") {
      const items = name === "li" ? new Set(["li"]) : new Set(["dd", "dt"]);
      const unless = new Set([...SPECIAL].filter((special) => !items.has(special)));
      const item = latest(items, unless);
      if (item >= 0) cut(item);
      closeP();
    } else if (name === "button") {
      // A button closes one it's in, and what's open in it.
      const button = latest(BUTTON, SCOPE);
      if (button >= 0) cut(button);
    } else if (CLOSES_P.has(name)) {
      closeP();
      if (HEADINGS.has(name) && HEADINGS.has(open.top?.name ?? "") && !open.top!.foreign) cut(open.length - 1);
    }
    if (VOID.has(name)) continue;
    if (RAW.has(name)) {
      const ends = new RegExp(`</${name}[\\t\\n\\f\\r />]`, "ig");
      ends.lastIndex = at;
      const found = ends.exec(html);
      if (!found) return written + `</${name}>` + closing();
      const done = tagEnd(html, found.index + 2 + name.length);
      // Its end tag unfinished at the end: finished.
      if (!done) return written.slice(0, found.index) + `</${name}>` + closing();
      at = done.end;
      continue;
    }
    const element: Open = { name };
    if (FORMATTING.has(name) || MARKERS.has(name)) formatting.push(element);
    open.push(element);
  }
  const closed = closing();
  return closed ? written + closed : written;
}
