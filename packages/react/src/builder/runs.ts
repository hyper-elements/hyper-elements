/**
 * A text block's runs as the HTML the builder's text tools hold (a heading's, a text's, a button's `text`): words,
 * `<span>` with a run's style, `<sup>`/`<sub>`, `<a>` with its href, target, title and label, `<br>`, merge tags as
 * `{{name}}`. A Text's and a List's are its rich text (`textJson`), what its editor saves, each run a text node
 * in its style. What neither can hold (a link's hover) is said in `lost`.
 */
import { linkParts, relativeSize, type Json, type LinkValue, type Node } from "@hyper-elements/core";
import { MERGE_TAG_NAME, TYPED_TAG } from "./text-json";
import { cssLineHeight, cssPx } from "./values";

/** Whether a node holds an Image anywhere in it (a linked one too). */
export const holdsImage = (node: Node): boolean => (node.children ?? []).some((child) => typeof child !== "string" && (child.type === "Image" || holdsImage(child)));

/** Whether a node, or anything in it, is hidden on phones or on desktops. */
export const hides = (node: Node): boolean => Boolean(node.hidden?.mobile || node.hidden?.desktop) || (node.children ?? []).some((child) => typeof child !== "string" && hides(child));

/**
 * Whether part of a block's text (words, a link, a list item) is hidden on phones or on desktops. The builder's rich
 * text has no hiding for part of a text, so a block holding one is an HTML block, which draws it exactly.
 */
export const hidesPart = (node: Node): boolean => (node.children ?? []).some((child) => typeof child !== "string" && hides(child));

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** CSS of a run's style, in the properties a Span or a Link takes (a Span's line height too). */
const CSS: Record<string, string> = {
  color: "color",
  backgroundColor: "background-color",
  fontWeight: "font-weight",
  fontStyle: "font-style",
  textDecoration: "text-decoration",
  textTransform: "text-transform",
  fontSize: "font-size",
  letterSpacing: "letter-spacing",
  fontFamily: "font-family",
  lineHeight: "line-height",
  textShadow: "text-shadow",
  whiteSpace: "white-space",
};

