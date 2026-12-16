/**
 * A laid-out Canvas as an image to draw (model.ts): flexbox boxes at the widths the resolver gave them (as every
 * other output), text in the font a stack names that's given (else the first given), images from their bytes, an
 * Svg's shapes as a drawing. No engine is named here: an engine's adapter draws what this writes (satori.ts).
 */
import { assetParts, fontStack, holdsBlocks, htmlText, lineHeightPx, relativeSize, type Asset, type Border, type BorderSide, type Radius, type ResolvedNode } from "../index";
import type { Block, DrawnCanvas, Font, Picture, Run, Shape, Style } from "./model";
import { counts, firstNumber, markerOf, markerText, rightToLeftLists } from "../writers/shared/markers";
import { mergeTagText } from "../writers/shared/merge-tag";

export interface WriteContext {
  /** The font families given, lowercased, and the first (what a stack without one of them is drawn in). */
  families: ReadonlySet<string>;
  fallback: string;
  /** The files of those families. */
  fonts: Font[];
  /** An image's source as a data URI (nothing is fetched), or undefined where there's none. */
  image(src: string): string | undefined;
  /** A fitted node's size, by its path, where it's drawn at another than its largest (the image entry's fitting). */
  sizes?: ReadonlyMap<string, number>;
}

const shown = (node: ResolvedNode) => !node.hidden?.desktop;
const nodes = (node: ResolvedNode) => node.children.filter((child): child is ResolvedNode => typeof child !== "string" && shown(child));
const present = <T>(items: Array<T | undefined>): T[] => items.filter((item): item is T => item !== undefined);
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
type Sides = { top: number; right: number; bottom: number; left: number };

const FLEX: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch", "space-between": "space-between" };
const flex = (value: unknown) => (typeof value === "string" ? FLEX[value] : undefined);

/**
 * A block of text's style, its alignment also as the flex box's: Satori aligns by textAlign only the lines of text
 * that wrap, so a line that doesn't would sit at the start.
 */
const aligned = (style: Style): Style => {
  const justify = { center: "center", right: "flex-end" }[String(style.textAlign)];
  return justify ? { ...style, justifyContent: justify } : style;
};

/**
 * The text a node draws in an image, as the writer draws it: its own words; an Html's plain text, a Video's title
 * (drawn from their props). What the image entry's checks of its text read (its fonts, its direction).
 */
export function drawnText(node: ResolvedNode): string[] {
  if (node.type === "Html") return [htmlText(node)];
  if (node.type === "Video") return [String(node.props.title ?? "Video")];
  return node.children.filter((child): child is string => typeof child === "string");
}

export function writeCanvas(root: ResolvedNode, context: WriteContext): DrawnCanvas {
  const write = new Writer(context, rightToLeftLists(root));
  return {
    width: Number(root.props.width),
    height: Number(root.props.height),
    style: {
      display: "flex",
      flexDirection: "column",
      width: px(Number(root.props.width)),
      height: px(Number(root.props.height)),
      overflow: "hidden",
      justifyContent: flex(root.style.justifyContent),
      ...write.box(root),
      ...write.text(root),
      ...gap(root),
    },
    children: present(nodes(root).map((child) => write.block(child, root))),
    fonts: context.fonts,
  };
}

const gap = (node: ResolvedNode): Style => (typeof node.style.gap === "number" ? { gap: px(node.style.gap) } : {});

/** A block keyed: its node's path, or the path with a suffix for a block the writer adds. */
const keyed = <B extends Block>(block: B, key: string): B => ((block.key = key), block);

class Writer {
  /** `rtl`: the Lists whose markers are on the right. */
  constructor(
    private readonly context: WriteContext,
    private readonly rtl: ReadonlySet<ResolvedNode> = new Set(),
  ) {}

  /** While a fitted node's text is written: its size as resolved, and the size it's drawn at (its runs follow it). */
  private fitting?: { from: number; to: number };

