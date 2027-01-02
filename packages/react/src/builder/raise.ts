/**
 * A template in the new components as the builder's rows, columns and blocks (written as its design JSON by
 * design.ts), the codemod's mapping the other way. Each component becomes the tool the builder edits it with, with the
 * values that draw it as the new engine does: a Section a
 * full-width row, a Row a row of its children as columns (their shares and gap as the columns' widths and padding), a
 * box directly in the root or a Section a row of its own, content directly in the root a one-column row, a text block
 * its HTML, a Table the builder's table (table.ts). What a tool has no field for is a hidden property of it
 * (hide.ts); what no tool shows (a Layer, an Svg, a box nested in a column, a custom element), or a table
 * the builder's table doesn't draw as it is in an Email or a Page, is an HTML block of the new engine's own markup,
 * and said.
 */
import { baseViewport, checkAssetsOption, givenIndex, lengthPx, pageBox, phoneWidth, prepareTemplate, type DisplayCondition, type EmailAssets, type Json, type Node, type ResolvedNode } from "@hyper-elements/core";
import type React from "react";
import { collectTemplate, snapshotData } from "../primitives/collect";
import { add, boxesRow, boxRowOf, builderId, gapOf, hasBox, hiddenWhere, hiding, linesOf, nested, nests, padding, rowOf, TEXT_FOLDED, TOO_LONG, within, ZERO, type Child, type Sides, type Writer } from "./columns";
import { block, columnWith, rowWith, type Block, type Body, type BodyFields, type Row } from "./design";
import { hiddenOf, leftOut, merge } from "./hide";
import { lockedHtml, type Where } from "./locked";
import { given, phoneGapOf, phonePadOf, phoneSidesDiffer, spaceRows, type Reading } from "./spacing";
import { blockTool, NOT_IN_DOCUMENTS, type Place } from "./tools";
import { MAX_EMAIL_WIDTH, MAX_PAGE_MARGIN, PageMargins } from "./tool-defaults";
import { builderBorder, builderFont, cssPx, cssSides, writtenPx, type Values } from "./values";

export interface Raised {
  /** The template as the builder's parts, each with its hidden properties in its values. */
  body: Body | null;
  /** What the builder can't hold as it is, and what it changes when it loads the design: one line each, with where. */
  report: string[];
}


const holdsPageNumber = (node: Node): boolean => node.type === "PageNumber" || (node.children ?? []).some((child) => typeof child !== "string" && holdsPageNumber(child));

/** A Document's margin where it sets none (its definition's default). */
const DOCUMENT_MARGIN: Sides = { top: 48, right: 48, bottom: 48, left: 48 };

/**
 * How the builder draws a Document's page, where that isn't as the template has it. It has one margin for every side,
 * the widest as written (design.ts), which it reads in whole px and draws at most a quarter of the page's shorter side
 * wide, and 250px at most. A plan without page format controls changes the page to A4 portrait with the builder's A4
 * margin, or with none where the margin is 0, and a save there keeps it.
 */
function pageAsDrawn(props: Node["props"]): string | undefined {
  const size = (props?.size as string | undefined) ?? "A4";
  const orientation = (props?.orientation as string | undefined) ?? "portrait";
  const sides = (props?.margin as Sides | undefined) ?? DOCUMENT_MARGIN;
  const read = [sides.top, sides.right, sides.bottom, sides.left].map((side) => Math.round(writtenPx(side)));
  const { width, height } = pageBox({ size, orientation });
  const most = Math.min(MAX_PAGE_MARGIN, Math.floor(Math.min(width, height) / 4));
  const widest = Math.max(...read);
  const margin = Math.min(widest, most);
  const plain = widest === 0 ? 0 : PageMargins.A4;
  const even = read.every((side) => side === widest);
  const said = `root: the page (${size} ${orientation}, margin ${cssSides(sides)}): the builder draws it as`;
  const other = `A4 portrait, margin ${cssPx(plain)}`;
  // Without page format controls the builder changes the design itself, so a save there keeps that page on every plan.
  const changed = `changes it to ${other} on other plans, which a save there keeps for every plan`;
  // With page format controls: as the template has it where its sides are the same and no wider than the page allows.
  if (even && widest <= most) {
    if (size === "A4" && orientation === "portrait" && widest === plain) return undefined;
    return `${said} it is on plans with page format controls, and ${changed}`;
  }
  const why = ` (${[...(even ? [] : ["one margin for every side: the widest"]), ...(widest > most ? [`${cssPx(most)} at most on ${size}`] : [])].join("; ")})`;
  const drawn = `${size} ${orientation}, margin ${cssPx(margin)}`;
  if (drawn === other) return `${said} ${drawn} on every plan${why}`;
  return `${said} ${drawn} on plans with page format controls${why}, and ${changed}`;
}

/** What shows a box's edges: where these are set, space around it can't move inside it. */
const PAINT = ["backgroundColor", "border", "borderRadius"];

/** What stacks its children one under another, which its alignItems places across. */
const STACKS = new Set(["Email", "Page", "Document", "DocumentPage", "PageHeader", "PageFooter", "Section", "Column"]);

/** What a browser gives text where nothing says otherwise. */
const BROWSER_TEXT: Record<string, unknown> = { fontSize: 16, fontStyle: "normal", letterSpacing: 0, textAlign: "left", textTransform: "none" };

export interface RaiseOptions {
  /** An Email's pictures' files (each Canvas's, and Svg's): render()'s assets, its `url` giving no `blob:` URL here. */
  assets?: EmailAssets;
}

/**
 * Each of an Email's pictures (a Canvas, an Svg on its own) put in the template as the Image of its file render()
 * writes, where the template has it (a picture's path counts children as given; the layout's, as they are): the builder's image tool takes it, or a block it's in drawn as HTML links its
 * file. Returns the places of those put in (what's in a custom element isn't in the template: its block links them).
 */