function runCss(style: Record<string, Json> | undefined, escaped: (value: string) => string = escapeHtml): string {
  const out: string[] = [];
  for (const [key, value] of Object.entries(style ?? {})) {
    if (value === undefined || value === null || !CSS[key]) continue;
    // (A Span's size in em or %, as it's given.)
    const written = (key === "fontSize" && typeof value === "number") || key === "letterSpacing" ? cssPx(Number(value)) : key === "fontFamily" ? String(value).replace(/"/g, "'") : key === "lineHeight" ? cssLineHeight(value) : String(value);
    out.push(`${CSS[key]}:${escaped(written)}`);
  }
  return out.join(";");
}

/** What a node inside a block's text has that the builder's rich text holds for none (its phone styles, its id), in `lost`. */
export function sayUnheld(node: Node, what: string, lost: string[]): void {
  if (Object.keys(node.mobile ?? {}).length) lost.push(`phone styles on ${what}`);
  if (node.id) lost.push(`id on ${what}`);
}

/** A node's runs as HTML; what it can't hold goes in `lost` ("a link's hover"). */
export function runsHtml(node: Node, lost: string[] = []): string {
  return (node.children ?? [])
    .map((child) => {
      if (typeof child === "string") return escapeHtml(child);
      sayUnheld(child, "part of its text", lost);
      if (child.type === "Link" && child.props?.attrs) lost.push("other attributes on a link");
      const css = runCss(child.style);
      const style = css ? ` style="${css}"` : "";
      switch (child.type) {
        case "LineBreak":
          return "<br>";
        case "MergeTag":
          // A heading's or a button's text, written as markup: its name, or its tag as text (read back as one where
          // it's a {{ … }}).
          if (child.props?.label !== undefined || child.props?.sample !== undefined) lost.push("merge tag's label or sample in a heading or a button");
          if (typeof child.props?.tag === "string") {
            if (!child.props.tag.trimStart().startsWith("{{")) lost.push("merge tag in another syntax than {{ }} in a heading or a button, which is its text there");
            return escapeHtml(child.props.tag);
          }
          return `{{${escapeHtml(String(child.props?.name ?? ""))}}}`;
        case "PageNumber":
          // The builder has no page numbers: its tokens in their place, read back as them in a Document.
          return child.props?.total ? "{{page_count}}" : "{{page_number}}";
        case "Link": {
          if (child.hover && Object.keys(child.hover).length) lost.push("a link's hover");
          const { href, target } = linkParts(child.props?.href as LinkValue);
          const attributes = [`href="${escapeHtml(href)}"`, target ? `target="${target}"` : "", ...(["title", "aria-label"] as const).map((name) => (typeof child.props?.[name] === "string" ? `${name}="${escapeHtml(String(child.props[name]))}"` : ""))].filter(Boolean);
          return `<a ${attributes.join(" ")}${style}>${runsHtml(child, lost)}</a>`;
        }
        default: {
          const attributes = Object.entries((child.props?.attrs ?? {}) as Record<string, string>).map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join("");
          const inner = `<span${attributes}${style}>${runsHtml(child, lost)}</span>`;
          if (attributes && (child.style?.verticalAlign === "super" || child.style?.verticalAlign === "sub")) lost.push("other attributes on a superscript or a subscript");
          const raised = child.style?.verticalAlign;
          const { verticalAlign: _, ...rest } = child.style ?? {};
          const plain = runCss(rest);
          if (raised === "super" || raised === "sub") {
            const tag = raised === "super" ? "sup" : "sub";
            return `<${tag}>${plain ? `<span style="${plain}">${runsHtml(child, lost)}</span>` : runsHtml(child, lost)}</${tag}>`;
          }
          return inner;
        }
      }
    })
    .join("");
}

type Item = Record<string, Json | undefined>;

/** Lexical's bitmask for a raised run. */
const RAISED: Record<string, number> = { sub: 32, super: 64 };
const RAISED_FORMATS = 32 | 64;
const unescaped = (value: string) => value;
/**
 * Two styles as one: where both set something, the second's, as an inner style's is over an outer's; an underline and a
 * strike, both, as a browser draws both. A size in em or % is of the outer's: the two multiplied, in the outer's unit.
 */
const within = (outer: string, inner: string) => {
  const declared = new Map<string, string>();
  for (const declaration of `${outer};${inner}`.split(";").filter(Boolean)) {
    const [name, value] = [declaration.slice(0, declaration.indexOf(":")), declaration.slice(declaration.indexOf(":") + 1)];
    const around = declared.get(name);
    const lines = name === "text-decoration" ? `${around} ${value}` : "";
    const both = /underline/.test(lines) && /line-through/.test(lines) && value !== "none";
    declared.set(name, both ? "underline line-through" : name === "font-size" && around !== undefined ? sizeIn(around, value) : value);
  }
  return [...declared].map(([name, value]) => `${name}:${value}`).join(";");
};
/** A font size (CSS) inside text of another. */
const sizeIn = (outer: string, inner: string): string => {
  const factor = relativeSize(inner);
  // (px as Elements works them out, to 2 decimals.)
  return factor === undefined ? inner : outer.replace(/^[\d.]+/, (size) => String(relativeSize(outer) === undefined ? Math.round(Number(size) * factor * 100) / 100 : Number((Number(size) * factor).toFixed(4))));
};
const textItem = (text: string, style: string, format: number): Item => ({ type: "extended-text", version: 1, detail: 0, format, mode: "normal", style, text });

/**
 * The merge tags typed in a node's text that fromDesign() reads as a MergeTag of their name (`{{ first_name }}`), as the
 * builder's own exporters fill them in: and a MergeTag's own `tag` that's one, which render() writes as it is until then.
 * What's said of each.
 */
export function typedNames(node: Node): string[] {
  const out = new Set<string>();
  const visit = ({ children }: Node) => {
    for (const child of children ?? []) {
      if (typeof child === "string") {
        for (const [tag] of child.matchAll(new RegExp(TYPED_TAG, "g"))) if (MERGE_TAG_NAME.test(tag)) out.add(typedAsTag(tag));
      } else if (child.type === "MergeTag" && typeof child.props?.tag === "string" && MERGE_TAG_NAME.test(child.props.tag)) out.add(namedAsTag(child.props.tag));
      else visit(child);
    }
  };
  visit(node);
  return [...out];
}
const namedAsTag = (tag: string) => `a MergeTag's tag ${JSON.stringify(tag)} is a merge tag by its name in the builder: it comes back as a MergeTag with that \`name\`, which render() writes in its \`mergeTag\` syntax`;
const typedAsTag = (tag: string) => `${JSON.stringify(tag)} typed in its text is a merge tag in the builder: it comes back as a MergeTag, which render() writes in its \`mergeTag\` syntax`;

/** A node's runs as rich text's nodes, each run's text in the style and format of the runs around it. */
function runItems(node: Node, lost: string[], around = "", format = 0): Item[] {
  return (node.children ?? []).flatMap((child): Item[] => {
    if (typeof child === "string") return [textItem(child, around, format)];
    sayUnheld(child, "part of its text", lost);
    if (child.type === "Link" && child.props?.attrs) lost.push("other attributes on a link");
    const { verticalAlign, ...style } = child.style ?? {};
    const own = within(around, runCss(style, unescaped));
    switch (child.type) {
      case "LineBreak":
        return [{ type: "linebreak", version: 1 }];
      case "MergeTag": {
        const given = typeof child.props?.tag === "string" ? child.props.tag : undefined;
        const tag = given ?? `{{${String(child.props?.name ?? "")}}}`;
        const { label, sample } = (child.props ?? {}) as { label?: string; sample?: string };
        // With a label, a sample or a tag of its own, the editor's merge tag, which shows its label (its name or tag
        // where it has none). Raised or lowered, its text: the editor's merge tag is neither.
        if (label === undefined && sample === undefined && given === undefined) return [textItem(tag, own, format)];
        if (format & RAISED_FORMATS) {
          lost.push(given === undefined ? "merge tag's label or sample in a superscript or a subscript" : "merge tag in a superscript or a subscript, which is its text there");
          return [textItem(tag, own, format)];
        }
        return [{ ...textItem(tag, own, format), type: "merge_tag", properties: { name: label ?? given ?? String(child.props?.name ?? ""), value: tag, ...(sample !== undefined ? { sample } : {}) } }];
      }
      case "PageNumber":
        // The builder has no page numbers: its tokens in their place, read back as them in a Document.
        return [textItem(child.props?.total ? "{{page_count}}" : "{{page_number}}", own, format)];
      case "Link": {
        if (child.hover && Object.keys(child.hover).length) lost.push("a link's hover");
        const { href, target } = linkParts(child.props?.href as LinkValue);
        const label = child.props?.["aria-label"];
        return [
          {
            type: "extended-link",
            version: 1,
            format: "",
            indent: 0,
            direction: null,
            url: href,
            target: target ?? null,
            rel: null,
            title: typeof child.props?.title === "string" ? child.props.title : undefined,
            style: runCss(child.style, unescaped) || undefined,
            customAttrs: typeof label === "string" ? { "aria-label": label } : undefined,
            // Its words take what's around it only under its own style: it's inside the link, where the link's wouldn't win.
            children: runItems(child, lost, around && own, format) as Json[],
          },
        ];
      }
      default: {
        const attrs = child.props?.attrs as Record<string, string> | undefined;
        if (!attrs) return runItems(child, lost, own, format | (RAISED[String(verticalAlign)] ?? 0));
        // With more attributes, the editor's node of an element of its own: its words, in its style. It holds no other
        // run, and isn't raised or lowered.
        const words = (child.children ?? []).every((run) => typeof run === "string");
        if (!words || verticalAlign !== undefined || format & RAISED_FORMATS) {
          lost.push("other attributes on text that's styled inside, raised or lowered");
          return runItems(child, lost, own, format | (RAISED[String(verticalAlign)] ?? 0));
        }
        return [{ type: "custom_node", version: 1, text: ((child.children ?? []) as string[]).join(""), tagName: "span", style: own || undefined, attributes: attrs }];
      }
    }
  });
}

const richText = (children: Item[]) => JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: null, children } });

