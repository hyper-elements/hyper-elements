/**
 * A tool's rich text (its editor's Lexical JSON, `textJson`) as HTML, for reading it back: the generator's
 * (lexical.ts, as Elements 0.2's components write it), with each node the builder's editor saves written as the editor's own export writes it. The
 * generator knows Lexical's nodes (text, paragraph, heading, list, list item, link, line break); the editor saves
 * its own, which it writes as their words only, or not at all. Each is turned into the generator's node, and what the
 * generator doesn't write of it but the editor does is added to its tag:
 *
 * - a link (`extended-link`, an `autolink`): a `link` with its URL, target and rel, and its title, style, class, click
 *   handler, download and own attributes; an automatic link its writer unlinked is its words;
 * - a merge tag (`merge_tag`): its text, the tag as the editor writes it (`{{first_name}}`), in its format and style,
 *   and its label (`properties.name`) and sample in `tags`, by its name (by its tag where it's in another syntax or
 *   has a fallback or filters, `*|FNAME|*`), for its MergeTag;
 * - a list (`extended-list`, and `bulletlist` and `numberedlist` from before the editor's list migration) and its
 *   items (`extended-listitem`): a `list` of its type with its start, marker and direction, and `listitem`s with their
 *   direction and alignment (one holding only a nested list shows no marker);
 * - a heading in text (`extended-heading`): its tag with its style; a heading's or a button's line
 *   (`heading-paragraph`): a `<span>`, as a paragraph of theirs;
 * - a node with attributes of its own (`custom_node`): its element as the editor writes it, which the run parser
 *   keeps as markup;
 * - a tab (`tab`): its text, a tab character;
 * - a line break that ends a block (a paragraph, a heading, a list item), after its words: two, as the editor's
 *   export writes it, so it's an empty line there;
 * - a run's code format (16), which the editor's export doesn't write: its words.
 *
 * A checklist's checked items, which Elements' List doesn't hold, are said in `lost`, as are the label and sample of a
 * merge tag that isn't read as a MergeTag (one holding markup, or longer than a MergeTag takes, is its text), and of one
 * whose name or tag another has with a label or sample of its own (a MergeTag of that name gets the first's). Any other node is said in
 * `unread`. Pure: the JSON isn't changed.
 */
import { markupIn, MergeTag } from "@hyper-elements/core";
import { generateHtmlFromTextJson } from "./lexical";

/** What isn't Lexical's JSON or an HTML passthrough, as `unread` says it. */
const NOT_RICH_TEXT = "rich text that isn't the editor's";

type Item = Record<string, unknown>;

/** The nodes the generator writes. */
const KNOWN = new Set(["root", "paragraph", "extended-paragraph", "heading", "text", "extended-text", "linebreak", "link", "list", "listitem"]);
const ALIGNS: Record<string, string> = { "1": "left", "2": "center", "3": "right", "4": "justify", left: "left", center: "center", right: "right", justify: "justify" };
/** The nodes that are blocks of text, whose last line break the editor's export writes twice. */
const BLOCKS = new Set(["paragraph", "extended-paragraph", "heading", "extended-heading", "heading-paragraph", "listitem", "extended-listitem"]);
/** The tags a node of the editor's own (custom_node) is written in. */
const TAGS = new Set(["span", "p", "a", "strong", "b", "em", "i", "u", "s", "mark", "small", "sub", "sup", "label", "abbr", "cite", "code", "kbd", "samp", "var", "time", "q", "dfn", "ins", "del"]);
/** Where a custom node's markup goes in the generator's HTML (characters no text holds: Unicode's private use). */
const MARK = (i: number) => `${i}`;

/** The generator's HTML: a passthrough of something other than a string (`{"__html": 42}`) is none. */
const generated = (json: string): TextJsonHtml => {
  const html: unknown = generateHtmlFromTextJson(json);
  return typeof html === "string" ? { html, unread: [], lost: [], tags: {} } : { html: "", unread: [NOT_RICH_TEXT], lost: [], tags: {} };
};
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attribute = (name: string, value: unknown) => (text(value) && /^[A-Za-z_:][\w:.-]*$/.test(name) ? ` ${name}="${escape(text(value)!)}"` : "");
const attributes = (pairs: Array<[string, unknown]>) => pairs.map(([name, value]) => attribute(name, value)).join("");
const own = (value: unknown): Array<[string, unknown]> => (value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value as Item) : []);

/** A merge tag's label and sample, as the editor keeps them. */
export type TagLabels = { label?: string; sample?: string };

/** A merge tag written as Elements reads one (`{{name}}`), its name. */
export const MERGE_TAG_NAME = /^\s*\{\{\s*([\w.-]+)\s*\}\}\s*$/;

/**
 * A merge tag as its MergeTag's props: its name (`{{name}}`), or itself, in another syntax or with a fallback or
 * filters. None for what a MergeTag doesn't take, which stays text: one holding markup, or longer than it takes.
 */