function picturesAsImages(root: Node, pictures: ReadonlyArray<{ path: string; name: string; src: string; width: number; height: number }>, linkedByUrl: boolean, report: string[], nothing: WeakSet<Node>): Set<string> {
  const byPath = new Map(pictures.map((picture) => [picture.path, picture]));
  const placed = new Set<string>();
  const visit = (node: Node, given: string) => {
    node.children?.forEach((child, index, children) => {
      if (typeof child === "string") return;
      const inTemplate = `${given}.children[${givenIndex(children, index)}]`;
      if (child.type !== "Canvas" && child.type !== "Svg") return visit(child, inTemplate);
      const picture = byPath.get(inTemplate);
      if (!picture) {
        // One of no size draws nothing: left where it is (what's after it keeps its place), and out of the design.
        nothing.add(child);
        return;
      }
      const alt = child.type === "Svg" ? child.props?.title : child.props?.alt;
      node.children![index] = {
        ...(child.id ? { id: child.id } : {}),
        type: "Image",
        props: { src: { src: picture.src, width: picture.width, height: picture.height }, alt: alt ?? "" },
        style: { width: picture.width },
        ...(child.hidden ? { hidden: child.hidden } : {}),
        ...(child.displayCondition ? { displayCondition: child.displayCondition } : {}),
      };
      placed.add(inTemplate);
      report.push(`${inTemplate}: a ${child.type} in an Email is a picture: it goes to the builder as an image of its file (${linkedByUrl ? "where assets.url says" : `${picture.name}, which render() returns`}), edited in code`);
    });
  };
  visit(root, "root");
  return placed;
}

