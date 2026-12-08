/**
 * A Document's Menu or Video in the builder: an HTML block of its markup (the builder's document mode has no menu or
 * video tool), which carries the values the builder's tool for it would hold, under `_drawnFrom`, with a hash of the
 * markup and one of those values. The builder keeps values its tools don't show, as it keeps hidden properties.
 * fromDesign() reads the block back as the Menu or Video while both are as toDesign() wrote them, and as an Html block
 * once either is changed. White space at the markup's ends isn't a change: a key in the builder's HTML field adds it
 * (Enter after the last tag), and nothing is drawn for it; nor is a line break written another way (the field writes a
 * Windows one as a plain one). Nor are the usual things a store does to a value (`comparable`): an empty one ("", an
 * empty list or object) kept as null or left out, a string's ends trimmed, its line breaks written another way. What's
 * read is the values as the design holds them, a trimmed string as trimmed. The hashes tell a change, they don't stop one: a design made by hand can carry values that aren't its
 * markup's, so what comes back is held to what a menu or video block of the builder's could give.
 */
import { merge } from "./hide";
import { problemsOf } from "./check";
import type { Design } from "./design";
import { CONTENT } from "./manifest";
import { videoParts, type Node } from "@hyper-elements/core";
import { obj, videoUrl, type Context } from "./reading";
import { HtmlDefaults } from "./tool-defaults";
import { sayUnread } from "./unread";
import type { Values } from "./values";

/** The value an HTML block carries its tool's values in. */
export const DRAWN_FROM = "_drawnFrom";

/** What an HTML block can be drawn from: a Document's Menu or Video, by its tool. */
const DRAWN: Record<string, string> = { menu: "Menu", video: "Video" };

/** Words, or none: an empty value isn't in what's read (`withoutEmpty`). */
const wordsOrNone = (value: unknown) => value === undefined || typeof value === "string";

/**
 * Whether carried values hold what the tool's reader reads a block by, as toDesign() writes it: a menu's items, each
 * with its words and its link's values (a URL, or none: a link not set yet); a video's YouTube or Vimeo URL, as the
 * video reader finds it.
 */
const READABLE: Record<string, (values: Values) => boolean> = {
  menu: (values) =>
    // No list is no items: a store can leave an empty one out, and the menu reader reads none then.
    (obj(values.menu).items === undefined || Array.isArray(obj(values.menu).items)) &&
    ((obj(values.menu).items ?? []) as unknown[]).every((item) => {
      const link = obj(item).link;
      const held = link && typeof link === "object" ? (link as Values).values : undefined;
      return wordsOrNone(obj(item).text) && !!held && typeof held === "object" && !Array.isArray(held) && wordsOrNone((held as Values).href);
    }),
  video: (values) => videoParts(videoUrl(values.video) ?? "") !== undefined,
};

/** A short hash of text (FNV-1a, 32 bits): what tells markup edited in the builder from the markup toDesign() drew. */
function hashOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** HTML's white space: a space, a tab, a line break. A no-break space isn't one: it's drawn. */
const SPACE = " \t\n\f\r";

/**
 * A text with its line breaks written one way and without the characters at its ends that `atEnd` takes. Walked from
 * each end, not matched: a design made by hand can hold any run of them, and a pattern anchored at the end starts
 * again at every one (the time a long run takes then grows with its square).
 */
function withoutEnds(given: string, atEnd: (character: string) => boolean): string {
  // A line break is one however it's written: the builder's HTML field writes a Windows one (CR LF) as LF at any key.
  const text = given.replace(/\r\n?/g, "\n");
  let start = 0;
  let end = text.length;
  while (start < end && atEnd(text[start])) start++;
  while (end > start && atEnd(text[end - 1])) end--;
  return text.slice(start, end);
}

/** Markup without the white space at its ends, which draws nothing there: what's hashed of a block's markup. */
const withoutEndSpace = (html: string): string => withoutEnds(html, (character) => SPACE.includes(character));

/** A value with every object's keys in order: its JSON is then the same however a store orders them (a database's JSON column sorts them). */
const inOrder = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(inOrder) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, inOrder((value as Values)[key])])) : value;

/** An empty value: none, null, "", or a list or an object with nothing in it. A store can keep one as another, or leave it out, and the builder's readers read them alike. */
const isEmpty = (value: unknown) => value === undefined || value === null || value === "" || (typeof value === "object" && Object.keys(value).length === 0);

/**
 * A value without its empty ones: an object's are left out, and a list's are null, so the rest keep their places; a
 * list or an object left with nothing is empty itself. What's compared and what's read of what a block carries, so a
 * store's own way with an empty value changes neither: "" kept as null (a framework's default for what a form sends),
 * or left out, as an empty list is by a store that keeps none.
 */
const withoutEmpty = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map((held) => kept(held) ?? null);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, held]) => [key, kept(held)] as const)
      .filter(([, held]) => held !== undefined)
  );
};

/** A value without its empty ones, or none where it's empty then. */
const kept = (value: unknown): unknown => {
  const held = withoutEmpty(value);
  return isEmpty(held) ? undefined : held;
};

/** What a backend that trims a request's strings takes off their ends: white space, and with it a zero-width space, a left-to-right mark and a NUL (Laravel's TrimStrings). */
const TRIMMED = /[\s\u200b\u200e\0]/;

/**
 * A value as it's compared: each string without what a store may change of it and the builder's readers read alike,
 * the white space at its ends and how its line breaks are written. Only compared: what's read is the string as held.
 */
