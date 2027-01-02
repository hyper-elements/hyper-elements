/** What inline styles can't do, as classes in the stylesheet: phone overrides, hiding, hover, a Row stacking on phones. */
import { HOVER, MOBILE } from "../../conditions";
import type { Insets } from "../../kinds";
import type { Json } from "../../model";
import { lineHeightPx, type ResolvedNode } from "../../resolve";
import { relativeSize, type LineHeight } from "../../kinds";
import { customPropertiesClass, rule } from "../jsx";
import { border, css, insets, length, lineHeight, mobileTextOf, px, textValue, type Declarations, type PhoneText } from "../shared/css";
import { phoneWidthInRow } from "../shared/phone-width";
import { FLEX_ALIGN } from "./layout";

const OVERRIDE: Record<string, (value: Json) => Declarations> = {
  width: (v) => [["width", length(v)]],
  maxWidth: (v) => [["max-width", length(v)]],
  padding: (v) => [["padding", insets(v)]],
  border: (v) => border(v),
  gap: (v) => [["gap", length(v)]],
  backgroundColor: (v) => [["background-color", v as string]],
  textDecoration: (v) => [["text-decoration", v as string]],
  alignSelf: (v) => [["align-self", FLEX_ALIGN[v as string]]],
};

function declarationsOf(values: Record<string, Json>): Declarations {
  const out: Declarations = [];
  for (const [key, value] of Object.entries(values)) {
    const textual = textValue(key, value);
    if (textual !== undefined) out.push([key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), textual]);
    else if (OVERRIDE[key]) out.push(...OVERRIDE[key](value));
  }
  return out;
}

/**
 * Raised or lowered text's line height on phones, where it sets one: in px of its size there (its own, or what phones
 * change above it, `above`), as it is elsewhere (Span.tsx). Undefined where it's the one written for desktop.
 */
function raisedLine(node: ResolvedNode, parent: ResolvedNode, above: PhoneText): string | undefined {
  if (node.style.verticalAlign !== "super" && node.style.verticalAlign !== "sub") return undefined;
  const height = (node.mobile?.lineHeight ?? node.style.lineHeight) as LineHeight | undefined;
  if (height === undefined || height === "normal") return undefined;
  // By a size relative to its text's, it's as written, so it follows that.
  if (relativeSize(node.mobile?.fontSize ?? node.style.fontSize) !== undefined) return node.mobile?.lineHeight !== undefined || node.mobile?.fontSize !== undefined ? lineHeight(height) : undefined;
  const line = px(lineHeightPx(height, (mobileTextOf(node, above, parent).fontSize as number | undefined) ?? node.text.fontSize));
  return node.mobile?.lineHeight === undefined && relativeSize(node.style.fontSize) === undefined && line === px(node.text.lineHeightPx) ? undefined : line;
}

/** The classes of the stylesheet's rules for the node (phone styles, hiding, hover, stacking), if any. `above`: the phone text styles above it. */
export function classesFor(node: ResolvedNode, parent: ResolvedNode, above: PhoneText, pad?: (value: Json) => Insets): string | undefined {
  const classes: string[] = [];
  // A scope's tokens, as CSS custom properties (a Grid's go on the Column it's laid out as).
  const properties = customPropertiesClass(node.customProperties);
  if (properties) classes.push(properties);
  const raised = raisedLine(node, parent, above);
  if (node.mobile || raised !== undefined) {
    const { width, ...rest } = node.mobile ?? {};
    if (raised !== undefined) rest.lineHeight = raised;
    if (pad && rest.padding !== undefined) rest.padding = pad(rest.padding);
    if (Object.keys(rest).length) classes.push(rule(MOBILE.sheet.media, `${MOBILE.sheet.selector}{${css(declarationsOf(rest), true)}}`));
    // A Divider's length is its line's.
    const line = node.type === "Divider" && node.style.padding !== undefined ? ">hr" : "";
    if (width !== undefined) classes.push(rule(MOBILE.sheet.media, `${MOBILE.sheet.selector}${line}{${css(declarationsOf({ width }), true)}}`));
    // In a Row kept side by side its flex basis wins over a width (rowPlacement), but where it's of its own size and has none.
    const own = node.style.width === undefined && (node.style.flex === "none" || node.style.flex === 0);
    const basis = own ? undefined : length(phoneWidthInRow(node, parent));
    if (basis !== undefined) classes.push(rule("phone", `&{flex:0 1 ${basis}!important}`));
  }
  classes.push(...hidingClasses(node.hidden));
  if (node.hover) classes.push(rule(HOVER.sheet.media, `${HOVER.sheet.selector}{${css(declarationsOf(node.hover), true)}}`, HOVER.sheet.level));
  if (node.type === "Row" && node.props.stackOnMobile !== false) {
    classes.push(
      rule("phone", "&{flex-direction:column!important;align-items:stretch!important}&>*{flex:0 0 auto!important;width:auto!important;max-width:100%!important;align-self:stretch!important}", "layout")
    );
  }
  return classes.length ? classes.join(" ") : undefined;
}

/** The classes that hide something on phones or on desktop. */
export function hidingClasses(hidden: ResolvedNode["hidden"]): string[] {
  const classes: string[] = [];
  if (hidden?.mobile) classes.push(rule("phone", "&{display:none!important}"));
  if (hidden?.desktop) classes.push(rule("desktop", "&{display:none!important}"));
  return classes;
}