export function raise(element: React.ReactElement, options: RaiseOptions = {}): Raised {
  const report: string[] = [];
  // The builder takes a design's element; a snapshot is the guardrail path's, which the builder isn't part of.
  if (snapshotData(element)) return { body: null, report: ["builder/snapshot: toDesign() takes a design's element, not a snapshot"] };
  const { document, diagnostics, components, template } = collectTemplate(element);
  // A template's guardrails aren't the builder's: it takes the design a template builds, as a plain root.
  if (template) return { body: null, report: [`builder/template: the design's root is the template ${template.id}: the builder takes the design it builds, toDesign(Template.design(values))`] };
  if (!document || diagnostics.some((d) => d.severity === "error")) return { body: null, report: diagnostics.filter((d) => d.severity === "error").map((d) => `${d.path}: ${d.message}`) };
  const root = document.root;
  if (root.type !== "Email" && root.type !== "Page" && root.type !== "Document") {
    return { body: null, report: [`root: the builder edits an Email, a Page or a Document, not a ${root.type}`] };
  }
  if (holdsPageNumber(root)) report.push("root: a PageNumber goes to the builder as its token ({{page_number}}), which the editor's PDF prints as it is: the builder has no page numbers yet");
  // The theme is written as values: what each block holds is what the theme gave it there.
  if (document.theme && Object.keys(document.theme).length) report.push("root: the theme's tokens, variants and named styles are written as the values they give each block: the builder keeps no theme");
  // The scopes around each node, outermost first, for a block drawn on its own (a locked block).
  const enclosing = new Map<Node, Array<{ [key: string]: Json }>>();
  const scopes = (node: Node, around: Array<{ [key: string]: Json }>) => {
    enclosing.set(node, around);
    const inner = node.tokens ? [...around, node.tokens] : around;
    for (const child of node.children ?? []) if (typeof child !== "string") scopes(child, inner);
  };
  scopes(root, []);
  const badAssets = checkAssetsOption(options.assets);
  if (badAssets.length) return { body: null, report: badAssets.map((d) => `${d.path}: ${d.message}`) };
  const prepared = prepareTemplate(document, { components, assets: options.assets });
  if (!prepared.resolved) return { body: null, report: prepared.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.path}: ${d.message}`) };
  if (prepared.pictures?.length) {
    if (!options.assets) {
      return {
        body: null,
        report: [
          `${prepared.pictures[0]!.path}: a Canvas (or an Svg) in an Email is a picture, a PNG file it links to: toDesign(email, { assets }) with the assets render() takes, so its image links to the file render() returns; an assets.url gives a hosted address or a data: URI here, as the builder can't load a blob: URL`,
        ],
      };
    }
  }
  // Each picture as the Image of its file; one of no size, nothing.
  const nothing = new WeakSet<Node>();
  const placed = root.type === "Email" ? picturesAsImages(root, prepared.pictures ?? [], options.assets?.url !== undefined, report, nothing) : new Set<string>();
  const resolvedRoot = prepared.resolved.root;
  const resolved = new Map<string, ResolvedNode>();
  const index = (node: ResolvedNode) => {
    resolved.set(node.path, node);
    for (const child of node.children) if (typeof child !== "string") index(child);
  };
  index(resolvedRoot);
  const at = (path: string) => resolved.get(path)!;
  // The template's nodes by their place in it: a Grid's children are in the Rows and cells it's laid out in.
  const templatePath = prepared.resolved.templatePath ?? ((path: string) => path);
  const inTemplate = new Map<string, ResolvedNode[]>();
  for (const node of resolved.values()) {
    const place = templatePath(node.path);
    inTemplate.set(place, [...(inTemplate.get(place) ?? []), node]);
  }
  inPx(document.root, "root", (path) => inTemplate.get(path) ?? [], baseViewport(resolvedRoot), report);

  /** A part, with its hidden properties. */
  const put = <T extends { values: Values }>(made: T, values: Values = {}): T => {
    made.values = merge(made.values, values);
    return made;
  };
  const sayLeftOut = (tool: string, node: Node, path: string, fields: readonly string[]) => {
    const left = leftOut(tool, node, fields);
    if (left.length) report.push(`${path}: the builder's ${tool} has no place for ${left.join(", ")}: left out`);
  };
  /** A Row with a child of its own size, whose width the layout doesn't know. */
  const unsized = (node: Node, path: string) => childrenOf(node, path).some(({ child, path: childPath }) => !child.hidden?.desktop && resolved.get(childPath)?.width === null);
  const childrenOf = (node: Node, path: string): Child[] =>
    (node.children ?? []).map((child, i) => ({ child, path: `${path}.children[${i}]` })).filter((c): c is Child => typeof c.child !== "string" && !nothing.has(c.child));

  /** A node's parent, as resolved. */
  const parentOf = (path: string) => resolved.get(path.replace(/\.children\[\d+\]$/, ""));
  /** The direction its nearest ancestor below the root sets (a Row's `dir`), which its place gives it over the root's. */
  const directionAt = (path: string): Json | undefined => {
    const up = path.replace(/\.children\[\d+\]$/, "");
    return up === path || up === "root" ? undefined : (resolved.get(up)?.props.dir ?? directionAt(up));
  };
  /**
   * The text styles a node inherits from its ancestors (its parent's, as resolved) that its root doesn't give it, drawn
   * in `dir` where that's its place's direction, not its own: there, unless it aligns itself, the root starts its text on
   * that side.
   */
  const inheritedText = (path: string, dir?: Json): Record<string, Json> => {
    const parent = parentOf(path);
    if (!parent) return {};
    // (Its text metrics as px: what they came to, not as written in rem or em.)
    const { lineHeightPx: _px, authored: _authored, ...text } = parent.text;
    const given = dir === undefined || root.style?.textAlign !== undefined ? resolvedRoot.text : { ...resolvedRoot.text, textAlign: dir === "rtl" ? "right" : "left" };
    return Object.fromEntries(Object.entries(text).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(given[key as keyof typeof text]))) as Record<string, Json>;
  };
  /** The text styles markup takes from around it that it wouldn't get in the builder: the body holds the root's color, font and weight, and nothing else takes a browser's defaults' place. */
  const textAround = (path: string): Record<string, Json> => {
    const parent = parentOf(path);
    if (!parent) return {};
    const { lineHeightPx: _px, authored: _authored, ...text } = parent.text;
    const given: Record<string, unknown> = { ...BROWSER_TEXT, color: resolvedRoot.text.color, fontFamily: resolvedRoot.text.fontFamily, fontWeight: resolvedRoot.text.fontWeight };
    return Object.fromEntries(Object.entries(text).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(given[key]))) as Record<string, Json>;
  };
  const place: Place = {
    at,
    report,
    put,
    sayLeftOut,
    locked: (node, path, why, around, condition) => {
      report.push(`${path}: ${why}: ${root.type === "Document" ? `it's an HTML block of its own markup in the design: ${NOT_IN_DOCUMENTS}` : "it's an HTML block of its own markup in the builder (it can be moved, not edited)"}`);
      const own = at(path);
      // In a stack, it's drawn as wide as the stack gives it, its block's width in the builder, and placed across it by
      // the stack's alignItems: its own width (a share of it, a Button's) is then its own, once. In a Row, its column is
      // its cell, as wide as it is, which it fills as Elements draws a Row's child (`cell`): its sizes there are the
      // Row's, taken already (a Row's alignItems is up and down, which its column already gives it). Where its Row stays
      // side by side on phones, so is its phone width, which a builder column has none of: left out, and said (what a
      // custom element renders is laid out as `own`, its sizes those). A phone limit is its own, in its cell too, but in
      // a Page, where it's its cell, one that's a share of the Row is the Row's: left out there too, and said.
      const parent = parentOf(path);
      const stacked = parent !== undefined && STACKS.has(parent.type);
      const sideBySide = parent?.type === "Row" && parent.props.stackOnMobile === false;
      const width = (stacked ? (own.available ?? own.width) : (own.width ?? own.available)) ?? Number(resolvedRoot.width);
      // A Section (your own element's too, laid out as one) spans the window, with no place across its root: it's drawn
      // directly in the root, where it goes, not in a Column.
      const across = stacked && own.type !== "Section" ? parent.style.alignItems : undefined;
      // The pictures drawn in it (a custom element's Canvas): their files are the template's. (One the template has in
      // it, as in a Layer, is an Image of its file already.) By their places as laid out, as `path` is (in a Grid, its
      // cells' places, not the template's).
      const inside = (prepared.pictures ?? []).filter((picture) => !placed.has(picture.path) && (picture.laidOut === path || picture.laidOut.startsWith(`${path}.`) || picture.laidOut.startsWith(`${path}(`)));
      // Its direction as render() gives it there: an ltr Row's in an rtl Email (its pictures named as render() names them).
      const direction = directionAt(path);
      const where: Where = {
        theme: document.theme,
        scopes: enclosing.get(node),
        alignItems: across,
        phoneWidth: phoneWidth(resolvedRoot),
        ...(stacked ? {} : { cell: { stacksOnPhones: !sideBySide } }),
        ...(direction !== undefined ? { dir: direction } : {}),
        ...(options.assets ? { assets: options.assets, at: path, pictures: inside } : {}),
      };
      const shareOfRow = typeof own.mobile?.maxWidth === "string" && own.mobile.maxWidth.trim().endsWith("%") && resolvedRoot.type !== "Email";
      const leftOut = !stacked && sideBySide ? [...(own.mobile?.width !== undefined ? ["mobile.width"] : []), ...(shareOfRow ? ["mobile.maxWidth"] : [])] : [];
      if (leftOut.length) report.push(`${path}: the builder's column has no place for ${leftOut.join(", ")}: left out`);
      // Hidden where it is as the builder's block too, so the space around it goes with it (its markup hides it as well):
      // as laid out, where what a custom element renders is hidden too. Its display condition is only the block's, whose
      // tags the builder writes around it: in the markup as well, they'd be written twice.
      const { displayCondition, ...unconditional } = node;
      if (root.type !== "Email" && holdsCondition(own, condition ? undefined : displayCondition)) report.push(`${path}: the display conditions in it are left out: only an Email's markup holds them`);
      // The markup of an Email's Layer draws its Image as its background, which holds what's over it: its condition isn't in it.
      if (root.type === "Email") for (const at of conditionalBackgrounds(own)) report.push(`${at}: a Layer's Image is drawn as its background in the block's markup, so its display condition is left out and it's shown to everyone: put the condition on the Layer`);
      return put({ ...lockedHtml(condition ? node : unconditional, width, root, components, around, inheritedText(path, direction), where), hiding: hiding({ ...node, hidden: own.hidden ?? node.hidden, displayCondition: condition ?? displayCondition }) });
    },
    stack: (node, path, around) => stack(node, path, at(path), around),
    textAround,
    startsRight: (path) => root.type !== "Email" && (at(path).props.dir ?? directionAt(path) ?? resolvedRoot.props.dir) === "rtl",
  };

  /** A stack's blocks, its gap above each but the first, its padding around them. */
  const stack = (node: Node, path: string, own: ResolvedNode, around: Sides): Block[] => {
    const gap = gapOf(own);
    const pad = add(padding(node), around);
    // An empty stack in it (a plain Column with nothing in it) is only space: it goes to the block after it.
    const empty = (child: Node) => child.type === "Column" && !hasBox(child) && !(child.children ?? []).some((c) => typeof c !== "string");
    const all = childrenOf(node, path);
    const children = all.filter(({ child }) => !empty(child));
    let carry = 0;
    const carried: number[] = [];
    for (const { child } of all) {
      if (empty(child)) carry += padding(child).top + padding(child).bottom;
      else {
        carried.push(carry);
        carry = 0;
      }
    }
    return children.flatMap(({ child, path: childPath }, i) => {
      const last = i === children.length - 1;
      const space: Sides = { top: (i === 0 ? pad.top : gap) + carried[i], right: pad.right, bottom: last ? pad.bottom + carry : 0, left: pad.left };
      const said = report.length;
      let made = ([] as Block[]).concat(blockTool(child, childPath, own, space, place));
      // The stack's display condition is each block's, around its own. Where the two can't be one, the block is the
      // child's markup, which holds the child's (and what was said of its blocks isn't so).
      const { displayCondition } = node;
      if (made.every((one) => nests(displayCondition, one.hiding.displayCondition))) for (const one of made) one.hiding = { ...one.hiding, displayCondition: nested(displayCondition, one.hiding.displayCondition) };
      else {
        report.length = said;
        made = [place.locked(child, childPath, TOO_LONG, space, displayCondition)];
      }
      return given(made, childPath, space);
    });
  };

  const writer: Writer = { at, put, sayLeftOut, place, childrenOf, stack };
  const row = (node: Node, path: string, band: Values, outer: Sides, bandHidden: Values, arranged?: ResolvedNode) => rowOf(writer, node, path, band, outer, bandHidden, arranged);
  const boxRow = (node: Node, path: string, band: Values, outer: Sides, bandHidden: Values, inset?: { left: number; right: number }) => boxRowOf(writer, node, path, band, outer, bandHidden, inset);

  /** A one-column row of the builder's holding blocks (content directly in the root, or a Section's). */
  const oneColumn = (blocks: Run, stackNode: ResolvedNode, band: Values, pad: Sides, bandHidden: Values, sectionHiding: Values = {}): Row => {
    const gap = gapOf(stackNode);
    const contents = blocks.flatMap(({ child, path, why }, i) => {
      const space: Sides = { top: i === 0 ? pad.top : gap, right: pad.right, bottom: i === blocks.length - 1 ? pad.bottom : 0, left: pad.left };
      return given(([] as Block[]).concat(why ? place.locked(child, path, why, space) : blockTool(child, path, stackNode, space, place)), path, space);
    });
    // A run with nothing in it but space (an empty Section): its space as the row's padding.
    const empty = !contents.length;
    const made = put(rowWith([1], { padding: empty ? cssSides({ ...pad, left: 0, right: 0 }) : "0px", ...sectionHiding, ...band }, [columnWith({ padding: "0px" }, contents)]), bandHidden);
    made.run = true;
    // Children that draw nothing (a plain Column holding only an empty one): its row holds the run's space, which no
    // child draws (`path` ""), given so spacing it on each device takes it off there and gives it to what shows.
    if (empty && blocks.length) made.given = { path: "", top: pad.top, bottom: pad.bottom };
    return made;
  };

  /**
   * The root's children, or a Section's: Rows, Grids and boxes as rows of their own, runs of blocks as one-column rows.
   * `sectionHiding`: where each of them is hidden, and its display condition, as what's around them is (the Section's,
   * and a plain Column's holding Rows).
   */
  const rows = (children: Child[], stackNode: ResolvedNode, band: Values, pad: Sides, section?: Node, sectionHiding: Values = section ? hiddenWhere(section) : {}): Row[] => {
    const out: Row[] = [];
    let run: Run = [];
    const gap = gapOf(stackNode);
    const around = sectionHiding.displayCondition as DisplayCondition | undefined;
    // A Section's border, as the part of it around each of its rows.
    const border = (section?.style?.border ?? {}) as Record<string, Json>;
    const count = Math.max(1, countRows(children, around));
    const bandHidden = (r: number): Values => {
      const lines = { left: border.left, right: border.right, ...(r === 0 ? { top: border.top } : {}), ...(r === count - 1 ? { bottom: border.bottom } : {}) };
      const own = Object.fromEntries(Object.entries(lines).filter(([, line]) => line !== undefined));
      return Object.keys(own).length ? { sectionBorder: builderBorder(own as never) } : {};
    };
    const flush = (last: boolean) => {
      if (!run.length) return;
      const top = out.length === 0 ? pad.top : gap;
      out.push(oneColumn(run, stackNode, band, { ...pad, top, bottom: last ? pad.bottom : 0 }, bandHidden(out.length), sectionHiding));
      run = [];
    };
    /** A line above or below something, a Divider in a row of its own: a column's border fills the row, and moves with its alignItems. */
    const lineRow = (line: Json | undefined, space: Sides, node: Node, path: string) => {
      if (!line) return;
      const [divider] = given([put(block("divider"), { border: builderBorder({ top: line as never }), width: "100%", textAlign: "center", containerPadding: cssSides(space) })], path, space);
      out.push(put(rowWith([1], { padding: "0px", ...within(hiding(node), { ...band, ...sectionHiding }) }, [columnWith({ padding: "0px" }, [divider])]), bandHidden(out.length)));
    };
    /** A plain Column as a row of its own: its display condition is the row's (inside its Section's), what's in it keeps its own. */
    const conditionedRow = (child: Node, path: string, space: Sides): Row => {
      const { displayCondition, ...shown } = child;
      enclosing.set(shown, enclosing.get(child) ?? []);
      const made = oneColumn([{ child: shown, path }], stackNode, band, space, bandHidden(out.length), within({ displayCondition }, sectionHiding));
      // It can't hold the Section's space where nothing in it shows (spacing.ts): that's there whatever the condition says.
      if (displayCondition) made.run = false;
      return made;
    };
    children.forEach(({ child, path }, i) => {
      const last = i === children.length - 1;
      const outer = (): Sides => ({ ...pad, top: out.length === 0 ? pad.top : gap, bottom: last ? pad.bottom : 0 });
      const lines = child.type === "Row" || lineBox(child) ? linesOf(at(path).style.border) : undefined;
      if (tooLong(child, around)) {
        // Its display condition is its block's, inside the row's, what's around it.
        run.push({ child, path, why: TOO_LONG });
      } else if (lines && !(child.type === "Row" && unsized(child, path))) {
        flush(false);
        const o = outer();
        const within = { ...o, top: lines.top ? 0 : o.top, bottom: lines.bottom ? 0 : o.bottom };
        lineRow(lines.top, { ...o, bottom: 0 }, child, path);
        if (child.type === "Row") out.push(...given([row(child, path, { ...band, ...sectionHiding }, within, bandHidden(out.length))], path, within));
        else {
          const { border: _border, ...style } = child.style ?? {};
          out.push(conditionedRow({ ...child, style }, path, within));
        }
        lineRow(lines.bottom, { ...o, top: 0 }, child, path);
      } else if (child.type === "Column" && !hasBox(child) && hasLayout(child)) {
        // A plain stack holding Rows: its children are rows of their own, its padding around them, its display condition each's.
        flush(false);
        const o = outer();
        out.push(...rows(childrenOf(child, path), at(path), band, add(o, padding(child)), section, within(hiddenWhere(child), sectionHiding)));
      } else if (child.type === "Row" && unsized(child, path)) {
        // Children that take their own width (a line of links) have no share a builder column can hold.
        run.push({ child, path, why: "a Row whose children take their own width (a line of links)" });
      } else if (child.type === "Row") {
        flush(false);
        const o = outer();
        out.push(...given([row(child, path, { ...band, ...sectionHiding }, o, bandHidden(out.length))], path, o));
      } else if (child.type === "Grid") {
        // A Grid is the Column of Rows it's laid out as: each of its Rows a row of the builder's, each cell a column.
        flush(false);
        const arranged = at(path);
        const gridGap = gapOf(arranged);
        sayLeftOut("row", child, path, ["props.columns", "props.stackOnMobile", "style.gap", "style.rowGap", "style.alignItems", ...TEXT_FOLDED]);
        // Each cell holds the Grid's child there, as the template has it. Its rows are hidden where it is (its arranged
        // Rows don't carry its hiding: the Column they're in does).
        const items = (child.children ?? []).filter((item): item is Node => typeof item !== "string");
        const gridHiding = hiddenWhere(child);
        let next = 0;
        arranged.children.forEach((gridRow, r) => {
          if (typeof gridRow === "string") return;
          const shape = nodeOf(gridRow);
          const cells = (shape.children ?? []).map((cell) => (typeof cell !== "string" && cell.children?.length ? { ...cell, children: [items[next++]] } : cell));
          const space = { ...pad, top: r === 0 ? (out.length === 0 ? pad.top : gap) : gridGap, bottom: last && r === arranged.children.length - 1 ? pad.bottom : 0 };
          out.push(...given([row({ ...shape, children: cells }, gridRow.path, within(gridHiding, { ...band, ...sectionHiding }), space, bandHidden(out.length), gridRow)], gridRow.path, space));
        });
      } else if (child.type === "Column" && (boxesRow(child) || !childrenOf(child, path).length) && !hasLayout(child)) {
        flush(false);
        const o = outer();
        // A builder row has no room at its sides: the space around a box goes into its column, where nothing shows it
        // isn't around the box. A box that's painted fills its column, so that space is columns of its own beside it.
        const painted = PAINT.some((key) => child.style?.[key] !== undefined || child.mobile?.[key] !== undefined);
        const box = painted ? child : { ...child, style: { ...child.style, padding: add(padding(child), { left: o.left, right: o.right }) } };
        out.push(...given([boxRow(box, path, { ...band, ...sectionHiding }, { top: o.top, right: 0, bottom: o.bottom, left: 0 }, bandHidden(out.length), painted ? { left: o.left, right: o.right } : undefined)], path, o));
      } else if (ownRow(child, around)) {
        flush(false);
        out.push(conditionedRow(child, path, outer()));
      } else run.push({ child, path });
    });
    flush(true);
    return out;
  };

  const top = childrenOf(root, "root");
  const body: Row[] = [];
  const headers: Row[] = [];
  const footers: Row[] = [];
  let loose: Child[] = [];
  const reading: Reading = { at, childrenOf };
  const flushLoose = () => {
    if (loose.length) {
      const looseRows = rows(loose, resolvedRoot, {}, ZERO);
      spaceRows(looseRows, { children: loose, pad: ZERO, gap: gapOf(resolvedRoot) }, reading, () => oneColumn([], resolvedRoot, {}, ZERO, {}));
      body.push(...looseRows);
    }
    loose = [];
  };
  /** A page break of the builder's, in a row of its own. */
  const pageBreak = () => rowWith([1], { padding: "0px" }, [columnWith({ padding: "0px" }, [block("page_break")])]);
  // In a Document, a page break goes where a page starts or ends (the builder breaks at each).
  let last: "page" | "break" | "other" | null = null;
  const breakBefore = () => {
    if (last && last !== "break") body.push(pageBreak());
  };
  for (const [i, { child, path }] of top.entries()) {
    if (child.type === "Section") {
      flushLoose();
      if (last === "page") breakBefore();
      last = "other";
      const own = at(path);
      sayLeftOut("row", child, path, ["style.backgroundColor", "style.padding", "mobile.padding", "style.border", "style.gap", "mobile.gap", "style.alignItems", ...TEXT_FOLDED]);
      if (phoneSidesDiffer(child)) report.push(`${path}: the builder's row has no place for mobile.padding at its sides: left out`);
      const band = own.style.backgroundColor !== undefined ? { backgroundColor: own.style.backgroundColor as string } : {};
      if (child.mobile?.border !== undefined) report.push(`${path}: the builder's row has no border on phones: left out`);
      const sectionRows = rows(childrenOf(child, path), own, band, padding(child), child);
      spaceRows(sectionRows, { children: childrenOf(child, path), pad: padding(child), phonePad: phonePadOf(child), gap: gapOf(own), phoneGap: phoneGapOf(child), hidden: own.hidden }, reading, () => oneColumn([], own, band, ZERO, {}, hiddenWhere(child)));
      if (child.id && sectionRows[0]) put(sectionRows[0], builderId(child.id, "u_row"));
      // An empty Section (a band of space) is a row with nothing in it.
      const phonePad = phonePadOf(child);
      const empty = (): Row => {
        const made = oneColumn([], own, band, padding(child), {}, hiding(child));
        // Its padding on phones, where it's its own, at its top and bottom.
        if (phonePad && (phonePad.top !== padding(child).top || phonePad.bottom !== padding(child).bottom)) put(made, { _override: { mobile: { padding: cssSides({ ...phonePad, left: 0, right: 0 }) } } });
        return made;
      };
      body.push(...(sectionRows.length ? sectionRows : [empty()]));
    } else if (child.type === "DocumentPage") {
      flushLoose();
      breakBefore();
      last = "page";
      sayLeftOut("row", child, path, ["style.gap", "style.alignItems", ...TEXT_FOLDED]);
      const pageRows = rows(childrenOf(child, path), at(path), {}, ZERO);
      body.push(...(pageRows.length ? pageRows : [oneColumn([], at(path), {}, ZERO, {})]));
    } else if (child.type === "PageBreak") {
      flushLoose();
      const content = top.slice(i + 1).some((c) => !["PageHeader", "PageFooter", "PageBreak"].includes(c.child.type));
      if (last === null || !content) report.push(`${path}: a page break with nothing before or after it is no page in Elements, and a blank page in the builder`);
      body.push(pageBreak());
      last = "break";
    } else if (child.type === "PageHeader" || child.type === "PageFooter") {
      sayLeftOut("row", child, path, ["style.gap", "style.alignItems", "style.padding", "style.backgroundColor", "style.border", ...TEXT_FOLDED]);
      const bandOf = at(path).style.backgroundColor !== undefined ? { backgroundColor: at(path).style.backgroundColor as string } : {};
      (child.type === "PageHeader" ? headers : footers).push(...rows(childrenOf(child, path), at(path), bandOf, padding(child), child));
    } else {
      if (last === "page") breakBefore();
      last = "other";
      loose.push({ child, path });
    }
  }
  flushLoose();

  const style = resolvedRoot.style;
  const text = resolvedRoot.text;
  sayLeftOut("body", root, "root", [
    "props.width", "props.previewText", "props.dir", "props.title", "props.size", "props.orientation",
    "style.backgroundColor", "style.color", "style.fontFamily", "style.fontWeight", "style.gap", "style.alignItems", ...TEXT_FOLDED,
  ]);
  // What the builder changes when it loads the design.
  const width = Number(resolvedRoot.width);
  if (root.type === "Email" && writtenPx(width) > MAX_EMAIL_WIDTH) report.push(`root: an email ${cssPx(width)} wide: the builder makes an email ${MAX_EMAIL_WIDTH}px wide at most, so it becomes ${MAX_EMAIL_WIDTH}px`);
  if (root.type === "Document") {
    const page = pageAsDrawn(root.props);
    if (page) report.push(page);
    const bands = [...(headers.length ? ["header"] : []), ...(footers.length ? ["footer"] : [])];
    if (bands.length) report.push(`root: its ${bands.join(" and ")}: the builder draws a document's header and footer, and puts them in its PDF, only on plans with headers and footers`);
  }
  const common: BodyFields = {
    contentWidth: cssPx(width),
    textColor: text.color,
    fontFamily: builderFont(String(text.fontFamily)),
    ...(text.fontWeight !== 400 ? { fontWeight: text.fontWeight } : {}),
    ...(root.props?.dir ? { textDirection: root.props.dir as string } : {}),
  };
  // Its title, the builder's accessibility title (which its export writes as the page's <title>).
  const title = typeof root.props?.title === "string" && root.props.title ? { accessibilityTitle: root.props.title } : {};
  // Its id, the body's.
  const id = root.id ? { id: root.id } : {};
  // A Document's margin: the builder has one for every side (design.ts), the template's sides kept where they differ.
  const margin = root.type === "Document" ? { margin: cssSides((root.props?.margin as Sides | undefined) ?? DOCUMENT_MARGIN) } : {};
  // No background is none (the builder's own default is a grey).
  const bodyHidden = { ...hiddenOf("body", root, ["props.margin"]), ...margin, ...title, backgroundColor: (style.backgroundColor as string | undefined) ?? "" };
  if (root.type === "Document") {
    const paper = { documentSize: (root.props?.size as string | undefined) ?? "A4", documentOrientation: (root.props?.orientation as string | undefined) ?? "portrait" };
    return { body: { root: root.type, fields: { ...common, ...paper }, ...id, values: bodyHidden, rows: body, headers, footers }, report };
  }
  const previewText = root.type === "Email" && root.props?.previewText ? { previewText: String(root.props.previewText) } : {};
  return { body: { root: root.type, fields: common, ...previewText, ...id, values: bodyHidden, rows: body }, report };
}