const comparable = (value: unknown): unknown =>
  typeof value === "string"
    ? withoutEnds(value, (character) => TRIMMED.test(character))
    : Array.isArray(value)
      ? value.map(comparable)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([key, held]) => [key, comparable(held)]))
        : value;

/** Deeper than a tool's values go by far (a menu's are six levels, down to an item's link's own): values nested deeper aren't toDesign()'s. */
const DEEPEST = 16;

/** Whether a value holds objects nested more than `levels` deep, walked no deeper than that. */
const deeper = (value: unknown, levels: number): boolean => !!value && typeof value === "object" && (levels === 0 || Object.values(value).some((held) => deeper(held, levels - 1)));

/**
 * A hash of the values a block carries for its tool, as they're compared and without the empty ones, in one order:
 * what tells values changed since toDesign() wrote them, whatever a store did that the readers read alike. (Values
 * nested too deep to be a tool's aren't walked: a block read is checked for them first.)
 */
const valuesHash = (tool: string, values: Values): string => hashOf(JSON.stringify([tool, inOrder(withoutEmpty(comparable(values)))]));

/** A block's values but those every block has (its place's spacing, its id, its hiding): its tool's own, phone ones too. */
const toolsOwn = (values: Values): Values => Object.fromEntries(Object.entries(values).filter(([key]) => key === "_override" || !CONTENT.includes(key)));

/** What an HTML block of `html` carries for the tool it's drawn from: the tool's own values, the rest being the block's. */
export function drawnFrom(tool: "menu" | "video", values: Values, html: string): Values {
  const own = toolsOwn(values);
  return { [DRAWN_FROM]: { tool, values: own, htmlHash: hashOf(withoutEndSpace(html)), valuesHash: valuesHash(tool, own) } };
}

/**
 * A design, just written, with each such block's hash of what it carries taken of those values as the design holds
 * them: the last step of writing one. What's added to every block's values once they're all written (a font's
 * stylesheet, fonts.ts) is added to the carried ones too, after the hash taken with the block.
 */
export function withValuesHashes(design: Design): Design {
  for (const row of [...(design.body.headers ?? []), ...design.body.rows, ...(design.body.footers ?? [])])
    for (const column of row.columns)
      for (const content of column.contents) {
        const drawn = content.values[DRAWN_FROM] as { tool: string; values: Values; valuesHash?: string } | undefined;
        if (drawn) drawn.valuesHash = valuesHash(drawn.tool, drawn.values);
      }
  return design;
}

/** A block's tool read from its values, in a context: a tool's reader (blocks.ts). */
export type ReadTool = (tool: string, values: Values, context: Context) => Node[];

/**
 * An HTML block read back as the Menu or Video it's drawn from, by its tool's reader: from the values it carries and
 * its own (its spacing, id and hiding as the builder holds them now), while its markup and what it carries are as
 * toDesign() wrote them. As it went or not at all: none, and said, where the markup was edited, or what it carries
 * isn't what toDesign() writes (changed since, or values the reader leaves something out of, or one the template's
 * check would leave out); the block is read as an Html block then.
 */
export function readDrawnFrom(values: Values, context: Context, read: ReadTool): Node[] | undefined {
  const given = values[DRAWN_FROM];
  if (given === undefined) return undefined;
  const notWritten = () => context.say(`its ${DRAWN_FROM} isn't one toDesign() writes: read as an Html block`);
  const { tool, values: held, htmlHash, valuesHash: heldHash } = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as Values;
  // What's read of what it carries is its tool's own, without its empty values, and so is what's hashed. None of
  // values nested too deep to be a tool's, which aren't walked: a design made by hand can hold any.
  const own = held && typeof held === "object" && !Array.isArray(held) ? toolsOwn(held as Values) : undefined;
  const carried = own && !deeper(own, DEEPEST) ? (withoutEmpty(own) as Values) : undefined;
  if (typeof tool !== "string" || !Object.hasOwn(DRAWN, tool) || !carried || typeof htmlHash !== "string" || typeof heldHash !== "string" || heldHash !== valuesHash(tool, carried) || !READABLE[tool](carried)) {
    notWritten();
    return undefined;
  }
  if (typeof values.html !== "string" || hashOf(withoutEndSpace(values.html)) !== htmlHash) {
    context.say(`its markup, drawn for a ${DRAWN[tool]}, was edited: read as an Html block`);
    return undefined;
  }
  // The reader leaves nothing out of the values toDesign() writes: of carried values it says it leaves something out of
  // (a menu item's link it can't read, a hidden property that doesn't parse), or that the template's check would (a
  // menu item's words too long), the markup is what went. What it only notes doesn't count (an email service's tag in a
  // menu item's words, an item whose link isn't set yet). They're read alone here: what the block holds for itself (a
  // padding or an id an editor user gave it) is the block's, and is checked with the rest of the template.
  const left: string[] = [];
  const alone = read(tool, carried, { ...context, say: (message) => left.push(message), note: () => {} });
  if (left.length || !alone.length || alone.some((node) => problemsOf(node).length)) {
    notWritten();
    return undefined;
  }
  const nodes = read(tool, merge(carried, Object.fromEntries(Object.entries(values).filter(([key]) => CONTENT.includes(key)))), context);
  // What else the block holds isn't read: said, as of any HTML block.
  sayUnread("html", Object.fromEntries(Object.entries(values).filter(([key]) => !CONTENT.includes(key))), HtmlDefaults, context.say);
  return nodes;
}
