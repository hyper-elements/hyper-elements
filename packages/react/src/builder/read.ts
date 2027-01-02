/**
 * The builder's design JSON as a template in the new components, from its values alone: the body is the root (the
 * builder's display mode), with its rows (rows.ts) in it, a Document's header and footer around them. Malformed JSON
 * never throws: what can't be read is left out and said.
 */
import { fontFaces, isFontStylesheet, isFontWeightNumber, type Child, type FontEntry, type Json, type Node } from "@hyper-elements/core";
import { BodyDefaults, PageMargins } from "./tool-defaults";
import { bodyFont, color, fontWeight, px, serviceTag, type Sides, type Values } from "./read-values";
import type { Context } from "./blocks";
import { familyKey } from "./fonts";
import { readHidden } from "./hide";
import { designIds, withRenamedLinks } from "./ids";
import { withoutMalformed } from "./malformed";
import { note } from "./report";
import { readRow } from "./rows";
import { sayUnread } from "./unread";
import { firstFamily } from "./values";

export type DisplayMode = "email" | "web" | "document";

const obj = (value: unknown): Values => (value && typeof value === "object" && !Array.isArray(value) ? (value as Values) : {});
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? Array.from(value) : []);
const defined = (record: Record<string, Json | undefined>) => Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined)) as Record<string, Json>;
/** The strings in a design's value, so many levels down at most: malformed JSON can be any depth. */
const wordsIn = (value: unknown, depth: number): string[] => (typeof value === "string" ? [value] : depth > 0 && value && typeof value === "object" ? Object.values(value).flatMap((held) => wordsIn(held, depth - 1)) : []);
const ROOTS: Record<DisplayMode, string> = { email: "Email", web: "Page", document: "Document" };
/** The page sizes a Document takes. */
const SIZES = new Set(["A3", "A4", "A5", "Letter", "Legal", "Tabloid"]);

export function readDesign(given: unknown, displayMode: DisplayMode | undefined, report: string[], toSafeHtml?: (html: string) => string): Node {
  const design = withoutMalformed(given, report);
  const ids = designIds(obj(design), report);
  const body = obj(obj(design).body);
  if (!Object.keys(body).length) report.push("the design has no body: an empty template");
  // A value the body doesn't have is the builder's default, as it gives it.
  const values = { ...BodyDefaults, ...obj(body.values) } as Values;
  const rowsOf = (key: string) => {
    if (body[key] !== undefined && !Array.isArray(body[key])) report.push(`body.${key} isn't a list of rows: left out`);
    return arr(body[key]);
  };
  const rows = rowsOf("rows");
  const headers = rowsOf("headers");
  const footers = rowsOf("footers");
  // A design made in the builder with no mode given is an Email, or a Document where it has a document's parts.
  const breaks = rows.some((row) => arr(obj(row).columns).some((column) => arr(obj(column).contents).some((content) => obj(content).type === "page_break")));
  const mode: DisplayMode = displayMode && Object.hasOwn(ROOTS, displayMode) ? displayMode : headers.length || footers.length || breaks ? "document" : "email";
  const root = rootOf(mode, values, (message, code, field) => note(report, "body", message, code, field));
  sayUnread("body", obj(body.values), undefined, (message, code, field) => note(report, "body", message, code, field));
  const context = (where: string): Context => ({
    inherited: { color: (root.style?.color as string | undefined) ?? "#000000", fontFamily: (root.style?.fontFamily as string | undefined) ?? "Arial, Helvetica, sans-serif", fontWeight: (root.style?.fontWeight as number | undefined) ?? 400 },
    mode,
    dir: (root.props?.dir as string | undefined) ?? "ltr",
    safe: (html) => (toSafeHtml ? toSafeHtml(html) : html),
    document: mode === "document",
    say: (message, code, field) => note(report, where, message, code, field),
    id: ids.of,
  });
  const children: Child[] = [];
  const place = (list: unknown[], part: string) => list.flatMap((row, r) => readRow(obj(row), `${part}[${r}]`, { context, body: values, document: mode === "document", part: mode === "document" && part !== "rows" }));
  if (mode === "document") {
    const header = place(headers, "headers");
    if (header.length) children.push({ type: "PageHeader", children: header.filter((c) => c.type !== "PageBreak") });
    children.push(...place(rows, "rows"));
    const footer = place(footers, "footers");
    if (footer.length) children.push({ type: "PageFooter", children: footer.filter((c) => c.type !== "PageBreak") });
  } else {
    // Elsewhere the builder draws them as rows, above and below the others.
    children.push(...place(headers, "headers"), ...place(rows, "rows"), ...place(footers, "footers"));
  }
  const all = [...rows, ...headers, ...footers];
  // An older design says it here, which the builder moves to its phone and desktop values when it opens one.
  const items = all.flatMap((row) => [row, ...arr(obj(row).columns).flatMap((column) => [column, ...arr(obj(column).contents)])]).map((item) => obj(obj(item).values));
  if (items.some((held) => held.hideMobile === true || held.hideDesktop === true)) report.push("body: what it hides on phones or on desktop is written as an older design's, which the builder moves when it opens one: left out, so it shows. Open it in the builder and save it first");
  // A web font the builder loads from a stylesheet (a Google Fonts URL): keep https: URLs on the root's `fonts` without
  // fetching them, and skip families the root already declares (as font files, or the same family + URL pair).
  const rootFonts = arr(root.props?.fonts) as FontEntry[];
  const ownFileFamilies = new Set<string>();
  const seenStylesheets = new Map<string, number>();
  for (const [index, entry] of rootFonts.entries()) {
    const key = familyKey(entry.family);
    if (isFontStylesheet(entry)) seenStylesheets.set(`${key}\0${entry.stylesheet}`, index);
    else ownFileFamilies.add(key);
  }
  const fontList = fontFaces();
  // (A table's header, content and footer each have a font of their own. The table's own `fontFamily`, which toDesign()
  // writes for builders before 1.547.0, names no font: it only carries their weights.)
  const fontsOf = (held: Values) => [held.fontFamily, held.headerFontFamily, held.contentFontFamily, held.footerFontFamily].map(obj);
  const named = (family: Values) => (family.label ?? family.value) !== undefined;
  const leftOutFonts: string[] = [];
  for (const font of [values, ...items].flatMap(fontsOf)) {
    if (typeof font.url !== "string" || !font.url || !named(font)) continue;
    const family = font.value === undefined && typeof font.label === "string" ? font.label.trim() : firstFamily(bodyFont(font) ?? "").trim();
    const key = familyKey(family);
    if (ownFileFamilies.has(key)) continue;
    const url = font.url.trim();
    const stylesheetKey = `${key}\0${url}`;
    const weights = arr(font.weights).filter(isFontWeightNumber);
    const index = seenStylesheets.get(stylesheetKey);
    if (index !== undefined) {
      const entry = rootFonts[index];
      if (weights.length && isFontStylesheet(entry)) {
        rootFonts[index] = { ...entry, weights: [...new Set([...(entry.weights ?? []), ...weights])].sort((a, b) => a - b) };
      }
      continue;
    }
    const parsed = fontList.parse([{ family, stylesheet: url, weights: weights.length ? weights : undefined }]);
    if (parsed.ok) {
      seenStylesheets.set(stylesheetKey, rootFonts.length);
      rootFonts.push(parsed.value[0]);
      continue;
    }
    const shown = String(font.label ?? font.value);
    if (!leftOutFonts.includes(shown)) leftOutFonts.push(shown);
  }
  if (rootFonts.length) root.props = { ...root.props, fonts: rootFonts };
  if (leftOutFonts.length) {
    report.push(`body: ${leftOutFonts.join(", ")}: web fonts with a stylesheet URL Elements can't keep (only https: stylesheet URLs and valid family names are kept): left out, so text shows in the next font of its stack`);
  }
  const tags = [...new Set(wordsIn(all, 12).flatMap((text) => [...text.matchAll(/\[\[\s*[\w.-]+\s*\]\]/g)].map((match) => match[0])))];
  if (tags.length) note(report, "body", `${tags.join(", ")}: design tags are filled in by the builder, from what it's given: written as they are`, "builder/written-otherwise");
  // The body's id is the root's, which it writes on the email's or page's own box.
  const id = ids.of(obj(body.values));
  const read = ids.settled({ ...(id ? { id } : {}), ...root, children });
  ids.unheld(read);
  return withRenamedLinks(read, ids.links(read));
}