/** The places of the Images a Layer in a laid-out node draws as its background, those with a display condition. */
const conditionalBackgrounds = (node: ResolvedNode): string[] => {
  const children = node.children.filter((child): child is ResolvedNode => typeof child !== "string");
  const base = node.type === "Layer" ? children.find((child) => !(child.hidden?.mobile && child.hidden?.desktop)) : undefined;
  return [...(base?.displayCondition ? [base.path] : []), ...children.flatMap(conditionalBackgrounds)];
};

/** What a one-column row holds, each a block or blocks; `why`: one that's an HTML block of its own markup. */
type Run = Array<Child & { why?: string }>;

/** Whether what's in a laid-out node has a display condition (what a custom element renders too), itself included where it's another than `known`. */
const holdsCondition = (node: ResolvedNode, known?: DisplayCondition): boolean =>
  (node.displayCondition !== undefined && node.displayCondition.before !== known?.before) || node.children.some((child) => typeof child !== "string" && holdsCondition(child));

/**
 * What's a row of the builder's, or several, with a display condition that can't be one with those around it: it's an
 * HTML block in a row of theirs. (A plain Column's blocks take its own, inside the row's.)
 */
const tooLong = (node: Node, around: DisplayCondition | undefined): boolean =>
  !nests(around, node.displayCondition) && (node.type === "Row" || node.type === "Grid" || (node.type === "Column" && (boxesRow(node) || hasLayout(node) || !(node.children ?? []).some((child) => typeof child !== "string"))));