/**
 * A block's rich text without the line break that ends it after its words, where one does: Elements draws a line break
 * last in a block as nothing, and the builder's editor draws one as an empty line (its export writes it twice). One
 * holding line breaks only is written as it is, as fromDesign() reads it.
 */
const ended = (items: Item[]): Item[] => (items[items.length - 1]?.type === "linebreak" && items.some((item) => item.type !== "linebreak") ? items.slice(0, -1) : items);

/** A node's runs as a Text's rich text (`textJson`), one paragraph in `style`. */
export function paragraphJson(node: Node, lost: string[], style: string): string {
  const children = ended(runItems(node, lost));
  return richText(children.length ? [{ type: "extended-paragraph", version: 1, format: "", indent: 0, direction: null, textFormat: 0, textStyle: "", isInlineTool: false, style: style || undefined, children: children as Json[] }] : []);
}

/**
 * A table cell's runs as its rich text (`textJson`): one paragraph, empty in an empty cell as the builder's own are,
 * its words in `around` (the cell's text styles its table has no field for), and where they're given its font size
 * `fontSize` (the paragraph's own, so its lines are its size's), line height `lineHeight` (CSS: a multiple without a
 * unit, which each run's size multiplies as Elements' does, or px) and direction `dir` (ltr or rtl).
 */
