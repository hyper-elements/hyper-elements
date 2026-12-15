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
 * is white where it sets no background (its own is in its style attribute, which comes first), as the paper is.
 */
export function documentCss(root: ResolvedNode): string {
  const box = pageBox(root.props);
  return (
    `@page{size:${box.css};margin:0}` +
    "body{-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "@media screen{body{background:#e5e7eb;padding:24px 0}.elements-page{background-color:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2)}.elements-page+.elements-page{margin-top:24px!important}}"
  );
}

export const Document: Component = ({ node: root, style, rtl, render, options }) => {
  const box = pageBox(root.props);
  const { margin } = box;
  const written = documentPages(root);
  // Its pages as written, or as its plan places its blocks (the same pages as its PDF).
  const pages: Array<{ page?: ResolvedNode; children: ResolvedNode[]; header?: ResolvedNode; footer?: ResolvedNode }> = options.plan
    ? flowedPages(root, options.plan).map(({ from, content, header, footer }) => ({ page: written.pages[from]?.page, children: content, header, footer }))
    : written.pages;
  // A Document.Page's id on the first sheet it's drawn on (it goes on to others, from a plan).
  const named = (index: number) => pages.findIndex(({ page }) => page === pages[index].page) === index;
  return (
    <main style={textDeclarations(root.text, undefined)}>
      {pages.map(({ page, children, header = written.header, footer = written.footer }, index) =>
        numbering({ page: index + 1, total: pages.length }, () => {
          // A Document.Page's element is its box: in the block map, where the design has one. Its content goes in the room
          // between the header and the footer, which it never leaves: what doesn't fit is cut there, as in the PDF, not
          // drawn over the footer and the bottom margin.
          const sheet = (
            <section
              id={named(index) ? page?.id : undefined}
              class="elements-page"
              style={{
                boxSizing: "border-box",
                width: box.width,
                height: box.height,
                margin: "0 auto",
                padding: `${px(margin.top)} ${px(margin.right)} ${px(margin.bottom)} ${px(margin.left)}`,
                display: "flex",
                flexDirection: "column",
                backgroundColor: page?.style.backgroundColor ?? style.backgroundColor,
                overflow: "hidden",
                breakAfter: index < pages.length - 1 ? "page" : undefined,
              }}
            >
              {header && render(header, [])}
              <div style={[{ flex: "1 1 auto", minHeight: 0, overflow: "hidden" }, stackOf(page ?? root), page ? textDeclarations(page.text, root.text) : {}]}>
                {children.filter(isNode).map((child) => render(child, alignSelf(child, page ?? root, rtl)))}
              </div>
              {footer && render(footer, [])}
            </section>
          );
          return page ? markBlock(sheet, page) : sheet;
        })
      )}
    </main>
  );
};