/** The root, from the body's values. */
function rootOf(mode: DisplayMode, values: Values, say: Context["say"]): Node {
  const type = ROOTS[mode];
  const hidden = readHidden("body", type, values, say);
  const props: Record<string, Json | undefined> = {};
  if (mode === "email" || mode === "web") {
    const width = px(values.contentWidth);
    props.width = width !== undefined && width !== (mode === "email" ? 600 : 1200) && width >= 200 ? width : undefined;
    if (width !== undefined && width < 200) say(`a content width of ${width}px is narrower than a root's least, 200px: left out`, undefined, "contentWidth");
  }
  if (mode === "email" && typeof values.preheaderText === "string" && values.preheaderText.trim()) props.previewText = values.preheaderText;
  // The builder's accessibility title, which its export writes as the page's <title>.
  if (typeof values.accessibilityTitle === "string" && values.accessibilityTitle.trim()) props.title = values.accessibilityTitle;
  if (mode === "email" && typeof values.preheaderText === "string" && serviceTag(values.preheaderText)) say("its preview text has an email service's tag, which the builder's exporters keep as written and Elements writes escaped: the service won't fill it in", "builder/written-otherwise", "preheaderText");
  if (["ltr", "rtl", "auto"].includes(values.textDirection)) props.dir = values.textDirection;
  if (mode === "document") {
    if (SIZES.has(values.documentSize) && values.documentSize !== "A4") props.size = values.documentSize;
    if (values.documentOrientation === "landscape") props.orientation = "landscape";
    // One margin for every side (the builder's preset for the size where it's "auto"), or the template's own sides.
    const preset = SIZES.has(values.documentSize) ? PageMargins[values.documentSize] : PageMargins.A4;
    const one = values.documentMargin === "auto" || values.documentMargin === undefined ? preset : px(values.documentMargin);
    const own = hidden.props.margin as Sides | undefined;
    const margin = own && one === Math.max(own.top, own.right, own.bottom, own.left) ? own : one !== undefined ? { top: one, right: one, bottom: one, left: one } : undefined;
    props.margin = margin && !(margin.top === 48 && margin.right === 48 && margin.bottom === 48 && margin.left === 48) ? margin : undefined;
  }
  const { margin: _margin, ...rest } = hidden.props;
  const stack = bodyFont(values.fontFamily);
  const style = defined({
    backgroundColor: color(values.backgroundColor),
    color: typeof values.textColor === "string" && values.textColor && values.textColor.toLowerCase() !== "#000000" ? values.textColor : undefined,
    fontFamily: stack !== "Arial, Helvetica, sans-serif" ? stack : undefined,
    fontWeight: fontWeight(values.fontWeight) !== 400 ? fontWeight(values.fontWeight) : undefined,
  });
  const node: Node = { type };
  const allProps = defined({ ...props, ...rest });
  if (Object.keys(allProps).length) node.props = allProps;
  if (Object.keys(style).length) node.style = style;
  return node;
}