export function cellJson(node: Node, lost: string[], around: Record<string, Json>, { fontSize, lineHeight, dir }: { fontSize?: number; lineHeight?: string; dir?: string } = {}): string {
  const declared = [fontSize === undefined ? "" : `font-size:${cssPx(fontSize)}`, lineHeight === undefined ? "" : `line-height:${lineHeight}`].filter(Boolean);
  const style = declared.length ? declared.join(";") : undefined;
  const direction = dir === "ltr" || dir === "rtl" ? dir : null;
  if (dir !== undefined && !direction) lost.push(`direction "${dir}" in a cell`);
  const children = ended(runItems(node, lost, runCss(around, unescaped)));
  return richText([{ type: "extended-paragraph", version: 1, format: "", indent: 0, direction, textFormat: 0, textStyle: "", isInlineTool: false, style, children: children as Json[] }]);
}

/**
 * A table cell's blocks as its rich text (`textJson`): a paragraph for each Text, a heading for each Heading and a list
 * for each List, in their order. A Text's `align` is its paragraph's format, `style` its paragraph's (its font size,
 * line height and background); a Heading's `style` holds its size, weight, line height, alignment and color, as the
 * builder's heading in text does. `around` is the text styles of the words in it that the cell's fields don't hold.
 * A List's `align` is its own and `inherited` its cell's, which its items are in where they don't say otherwise.
 */
export interface CellBlock {
  node: Node;
  align?: string;
  inherited?: string;
  dir?: string;
  style?: string;
  around: Record<string, Json>;
}

export function cellBlocksJson(blocks: CellBlock[], lost: string[]): string {
  return richText(
    blocks.map(({ node, align, inherited, dir, style, around }): Item => {
      const direction = dir === "ltr" || dir === "rtl" ? dir : null;
      if (dir !== undefined && !direction) lost.push(`direction "${dir}" in a cell`);
      if (node.type === "List") return listItem(node, lost, inherited ?? "left", align ?? "left", direction);
      const children = ended(runItems(node, lost, runCss(around, unescaped))) as Json[];
      if (node.type === "Heading") return { type: "extended-heading", version: 1, tag: `h${node.props?.level ?? 1}`, format: "", indent: 0, direction, style, children };
      return { type: "extended-paragraph", version: 1, format: align ?? "", indent: 0, direction, textFormat: 0, textStyle: "", isInlineTool: false, style, children };
    }),
  );
}

