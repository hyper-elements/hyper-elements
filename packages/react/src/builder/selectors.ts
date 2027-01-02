/**
 * Which elements markup's own stylesheets show somewhere, on phones say, by what would keep each out of sight. A browser
 * matches a whole selector: `.promo > a` is a link straight in a `.promo`, not any link. So does this, in one pass.
 */
import { decode } from "./read-runs";
import { attributesOf, Open, tokens, VOID } from "./tokens";

/** A stylesheet's declaration that an element is seen, by what would keep it out of sight (`!important`, over its own style; a `size`, over what it's in). */
const SEEN = {
  display: /^\s*display\s*:\s*(?!none\b)[a-z-]+\s*!\s*important/i,
  visibility: /^\s*visibility\s*:\s*visible\s*!\s*important/i,
  opacity: /^\s*opacity\s*:\s*(?=[0.]*[1-9])[\d.]+%?\s*!\s*important/i,
  // (A size of its own: one in em, or what it's in has, is none in an element of none.)
  around: /^\s*font-size\s*:\s*(?:(?=[0.]*[1-9])[\d.]+(?:em|ex|ch|%)|inherit|unset|smaller|larger)\s*!/i,
  size: /^\s*font(?:-size)?\s*:(?:.*?[\s:])?(?:(?=[0.]*[1-9])[\d.]+(?:px|pt|pc|in|cm|mm|q|rem|vw|vh|vmin|vmax)|(?:calc|clamp|min|max|var)\(|(?:(?:x{1,3}-)?(?:small|large)|medium)(?![\w-]))/is,
};
type Shows = keyof typeof SEEN | "large";
/** Each as a bit. (`large` is a `size` that's `!important`.) */
const BITS: Record<Shows, number> = { display: 1, visibility: 2, opacity: 4, around: 8, size: 16, large: 32 };
const ALL = 63;
/** The attribute `marked` gives a start tag, its first. */
const MARK = "\u0001";
/** What's asked of elements in all: past it, each one left is taken as shown, so that no markup takes long. */
const MOST = 1_000_000;

type Attrs = Map<string, string>;
/** An attribute an element has to have, and `how` its value is. */
interface Asked {
  attr: string;
  how?: string;
  value?: string;
  loose?: boolean;
}
/** What's asked of one element: an attribute, its place among those it's beside (from 1), or a list it's in or not. */
type Ask = Asked | { place: number } | { in: Compound[]; not: boolean };
interface Compound {
  name?: string;
  asks: Ask[];
}
/** A selector's part, after the one it's joined to. */
interface Part extends Compound {
  before?: Part;
  join: string;
  /** Whether it stands for one that can't be read. */
  unread?: boolean;
  /** What its rule shows, where it's the last. */
  shows: number;
}

const HOLDS: Record<string, (value: string, of: string) => boolean> = {
  "=": (value, of) => value === of,
  "~=": (value, of) => value.split(/\s+/).includes(of),
  "*=": (value, of) => !!of && value.includes(of),
  "^=": (value, of) => !!of && value.startsWith(of),
  "$=": (value, of) => !!of && value.endsWith(of),
  "|=": (value, of) => value === of || value.startsWith(`${of}-`),
};

/** Attributes whose values HTML has in any case: `[align=center]` is `align="CENTER"` too. */
const LOOSE = /^(accept|accept-charset|align|alink|axis|bgcolor|charset|checked|clear|codetype|color|compact|declare|defer|dir|direction|disabled|enctype|face|frame|hreflang|http-equiv|lang|language|link|media|method|multiple|nohref|noresize|noshade|nowrap|readonly|rel|rev|rules|scope|scrolling|selected|shape|target|text|type|valign|valuetype|vlink)$/i;
/** What a selector is made of: what joins two parts, a class, an id or a name (with escapes), an attribute, a pseudo-class or element. */
const PIECE =
  /( ?[>+~,] ?| )|([.#]?)((?:[\w\u0080-\uffff-]|\\(?:[\da-f]{1,6} ?|[^]))+|\*)|\[ ?([\w-]+) ?(?:([~*|^$]?=) ?("[^"]*"|'[^']*'|[^\s\]"']+) ?([is])? ?)?\]|(::?)([\w-]+)(?:(\()([^()]*)\))?/iy;
const unescape = (name: string) =>
  name.replace(/\\(?:([\da-f]{1,6}) ?|([^]))/gi, (_, code?: string, char?: string) => (code ? String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)) : char!));

/** Past the bracket that closes the one at `from` (0 where none does). */
function closingAt(text: string, from: number): number {
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    if (text[at] === "(") depth++;
    else if (text[at] === ")" && !--depth) return at + 1;
  }
  return 0;
}

