/**
 * Email styles: text as every client needs it (on the element with the text,
 * line heights in px), phone text styles inherited down to the text, and
 * hiding on phones or desktop.
 */
import { lineHeightPx, type ResolvedNode } from "../../resolve";
import type { Json } from "../../model";
import { rule, type Style } from "../jsx";
import { fontFamily, px, textDeclarations, textValue, type Declarations } from "../shared/css";

/** Text styles a phone override changes, inherited down to the text that doesn't set them itself. */
export type MobileText = Record<string, Json>;
const TEXT_KEYS = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform"];

/** Hidden on phones: a class. Hidden on desktop: inline, and shown on phones by a class (`display` is how it shows). */
export function hiding(node: Pick<ResolvedNode, "hidden">, display: string): { class?: string; style: Style } {
  if (node.hidden?.mobile) return { class: rule("hiding", "&{display:none!important}"), style: {} };
  if (node.hidden?.desktop) return { class: rule("hiding", `&{display:${display}!important}`), style: { display: "none" } };
  return { style: {} };
}

/**
 * The phone text styles of a node's own text: its own overrides, and its parents' where it doesn't set the style itself.
 * A run's (`inside` its parent's text) size that's its parent's too isn't written, so it has its parent's on phones.
 */
export function mobileTextOf(node: ResolvedNode, inherited: MobileText, inside?: ResolvedNode): MobileText {
  const out: MobileText = {};
  const inherits = (key: string) => node.style[key] === undefined || (key === "fontSize" && inside?.text.fontSize === node.text.fontSize);
  for (const key of TEXT_KEYS) if (inherited[key] !== undefined && inherits(key)) out[key] = inherited[key];
  for (const key of TEXT_KEYS) if (node.mobile?.[key] !== undefined) out[key] = node.mobile[key];
  return out;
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

/** The line height a node's text has on phones, with its phone text styles. */
function phoneLine(node: ResolvedNode, mobile: MobileText): string {
  const height = (mobile.lineHeight as typeof node.text.lineHeight | undefined) ?? node.text.lineHeight;
  return height === "normal" ? "normal" : px(lineHeightPx(height, (mobile.fontSize as number | undefined) ?? node.text.fontSize))!;
}

/** Whether a run's line height is written: another than its parent's, or its own where its parent, raised or lowered, has none. */
const writesLine = (node: ResolvedNode, parent: ResolvedNode): boolean =>
  node.text.lineHeightPx !== parent.text.lineHeightPx ||
  (node.style.lineHeight !== undefined && parent.style.lineHeight === undefined && (parent.style.verticalAlign === "super" || parent.style.verticalAlign === "sub"));

/**
 * Phone text styles of text inside text, `own` its own and `mobile` with its parents'. CSS carries the rest down to it,
 * but a line height in px as its parent's: its own is written where that, or the one written for desktop, isn't it.
 */
export function phoneRun(node: ResolvedNode, own: MobileText, mobile: MobileText, parent: ResolvedNode, parentMobile: MobileText): Declarations {
  const out = phoneText(node, own).filter(([property]) => property !== "line-height");
  const sets = (styles: MobileText) => styles.fontSize !== undefined || styles.lineHeight !== undefined;
  if (!sets(mobile) && !sets(parentMobile)) return out;
  const line = phoneLine(node, mobile);
  const written = writesLine(node, parent) ? px(node.text.lineHeightPx) : phoneLine(parent, parentMobile);
  if (line !== written || (line === "normal" ? own.lineHeight === "normal" : sets(own))) out.push(["line-height", line]);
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

/** Text inside text: only what differs from its parent, and its line height in px where that's another. */
export function runText(node: ResolvedNode, parent: ResolvedNode, always: Array<"color"> = []): Declarations {
  const out = textDeclarations(node.text, parent.text, always).filter(([property]) => property !== "line-height");
  if (writesLine(node, parent)) out.push(["line-height", px(node.text.lineHeightPx)]);
  return out;
}