/**
 * Whether a plain Column with a display condition is a row of its own, which holds it: there's another in it. Both on
 * its blocks would be one condition, and the builder has a place for each.
 */
const ownRow = (node: Node, around: DisplayCondition | undefined): boolean => {
  const inside = (column: Node): boolean => (column.children ?? []).some((child) => typeof child !== "string" && (child.displayCondition !== undefined || (child.type === "Column" && inside(child))));
  return node.type === "Column" && node.displayCondition !== undefined && inside(node) && nests(around, node.displayCondition);
};

/** How many rows of the builder's children make in the display conditions around them (a Grid's rows each, runs of blocks one). */
function countRows(children: Child[], around?: DisplayCondition): number {
  let count = 0;
  let run = false;
  for (const { child } of children) {
    if (tooLong(child, around)) {
      if (!run) count++;
      run = true;
      continue;
    }
    // A line above or below it is a row of its own.
    const lines = child.type === "Row" || lineBox(child) ? linesOf(child.style?.border) : undefined;
    count += (lines?.top ? 1 : 0) + (lines?.bottom ? 1 : 0);
    if (lineBox(child) && lines) {
      count++;
      run = false;
    } else if (child.type === "Column" && !hasBox(child) && hasLayout(child)) {
      count += countRows((child.children ?? []).filter((c): c is Node => typeof c !== "string").map((c) => ({ child: c, path: "" })), nested(around, child.displayCondition));
      run = false;
    } else if (child.type === "Row" || (child.type === "Column" && (boxesRow(child) || !(child.children ?? []).some((c) => typeof c !== "string")) && !hasLayout(child))) {
      count++;
      run = false;
    } else if (child.type === "Grid") {
      count += Math.ceil((child.children ?? []).filter((c) => typeof c !== "string").length / Math.max(1, Number(child.props?.columns ?? 2)));
      run = false;
    } else if (ownRow(child, around)) {
      count++;
      run = false;
    } else if (!run) {
      count++;
      run = true;
    }
  }
  return count;
}

