/**
 * The plain text of what's an HTML block. Core reads an Html block's as its markup's words, with no link's URL and a
 * table's cells run together: what an element's own plain text has (writers/plain-text.ts) goes in the block's `text`.
 * toDesign() writes it for a block it draws as markup (`keptText`), and fromDesign() for text it keeps as markup
 * (`linkedText`). It's the plain text of that HTML only, so `textOf` says which: HTML edited in the builder since has
 * its own words and links again, not the old ones (blocks.ts reads it).
 */
import { DROPPED, escapeQuoted, fnv1a, markupText, type Json } from "@hyper-elements/core";
import { declarations } from "./text";
import { attributesOf, Open, tokens, VOID, withoutHidden } from "./tokens";
import type { Values } from "./values";

const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
/** An attribute's value as it's written, its entities in it. */
const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").trim();
};

/** What a selector is of, its last part: an element's name, its id and classes, and what its class holds (`a.mobile`, `td[class*="mobile"]`). */
const LAST = /(?:^|[\s>+~])([a-z][\w-]*|\*)?((?:[.#][\w-]+|\[\s*class\s*[~*|^$]?=\s*(?:"[^"]*"|'[^']*'|[\w-]+)\s*\])*)$/i;
const HOLDS: Record<string, (value: string, of: string) => boolean> = {
  "": (value, of) => value === of,
  "*": (value, of) => value.includes(of),
  "^": (value, of) => value.startsWith(of),
  $: (value, of) => value.endsWith(of),
  "|": (value, of) => value === of || value.startsWith(`${of}-`),
};
type Attrs = Map<string, string>;

/** A stylesheet's declaration that an element is seen, by what would keep it out of sight (`!important`, over its own style; a `size`, over what it's in). */
const SEEN = {
  display: /^\s*display\s*:\s*(?!none\b)[a-z-]+\s*!\s*important/i,
  visibility: /^\s*visibility\s*:\s*visible\s*!\s*important/i,
  opacity: /^\s*opacity\s*:\s*(?=[0.]*[1-9])[\d.]+%?\s*!\s*important/i,
  // (A size of its own: one in em, or what it's in has, is none in an element of none.)
  around: /^\s*font-size\s*:\s*(?:(?=[0.]*[1-9])[\d.]+(?:em|ex|ch|%)|inherit|unset|smaller|larger)\s*!/i,
  size: /^\s*font(?:-size)?\s*:(?:.*?[\s:])?(?:(?=[0.]*[1-9])[\d.]+(?:px|pt|pc|in|cm|mm|q|rem|vw|vh|vmin|vmax)|(?:calc|clamp|min|max|var)\(|(?:(?:x{1,3}-)?(?:small|large)|medium)(?![\w-]))/is,
};
/** A selector's pseudo-classes, which are taken as so, and its attributes: one but a class's is asked of an element as there or not. */
const ASKED = /(^|[\s>+~])?(?:::?[\w-]+(?:\([^()]*\))?|\[((?:"[^"]*"|'[^']*'|[^[\]"'])*)\])/g;
const HAS = "--has-";
const asked = (selector: string) =>
  selector.replace(ASKED, (whole: string, start?: string, attribute?: string) => {
    if (attribute !== undefined && /^\s*class\s*[~*|^$]?=/i.test(attribute)) return whole;
    const name = attribute === undefined ? "" : (/^\s*([\w-]*)/.exec(attribute)?.[1] ?? "").toLowerCase();
    return (start === undefined ? "" : `${start}*`) + (name && `#${HAS}${name}`);
  });
/** How much is asked of an element for one class, id, attribute or name, by all its rules: with more, each element with it is taken as shown, not to ask it all of each. */
const MOST = 100;
/** Whether an element's own style says a property with `!important`, which no stylesheet changes. */
const firm = (style: string, property: string) => new RegExp(`(?:^|;)\\s*${property}\\s*:[^;]*!\\s*important`, "i").test(style);

/**
 * Whether its own stylesheets show an element somewhere (`.evko94{display:inline!important}`, on phones): one they
 * do is shown there, hidden or not in its own style. A selector is read by its last part, what's around it taken to
 * be there; one that isn't read so (`:not(.a)`) is taken to be of any element.
 */
function shownBy(html: string, by: keyof typeof SEEN, strong = false): (name: string, attrs: Attrs) => boolean {
  // By what each is looked for under: a class, an id or a name it needs, or nothing ("").
  const rules = new Map<string, { asks: number; of: Map<string, (name: string, attrs: Attrs, classes: Set<string>) => boolean> }>();
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)(?:<\/style|$)/gi)) {
    for (const rule of css.replace(/\/\*[\s\S]*?(?:\*\/|$)|<!--|-->/g, " ").split("}")) {
      const at = rule.lastIndexOf("{");
      if (at < 0 || !rule.slice(at + 1).split(";").some((each) => SEEN[by].test(each) && (!strong || /!\s*important/i.test(each)))) continue;
      for (const selector of rule.slice(rule.lastIndexOf("{", at - 1) + 1, at).split(",")) {
        const [last, element = "*", parts = ""] = LAST.exec(asked(selector).trim()) ?? [];
        const needed = [...parts.matchAll(/([.#])([\w-]+)|\[\s*class\s*([~*|^$]?)=\s*("[^"]*"|'[^']*'|[\w-]+)\s*\]/gi)].map(([, mark, sought, how, value]) => ({ mark, sought, how, value: value?.replace(/^["']|["']$/g, "").trim() }));
        const named = element === "*" ? undefined : element.toLowerCase();
        // (What it's found under is the element's already.)
        const under = needed.find(({ mark, sought, how }) => (mark ? !sought.startsWith(HAS) : how === "~")) ?? needed.find(({ mark }) => mark);
        const key = under ? (under.mark ?? ".") + (under.sought ?? under.value) : (named ?? "");
        if (!rules.has(key)) rules.set(key, { asks: 0, of: new Map() });
        const same = rules.get(key)!;
        if (same.of.has(last ?? "")) continue;
        same.asks += needed.length + 1;
        if (same.asks > MOST) same.of = new Map([["", () => true]]);
        else
          same.of.set(last ?? "", (name, attrs, classes) =>
            (!named || name === named) &&
            needed.every((each) => {
              const { mark, sought, how, value } = each;
              if (each === under) return true;
              if (mark === "#") return sought.startsWith(HAS) ? attrs.has(sought.slice(HAS.length)) : attrs.get("id") === sought;
              return mark || how === "~" ? classes.has(mark ? sought : value) : HOLDS[how](attrs.get("class") ?? "", value);
            })
          );
      }
    }
  }
  return (name, attrs) => {
    if (!rules.size) return false;
    const classes = new Set((attrs.get("class") ?? "").split(/\s+/));
    for (const keys of [["", name, `#${attrs.get("id") ?? ""}`], [...attrs.keys()].map((each) => `#${HAS}${each}`), [...classes].map((each) => `.${each}`)])
      for (const key of keys) for (const of of rules.get(key)?.of.values() ?? []) if (of(name, attrs, classes)) return true;
    return false;
  };
}

/** What keeps words out of sight in their place, as what they're in says (`display: none` is withoutHidden()'s). */
interface Sight {
  /** Not visible, which what's in it can be again. */
  hidden: boolean;
  /** See-through, and all in it. */
  clear: boolean;
  /** Of no size, which what's in it can have again. */
  small: boolean;
}
/** Font sizes of what an element's in: the ones of no size where that has none. */
const RELATIVE = /^[+-]?[\d.]+(em|ex|ch|%)$|^(inherit|unset|smaller|larger)$/i;
/** An element's, in what it's in, and by its own style. */
function sightOf(own: Record<string, string>, around: Sight): Sight {
  // (The last said of it: one a shorthand or a calc() says is taken as a size.)
  const size = Object.entries(own).filter(([name]) => name === "font" || name === "font-size").pop()?.[1];
  const visibility = own.visibility?.toLowerCase();
  return {
    hidden: visibility === undefined ? around.hidden : /^(hidden|collapse)\b/.test(visibility) || (!/^(visible|initial)\b/.test(visibility) && around.hidden),
    clear: around.clear || (own.opacity !== undefined && parseFloat(own.opacity) === 0),
    small: size === undefined ? around.small : /^[+-]?[\d.]/.test(size) && parseFloat(size) === 0 ? true : around.small && RELATIVE.test(size),
  };
}

/** Where each link's start tag is whose words or image aren't seen: on desktops, or on phones, where its stylesheets show what its style doesn't. */
function unseenLinks(markup: string, html: string): Set<number> {
  const unseen = new Set<number>();
  const visible = shownBy(html, "visibility");
  const solid = shownBy(html, "opacity");
  const large = shownBy(html, "size", true);
  const same = shownBy(html, "around");
  const sized = shownBy(html, "size");
  const clearly: Sight = { hidden: false, clear: false, small: false };
  /** What's open's, on desktops and on phones, the deepest last; and the links they're in. */
  const sights: Array<[desktop: Sight, phone: Sight]> = [[clearly, clearly]];
  /** What each says of its own. */
  const owns: Array<[desktop: Record<string, string>, phone: Record<string, string>]> = [];
  const open = new Open(
    (depth) => {
      sights.length = depth + 1;
      owns.length = depth;
    },
    (at) => {
      owns[at] = [{}, {}];
      for (let i = at; i < owns.length; i++) sights[i + 1] = [sightOf(owns[i][0], sights[i][0]), sightOf(owns[i][1], sights[i][1])];
    }
  );
  let link: { at: number; depth: number } | undefined;
  for (const { kind, name, attrs, start, end, odd } of tokens(markup)) {
    if (kind === "close") open.close(name);
    if (kind === "open") open.before(name);
    if (link && open.depth <= link.depth) link = undefined;
    let sight = sights[sights.length - 1];
    let said: (typeof owns)[number] = [{}, {}];
    if (kind === "open") {
      const given = attributesOf(attrs);
      const own = given.has("style") ? declarations(given.get("style")!) : {};
      if (own["font-size"] === undefined && own.font === undefined && ((name === "font" && given.has("size")) || sized(name, given))) own["font-size"] = "medium";
      const style = given.get("style") ?? "";
      const onPhones = { ...own };
      if (visible(name, given) && !firm(style, "visibility")) onPhones.visibility = "visible";
      if (solid(name, given) && !firm(style, "opacity")) onPhones.opacity = "1";
      const size = large(name, given) ? "medium" : same(name, given) ? "inherit" : undefined;
      if (size && !firm(style, "font(?:-size)?")) {
        delete onPhones.font;
        onPhones["font-size"] = size;
      }
      said = [own, onPhones];
      if (Object.keys(onPhones).length) sight = [sightOf(own, sight[0]), sightOf(onPhones, sight[1])];
      if (name === "a") {
        link = { at: start, depth: open.depth };
        unseen.add(start);
      }
      // (One read whole, as an svg, is closed.)
      if (!VOID.has(name) && !odd) {
        open.start(name);
        sights.push(sight);
        owns.push(said);
      }
    }
    const image = kind === "open" && (name === "img" || !!odd);
    if (link && (image || (kind === "text" && /[^\s\u200b]/.test(markup.slice(start, end)))) && sight.some(({ hidden, clear, small }) => !hidden && !clear && (image || !small))) unseen.delete(link.at);
  }
  return unseen;
}

/** Markup's words, each link's with its URL ("words (url)") and each image's alternate text ("[alt]"), as an element's are. What a browser never shows (`display:none`) isn't in it; what's shown on phones only is, as in an element's. A link that isn't seen is its words alone. */
export function linkedText(html: string): string {
  const markup = escapeQuoted(withoutHidden(html, [], shownBy(html, "display")).replace(DROPPED, ""));
  const unseen = /<a\b/i.test(markup) ? unseenLinks(markup, html) : undefined;
  let out = "";
  let at = 0;
  let link: { href: string; from: number } | undefined;
  for (const { 0: tag, 1: closing, 2: name, index } of markup.matchAll(TAG)) {
    out += markup.slice(at, index);
    at = index + tag.length;
    if (/^img$/i.test(name)) {
      const alt = attribute(tag, "alt");
      if (alt) out += `[${alt}]`;
      continue;
    }
    if (/^a$/i.test(name)) {
      if (link?.href) {
        // One that shows no words is none; one whose words are its URL is that.
        const words = markupText(out.slice(link.from));
        if (/[^\s\u200b]/.test(words) && words !== markupText(link.href)) out += ` (${link.href})`;
      }
      link = closing ? undefined : { href: unseen!.has(index) ? "" : attribute(tag, "href"), from: out.length };
    }
    out += tag;
  }
  return markupText(out + markup.slice(at));
}

/** An Html block's props: its markup, and its plain text where its words alone aren't all of it. (A Document has none: a PDF draws the words.) */
export function htmlProps(html: string, document: boolean): Record<string, Json> {
  const text = document ? undefined : linkedText(html);
  return { html, ...(text !== undefined && text !== markupText(html) ? { text } : {}) };
}

/** Which HTML a plain text is of. */
export const textOf = (html: string): string => fnv1a(html).toString(16).padStart(8, "0");

/** What an HTML block keeps of its element's plain text, where its markup's words aren't it. */
export const keptText = (html: string, text: string): Values => (text === markupText(html) ? {} : { text, textOf: textOf(html) });
