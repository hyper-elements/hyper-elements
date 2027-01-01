/**
 * The plain text of what's an HTML block. Core reads an Html block's as its markup's words, with no link's URL and a
 * table's cells run together: what an element's own plain text has (writers/plain-text.ts) goes in the block's `text`.
 * toDesign() writes it for a block it draws as markup (`keptText`), and fromDesign() for text it keeps as markup
 * (`linkedText`). It's the plain text of that HTML only, so `textOf` says which: HTML edited in the builder since has
 * its own words and links again, not the old ones (blocks.ts reads it).
 */
import { DROPPED, escapeQuoted, fnv1a, markupText, type Json } from "@hyper-elements/core";
import { declarations } from "./text";
import { VOID, withoutHidden } from "./tokens";
import type { Values } from "./values";

const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
/** An attribute's value as it's written, its entities in it. */
const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").trim();
};

/** The end of a selector: what it's of, said by its classes alone (`.mobile`, `a.mobile.wide`, `td[class="mobile"]`). */
const CLASSED = /(?:^|[\s>+~])[a-z\d*]*((?:\.[\w-]+|\[\s*class\s*[~*|^$]?=\s*["']?[\w-]+["']?\s*\])+)$/i;

/**
 * The classes its own stylesheets display (`.evko94{display:inline!important}`, on phones): what has one is shown
 * there, hidden or not in its own style. Undefined where a rule displays what its selector doesn't say by a class (an
 * id, an element): what it shows isn't known.
 */
function shownBy(html: string): Set<string> | undefined {
  const shown = new Set<string>();
  for (const [css] of html.matchAll(/<style\b[^>]*>[^<]*/gi)) {
    for (const rule of css.slice(css.indexOf(">") + 1).replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ").split("}")) {
      const at = rule.lastIndexOf("{");
      if (at < 0 || !/(?:^|[;\s])display\s*:\s*(?!none\b)[a-z-]+\s*!\s*important/i.test(rule.slice(at + 1))) continue;
      for (const selector of rule.slice(rule.lastIndexOf("{", at - 1) + 1, at).split(",")) {
        const classes = CLASSED.exec(selector.trim())?.[1];
        if (!classes) return undefined;
        for (const [, name, value] of classes.matchAll(/\.([\w-]+)|=\s*["']?([\w-]+)/g)) shown.add(name ?? value);
      }
    }
  }
  return shown;
}

/** Whether an element's own style keeps its words out of sight, in their place (`display: none` is withoutHidden()'s). */
const unseen = (tag: string, name: string): boolean =>
  Object.entries(declarations(attribute(tag, "style"))).some(
    ([property, value]) => (property === "visibility" && /^(hidden|collapse)\b/i.test(value)) || (property === "opacity" && parseFloat(value) === 0) || (property === "font-size" && /^a$/i.test(name) && parseFloat(value) === 0)
  );

/** Markup's words, each link's with its URL ("words (url)") and each image's alternate text ("[alt]"), as an element's are. What a browser never shows (`display:none`) isn't in it; what's shown on phones only is, as in an element's. A link that isn't seen is its words alone. */
export function linkedText(html: string): string {
  const shown = shownBy(html);
  const markup = escapeQuoted((shown ? withoutHidden(html, [], shown) : html).replace(DROPPED, ""));
  let out = "";
  let at = 0;
  let link: { href: string; from: number } | undefined;
  /** The element whose words aren't seen, where what's next is in one: its name, and how many of them are open. */
  let covered: { name: string; open: number } | undefined;
  for (const { 0: tag, 1: closing, 2: name, index } of markup.matchAll(TAG)) {
    out += markup.slice(at, index);
    at = index + tag.length;
    if (covered) {
      if (name.toLowerCase() === covered.name) covered.open += closing ? -1 : 1;
      if (!covered.open) covered = undefined;
    } else if (!closing && !VOID.has(name.toLowerCase()) && unseen(tag, name)) covered = { name: name.toLowerCase(), open: 1 };
    if (/^img$/i.test(name)) {
      const alt = attribute(tag, "alt");
      if (alt) out += `[${alt}]`;
      continue;
    }
    if (/^a$/i.test(name)) {
      if (link?.href) {
        // One that shows no words is none; one whose words are its URL is that.
        const words = markupText(out.slice(link.from));
        if (/[^\s​]/.test(words) && words !== markupText(link.href)) out += ` (${link.href})`;
      }
      link = closing ? undefined : { href: covered ? "" : attribute(tag, "href"), from: out.length };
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