/** A Column whose only look is lines above or below it, around blocks a builder column can hold. */
const lineBox = (node: Node): boolean => {
  if (node.type !== "Column" || hasLayout(node) || !linesOf(node.style?.border)) return false;
  const { border: _border, ...style } = node.style ?? {};
  return !hasBox({ ...node, style });
};

/** Whether a box holds a layout a builder column can't (a Row, a Grid): it's locked instead. */
const hasLayout = (node: Node): boolean => (node.children ?? []).some((child) => typeof child !== "string" && (child.type === "Row" || child.type === "Grid" || child.type === "Layer" || (child.type === "Column" && hasLayout(child))));

/** A resolved node as a template node (a Grid's arranged Rows, which the template doesn't have). */
export function nodeOf(node: ResolvedNode): Node {
  return {
    type: node.type,
    ...(node.id ? { id: node.id } : {}),
    props: node.props,
    style: node.style,
    ...(node.hidden ? { hidden: node.hidden } : {}),
    children: node.children.map((child) => (typeof child === "string" ? child : nodeOf(child))),
  };
}

/**
 * A Page's padding and gaps in rem, em, % or a viewport unit as the px they come to at the base window: the builder's
 * rows, columns and blocks take them in px, and add them up. Said in the report. `at`: a template node's resolved node.
 */