export function mergeTagOf(written: string): { name: string } | { tag: string } | undefined {
  const name = MERGE_TAG_NAME.exec(written)?.[1];
  if (name !== undefined) return MergeTag.props.name.kind.parse(name).ok ? { name } : undefined;
  return MergeTag.props.tag.kind.parse(written).ok ? { tag: written } : undefined;
}

/** A `{{ … }}`, as a regular expression. */
export const TYPED_TAG = String.raw`\{\{(?:(?!\{\{|\}\})[\s\S])*\}\}`;
/** What's said of a merge tag a MergeTag doesn't take for its length. */
export const LONG_TAG = "a merge tag longer than a MergeTag takes (a name of 200 characters, a tag of 1000)";
/** Whether a merge tag is one a MergeTag doesn't take only for its length. */
export const isLongTag = (written: string) => !markupIn(written) && !mergeTagOf(written);

/**
 * Where each of the editor's merge tags starts and ends in its words (`marked`), so the same characters typed beside
 * it stay text: two characters no text holds. (The last plane's private use, where icon fonts have none. The generator
 * writes Unicode's noncharacters as U+FFFD.)
 */
export const TAG_START = "\u{10FFF0}";
export const TAG_END = "\u{10FFF1}";
const TAG_MARKS = new RegExp(`${TAG_START}|${TAG_END}`, "g");
/** Marked HTML without the editor's merge tags in it, which are MergeTags, written as they are. */
export const withoutMarked = (html: string) => html.replace(new RegExp(`${TAG_START}[^${TAG_END}]*${TAG_END}`, "gu"), "");
export const unmarked = (text: string) => text.replace(TAG_MARKS, "");

export interface TextJsonHtml {
  html: string;
  /** The HTML with each of the editor's merge tags that's read as a MergeTag marked, where it has any. */
  marked?: string;
  /**
   * Each merge tag's label and sample (where it has either), by its name; and each merge tag in another syntax or with
   * a fallback or filters (`*|FNAME|*`, `{{ name | default: "x" }}`), by its tag, which is read as a MergeTag's tag.
   */
  tags: Record<string, TagLabels>;
  /** The node types the editor's export writes that this doesn't, left out. */
  unread: string[];
  /** What the editor keeps that Elements doesn't hold (a merge tag's label), left out. */
  lost: string[];
}

/**
 * The rich text as HTML, each node the editor saves as its export writes it. `dir` is the direction of the text around
 * it (its tool's, or the design's): a list or an item that's ltr says so where what it's in isn't. (The editor sets one
 * on each, so it's nothing to say where it's the one it would take.)
 */
