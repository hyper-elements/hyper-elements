/**
 * The plain text of what's an HTML block. Core reads an Html block's as its markup's words, with no link's URL and a
 * table's cells run together: what an element's own plain text has (writers/plain-text.ts) goes in the block's `text`.
 * toDesign() writes it for a block it draws as markup (`keptText`), and fromDesign() for text it keeps as markup
 * (`linkedText`). It's the plain text of that HTML only, so `textOf` says which: HTML edited in the builder since has
 * its own words and links again, not the old ones (blocks.ts reads it).
 */
import { DROPPED, escapeQuoted, fnv1a, markupText, type Json } from "@hyper-elements/core";
import { declarations } from "./text";
import { INLINE, VOID, withoutHidden } from "./tokens";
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
  "~": (value, of) => value.split(/\s+/).includes(of),
  "*": (value, of) => value.includes(of),
  "^": (value, of) => value.startsWith(of),
  $: (value, of) => value.endsWith(of),
  "|": (value, of) => value === of || value.startsWith(`${of}-`),
};
type Attrs = Map<string, string>;

/**
 * Whether its own stylesheets display an element somewhere (`.evko94{display:inline!important}`, on phones): one they
 * do is shown there, hidden or not in its own style. A selector is read by its last part, what's around it taken to
 * be there; one that isn't read so (`:not(.a)`) is taken to be of any element.
 */
function shownBy(html: string): (name: string, attrs: Attrs) => boolean {
  // By what each is looked for under: a class, an id or a name it needs, or nothing ("").
  const rules = new Map<string, Map<string, (name: string, attrs: Attrs) => boolean>>();
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)(?:<\/style|$)/gi)) {
    for (const rule of css.replace(/\/\*[\s\S]*?(?:\*\/|$)|<!--|-->/g, " ").split("}")) {
      const at = rule.lastIndexOf("{");
      if (at < 0 || !/(?:^|[;\s])display\s*:\s*(?!none\b)[a-z-]+\s*!\s*important/i.test(rule.slice(at + 1))) continue;
      for (const selector of rule.slice(rule.lastIndexOf("{", at - 1) + 1, at).split(",")) {
        const [last, element = "*", parts = ""] = LAST.exec(selector.trim()) ?? [];
        const needed = [...parts.matchAll(/([.#])([\w-]+)|\[\s*class\s*([~*|^$]?)=\s*["']?([^"'\]]*)["']?\s*\]/gi)];
        const named = element === "*" ? undefined : element.toLowerCase();
        const sign = needed.find(([, mark]) => mark);
        const key = sign ? sign[1] + sign[2] : (named ?? "");
        if (!rules.has(key)) rules.set(key, new Map());
        rules.get(key)!.set(last ?? "", (name, attrs) =>
          (!named || name === named) && needed.every(([, mark, sought, how, value]) => (mark === "#" ? attrs.get("id") === sought : HOLDS[mark ? "~" : how](attrs.get("class") ?? "", mark ? sought : value.trim()))));
      }
    }
  }
  return (name, attrs) =>
    rules.size > 0 && ["", name, `#${attrs.get("id") ?? ""}`, ...(attrs.get("class") ?? "").split(/\s+/).map((each) => `.${each}`)].some((key) => [...(rules.get(key)?.values() ?? [])].some((of) => of(name, attrs)));
}

/** What in an element's own style keeps its words out of sight, in their place (`display: none` is withoutHidden()'s): "visibility", which one in it can be seen over, or "opacity", which none can. */
function unseen(tag: string): "visibility" | "opacity" | undefined {
  const own = declarations(attribute(tag, "style"));
  if (own.opacity !== undefined && parseFloat(own.opacity) === 0) return "opacity";
  return /^(hidden|collapse)\b/i.test(own.visibility ?? "") ? "visibility" : undefined;
}

/** An element whose words aren't seen, by what, and how many of each name are open in it. */
interface Covered {
  name: string;
  by: "visibility" | "opacity";
  open: Map<string, number>;
}
/** What ends a link, an item, a cell or a row whose own end isn't written, and what one can be in again in it. */
const CELLS: [ends: RegExp, within: string[]] = [/^(td|th|tr|tbody|thead|tfoot)$/, ["table"]];
const PARTS: Record<string, [ends: RegExp, within: string[]]> = { a: [/^a$/, []], li: [/^li$/, ["ul", "ol"]], td: CELLS, th: CELLS, tr: [/^(tr|tbody|thead|tfoot)$/, ["table"]] };

/** Whether a tag ends the element, its own end written or not. */
function ends({ name: covered, open }: Covered, name: string, closing: boolean): boolean {
  // A paragraph holds inline elements only.
  if (covered === "p") return !INLINE.has(name) && !VOID.has(name) && name !== "a";
  const part = Object.hasOwn(PARTS, covered) ? PARTS[covered] : undefined;
  if (part && part[0].test(name) && !part[1].some((within) => open.get(within))) return true;
  const count = open.get(name) ?? 0;
  // The end of what isn't open in it: its own, or that of what it's in.
  if (closing && !count) return name === covered || !INLINE.has(name);
  if (!VOID.has(name)) open.set(name, count + (closing ? -1 : 1));
  return false;
}

/** Markup's words, each link's with its URL ("words (url)") and each image's alternate text ("[alt]"), as an element's are. What a browser never shows (`display:none`) isn't in it; what's shown on phones only is, as in an element's. A link that isn't seen is its words alone. */
export function linkedText(html: string): string {
  const markup = escapeQuoted(withoutHidden(html, [], shownBy(html)).replace(DROPPED, ""));
  let out = "";
  let at = 0;
  let link: { href: string; from: number; small: boolean; start: number } | undefined;
  /** The element whose words aren't seen, where what's next is in one. */
  let covered: Covered | undefined;
  for (const { 0: tag, 1: closing, 2: name, index } of markup.matchAll(TAG)) {
    out += markup.slice(at, index);
    at = index + tag.length;
    if (covered && ends(covered, name.toLowerCase(), !!closing)) covered = undefined;
    // (Its own end tag ends it, and nothing starts there.)
    const by = covered || closing || VOID.has(name.toLowerCase()) ? undefined : unseen(tag);
    if (by) covered = { name: name.toLowerCase(), by, open: new Map() };
    if (/^img$/i.test(name)) {
      const alt = attribute(tag, "alt");
      if (alt) out += `[${alt}]`;
      continue;
    }
    if (/^a$/i.test(name)) {
      if (link?.href) {
        // One that shows no words is none; one whose words are its URL is that.
        const words = markupText(out.slice(link.from));
        // (Words too small to see, but what has a size of its own in it: an image, a run.)
        const seen = !link.small || /<img\b|font-size/i.test(markup.slice(link.start, index));
        if (seen && /[^\s​]/.test(words) && words !== markupText(link.href)) out += ` (${link.href})`;
      }
      const own = closing ? {} : declarations(attribute(tag, "style"));
      const seen = !covered || (covered.by === "visibility" && /^visible\b/i.test(own.visibility ?? ""));
      link = closing ? undefined : { href: seen ? attribute(tag, "href") : "", from: out.length, small: parseFloat(own["font-size"] ?? "") === 0, start: at };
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
