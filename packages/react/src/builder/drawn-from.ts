/**
 * A Document's Menu or Video in the builder: an HTML block of its markup (the builder's document mode has no menu or
 * video tool), which carries the values the builder's tool for it would hold, under `_drawnFrom`, with a hash of the
 * markup. The builder keeps values its tools don't show, as it keeps hidden properties. fromDesign() reads the block
 * back as the Menu or Video while its markup is the one toDesign() drew, and as an Html block once it's edited.
 */
import { merge } from "./hide";
import { problemsOf } from "./check";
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

/**
 * Whether carried values hold what the tool's reader reads a block by, as toDesign() writes it: a menu's items, each
 * with its words and its link (one with no URL too: a link not set yet); a video's YouTube or Vimeo URL, as the video
 * reader finds it.
 */
const READABLE: Record<string, (values: Values) => boolean> = {
  menu: (values) =>
    Array.isArray(obj(values.menu).items) && (obj(values.menu).items as unknown[]).every((item) => typeof obj(item).text === "string" && typeof obj(obj(obj(item).link).values).href === "string"),
  video: (values) => videoParts(videoUrl(values.video) ?? "") !== undefined,
};

/** A short hash of markup (FNV-1a, 32 bits): what tells markup edited in the builder from the markup toDesign() drew. */
export function markupHash(html: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) hash = Math.imul(hash ^ html.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A block's values but those every block has (its place's spacing, its id, its hiding): its tool's own, phone ones too. */
const toolsOwn = (values: Values): Values => Object.fromEntries(Object.entries(values).filter(([key]) => key === "_override" || !CONTENT.includes(key)));

/** What an HTML block of `html` carries for the tool it's drawn from: the tool's own values, the rest being the block's. */
export function drawnFrom(tool: "menu" | "video", values: Values, html: string): Values {
  return { [DRAWN_FROM]: { tool, values: toolsOwn(values), htmlHash: markupHash(html) } };
}

/** A block's tool read from its values, in a context: a tool's reader (blocks.ts). */
export type ReadTool = (tool: string, values: Values, context: Context) => Node[];

/**
 * An HTML block read back as the Menu or Video it's drawn from, by its tool's reader: from the values it carries and
 * its own (its spacing, id and hiding as the builder holds them now), while its markup is the one toDesign() drew. As
 * it went or not at all: none, and said, where the markup was edited, or what it carries isn't what toDesign() writes
 * (values the reader has anything to say of, or one the template's check would leave out); the block is read as an
 * Html block then.
 */
export function readDrawnFrom(values: Values, context: Context, read: ReadTool): Node[] | undefined {
  const given = values[DRAWN_FROM];
  if (given === undefined) return undefined;
  const notWritten = () => context.say(`its ${DRAWN_FROM} isn't one toDesign() writes: read as an Html block`);
  const { tool, values: own, htmlHash } = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as Values;
  if (typeof tool !== "string" || !Object.hasOwn(DRAWN, tool) || !own || typeof own !== "object" || Array.isArray(own) || !READABLE[tool](own as Values) || typeof htmlHash !== "string") {
    notWritten();
    return undefined;
  }
  if (typeof values.html !== "string" || markupHash(values.html) !== htmlHash) {
    context.say(`its markup, drawn for a ${DRAWN[tool]}, was edited: read as an Html block`);
    return undefined;
  }
  // The reader leaves nothing out of the values toDesign() writes: of carried values it says it leaves something out of
  // (a menu item's link it can't read, a hidden property that doesn't parse), or that the template's check would (a
  // menu item's words too long), the markup is what went. What it only notes doesn't count (an email service's tag in a
  // menu item's words, an item whose link isn't set yet). They're read alone here: what the block holds for itself (a
  // padding or an id an editor user gave it) is the block's, and is checked with the rest of the template.
  const carried = toolsOwn(own as Values);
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
