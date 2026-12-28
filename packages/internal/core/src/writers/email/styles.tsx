/**
 * Email styles: text as every client needs it (on the element with the text,
 * line heights in px), phone text styles inherited down to the text, and
 * hiding on phones or desktop.
 */
import { lineHeightPx, type ResolvedNode } from "../../resolve";
import { relativeSize } from "../../kinds";
import type { Json } from "../../model";
import { Fragment, h, raw, rule, type Html, type Style } from "../jsx";
import { escapeText, fontFamily, px, textDeclarations, textValue, type Declarations } from "../shared/css";

/** Text styles a phone override changes, inherited down to the text that doesn't set them itself. */
export type MobileText = Record<string, Json>;
const TEXT_KEYS = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform"];

/** Hidden on phones: a class. Hidden on desktop: inline, and shown on phones by a class (`display` is how it shows). */
export function hiding(node: Pick<ResolvedNode, "hidden">, display: string): { class?: string; style: Style } {
  if (node.hidden?.mobile) return { class: rule("hiding", "&{display:none!important}"), style: {} };
  if (node.hidden?.desktop) return { class: rule("hiding", `&{display:${display}!important}`), style: { display: "none" } };
  return { style: {} };
}

/** The phone text styles of a node's own text: its own overrides, and its parents' where it doesn't set the style itself. */
export function mobileTextOf(node: ResolvedNode, inherited: MobileText, parentSize?: number): MobileText {
  const out: MobileText = {};
  for (const key of TEXT_KEYS) if (inherited[key] !== undefined && node.style[key] === undefined) out[key] = inherited[key];
  for (const key of TEXT_KEYS) if (node.mobile?.[key] !== undefined) out[key] = node.mobile[key];
  // A size relative to the text around it, in px: of that text's phone size (its own phone size relative to its desktop
  // one, where the text has none). A desktop size relative to text with no phone size has none.
  const own = relativeSize(node.mobile?.fontSize);
  const desktop = relativeSize(node.style.fontSize);
  const around = inherited.fontSize as number | undefined;
  if (own !== undefined && parentSize !== undefined) out.fontSize = round((around ?? parentSize) * own);
  else if (node.mobile?.fontSize === undefined && desktop !== undefined && around !== undefined) out.fontSize = round(around * desktop);
  return out;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Text as `white-space: pre-wrap` shows it, for every client (classic Outlook reads no white-space): each space a
 * browser would collapse a non-breaking one, and each line break a <br>. A tab stays one, which a client that reads
 * white-space shows (another shows a space).
 */
export function asWritten(text: string): Html {
  const lines = text.split(/\r\n|\r|\n/);
  return Fragment({ children: lines.map((line, i) => [i ? h("br", null) : null, raw(escapeText(line).replace(/ (?=[ \t])|^ | $/g, "&nbsp;"))]) });
}

/** Phone text styles as CSS; the line height in px, as inline, so a larger size gets a taller line. */
export function phoneText(node: ResolvedNode, mobile: MobileText): Declarations {
  const out: Declarations = [];
  for (const [key, value] of Object.entries(mobile)) {
    if (key === "lineHeight") continue;
    const written = textValue(key, value);
    if (written !== undefined) out.push([key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), written]);
  }
  // A font's own line height goes with its size: it's only written over another.
  if (mobile.lineHeight === "normal" && (node.text.lineHeight !== "normal" || node.mobile?.lineHeight === "normal")) out.push(["line-height", "normal"]);
  if ((mobile.fontSize !== undefined || mobile.lineHeight !== undefined) && (mobile.lineHeight ?? node.text.lineHeight) !== "normal") {
    const size = (mobile.fontSize as number | undefined) ?? node.text.fontSize;
    out.push(["line-height", px(lineHeightPx((mobile.lineHeight as never) ?? node.text.lineHeight, size))]);
  }
  return out;
}

/**
 * All of a node's text styles: every client gets them on the element with the
 * text, as Outlook doesn't carry styles down through tables. The line height
 * in px, exactly.
 */
export function fullText(node: ResolvedNode, { weight = false, align = true } = {}): Style {
  const { text } = node;
  return {
    color: text.color,
    fontFamily: fontFamily(text.fontFamily),
    fontSize: text.fontSize,
    fontWeight: weight || text.fontWeight !== 400 ? text.fontWeight : undefined,
    fontStyle: text.fontStyle === "italic" ? "italic" : undefined,
    // A font's own ("normal") is what a line has with none written.
    lineHeight: text.lineHeight === "normal" ? undefined : px(text.lineHeightPx),
    msoLineHeightRule: text.lineHeight === "normal" ? undefined : "exactly",
    letterSpacing: text.letterSpacing || undefined,
    textAlign: align ? text.textAlign : undefined,
    textTransform: text.textTransform !== "none" ? text.textTransform : undefined,
  };
}

/** Text inside text: only what differs from its parent, and its line height in px where its size changes it, or it's its own (its parent's may be another on phones). */
export function runText(node: ResolvedNode, parent: ResolvedNode, always: Array<"color"> = []): Declarations {
  const out = textDeclarations(node.text, parent.text, always).filter(([property]) => property !== "line-height");
  if (node.style.lineHeight !== undefined || node.text.lineHeightPx !== parent.text.lineHeightPx) out.push(["line-height", px(node.text.lineHeightPx)]);
  return out;
}