function inPx(node: Node, path: string, at: (path: string) => ResolvedNode[], viewport: { width: number; height: number }, report: string[]): void {
  // Its resolved node, and those laid out from it (a Grid's Rows and cells), whose styles the builder also reads.
  const all = at(path);
  const own = all.find((resolved) => resolved.type === node.type) ?? all[0];
  for (const where of ["style", "mobile"] as const) {
    if (!own) break;
    const padding = node[where]?.padding as Record<string, Json> | undefined;
    if (padding && typeof padding === "object" && Object.values(padding).some((side) => typeof side === "string")) {
      // A padding's percentages are of the width it's in; a Section's, of the window it spans.
      const of = own.type === "Section" ? viewport.width : own.available;
      const sides = Object.fromEntries(Object.entries(padding).map(([side, value]) => [side, Math.max(0, Math.round(lengthPx(value, of, own.text.fontSize, viewport) ?? 0))]));
      report.push(`${path}: the builder's padding is in px: ${where}.padding is the ${["top", "right", "bottom", "left"].map((side) => `${sides[side]}px`).join(" ")} it comes to in the Page's widest window`);
      node[where] = { ...node[where], padding: sides };
    }
    for (const key of ["gap", "rowGap"] as const) {
      const value = node[where]?.[key];
      if (typeof value !== "string") continue;
      // A gap's percentages are of the box's own width inside its padding.
      const px = Math.max(0, Math.round(lengthPx(value, own.contentWidth ?? own.available, own.text.fontSize, viewport) ?? 0));
      report.push(`${path}: the builder's gaps are in px: ${where}.${key} is the ${px}px it comes to in the Page's widest window`);
      node[where] = { ...node[where], [key]: px };
    }
    // The builder reads a box's gaps from its laid-out nodes, under the keys they're laid out with (a Grid's rowGap is
    // its arranged Column's gap): each in px too. And its padding, which its blocks are written from.
    for (const resolved of all) {
      const values = resolved[where];
      for (const key of ["gap", "rowGap"] as const) {
        if (values && typeof values[key] === "string") values[key] = Math.max(0, Math.round(lengthPx(values[key], resolved.contentWidth ?? resolved.available, resolved.text.fontSize, viewport) ?? 0));
      }
      const sides = node[where]?.padding;
      if (values && values.padding && typeof values.padding === "object" && Object.values(values.padding as Record<string, Json>).some((side) => typeof side === "string") && sides) values.padding = sides;
    }
    // Every other style the builder takes, where it holds a Page's value (rem, em, a viewport unit, calc(), a word such
    // as fit-content): the px it comes to where the style takes px, else left out. Its laid-out nodes get the same.
    for (const [key, value] of Object.entries(node[where] ?? {})) {
      if (key === "padding" || key === "gap" || key === "rowGap" || value === undefined) continue;
      const spec = own.definition.style[key] as { kind: { parse(input: unknown): { ok: boolean } }; pageKind?: unknown } | undefined;
      if (!spec?.pageKind || spec.kind.parse(value).ok) continue;
      const px = pageValuePx(key, value, where, own, viewport);
      const taken = px === null ? undefined : [px, `${px}px`].find((candidate) => spec.kind.parse(candidate).ok);
      if (taken !== undefined) report.push(`${path}: the builder's ${key} is in px: ${where}.${key} is the ${px}px it comes to in the Page's widest window`);
      else report.push(`${path}: the builder has no place for ${where}.${key} ${JSON.stringify(value)}, a Page's value: left out`);
      const put = (values: Record<string, Json> | undefined) => {
        if (!values || values[key] === undefined) return values;
        const { [key]: _, ...rest } = values;
        return taken === undefined ? rest : { ...rest, [key]: taken };
      };
      node[where] = put(node[where] as Record<string, Json>) as never;
      for (const resolved of all) if (resolved[where]) (resolved as { [K in typeof where]?: Record<string, Json> })[where] = put(resolved[where] as Record<string, Json>);
    }
  }
  node.children?.forEach((child, index) => typeof child !== "string" && inPx(child, `${path}.children[${index}]`, at, viewport, report));
}

/**
 * A Page's value of a style as the px it comes to in the Page's widest window, rounded; null where it isn't a length
 * the layout knows (fit-content, a percentage of what the builder doesn't hold, a length in ch). A font size and a line
 * height are the node's text's, as laid out.
 */
function pageValuePx(key: string, value: Json, where: "style" | "mobile", own: ResolvedNode, viewport: { width: number; height: number }): number | null {
  if (where === "style" && key === "fontSize") return Math.round(own.text.fontSize);
  if (where === "style" && key === "lineHeight") return Math.round(own.text.lineHeightPx);
  // A width's percentages are of where it is; a corner's of its own box, which the builder doesn't hold.
  const of = /^(width|minWidth|maxWidth)$/.test(key) ? own.available : null;
  const px = lengthPx(value, of, own.text.fontSize, viewport);
  return px === null ? null : Math.round(px);
}
