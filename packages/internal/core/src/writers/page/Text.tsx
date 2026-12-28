/**
 * A Text: a `<p>` with the text styles that differ from its parent's. A
 * Heading is the same with its own tag.
 */
import { assetParts, type Asset } from "../../kinds";
import type { PlannedLine } from "../../plan";
import type { ResolvedNode, ResolvedText } from "../../resolve";
import { Fragment, h, type Html, type Style } from "../jsx";
import { textDeclarations } from "../shared/css";
import type { Props, Component } from "./context";
import { breakAt, insideAtomic, runsBetween } from "./flowed";
import { box } from "./layout";

/** Runs with nothing in them a browser draws: spaces only, or nothing (in a Span or a Link, or not). */
const blank = (runs: Array<ResolvedNode | string>): boolean => runs.every((run) => (typeof run === "string" ? !run.trim() : (run.type === "Span" || run.type === "Link") && blank(run.children)));

/** The images among runs. */
const pictures = (runs: Array<ResolvedNode | string>): ResolvedNode[] => runs.flatMap((run) => (typeof run === "string" ? [] : run.type === "Image" ? [run] : pictures(run.children)));

/** How tall an image is drawn, in px; where nothing says (its file's shape isn't known), as if it were as tall as it's wide. */
function tallOf({ props, style, width }: ResolvedNode): number {
  if (typeof style.height === "number") return style.height;
  const file = assetParts(props.src as Asset);
  const wide = width ?? file.width ?? 0;
  return file.width && file.height ? (wide * file.height) / file.width : wide;
}

/** Whether runs have text of another font, size or line height than their block's, which a browser would make its line taller for. */
const mixed = (runs: Array<ResolvedNode | string>, text: ResolvedText): boolean =>
  runs.some((run) => typeof run !== "string" && (run.type === "Span" || run.type === "Link") && (run.text.fontFamily !== text.fontFamily || run.text.fontSize !== text.fontSize || run.text.lineHeight !== text.lineHeight || mixed(run.children, text)));

/** Points in px (a point is 4/3 px), to a thousandth. */
const px = (points: number) => `${Math.round((points / 0.75) * 1000) / 1000}px`;

/**
 * Half an em more than its block's width for a line, past the side its text ends on: one a browser draws a hair wider
 * than its PDF stays on one line, and one it draws much wider (in a font it hasn't loaded) goes on to another, where it's
 * read, not cut at the page's edge. And as much more as its PDF ran past its box (`over`, in points: a word wider than it).
 */
function spare(node: ResolvedNode, rtl: boolean, over = 0): Style {
  const align = node.text.textAlign === "justify" ? (rtl ? "right" : "left") : node.text.textAlign;
  const more = (em: string, points: number) => (points ? `calc(-${em} - ${px(points)})` : `-${em}`);
  return align === "center" ? { margin: `0 ${more(".25em", over / 2)}` } : align === "right" ? { marginLeft: more(".5em", over) } : { marginRight: more(".5em", over) };
}

/** A text's lines up to each of its line breaks as one, for a browser to break: a text with a merge tag in it. */
function unbroken(lines: PlannedLine[], runs: Array<ResolvedNode | string>, from: number, page: { number: number; total: number }): PlannedLine[] {
  const out: PlannedLine[] = [];
  let goesOn = false;
  for (const line of lines) {
    const last = out[out.length - 1];
    if (goesOn) out[out.length - 1] = { ...last, end: line.end, hyphenated: line.hyphenated, height: Math.max(last.height, line.height) };
    else out.push({ ...line, wordSpacing: 0 });
    goesOn = !breakAt(runs, line.end - from, page);
  }
  return out;
}

/**
 * A block of text cut between pages, or placed whole with its lines (a Plan's part of it, flowed.ts; a TableCell's, a
 * Button's and a Link's text too): its lines one under another, each as measured, on a line of its own that wraps only
 * where a browser draws it much wider (not in a block as wide as its text), with the room its spaces between words were
 * given (in px: a point is 4/3 px), and its hyphen where it ends in a broken word (not in a merge tag, drawn whole where
 * it starts). A line with nothing drawn in it (between two line breaks, or spaces only) is as tall as it was measured, as
 * in the PDF: a browser draws a line of nothing 0 tall. So is one with an image no taller than it, which a browser makes
 * a little taller. One with a taller image has the room the image takes, so it isn't drawn over the lines around it, as its
 * PDF draws it (the page may then take another sheet). And each line's height is the one measured, whatever fonts and sizes are in it (its runs' own line heights are none, so they don't push it apart).
 * A text with a merge tag in it is written up to each line break, for a browser to break. `own`: only the lines
 * of some of its children (a ListItem's paragraph), which are its text's characters `from` and up `to`.
 */
export function flowedLines({ node, render, rtl }: Pick<Props, "node" | "render" | "rtl">, own = { runs: node.children, from: 0, to: Infinity }): Html {
  const { lines: measured, page, tagged, tight } = node.flowed!;
  const placed = measured.filter((line) => line.start >= own.from && line.start <= own.to);
  const lines = tagged ? unbroken(placed, own.runs, own.from, page) : placed;
  const { text } = node;
  const wrapping = (line: PlannedLine): Style => (tagged ? {} : tight ? { whiteSpace: "nowrap" } : spare(node, rtl, line.over));
  return (
    <>
      {lines.map((line) => {
        const runs = runsBetween(own.runs, line.start - own.from, line.end - own.from, page);
        const height = line.height / 0.75;
        const inLine = tagged ? [] : pictures(runs);
        const images = inLine.length > 0;
        const fixed = blank(runs) || (images && inLine.every((image) => tallOf(image) <= height + 0.5));
        const otherwise = text.lineHeight === "normal" || Math.abs(height - text.lineHeightPx) > 0.1;
        const drawn = runs.map((child) => (typeof child === "string" ? child : render(child, [])));
        return (
          <span
            style={[
              { display: "block" },
              wrapping(line),
              { wordSpacing: line.wordSpacing ? px(line.wordSpacing) : undefined, lineHeight: otherwise && !images ? px(line.height) : undefined, height: fixed ? px(line.height) : undefined },
            ]}
          >
            {mixed(runs, text) && !images ? <span style={{ lineHeight: "0" }}>{drawn}</span> : drawn}
            {line.hyphenated && !insideAtomic(own.runs, line.end - own.from, page) ? "-" : ""}
          </span>
        );
      })}
    </>
  );
}

/**
 * A block of text as `Tag`; `always`: the text styles written even where inherited (a heading's size and weight: the
 * browser has its own).
 */
export const textBlock = ({ node, style, parent, placement, classes, children, render, rtl }: Props, Tag: string, always: ReadonlyArray<keyof ResolvedText> = []): Html => (
  <Tag
    id={node.id}
    class={classes()}
    dir={node.props.dir as string | undefined}
    style={[placement, { margin: 0 }, textDeclarations(node.text, parent.text, always), { textDecoration: style.textDecoration }, box(node, parent.type !== "Row")]}
  >
    {node.flowed ? flowedLines({ node, render, rtl }) : children()}
  </Tag>
);

export const Text: Component = (props) => textBlock(props, "p");
