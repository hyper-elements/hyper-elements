/**
 * The image model (model.ts) drawn by Satori (the boxes laid out by Yoga, the text drawn as paths) and resvg (that
 * SVG as pixels): the only file that imports an engine. Another engine is another file like this one, drawing the
 * same canvas; the writer doesn't change.
 */
import { Resvg } from "@resvg/resvg-js";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import satori from "satori";
import type { Block, DrawnCanvas, Engine, Picture, Run, Shape, Style } from "./model";

/** The tree without styles left undefined (Satori reads every key it's given) and empty children. */
function clean(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(clean);
  if (!isValidElement(node)) return node;
  const { style, children, ...props } = (node as ReactElement<{ style?: Record<string, unknown>; children?: ReactNode }>).props;
  const kept = style && Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined && value !== null));
  const list = ([] as ReactNode[]).concat(children ?? []).filter((child) => child !== null && child !== undefined && child !== false).map(clean);
  return createElement(node.type as string, { ...props, key: node.key, ...(kept ? { style: kept } : {}) }, ...list);
}

const picture = (item: Picture, key?: number): ReactElement => createElement("img", { key: item.key ?? key, src: item.src, alt: item.alt, style: item.style });

const run = (item: Run, key: number): ReactNode => {
  if (typeof item === "string") return item;
  if (item.kind === "span") return createElement("span", { key, style: item.style }, ...item.runs.map(run));
  return picture(item, key);
};

/** A shape as an SVG element; a group with what it holds. */
const drawn = (shape: Shape, key: number): ReactElement => createElement(shape.kind, { key, ...shape.attributes }, ...(shape.children ?? []).map(drawn));

/** A shape's opening and closing tags, its attributes in SVG's spelling (strokeWidth is stroke-width). */
function tags(shape: Shape): [string, string] {
  const attributes = Object.entries(shape.attributes)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => ` ${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"`)
    .join("");
  return [`<${shape.kind}${attributes}>`, `</${shape.kind}>`];
}

const markup = (shape: Shape): string => {
  const [open, close] = tags(shape);
  return `${open}${(shape.children ?? []).map(markup).join("")}${close}`;
};

/** A see-through shape, or a group that holds one: what resvg draws in a layer of its own. */
const translucent = (shape: Shape): boolean => (shape.children ? shape.children.some(translucent) : Number(shape.attributes.opacity ?? 1) < 1);

/**
 * A drawing's shapes without the see-through ones wholly outside it. resvg draws a see-through shape in a layer of its
 * own, limited to the drawing and twice its size on every side, and panics, ending the process, for one wholly beyond
 * that (as withinReach says of a canvas's layers). A shape wholly outside the drawing isn't seen, so the picture is the
 * same. Each is measured by resvg with its groups' transforms, in the viewBox's units; only where a see-through shape is.
 * For a PNG only: an SVG or a layout is Satori's alone, and in a browser resvg may not be loaded for them.
 */
function visibleShapes(drawing: Extract<Block, { kind: "drawing" }>): Shape[] {
  const { width, height, shapes } = drawing;
  if (!shapes.some(translucent) || !(width > 0) || !(height > 0)) return shapes;
  // A viewBox resvg can't read is left out, as a browser does: its units are then px.
  const given = drawing.viewBox.trim().split(/[\s,]+/).map(Number);
  const [x, y, w, h] = given.length === 4 && given.every(Number.isFinite) && given[2]! > 0 && given[3]! > 0 ? given : [0, 0, width, height];
  // A pixel's margin on every side, for antialiasing.
  const [mx, my] = [w! / width, h! / height];
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${w} ${h}">`;
  const outside = (body: string) => {
    const box = measured(`${open}${body}</svg>`);
    return !!box && (box.x >= x! + w! + mx || box.y >= y! + h! + my || box.x + box.width <= x! - mx || box.y + box.height <= y! - my);
  };
  // In a group, measured inside its tags: its transform applies.
  const kept = (shape: Shape, around: [string, string]): Shape | undefined => {
    if (!translucent(shape)) return shape;
    if (!shape.children) return outside(`${around[0]}${markup(shape)}${around[1]}`) ? undefined : shape;
    const [open, close] = tags(shape);
    const children = shape.children.flatMap((child) => kept(child, [`${around[0]}${open}`, `${close}${around[1]}`]) ?? []);
    return children.length ? { ...shape, children } : undefined;
  };
  return shapes.flatMap((shape) => kept(shape, ["", ""]) ?? []);
}