/** A list's selectors, each by its last part. One that can't be read, or what's asked that can't (`:hover`, `:nth-child(2n)`), is taken as so. */
function selectorsOf(list: string, shows: number): Part[] {
  const out: Part[] = [];
  // (An `@import` before the first rule is no selector.)
  const text = list.replace(/^\s*@[^]*;/, "").replace(/("[^"]*"|'[^']*')|\s+/g, (_, quoted?: string) => quoted ?? " ").trim();
  let part: Part = { asks: [], join: "", shows };
  let drawn = false;
  const end = () => {
    // (What `::before` draws isn't the element.)
    if (!drawn) out.push(part);
    part = { asks: [], join: "", shows };
    drawn = false;
  };
  for (let at = 0; at < text.length; ) {
    PIECE.lastIndex = at;
    const [, join, sign, name, attr, how, value, flag, colons, pseudo, , inner] = PIECE.exec(text) ?? [];
    at = PIECE.lastIndex;
    // (One with brackets in its own, as `:not(:nth-child(2))`, is read past.)
    if (pseudo && inner === undefined && text[at] === "(") at = closingAt(text, at);
    if (!at) {
      part = { asks: [], join: "", shows, unread: true };
      drawn = false;
      break;
    }
    const sort = pseudo?.toLowerCase();
    if (join?.trim() === ",") end();
    else if (join) {
      part.shows = 0;
      part = { asks: [], join: join.trim() || " ", before: part, shows };
    }
    else if (sign) part.asks.push(sign === "#" ? { attr: "id", how: "=", value: unescape(name) } : { attr: "class", how: "~=", value: unescape(name) });
    else if (name) part.name = name === "*" ? undefined : unescape(name).toLowerCase();
    else if (attr) {
      const loose = flag ? flag.toLowerCase() === "i" : LOOSE.test(attr);
      const sought: string | undefined = value?.replace(/^(["'])([^]*)\1$/, "$2");
      part.asks.push({ attr: attr.toLowerCase(), how, value: loose ? sought?.toLowerCase() : sought, loose });
    } else if (colons === "::" || /^(before|after|first-l(ine|etter))$/.test(sort!)) drawn = true;
    else if (sort === "first-child" || (sort === "nth-child" && /^ ?\d+ ?$/.test(inner))) part.asks.push({ place: sort === "nth-child" ? Number(inner) : 1 });
    else if (inner && /^(not|is|where|matches|(-webkit-|-moz-)any)$/.test(sort!)) {
      const any = selectorsOf(inner, 0);
      // (Of one that asks what's around it, or what can't be told, neither is known.)
      if (!any.some(({ before, unread }) => before || unread) && !/:/.test(inner)) part.asks.push({ in: any, not: sort === "not" });
    }
  }
  end();
  return out;
}

/** What markup's stylesheets show, each selector by its last part. */
function shownIn(html: string): Part[] {
  const out: Part[] = [];
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)(?:<\/style|$)/gi)) {
    for (const rule of css.replace(/\/\*[\s\S]*?(?:\*\/|$)|<!--|-->/g, " ").split("}")) {
      const at = rule.lastIndexOf("{");
      if (at < 0) continue;
      let shows = 0;
      for (const each of rule.slice(at + 1).split(";"))
        for (const by of Object.keys(SEEN) as Array<keyof typeof SEEN>) if (SEEN[by].test(each)) shows |= BITS[by] | (by === "size" && /!\s*important/i.test(each) ? BITS.large : 0);
      if (shows) for (const part of selectorsOf(rule.slice(rule.lastIndexOf("{", at - 1) + 1, at), shows)) out.push(part);
    }
  }
  return out;
}

/** An element, as what's in it and beside it asks of it: the parts it is, with all before them. */
interface Place {
  is: Set<Part>;
  /** Its own, and those of all it's in. */
  within: Set<Part>;
  /** Of what's in it: how many, the last one's, and all of them's. */
  count: number;
  last: Set<Part>;
  earlier: Set<Part>;
  /** The `<tbody>` a browser puts around its rows. */
  body?: Place;
}
const NONE: Set<Part> = new Set();
/** What Elements draws around an HTML block (and Gmail beside it, a `u`), and the element it's straight in. */
const AROUND = /^(html|body|main|section|div|table|tbody|tr|td|u)$/;
const PARENT = "div";
/** The attributes those have. */
const WRITTEN = /^(role|aria-.*|lang|dir|style|width|align|valign|border|cellpadding|cellspacing|bgcolor|background|xmlns.*)$/;

/** Markup with each start tag marked with what its own stylesheets show of it somewhere (`showsOf` reads it). */
export function marked(html: string): string {
  const lasts = shownIn(html);
  if (!lasts.length) return html;
  // Each part by what an element has to have for it: a class, an id, another attribute or a name, or nothing ("").
  const under = new Map<string, Part[]>();
  /** The markup's attributes by name, and its ids. */
  let given: Set<string> | undefined;
  const has = (what: string) => {
    if (!given) {
      given = new Set();
      for (const { kind, attrs } of tokens(html)) if (kind === "open") for (const [name, value] of attributesOf(attrs)) given.add(name).add(name === "id" ? `#${value}` : name);
    }
    return given.has(what);
  };
  /** Whether what's around the block can be a part: its elements are, by name and the attributes they have, with no class; an id or an attribute the markup hasn't can be there (Outlook's `data-ogsc`), and its place. */
  const outside = ({ name, asks }: Compound, parent: boolean): boolean =>
    (!name || (parent ? name === PARENT : AROUND.test(name))) &&
    asks.every((ask) => {
      if ("place" in ask) return true;
      if ("in" in ask) return ask.not ? !parent || !ask.in.some((each) => !each.asks.length && outside(each, true)) : ask.in.some((each) => outside(each, parent));
      return WRITTEN.test(ask.attr) || (ask.attr !== "class" && !has(ask.attr === "id" && ask.how === "=" ? `#${ask.value}` : ask.attr));
    });
  const around: Place = { is: new Set(), within: new Set(), count: 0, last: NONE, earlier: NONE };
  for (const last of lasts) {
    const parts: Part[] = [];
    for (let part: Part | undefined = last; part; part = part.before) parts.push(part);
    parts.reverse();
    let so = true;
    for (const part of parts) {
      const key = part.asks.find((ask): ask is Asked => "attr" in ask);
      const by = key ? (key.how === "~=" && key.attr === "class" && !key.loose ? `.${key.value}` : `[${key.attr}`) : (part.name ?? "");
      if (!under.has(by)) under.set(by, []);
      under.get(by)!.push(part);
      so &&= part !== last && (!/[+~]/.test(part.join) || part.before!.name === "u");
      if (so && outside(part, true)) around.is.add(part);
      so &&= outside(part, false);
      if (so) around.within.add(part);
    }
  }
  let asked = 0;
  const is = ({ name: sought, asks }: Compound, name: string, attrs: Attrs, classes: Set<string>, place: number): boolean => {
    asked++;
    return (
      (!sought || name === sought) &&
      asks.every((ask) => {
        // (Past what's asked in all, what's shown is no longer by what's asked.)
        if (asked++ > MOST) return false;
        if ("place" in ask) return place === ask.place;
        if ("in" in ask) return ask.in.some((each) => is(each, name, attrs, classes, place)) !== ask.not;
        const given = attrs.get(ask.attr);
        if (given === undefined || !ask.how) return given !== undefined;
        if (ask.how === "~=" && ask.attr === "class" && !ask.loose) return classes.has(ask.value!);
        asked += given.length >> 4;
        return HOLDS[ask.how](ask.loose ? given.toLowerCase() : given, ask.value!);
      })
    );
  };
  /** An element in another, and what's shown of it. */
  const placed = (parent: Place, name: string, attrs: Attrs): [Place, shows: number] => {
    let shows = 0;
    const found: Set<Part> = new Set();
    const place = ++parent.count;
    const classes = new Set((attrs.get("class") ?? "").split(/\s+/));
    search: for (const keys of [["", name], [...attrs.keys()].map((each) => `[${each}`), [...classes].map((each) => `.${each}`)])
      for (const key of keys)
        for (const part of under.get(key) ?? []) {
          if (asked > MOST) break search;
          const { before, join } = part;
          if (before && !(join === ">" ? parent.is : join === "+" ? parent.last : join === "~" ? parent.earlier : parent.within).has(before)) asked++;
          else if (is(part, name, attrs, classes, place)) {
            found.add(part);
            shows |= part.shows;
          }
        }
    const joined = (to: Set<Part>) => {
      if (!found.size) return to;
      asked += to.size;
      return new Set([...to, ...found]);
    };
    parent.last = found;
    parent.earlier = joined(parent.earlier);
    return [{ is: found, within: joined(parent.within), count: 0, last: NONE, earlier: NONE }, shows];
  };
  const places = [around];
  const open = new Open(
    (depth) => {
      places.length = depth + 1;
    },
    () => {}
  );
  let out = "";
  let at = 0;
  for (const { kind, name, attrs, start, odd } of tokens(html)) {
    if (kind === "close") open.close(name);
    if (kind !== "open") continue;
    open.before(name);
    let shows = ALL;
    let place = around;
    if (asked <= MOST) {
      let parent = places[places.length - 1];
      if (name === "tr" && open.last("table") === open.depth - 1 && open.depth) parent = parent.body ??= placed(parent, "tbody", new Map())[0];
      [place, shows] = placed(parent, name, new Map([...attributesOf(attrs)].map(([key, value]) => [key, value.includes("&") ? decode(value, []) : value])));
      if (asked > MOST) shows = ALL;
    }
    if (!VOID.has(name) && !odd) {
      open.start(name);
      places.push(place);
    }
    const after = start + 1 + name.length;
    if (shows) {
      out += `${html.slice(at, after)} ${MARK}=${shows} `;
      at = after;
    }
  }
  return out + html.slice(at);
}

/** What's `marked` without its marks: a tag that never ends is words, its mark too. */
export const unmarked = (markup: string): string => markup.replace(/ \u0001=\d+ /g, "");

/** Whether markup's stylesheets show an element somewhere, over what would keep it out of sight, by its attributes in `marked` markup. */
export const showsOf = (attrs: Attrs, by: Shows): boolean => (Number(attrs.get(MARK) ?? 0) & BITS[by]) > 0;