/** Where text is aligned: as it says, at the side its own direction starts, or as the text around it is. */
const alignOf = (node: Node, around: string): string => (node.style?.textAlign as string | undefined) ?? (node.props?.dir === "rtl" ? "right" : node.props?.dir === "ltr" ? "left" : around);

/**
 * A list's rich text: an item for its words, and one for each list in it, as the builder's editor nests a list. `block`
 * is the alignment its block is drawn in, which an item takes there unless it says its own; `align` is the list's, and
 * `given` the direction it takes where it has none to say.
 */
function listItem(node: Node, lost: string[], block: string, align: string, given: Json = null): Item {
  const numbered = node.props?.type === "number";
  const items = (node.children ?? []).filter((child): child is Node => typeof child !== "string");
  // Its direction, and its items' (each its own or its list's), as the editor sets them: ltr or rtl.
  const direction = (dir: unknown) => (dir === "ltr" || dir === "rtl" ? dir : null);
  if (node.props?.dir !== undefined && !direction(node.props.dir)) lost.push(`a list's direction "${node.props.dir}"`);
  const own = node.props?.dir === undefined ? given : direction(node.props.dir);
  const entry = (children: Item[], value: number, dir: Json, format = ""): Item => ({ type: "extended-listitem", version: 1, format, indent: 0, direction: dir, value, children: children as Json[] });
  // Its markers, where they aren't its type's.
  const marker = typeof node.props?.marker === "string" && node.props.marker !== (numbered ? "decimal" : "disc") ? node.props.marker : undefined;
  let value = 0;
  return {
    type: "extended-list",
    version: 1,
    format: "",
    indent: 0,
    direction: own,
    listType: numbered ? "number" : "bullet",
    tag: numbered ? "ol" : "ul",
    start: numbered && node.props?.start !== undefined ? Number(node.props.start) : 1,
    ...(marker ? { listStyleType: marker } : {}),
    children: items.flatMap((item) => {
      sayUnheld(item, "a list item", lost);
      if (Object.keys(item.style ?? {}).some((key) => key !== "textAlign")) lost.push("style of a list item's own");
      const aligned = alignOf(item, align);
      if (item.props?.dir !== undefined && !direction(item.props.dir)) lost.push(`a list item's direction "${item.props.dir}"`);
      const dir = item.props?.dir === undefined ? own : direction(item.props.dir);
      const parts: Item[] = [];
      let words: Node["children"] = [];
      const flush = () => {
        if (words!.length) parts.push(entry(ended(runItems({ ...item, children: words }, lost)), ++value, dir, aligned === block ? "" : aligned));
        words = [];
      };
      let nested = false;
      for (const child of item.children ?? []) {
        if (typeof child !== "string" && child.type === "List") {
          flush();
          sayUnheld(child, "a list in a list", lost);
          // (The builder draws each list's indent at the browser's 40px.)
          if (Object.entries(child.style ?? {}).some(([key, value]) => key !== "textAlign" && !(key === "indent" && value === 40))) lost.push("style of a list in a list");
          parts.push(entry([listItem(child, lost, block, alignOf(child, aligned))], ++value, dir));
          nested = true;
        } else {
          if (nested && (typeof child !== "string" || child.trim())) lost.push("words after a list in a list item, which are an item of their own");
          words.push(child);
        }
      }
      flush();
      return parts;
    }) as Json[],
  };
}

/** A List as a Text's rich text (`textJson`), in its block's alignment. */
export const listJson = (node: Node, lost: string[], align: string): string => richText([listItem(node, lost, align, align)]);
