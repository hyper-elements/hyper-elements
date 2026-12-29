/**
 * A Document as print HTML: each page a box of the paper's size, its margins as padding, a page break after each but
 * the last; its PageHeader at the top of each, its PageFooter at the bottom, the page's content between them. CSS's
 * @page gives the paper its size (its margins none: they're the boxes'); on a screen the pages sit on a grey desk.
 */
import { documentPages, pageBox } from "../../document";
import type { ResolvedNode } from "../../resolve";
import { h } from "../jsx";
import { markBlock } from "../shared/block-map";
import { px, textDeclarations } from "../shared/css";
import { isNode, type Component } from "./context";
import { alignSelf, stackOf } from "./layout";
import { flowedPages } from "./flowed";
import { numbering } from "./PageNumber";

/**
 * The print stylesheet: the paper's size, backgrounds printed, and the desk the pages sit on on a screen. There a page
 * is white where it sets no background (its own is in its style attribute, which comes first), as the paper is. On
 * planned pages, what's in an Html block has no margins but those it sets, as its PDF, which draws its words, gives it
 * none: with the browser's, the block would push its page's last lines past its foot.
 */
export function documentCss(root: ResolvedNode, planned = false): string {
  const box = pageBox(root.props);
  return (
    (planned ? ":where(.elements-html) :where(p,h1,h2,h3,h4,h5,h6,ul,ol,dl,dd,blockquote,figure,pre,hr){margin-top:0;margin-bottom:0}" : "") +
    `@page{size:${box.css};margin:0}` +
    "body{-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "@media screen{body{background:#e5e7eb;padding:24px 0}.elements-page{background-color:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2)}.elements-page+.elements-page{margin-top:24px!important}}"
  );
}

/** Blocks a browser doesn't break between sheets. */
const UNBROKEN = new Set(["Image", "Svg", "Layer", "Video"]);

/**
 * Whether a page's content ends in a block that isn't broken between sheets. Where it's taller than what's left of its
 * sheet, it's printed on the next, and Chromium makes the page longer by that only where something comes after it (else
 * the next page is printed over it): an empty block does. Not in a page whose blocks are spread or set at its foot, which
 * it would move.
 */
function endsUnbroken(children: Array<ResolvedNode | string>, parent: ResolvedNode): boolean {
  if (parent.style.justifyContent) return false;
  let last = children.filter(isNode).pop();
  while (last && !UNBROKEN.has(last.type)) last = last.children.filter(isNode).pop();
  return last !== undefined;
}

export const Document: Component = ({ node: root, style, rtl, render, options }) => {
  const box = pageBox(root.props);
  const { margin } = box;
  const written = documentPages(root);
  // Its pages as written, or as its plan places its blocks (the same pages as its PDF).
  const pages: Array<{ page?: ResolvedNode; children: ResolvedNode[]; header?: ResolvedNode; footer?: ResolvedNode }> = options.plan
    ? flowedPages(root, options.plan).map(({ from, content, header, footer }) => ({ page: written.pages[from]?.page, children: content, header, footer }))
    : written.pages;
  const planned = options.plan !== undefined;
  // A Document.Page's id on the first sheet it's drawn on (it goes on to others, from a plan).
  const named = (index: number) => pages.findIndex(({ page }) => page === pages[index].page) === index;
  return (
    // Planned, its glyphs at the font's own widths, as its lines were measured: Chromium on Linux otherwise rounds each one's to
    // a whole pixel, printed too, and a line of prices goes on to a second one.
    <main style={[textDeclarations(root.text, undefined), { textRendering: planned ? "geometricPrecision" : undefined }]}>
      {pages.map(({ page, children, header = written.header, footer = written.footer }, index) =>
        numbering({ page: index + 1, total: pages.length }, () => {
          // A Document.Page's element is its box: in the block map, where the design has one. As written, it's the paper's
          // height, and what's past it is cut. Planned, its content fits it as measured, and where a browser draws some of
          // it taller (an Html block, a merge tag's value) nothing is hidden: the footer moves down into the bottom margin
          // (a box at the foot, which gives way first), then the page goes on to another sheet.
          const gap = Number((page ?? root).style.gap ?? 0);
          const sheet = (
            <section
              id={named(index) ? page?.id : undefined}
              class="elements-page"
              style={{
                boxSizing: "border-box",
                width: box.width,
                height: planned ? undefined : box.height,
                minHeight: planned ? box.height : undefined,
                margin: "0 auto",
                padding: `${px(margin.top)} ${px(margin.right)} ${planned ? "0" : px(margin.bottom)} ${px(margin.left)}`,
                display: "flex",
                flexDirection: "column",
                backgroundColor: page?.style.backgroundColor ?? style.backgroundColor,
                // Planned, cut at its sides only: a picture taller than its sheet is printed from the top of the next one, past
                // where the page would have ended.
                overflow: planned ? "clip visible" : "hidden",
                overflowWrap: planned ? "break-word" : undefined,
                breakAfter: index < pages.length - 1 ? "page" : undefined,
              }}
            >
              {header && render(header, [])}
              <div style={[{ flex: "1 1 auto", minHeight: planned ? undefined : 0 }, stackOf(page ?? root), page ? textDeclarations(page.text, root.text) : {}]}>
                {children.filter(isNode).map((child) => render(child, alignSelf(child, page ?? root, rtl)))}
                {planned && endsUnbroken(children, page ?? root) && <div style={{ marginTop: gap ? -gap : undefined }} />}
              </div>
              {footer && render(footer, [])}
              {planned && margin.bottom > 0 && <div style={{ flex: "1000000 0 0px", maxHeight: margin.bottom }} />}
            </section>
          );
          return page ? markBlock(sheet, page) : sheet;
        })
      )}
    </main>
  );
};