/** A block as resvg can draw it: each drawing in it with only its visibleShapes(). */
function drawable(item: Block): Block {
  if (item.kind === "box") return { ...item, children: item.children.map(drawable) };
  return item.kind === "drawing" ? { ...item, shapes: visibleShapes(item) } : item;
}

/** Each block as a Satori element, keyed by its node's path where it has one (what a layout reads back its box by). */
const block = (item: Block, index?: number): ReactElement => {
  const key = item.key ?? index;
  switch (item.kind) {
    case "box":
      return createElement("div", { key, style: item.style }, ...item.children.map(block));
    case "text":
      return createElement("div", { key, style: item.style }, ...item.runs.map(run));
    case "image":
      return picture(item, index);
    case "drawing":
      return createElement("svg", { key, width: item.width, height: item.height, viewBox: item.viewBox, xmlns: "http://www.w3.org/2000/svg" }, ...item.shapes.map(drawn));
  }
};

/** The definitions among an SVG's top-level elements: what the drawn ones refer to, never drawn themselves. */
const DEFINITION = /^<(?:clipPath|mask|defs|pattern|linearGradient|radialGradient|filter|symbol|style)\b/;

/** An SVG's top-level elements, each as written. */
function topLevel(svg: string): { open: string; parts: string[] } {
  const open = svg.slice(0, svg.indexOf(">") + 1);
  const inner = svg.slice(open.length, svg.lastIndexOf("</svg>"));
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (const tag of inner.matchAll(/<(\/?)[A-Za-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g)) {
    if (tag[1]) depth--;
    else if (!tag[2]) depth++;
    if (depth === 0) {
      parts.push(inner.slice(start, tag.index + tag[0].length));
      start = tag.index + tag[0].length;
    }
  }
  return { open, parts };
}

/**
 * The SVG without what's drawn far outside the canvas. resvg draws each layer (a box, text, an image: Satori gives
 * each a clip or a mask) in a region it limits to the canvas and twice its size on every side, and panics, ending
 * the process, for a layer wholly beyond that: content that overflows the canvas by more than its own height. What
 * lies there is cut off anyway, so the image is the same. Only where the content reaches that far; an SVG that doesn't
 * is drawn as it is.
 */
function withinReach(svg: string, box: Box | undefined, width: number, height: number): string | undefined {
  // A pixel short of the limit, as resvg widens each layer by 2px for its antialiasing.
  const reach = (side: number) => 2 * side - 4;
  // A part on the canvas is never far: a side of 1 or 2px has a reach of 0 or less, short of the canvas itself.
  const on = (b: { x: number; y: number; width: number; height: number }) => b.x < width && b.x + b.width > 0 && b.y < height && b.y + b.height > 0;
  const far = (b: { x: number; y: number; width: number; height: number }) =>
    !on(b) && (b.y > reach(height) || b.x > reach(width) || b.y + b.height < -reach(height) || b.x + b.width < -reach(width));
  if (!box || !(box.y + box.height > reach(height) || box.x + box.width > reach(width) || box.y < -reach(height) || box.x < -reach(width))) return undefined;
  const { open, parts } = topLevel(svg);
  // Each definition by the ids in it, so a part is measured with only those it refers to (and those refer to), in
  // order: not every definition's images again for every part.
  const definitions = parts.flatMap((part, index) => (DEFINITION.test(part) ? [{ part, index }] : []));
  const byId = new Map(definitions.flatMap((definition) => Array.from(definition.part.matchAll(/\bid="([^"]+)"/g), (match) => [match[1], definition] as const)));
  const referred = (part: string): string => {
    const found = new Set<{ part: string; index: number }>();
    const visit = (text: string) => {
      for (const match of text.matchAll(/url\(#([^)"']+)\)|href="#([^"]+)"/g)) {
        const definition = byId.get(match[1] ?? match[2]);
        if (definition && !found.has(definition)) {
          found.add(definition);
          visit(definition.part);
        }
      }
    };
    visit(part);
    return [...found].sort((a, b) => a.index - b.index).map((definition) => definition.part).join("");
  };
  const kept = parts.filter((part) => {
    if (DEFINITION.test(part)) return true;
    const own = measured(`${open}${referred(part)}${part}</svg>`);
    return !own || !far(own);
  });
  return `${open}${kept.join("")}</svg>`;
}

export const satoriResvg: Engine = async (canvas, output) => {
  const children = output.format === "svg" ? canvas.children : canvas.children.map(drawable);
  const tree = clean(createElement("div", { style: canvas.style }, ...children.map(block)));
  const fonts = canvas.fonts.map((font) => ({ name: font.family, data: font.data, weight: font.weight, style: font.style }));
  const svg = await satori(tree as ReactElement, { width: canvas.width, height: canvas.height, fonts });
  if (output.format === "svg") return new TextEncoder().encode(svg);
  const options = { fitTo: { mode: "width" as const, value: Math.round(canvas.width * output.scale) }, font: { loadSystemFonts: false } };
  const resvg = new Resvg(svg, options);
  let trimmed: string | undefined;
  try {
    trimmed = withinReach(svg, boxOf(resvg), canvas.width, canvas.height);
  } catch (error) {
    release(resvg);
    throw error;
  }
  if (trimmed === undefined) return png(resvg);
  release(resvg);
  return png(new Resvg(trimmed, options));
};

type Box = { x: number; y: number; width: number; height: number };

/**
 * What resvg made, let go of once it's read. Its WebAssembly build (/image/browser's) keeps each renderer's, box's and
 * image's memory until its free() is called, so a page that draws as a design is edited would keep growing; its Node
 * addon has no free(), and the garbage collector lets go of its objects.
 */
function release(made: unknown): void {
  (made as { free?: () => void } | undefined)?.free?.();
}

/** The box around what resvg draws, as plain numbers. */
function boxOf(resvg: Resvg): Box | undefined {
  const box = resvg.getBBox();
  if (!box) return undefined;
  const read = { x: box.x, y: box.y, width: box.width, height: box.height };
  release(box);
  return read;
}

/** The box around what an SVG draws, with no system fonts. */
function measured(svg: string): Box | undefined {
  const resvg = new Resvg(svg, { font: { loadSystemFonts: false } });
  try {
    return boxOf(resvg);
  } finally {
    release(resvg);
  }
}

/** A renderer's drawing as a PNG, the renderer and its image let go of. */
function png(resvg: Resvg): Uint8Array {
  try {
    const image = resvg.render();
    try {
      return new Uint8Array(image.asPng());
    } finally {
      release(image);
    }
  } finally {
    release(resvg);
  }
}

/** A block's box as laid out, in px from the Canvas's top left. */
export interface LaidOutBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const toFonts = (fonts: DrawnCanvas["fonts"]) => fonts.map((font) => ({ name: font.family, data: font.data, weight: font.weight, style: font.style }));

/**
 * A Canvas laid out, nothing drawn: each keyed block's box (by its key, its node's path), and the text no given font
 * covers, as Satori asks for it (a language and a segment), answered with no font so the layout is as it draws.
 */
export async function satoriLayout(canvas: DrawnCanvas, options: { natural?: boolean } = {}): Promise<{ boxes: Map<string, LaidOutBox>; missing: Array<{ language: string; segment: string }> }> {
  // Natural: the Canvas's height left open, so nothing shrinks to fit it, and content past it shows where it ends.
  const style = options.natural ? { ...canvas.style, height: undefined, overflow: undefined } : canvas.style;
  // The Canvas's own box too, by its path.
  const tree = clean(createElement("div", { key: "root", style }, ...canvas.children.map(block)));
  const boxes = new Map<string, LaidOutBox>();
  const missing: Array<{ language: string; segment: string }> = [];
  await satori(tree as ReactElement, {
    width: canvas.width,
    ...(options.natural ? {} : { height: canvas.height }),
    fonts: toFonts(canvas.fonts),
    onNodeDetected: (node) => {
      if (typeof node.key === "string" && node.key !== "null") boxes.set(node.key, { left: node.left, top: node.top, width: node.width, height: node.height });
    },
    loadAdditionalAsset: async (language: string, segment: string) => {
      missing.push({ language, segment });
      return [];
    },
  });
  return { boxes, missing };
}

/**
 * Words measured at once, each in a flex item of its own with no width, in its style: each one's advance width, what
 * Satori wraps by (a node's box doesn't show a word wider than it; this does).
 */
/** The spaces a line breaks at (not the ones that hold words together: U+00A0, U+2007, U+202F). */
const BREAKING_SPACE = /[ \t\n\r\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]+/g;

/**
 * Each text's widest piece Satori can't break, in px: what must fit in a line's width. The text is laid out in a box
 * too narrow for any of it, so it breaks wherever Satori breaks a line (between words, after a hyphen, between
 * Chinese or Japanese characters, never at a no-break space), and its widest line is its widest piece. The spaces it
 * breaks at are made zero-width first, so a piece isn't measured with the space after it.
 */
export async function satoriWidest(texts: Array<{ text: string; style: Style }>, fonts: DrawnCanvas["fonts"]): Promise<number[]> {
  if (!texts.length) return [];
  const found = new Map<string, number>();
  const items = texts.map(({ text, style }, i) =>
    createElement("div", { key: `c${i}`, style: { display: "flex", flexDirection: "column", alignItems: "flex-start", width: 1 } }, createElement("div", { key: `w${i}`, style: { display: "flex", ...style } }, text.replace(BREAKING_SPACE, "\u200b")))
  );
  await satori(clean(createElement("div", { style: { display: "flex", flexDirection: "column", alignItems: "flex-start" } }, ...items)) as ReactElement, {
    width: 100000,
    fonts: toFonts(fonts),
    onNodeDetected: (node) => {
      if (typeof node.key === "string") found.set(node.key, node.width);
    },
    loadAdditionalAsset: async () => [],
  });
  return texts.map((_, i) => found.get(`w${i}`) ?? 0);
}

export async function satoriWords(words: Array<{ text: string; style: Style }>, fonts: DrawnCanvas["fonts"]): Promise<number[]> {
  if (!words.length) return [];
  const found = new Map<string, number>();
  const items = words.map(({ text, style }, i) => createElement("div", { key: `w${i}`, style: { display: "flex", ...style } }, text));
  await satori(clean(createElement("div", { style: { display: "flex", flexDirection: "column", alignItems: "flex-start" } }, ...items)) as ReactElement, {
    width: 100000,
    fonts: toFonts(fonts),
    onNodeDetected: (node) => {
      if (typeof node.key === "string") found.set(node.key, node.width);
    },
    loadAdditionalAsset: async () => [],
  });
  return words.map((_, i) => found.get(`w${i}`) ?? 0);
}

/** The segments of some text, in a style, that no given font covers (an empty list: every character is covered). */
export async function satoriMissing(text: string, style: Style, fonts: DrawnCanvas["fonts"]): Promise<string[]> {
  const segments: string[] = [];
  await satori(createElement("div", { style: { display: "flex", ...Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) } }, text) as ReactElement, {
    width: 100000,
    fonts: toFonts(fonts),
    loadAdditionalAsset: async (_language: string, segment: string) => {
      segments.push(segment);
      return [];
    },
  });
  return segments;
}