  /** The family a stack is drawn in: the first given in it, else the first given. */
  family(stack: string): string {
    return fontStack(stack).find((family) => this.context.families.has(family.toLowerCase())) ?? this.context.fallback;
  }

  text(node: ResolvedNode): Style {
    const text = node.text;
    // A run in fitted text at its size, or relative to it ("1.5em"), follows it to the size it's drawn at.
    const fitted = this.fitting && relativeSize(node.style.fontSize) !== undefined ? Math.round(((text.fontSize * this.fitting.to) / this.fitting.from) * 100) / 100 : undefined;
    const size = this.context.sizes?.get(node.path) ?? (this.fitting && text.fontSize === this.fitting.from ? this.fitting.to : fitted);
    return {
      color: text.color,
      fontFamily: this.family(String(text.fontFamily)),
      fontSize: px(size ?? text.fontSize),
      fontWeight: text.fontWeight as number,
      fontStyle: text.fontStyle,
      lineHeight: px(size === undefined ? text.lineHeightPx : lineHeightPx(text.lineHeight, size)),
      letterSpacing: text.letterSpacing ? px(text.letterSpacing) : undefined,
      textAlign: text.textAlign,
      textTransform: text.textTransform === "none" ? undefined : text.textTransform,
    };
  }

  box(node: ResolvedNode): Style {
    const style = node.style;
    const out: Style = {};
    const padding = style.padding as Sides | undefined;
    if (padding) out.padding = `${px(padding.top)} ${px(padding.right)} ${px(padding.bottom)} ${px(padding.left)}`;
    if (typeof style.backgroundColor === "string") out.backgroundColor = style.backgroundColor;
    const border = style.border as Border | undefined;
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const line = border?.[side];
      if (line) out[`border${side[0].toUpperCase()}${side.slice(1)}`] = line.style === "none" ? "none" : `${px(line.width)} ${line.style} ${line.color}`;
    }
    const radius = style.borderRadius as Radius | undefined;
    if (typeof radius === "number") out.borderRadius = px(radius);
    else if (radius) out.borderRadius = `${px(radius.topLeft)} ${px(radius.topRight)} ${px(radius.bottomRight)} ${px(radius.bottomLeft)}`;
    if (typeof style.height === "number") out.height = px(style.height);
    if (style.overflow === "hidden") out.overflow = "hidden";
    return out;
  }

  /** Where a child of its own size sits across a stack, as in the other outputs. */
  alignSelf(child: ResolvedNode, stack: ResolvedNode): string | undefined {
    const sized = child.style.width !== undefined || child.style.maxWidth !== undefined;
    if (child.type === "Divider" || (child.definition.sizing !== "shrink" && !sized)) return undefined;
    const align = (child.style.alignSelf ?? stack.style.alignItems) as string | undefined;
    if (align === "stretch") return undefined;
    if (align) return flex(align);
    return { left: "flex-start", justify: "flex-start", center: "center", right: "flex-end" }[stack.text.textAlign];
  }

  /** A node's own block, keyed by its path. */
  block(node: ResolvedNode, parent: ResolvedNode, row = false): Block | undefined {
    const drawn = this.drawn(node, parent, row);
    return drawn && keyed(drawn, node.path);
  }

  drawn(node: ResolvedNode, parent: ResolvedNode, row = false): Block | undefined {
    const width = node.width !== null ? px(node.width) : undefined;
    const placed: Style = row
      ? { width, flexShrink: 0, flexGrow: 0, alignSelf: node.definition.sizing === "shrink" ? flex(parent.style.alignItems ?? "start") : undefined }
      : { alignSelf: this.alignSelf(node, parent), width: node.style.width !== undefined || node.style.maxWidth !== undefined || node.definition.sizing === "shrink" ? width : undefined };
    switch (node.type) {
      case "Text":
      case "Heading":
        return this.paragraph(node, { ...placed, ...this.box(node) });
      case "Button":
        return { kind: "box", style: { display: "flex", justifyContent: "center", ...placed, ...this.box(node), width }, children: [keyed(this.paragraph(node, { textAlign: "center" }), `${node.path}/content`)] };
      case "Image":
        return this.image(node, placed);
      case "Divider": {
        const line = node.style.borderTop as BorderSide | undefined;
        return {
          kind: "box",
          style: { display: "flex", ...this.box(node), ...placed, width },
          children: [{ kind: "box", style: { display: "flex", flexGrow: 1, borderTop: line ? `${px(line.width)} ${line.style} ${line.color}` : undefined }, children: [] }],
        };
      }
      case "Row":
        return {
          kind: "box",
          style: { display: "flex", flexDirection: "row", ...this.box(node), ...placed, ...gap(node), alignItems: flex(node.style.alignItems ?? "start"), justifyContent: flex(node.style.justifyContent) },
          children: present(nodes(node).map((child) => this.block(child, node, true))),
        };
      case "Layer":
        return this.layer(node, placed);
      case "Svg":
        return this.svg(node, placed);
      case "Link":
        // A Link of words (a Menu's links too) is a block of text; one holding an Image, that image.
        if (node.children.some((child) => typeof child === "string" || child.definition.categories.includes("inline"))) return this.paragraph(node, { ...placed, ...this.box(node) });
        return { kind: "box", style: { display: "flex", flexDirection: "column", ...placed }, children: present(nodes(node).map((child) => this.block(child, node))) };
      case "List":
        return this.list(node, placed);
      case "Table":
        return this.table(node, placed);
      case "Html":
        // An image can't draw markup: its plain text (validate() says so).
        return { kind: "text", style: aligned({ display: "flex", ...this.text(node), ...placed }), runs: drawnText(node) };
      case "Video":
        // An image can't play a video: its title, as an email or a PDF without its thumbnail shows it.
        return { kind: "text", style: aligned({ display: "flex", ...this.text(node), ...this.box(node), ...placed }), runs: drawnText(node) };
      case "Section":
      case "Column":
        return {
          kind: "box",
          style: { display: "flex", flexDirection: "column", ...this.box(node), ...placed, ...gap(node), justifyContent: flex(node.style.justifyContent) },
          children: present(nodes(node).map((child) => this.block(child, node))),
        };
      default:
        // Every block a Canvas takes is a case above (a test checks): one without a case fails rather than disappears.
        throw new Error(`[Elements] The image writer draws no ${node.type}`);
    }
  }

  /** A List: each item a marker (its number in its style, or its symbol) beside its text, a List in it under the text. */
  list(node: ResolvedNode, placed: Style): Block {
    const indent = typeof node.style.indent === "number" ? node.style.indent : 24;
    const start = firstNumber(node.props);
    const marker = markerOf(node.props);
    // Right to left, the marker is on the right, at the item's side of its column.
    const rtl = this.rtl.has(node);
    return {
      kind: "box",
      style: { display: "flex", flexDirection: "column", ...this.box(node), ...placed, ...gap(node) },
      children: nodes(node).map((item, i): Block => ({
        kind: "box",
        key: item.path,
        style: { display: "flex", flexDirection: rtl ? "row-reverse" : "row" },
        children: [
          { kind: "text", key: `${item.path}/marker`, style: { display: "flex", ...this.text(item), width: px(indent), flexShrink: 0, textAlign: rtl ? "right" : "left" }, runs: [markerText(marker, counts(marker) ? start + i : 0)] },
          { kind: "box", key: `${item.path}/content`, style: { display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1 }, children: this.itemParts(item) },
        ],
      })),
    };
  }

  /** A list item's text and the Lists in it, in their order: each run of text a paragraph, each List under it. */
  itemParts(item: ResolvedNode): Block[] {
    const parts: Block[] = [];
    let text: ResolvedNode["children"] = [];
    const flush = () => {
      if (text.some((child) => typeof child !== "string" || child.trim() !== "")) parts.push(this.paragraph({ ...item, children: text }, {}));
      text = [];
    };
    for (const child of item.children) {
      if (typeof child !== "string" && child.type === "List") {
        flush();
        if (shown(child)) parts.push(this.list(child, {}));
      } else text.push(child);
    }
    flush();
    return parts;
  }

  /** A Table: its rows one under another, each cell at its columns' width (a header row's text bold). */
  table(node: ResolvedNode, placed: Style): Block {
    const columns = node.columns ?? null;
    const cellPadding = node.style.cellPadding as Sides | undefined;
    const rowBorder = node.style.rowBorder as BorderSide | undefined;
    const rows = nodes(node);
    return {
      kind: "box",
      style: { display: "flex", flexDirection: "column", ...this.box(node), ...placed },
      children: rows.map((row, r): Block => {
        let column = 0;
        const line = r < rows.length - 1 && rowBorder ? `${px(rowBorder.width)} ${rowBorder.style} ${rowBorder.color}` : undefined;
        return {
          kind: "box",
          key: row.path,
          style: { display: "flex", flexDirection: "row", ...this.box(row), borderBottom: line },
          children: nodes(row).map((cell): Block => {
            const span = Math.max(1, Number(cell.props.colSpan ?? 1));
            const width = columns ? columns.slice(column, column + span).reduce((sum, w) => sum + w, 0) : undefined;
            column += span;
            const padding = cellPadding ? `${px(cellPadding.top)} ${px(cellPadding.right)} ${px(cellPadding.bottom)} ${px(cellPadding.left)}` : undefined;
            return {
              kind: "box",
              key: cell.path,
              style: { display: "flex", flexDirection: "column", padding, ...this.box(cell), width: width !== undefined ? px(width) : undefined, flexGrow: width === undefined ? 1 : 0, flexShrink: 0, ...(holdsBlocks(cell) ? gap(cell) : {}) },
              // Its blocks, each in its text styles, the cell's where it sets none; or its words.
              children: holdsBlocks(cell) ? present(nodes(cell).map((child) => this.block(child, cell))) : [keyed(this.paragraph(cell, row.props.header ? { fontWeight: 700 } : {}), `${cell.path}/cell`)],
            };
          }),
        };
      }),
    };
  }

  /** A block of text: its runs, a line break starting a new line. */
  paragraph(node: ResolvedNode, style: Style): Block {
    const breaks = node.children.some((child) => typeof child !== "string" && child.type === "LineBreak");
    const textStyle = this.text(node);
    // A fitted node's runs in its own size follow it to the size it's drawn at.
    const size = this.context.sizes?.get(node.path);
    const outer = this.fitting;
    if (size !== undefined) this.fitting = { from: node.text.fontSize, to: size };
    try {
      // Fitted text never shrinks to fit what holds it: its box is its lines, which fitting counts.
      const fixed = node.props.fit !== undefined ? { flexShrink: 0 } : {};
      return { kind: "text", style: aligned({ display: "flex", flexWrap: "wrap", ...textStyle, ...style, ...fixed, whiteSpace: breaks ? "pre-wrap" : undefined }), runs: this.runs(node) };
    } finally {
      this.fitting = outer;
    }
  }

  runs(node: ResolvedNode): Run[] {
    return present(
      node.children.map((child): Run | undefined => {
        if (typeof child === "string") return child;
        if (!shown(child)) return undefined;
        switch (child.type) {
          case "LineBreak":
            return "\n";
          case "MergeTag":
            return mergeTagText(child.props);
          case "Image": {
            // An inline Image is a block of its own in the line: keyed, so its box is read.
            const picture = this.image(child, {});
            return picture && keyed(picture, child.path);
          }
          default: {
            const style: Style = { ...this.text(child), textAlign: undefined };
            if (child.style.textDecoration !== undefined) style.textDecoration = String(child.style.textDecoration);
            if (typeof child.style.backgroundColor === "string") style.backgroundColor = child.style.backgroundColor;
            if (typeof child.style.textShadow === "string" && child.style.textShadow !== "none") style.textShadow = child.style.textShadow;
            if (child.style.whiteSpace === "pre-wrap") style.whiteSpace = "pre-wrap";
            return { kind: "span", style, runs: this.runs(child) };
          }
        }
      })
    );
  }

  image(node: ResolvedNode, placed: Style, cover?: number): Picture | undefined {
    const { src, width, height } = assetParts(node.props.src as Asset);
    const source = this.context.image(src);
    if (!source) return undefined;
    const drawn = node.width ?? width;
    const style: Style = { ...placed, ...this.box(node) };
    if (cover !== undefined) Object.assign(style, { width: "100%", height: px(cover), objectFit: "cover" });
    else if (drawn && width && height) Object.assign(style, { width: px(drawn), height: typeof node.style.height === "number" ? px(node.style.height) : px((drawn * height) / width) });
    return { kind: "image", src: source, alt: String(node.props.alt ?? ""), style };
  }

  /** A Layer: its first child in place, the others over it, each in the Layer's whole box, placed by its alignment. */
  layer(node: ResolvedNode, placed: Style): Block {
    const [base, ...over] = nodes(node);
    const height = typeof node.style.height === "number" ? node.style.height : undefined;
    const cover = base && base.type === "Image" && height !== undefined ? this.image(base, {}, height) : undefined;
    const under = base && (cover ? keyed(cover, base.path) : this.block(base, node));
    return {
      kind: "box",
      style: { display: "flex", position: "relative", ...this.box(node), ...placed, overflow: node.style.borderRadius !== undefined ? "hidden" : undefined },
      children: present([
        under,
        ...over.map((child): Block => ({
          kind: "box",
          key: `${child.path}/overlay`,
          style: { display: "flex", flexDirection: "column", position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: flex(node.style.alignItems ?? "start"), alignItems: flex(node.style.justifyItems ?? "stretch") },
          children: present([this.block(child, node)]),
        })),
      ]),
    };
  }

  /** An Svg as a drawing, its shapes in its viewBox's units. */
  svg(node: ResolvedNode, placed: Style): Block {
    const { width, height, viewBox } = node.props as { width: number; height: number; viewBox?: string };
    const paint = (value: unknown) => (value === "transparent" ? "none" : (value as string | undefined));
    const KINDS: Record<string, Shape["kind"]> = { Rect: "rect", Circle: "circle", Ellipse: "ellipse", Line: "line", Polygon: "polygon", Path: "path" };
    // A group with what it holds; a shape with its geometry, transform and paint.
    const drawn = (shape: ResolvedNode): Shape =>
      shape.type === "G"
        ? { kind: "g", attributes: { transform: shape.props.transform }, children: nodes(shape).map(drawn) }
        : {
            kind: KINDS[shape.type]!,
            attributes: { ...shape.props, fill: paint(shape.style.fill), stroke: paint(shape.style.stroke), strokeWidth: shape.style.strokeWidth, opacity: shape.style.opacity },
          };
    const shapes = nodes(node).map(drawn);
    return { kind: "box", style: { display: "flex", ...this.box(node), ...placed, width: undefined }, children: [{ kind: "drawing", key: `${node.path}/drawing`, width, height, viewBox: fitted(viewBox, width, height), shapes }] };
  }
}

/**
 * A viewBox shown in a drawing of another shape, as a browser shows it (preserveAspectRatio's default, xMidYMid meet):
 * at one scale, centered, what's beside it shown in the margins. Widened to the drawing's shape here, as an engine may
 * stretch a viewBox to fill its drawing (Satori draws one as an image of that size).
 */
export function fitted(viewBox: string | undefined, width: number, height: number): string {
  const box = (viewBox ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (box.length !== 4 || !box.every(Number.isFinite) || !(box[2]! > 0) || !(box[3]! > 0) || !(width > 0) || !(height > 0)) return viewBox ?? `0 0 ${width} ${height}`;
  const [x, y, w, h] = box as [number, number, number, number];
  const scale = Math.min(width / w, height / h);
  const [shownW, shownH] = [width / scale, height / scale];
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return [x - (shownW - w) / 2, y - (shownH - h) / 2, shownW, shownH].map(round).join(" ");
}