export function textJsonHtml(textJson: string, dir = "ltr"): TextJsonHtml {
  const unread = new Set<string>();
  const lost = new Set<string>();
  // (No prototype: a tag may be named `constructor`.)
  const tags: Record<string, TagLabels> = Object.create(null);
  try {
    const parsed = JSON.parse(textJson) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || "__html" in parsed || textJson.includes("")) return generated(textJson);
    // What the generator won't write, by the tag it writes (in the order those tags come: a tag holding another
    // comes first, and links don't nest), and each custom node's markup.
    const added: Record<"a" | "list" | "li" | "h", string[]> = { a: [], list: [], li: [], h: [] };
    const custom: string[] = [];
    const walk = (node: unknown, around: string): unknown => {
      if (!node || typeof node !== "object" || Array.isArray(node)) return node;
      const item = node as Item;
      const type = String(item.type);
      // A list's or an item's direction, for its tag, and the one what's in it takes.
      const turned = item.direction === "rtl" || (item.direction === "ltr" && around !== "ltr") ? item.direction : undefined;
      if (type === "merge_tag") {
        const properties = Object.fromEntries(own(item.properties));
        const written = text(item.text) ?? text(properties.value) ?? "";
        // A tag in another syntax, or with a fallback or filters, is a MergeTag's tag, by its text; one a MergeTag
        // doesn't take (holding markup, too long) is its text.
        // (Not a bare word, which text around it may hold too.)
        const taken = mergeTagOf(written);
        const tag = taken && ("name" in taken ? taken.name : /[^\w\s.-]/.test(written) ? written : undefined);
        // Its label is what the editor shows; one that's its name or tag says nothing more (toDesign() writes that where it has a sample only).
        const labels: TagLabels = { ...(text(properties.name) && properties.name !== tag ? { label: properties.name as string } : {}), ...(text(properties.sample) ? { sample: properties.sample as string } : {}) };
        if (tag && taken && "tag" in taken && !tags[tag]) tags[tag] = {};
        if (isLongTag(written)) lost.add(`the label and sample of ${LONG_TAG}, which is read as its text`);
        else if (Object.keys(labels).length) {
          if (!tag) lost.add("the labels and samples of its merge tags holding markup, which are read as their text");
          else if (!Object.keys(tags[tag] ?? {}).length) tags[tag] = labels;
          else if (tags[tag].label !== labels.label || tags[tag].sample !== labels.sample) lost.add("a merge tag's label or sample other than the first's of its name or tag");
        }
        // Its text in its bold, italic, underline and strike (its export writes those), and its style.
        return { type: "extended-text", text: tag ? `${TAG_START}${written}${TAG_END}` : written, format: Number(item.format) & 15, style: item.style };
      }
      // A tab: its character, in its run's format and style.
      if (type === "tab") return { type: "extended-text", version: 1, detail: 0, format: item.format ?? 0, mode: "normal", style: item.style ?? "", text: "\t" };
      // A code run: its words, as the editor's export writes them (bit 16 alone: its other formats are written).
      if ((type === "text" || type === "extended-text") && Number(item.format) & 16) return { ...item, format: Number(item.format) & ~16 };
      // A list from before the editor's list migration (a design's schema under 23): a list of its type, as the
      // migration makes it.
      if (type === "bulletlist" || type === "numberedlist") return walk({ ...item, type: "list", listType: type === "bulletlist" ? "bullet" : "number" }, around);
      if (type === "custom_node") {
        const tag = typeof item.tagName === "string" && TAGS.has(item.tagName) ? item.tagName : "span";
        custom.push(`<${tag}${attributes(own(item.attributes))}${attribute("style", item.style)}>${escape(text(item.text) ?? "")}</${tag}>`);
        return { type: "extended-text", text: MARK(custom.length - 1) };
      }
      // Its own nodes the generator writes otherwise, or not; what they add, kept for their tags.
      const linked = (type === "link" || type === "extended-link" || type === "autolink") && item.isUnlinked !== true;
      if (linked) added.a.push(attributes([["title", item.title], ["style", item.style], ["class", item.className], ["onclick", item.onClick], ["download", item.download], ...own(item.customAttrs)]));
      const listed = type === "list" || type === "extended-list";
      if (listed) {
        const start = item.listType === "number" && typeof item.start === "number" && item.start !== 1 ? String(item.start) : undefined;
        added.list.push(attributes([["start", start], ["style", text(item.listStyleType) && `list-style-type: ${item.listStyleType}`], ["dir", turned]]));
      }
      const itemized = type === "listitem" || type === "extended-listitem";
      if ((itemized && typeof item.checked === "boolean") || (listed && item.listType === "check")) lost.add("its checklist's checked items, which a List doesn't hold");
      if (itemized) {
        // An item holding a nested list shows no marker (the editor's export hides it).
        const nested = Array.isArray(item.children) && item.children.some((child) => String((child as Item | undefined)?.type).includes("list"));
        const css = [ALIGNS[String(item.format)] && `text-align: ${ALIGNS[String(item.format)]}`, nested && "list-style-type: none"].filter(Boolean).join("; ");
        added.li.push(attributes([["dir", turned], ["style", css]]));
      }
      if (type === "extended-heading" || type === "heading") added.h.push(attribute("style", item.style));
      const children = Array.isArray(item.children) ? item.children.map((child) => walk(child, turned ?? around)) : [];
      // A line break last in a block (a paragraph, a heading, a list item), after its words, is drawn as an empty line:
      // the editor's export writes it twice. (A block of line breaks only is read as it is, as toDesign() writes it.)
      const broken = (child: unknown) => (child as Item | undefined)?.type === "linebreak";
      if (BLOCKS.has(type) && broken(children[children.length - 1]) && !children.every(broken)) children.push({ type: "linebreak", version: 1 });
      if (itemized) return { ...item, type: "listitem", children };
      if (type === "extended-heading") return { ...item, type: "heading", children };
      if (type === "heading-paragraph") return { ...item, type: "paragraph", isInlineTool: true, children };
      if (linked) return { ...item, type: "link", url: text(item.url) ?? "", target: text(item.target), rel: text(item.rel), children };
      if (listed) return { ...item, type: "list", children };
      // An automatic link its writer unlinked is its words (the generator writes a root's children as they are).
      if (type === "autolink") return { type: "root", children };
      if (!KNOWN.has(type)) unread.add(type);
      return { ...item, children };
    };
    let html = generateHtmlFromTextJson(JSON.stringify({ ...parsed, root: walk((parsed as Item).root, dir) }));
    const at = { a: 0, list: 0, li: 0, h: 0 };
    html = html.replace(/<(a|ul|ol|li|h[1-6])(?=[\s>])/g, (open, tag: string) => {
      const kind = tag === "a" || tag === "li" ? tag : tag[0] === "h" ? "h" : "list";
      return `${open}${added[kind][at[kind]++] ?? ""}`;
    });
    html = html.replace(/(\d+)/g, (_, i: string) => custom[Number(i)] ?? "");
    return { html: unmarked(html), ...(html.includes(TAG_START) ? { marked: html } : {}), unread: [...unread], lost: [...lost], tags };
  } catch {
    // JSON that isn't, or nested too deep to walk: as the generator reads it.
    return generated(textJson);
  }
}
