/**
 * The plain text of what's an HTML block. Core reads an Html block's as its markup's words, with no link's URL and a
 * table's cells run together: what an element's own plain text has (writers/plain-text.ts) goes in the block's `text`.
 * toDesign() writes it for a block it draws as markup (`keptText`), and fromDesign() for text it keeps as markup
 * (`linkedText`). It's the plain text of that HTML only, so `textOf` says which: HTML edited in the builder since has
 * its own words and links again, not the old ones (blocks.ts reads it).
 */
import { DROPPED, escapeQuoted, fnv1a, markupText, type Json } from "@hyper-elements/core";
import { withoutHidden } from "./tokens";
import type { Values } from "./values";

const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
/** An attribute's value as it's written, its entities in it. */
const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").trim();
};

/** The classes its own stylesheets display (`.evko94{display:inline!important}`, on phones): what has one is shown there, hidden or not in its own style. */
const shownBy = (html: string): Set<string> =>
  new Set((html.match(/<style\b[^>]*>[^<]*/gi) ?? []).flatMap((css) => [...css.matchAll(/\.([\w-]+)\s*\{[^{}]*\bdisplay\s*:\s*(?!none\b)[a-z-]+\s*!important/gi)].map((rule) => rule[1])));

/** Markup's words, each link's with its URL ("words (url)") and each image's alternate text ("[alt]"), as an element's are. What a browser never shows (`display:none`) isn't in it; what's shown on phones only is, as in an element's. */
export function linkedText(html: string): string {
  const markup = escapeQuoted(withoutHidden(html, [], shownBy(html)).replace(DROPPED, ""));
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
        if (/[^\s​]/.test(words) && words !== markupText(link.href)) out += ` (${link.href})`;
      }
      link = closing ? undefined : { href: attribute(tag, "href"), from: out.length };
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
