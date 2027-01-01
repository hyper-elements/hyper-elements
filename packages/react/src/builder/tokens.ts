/**
 * Markup's tags, comments and text, told apart as the browser tells them: `<` straight before a letter starts a tag, a
 * `>` in a quoted value doesn't end it, a `/` before its end is nothing (`<div/>` opens a div), and what's in a comment,
 * a `<style>` or a `<script>` is no tag. Text's blocks are found with these, never in what the browser doesn't show.
 */
export interface Token {
  kind: "text" | "comment" | "open" | "close";
  /** A tag's name, in lowercase ("" for text and comments). */
  name: string;
  /** What a tag has after its name, as written. */
  attrs: string;
  start: number;
  end: number;
  /** Why no text is read around it: it never ends, or its content isn't markup. */
  odd?: string;
}

/** Elements with no content, and those whose content isn't markup. */
export const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "wbr", "source", "area", "base", "col", "embed", "param", "track"]);
const RAW = /^(script|style|textarea|title|xmp|iframe|noembed|noframes|noscript|plaintext|template|svg|math|select)$/;
/** The next comment or tag's start: `<!-- -->`; what the browser takes for a comment (`<!x>`, `<?x>`, `</ x>`); a tag's name. */
const NEXT = /<(?:!--(?:-?>|[\s\S]*?(?:--!?>|$))|(?:[!?]|\/(?![a-zA-Z]))[^>]*(?:>|$)|(\/?)([a-zA-Z][^\s/>]*))/g;
/** One attribute, its value in double quotes, single quotes (each with its end, or none) or none, and what's before it. */
const ATTRIBUTE = /[\s/]*(?:([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)("|$)|'([^']*)('|$)|([^\s>"'][^\s>]*))?)?)?/y;

/** The attributes from `at` in a tag, each its name and value as written, where they end (at the tag's `>`, or past the markup), and whether a `/` of the tag's own is last. */
function attributesAt(html: string, at: number, whole = false): { list: Array<[string, string]>; end: number; slash: boolean } {
  const list: Array<[string, string]> = [];
  let slash = false;
  while (at < html.length && (whole || html[at] !== ">")) {
    ATTRIBUTE.lastIndex = at;
    const [all, name, double, , single, , bare] = ATTRIBUTE.exec(html)!;
    slash = name === undefined && all.endsWith("/");
    if (name !== undefined) list.push([name.toLowerCase(), double ?? single ?? bare ?? ""]);
    // (Where all of it is attributes, a `>` that's in none is nothing.)
    at += all.length || 1;
  }
  return { list, end: at, slash };
}
/** A tag's attributes, each by its name, as written: the first of a name is the one the browser takes. */
export const attributesOf = (attrs: string): Map<string, string> => new Map(attributesAt(attrs, 0, true).list.reverse());

/** Why what's around a comment for Outlook (`<!--[if mso]>`) goes with it, up to its end. */
export const OUTLOOK = "a conditional comment";
/** The markup's tokens from `from`, one after another. */
export function* tokens(html: string, from = 0): Generator<Token> {
  let at = from;
  const next = new RegExp(NEXT);
  while (at < html.length) {
    next.lastIndex = at;
    const match = next.exec(html);
    const start = match ? match.index : html.length;
    if (start > at) yield { kind: "text", name: "", attrs: "", start: at, end: start };
    if (!match) return;
    at = start + match[0].length;
    if (match[2] === undefined) {
      const odd = /^<!(?:--\s*)?(?:<!)?\[/.test(match[0]) ? OUTLOOK : /^<!--(?!-?>$)/.test(match[0]) ? !/--!?>$/.test(match[0]) : !match[0].endsWith(">");
      yield { kind: "comment", name: "", attrs: "", start, end: at, ...(odd ? { odd: odd === true ? "a comment that never ends" : odd } : {}) };
      continue;
    }
    const name = match[2].toLowerCase();
    const { end, slash } = attributesAt(html, at);
    const token: Token = { kind: match[1] ? "close" : "open", name, attrs: html.slice(at, end), start, end: Math.min(end + 1, html.length) };
    if (end >= html.length) token.odd = "a tag that never ends";
    else if (!match[1] && RAW.test(name)) {
      token.odd = `<${name}>`;
      // (`<svg/>` is all of it: only there does a `/` close.)
      if (!slash || !/^(svg|math)$/.test(name)) {
        const close = new RegExp(`</${name}(?=[\\s/>])[^>]*(?:>|$)`, "gi");
        close.lastIndex = token.end;
        token.end = close.exec(html) ? close.lastIndex : html.length;
      }
    }
    at = token.end;
    yield token;
  }
}

/** Where the element opened before `from` closes (nested ones of its kind skipped), or null. */
export function closing(html: string, tag: string, from: number): { start: number; end: number } | null {
  let depth = 1;
  for (const { kind, name, start, end } of tokens(html, from)) {
    if (name !== tag || VOID.has(name)) continue;
    depth += kind === "close" ? -1 : 1;
    if (!depth) return { start, end };
  }
  return null;
}

/** Tags the browser opens again in what follows, where another's end closed them. */
const FORMATTING = new Set(["a", "b", "big", "code", "em", "font", "i", "nobr", "s", "small", "strike", "strong", "tt", "u"]);
export const INLINE = new Set([...FORMATTING, "span", "sup", "sub"]);

/**
 * Why markup can't be read a block at a time, or undefined where it can: a tag or a comment that never ends, an element
 * whose content isn't markup, a comment for Outlook, or tags whose ends aren't where they'd be written, which the
 * browser puts elsewhere. Each block's markup is then what the browser makes of it alone.
 */
export function tangled(html: string): string | undefined {
  const open: string[] = [];
  /** Tags another's end closed, not closed themselves since: what's next is in them. */
  const loose: string[] = [];
  let outlook: string | undefined;
  const crossed = "tags that end out of order";
  for (const { kind, name, start, end, odd } of tokens(html)) {
    if (odd === OUTLOOK) outlook = odd;
    else if (odd) return odd;
    if (loose.length && (name === "img" || (kind === "text" && html.slice(start, end).trim()))) return crossed;
    if (kind === "open" && !VOID.has(name)) {
      // (A link in a link ends the one it's in.)
      if (name === "a" && open.includes("a") && open.pop() !== "a") return crossed;
      open.push(name);
    } else if (kind === "close") {
      const at = open.lastIndexOf(name);
      if (at < 0) {
        const again = loose.lastIndexOf(name);
        if (again >= 0) loose.splice(again, 1);
        continue;
      }
      if (open.slice(at + 1).some((inner) => !INLINE.has(inner))) return crossed;
      loose.push(...open.splice(at).slice(1).filter((inner) => FORMATTING.has(inner)));
    }
  }
  return outlook;
}

/** What a paragraph ends before, where its own end isn't written. */
const ENDS_PARAGRAPH = /^(p|div|ul|ol|h[1-6]|table|blockquote|section|article|header|footer|hr|pre|form|center|dl)$/;
const CELLS = ["td", "th"];
const ROWS = ["thead", "tbody", "tfoot"];
/** What a link, a list item, a cell, a row or a group of them ends before, where its own end isn't written, and what it's looked for in. */
const ENDS: Record<string, [ended: string[], within: string[]]> = {
  a: [["a"], ["table"]],
  li: [["li"], ["ul", "ol"]],
  ...Object.fromEntries(CELLS.map((name) => [name, [CELLS, ["table"]]])),
  tr: [["tr"], ["table"]],
  ...Object.fromEntries(ROWS.map((name) => [name, [ROWS, ["table"]]])),
};
/** One declaration of `display`, with a value a browser takes. */
const DISPLAY = /^\s*display\s*:\s*(none|contents|(?:inline-)?(?:block|flex|grid|table)|inline|flow-root|list-item|table-(?:row|cell|column|caption|(?:row|column|header|footer)-group)|-webkit-(?:inline-)?(?:box|flex)|(?:inline|block)\s+(?:flow|flow-root|flex|grid|table)|initial|inherit|unset|revert)\s*(!\s*important\s*)?$/i;
/** Whether a browser hides an element with these attributes: its style's `display` that wins (the last, or the last `!important` one), over `hidden`. "always" where no stylesheet shows it: its own is `!important`. */
function unseen(attrs: Map<string, string>): boolean | "always" {
  let display: string | undefined;
  let strong = false;
  for (const declaration of (attrs.get("style") ?? "").replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ").split(";")) {
    const [, value, important] = DISPLAY.exec(declaration) ?? [];
    if (!value || (strong && !important)) continue;
    display = value.toLowerCase();
    strong ||= !!important;
  }
  return display === undefined ? attrs.has("hidden") : display === "none" && (strong ? "always" : true);
}

/** The elements open at a place in markup, as a browser has them: one whose end isn't written ends where it ends it. */
export class Open {
  private names: string[] = [];
  /** Where each name is open, and where a block is, the deepest last: none is looked for among them all, however deep they are. */
  private places = new Map<string, number[]>();
  private blocks: number[] = [];
  /** `ended` is called with how many are open still, where some end; `left`, with where a link was that ends with a block in it still open. */
  constructor(
    private ended: (depth: number) => void,
    private left: (at: number) => void
  ) {}
  get depth() {
    return this.names.length;
  }
  /** How deep the last open one of a name is (-1 for none). */
  last(name: string): number {
    return deepest(this.places.get(name));
  }
  private end(depth: number) {
    for (const name of this.names.splice(depth)) this.places.get(name)?.pop();
    while (this.blocks.length && deepest(this.blocks) >= depth) this.blocks.pop();
    this.ended(depth);
  }
  /** What a start tag ends. */
  before(name: string) {
    const paragraph = this.last("p");
    if (ENDS_PARAGRAPH.test(name) && paragraph >= 0 && deepest(this.blocks) <= paragraph) this.end(paragraph);
    if (!Object.hasOwn(ENDS, name)) return;
    const [ended, within] = ENDS[name].map((names) => Math.max(...names.map((each) => this.last(each))));
    if (ended <= within) return;
    if (name !== "a" || deepest(this.blocks) <= ended) return this.end(ended);
    // A link with a block in it ends, but the block doesn't.
    this.places.get(name)!.pop();
    this.names[ended] = "";
    this.left(ended);
  }
  start(name: string) {
    if (!this.places.has(name)) this.places.set(name, []);
    this.places.get(name)!.push(this.depth);
    if (!INLINE.has(name)) this.blocks.push(this.depth);
    this.names.push(name);
  }
  /** What an end tag ends: an inline element's, none past a block in it. */
  close(name: string) {
    const at = this.last(name);
    if (at >= 0 && (!INLINE.has(name) || deepest(this.blocks) <= at)) this.end(at);
  }
}
const deepest = (depths: number[] | undefined) => (depths?.length ? depths[depths.length - 1] : -1);

/** Markup without the elements the browser doesn't show (`hidden`, `display:none`), with what's in them; each is said in `left` (but a line break). One that's `shown`, by a stylesheet somewhere, is kept. */
export function withoutHidden(html: string, left: string[], shown: (name: string, attrs: Map<string, string>) => boolean = () => false): string {
  let out = "";
  /** How deep the hidden element is, where what's next is in one. */
  let hidden = -1;
  /** How deep the first one hidden too is in a hidden link, which can end before it. */
  let inner = -1;
  const open = new Open(
    (depth) => {
      if (hidden >= depth) hidden = -1;
      if (inner >= depth) inner = -1;
    },
    (at) => {
      if (hidden !== at) return;
      hidden = inner;
      inner = -1;
    }
  );
  for (const { kind, name, attrs, start, end: until, odd } of tokens(html)) {
    let kept = hidden < 0;
    if (kind === "open" && !odd) {
      open.before(name);
      const own = hidden < 0 || (inner < 0 && hidden === open.last("a")) ? attributesOf(attrs) : undefined;
      const never = own && unseen(own);
      const hides = !!never && (never === "always" || !shown(name, own!));
      if (hides && hidden < 0 && name !== "br") left.push(`<${name}>`);
      if (!VOID.has(name)) {
        if (hides && hidden < 0) hidden = open.depth;
        else if (hides) inner = open.depth;
        open.start(name);
      }
      kept = hidden < 0 && !hides;
    } else if (kind === "close") {
      const own = hidden === open.last(name);
      open.close(name);
      kept = hidden < 0 && (kept || !own);
    }
    if (kept) out += html.slice(start, until);
  }
  return out;
}
