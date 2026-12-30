/**
 * A page that ends in room past its foot, printed: what's left out of its print HTML moves nothing that's seen, and adds
 * no sheet.
 */
import { Column, Document, LineBreak, List, ListItem, PageFooter, Row, Table, TableCell, TableRow, Text, render } from "@hyper-elements/react";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { chromium } from "playwright";
import type { ReactElement } from "react";
import { layoutDocument, renderPdf } from "../../../src/pdf";

async function signatureX(pdf: Uint8Array) {
  const task = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const { items } = await page.getTextContent();
    const item = items.find((item) => "str" in item && item.str.includes("Authorized"));
    if (!item || !("transform" in item)) throw new Error("Signature text is missing from the first sheet");
    return item.transform[4];
  } finally {
    await task.destroy();
  }
}

it("keeps a signature in its column when the blank gutter extends past the page", async () => {
  const design = (
    <Document size="Letter" margin={0}>
      <Row>
        <Column id="gutter" style={{ flex: "none", padding: [0, 100], height: 1250 }} />
        <Column><Text id="signature">Authorized signature</Text></Column>
      </Row>
    </Document>
  );
  const { pdf, plan } = await renderPdf(design);
  expect(plan.pages).toHaveLength(1);
  const layout = await layoutDocument(design);
  const gutter = layout.nodes.find(({ id }) => id === "gutter")!;
  const signature = layout.nodes.find(({ id }) => id === "signature")!;
  expect(gutter.height).toBeGreaterThan(layout.pages[0].height);
  expect(signature.x).toBeCloseTo(200, 1);
  expect(Object.keys(plan.pages[0].past!)).toContain(gutter.path);
  expect(Object.keys(plan.pages[0].past!)).not.toContain(signature.path);

  const { html } = await render(design, { plan });
  const withoutTrimming = { ...plan, pages: plan.pages.map(({ past, ...page }) => page) };
  const control = await render(design, { plan: withoutTrimming });
  const expected = await signatureX(pdf);
  expect(expected).toBeCloseTo(150, 1);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const printedX = async (markup: string) => {
      await page.setContent(markup);
      return signatureX(await page.pdf({ preferCSSPageSize: true }));
    };
    expect(await printedX(control.html)).toBeCloseTo(expected, 0);
    expect(await printedX(html)).toBeCloseTo(expected, 0);
  } finally {
    await browser.close();
  }
});

it("keeps a named spacer without adding a blank print sheet when the gap crosses the page foot", async () => {
  const design = (
    <Document size="Letter" margin={0} style={{ gap: 24 }}>
      <Column style={{ height: 1040 }}><Text>Payment received</Text></Column>
      <Column id="end" style={{ height: 1100 }} />
    </Document>
  );
  const { plan } = await renderPdf(design);
  expect(plan.pages).toHaveLength(1);
  expect(Object.keys(plan.pages[0].past!)).toEqual([plan.pages[0].parts[1].path]);
  const { html } = await render(design, { plan });
  expect(html).toContain('id="end"');
  // Without the spacer: a control.
  const withoutSpacer = { ...plan, pages: plan.pages.map(({ past, parts, ...page }) => ({ ...page, parts: parts.slice(0, -1) })) };
  const control = await render(design, { plan: withoutSpacer });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const sheetCount = async (markup: string) => {
      await page.setContent(markup);
      const printed = await page.pdf({ preferCSSPageSize: true });
      const task = getDocument({ data: new Uint8Array(printed), verbosity: 0 });
      try {
        return (await task.promise).numPages;
      } finally {
        await task.destroy();
      }
    };
    expect(await sheetCount(control.html)).toBe(1);
    expect(await sheetCount(html)).toBe(1);
  } finally {
    await browser.close();
  }
});

it("ends a page at its foot where a List's or a Table's bottom padding, or the room under its last letters, is past it", async () => {
  const band = { backgroundColor: "#fde68a" };
  const blocks: Record<string, ReactElement> = {
    "a List": <List id="block" style={{ padding: [0, 0, 24, 0] }}><ListItem>One</ListItem><ListItem>Last</ListItem></List>,
    "a filled List": <List id="block" style={{ padding: 24, ...band }}><ListItem>One</ListItem><ListItem>Last</ListItem></List>,
    "a List in a List": <List id="block"><ListItem>One<List style={{ padding: [0, 0, 20, 0] }}><ListItem>Last</ListItem></List></ListItem></List>,
    "a Table": <Table id="block" style={{ cellPadding: 16, rowBorder: "1px solid #999999" }}><TableRow><TableCell>One</TableCell><TableCell>1</TableCell></TableRow><TableRow><TableCell>Last</TableCell><TableCell>2</TableCell></TableRow></Table>,
    "a filled Table": <Table id="block" style={{ cellPadding: 16, ...band }}><TableRow><TableCell>One</TableCell></TableRow><TableRow><TableCell>Last</TableCell></TableRow></Table>,
    "a Text": <Text id="block">Last</Text>,
  };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [name, block] of Object.entries(blocks)) {
      let trimmed = 0;
      for (const margin of [0, 24]) {
        for (let height = 800; height < 1040; height += 3) {
          const design = (
            <Document size="Letter" margin={margin}>
              <Column style={{ height }}><Text>Above</Text></Column>
              {block}
              <PageFooter><Text>Footer</Text></PageFooter>
            </Document>
          );
          const { pdf, plan } = await renderPdf(design);
          const past = plan.pages[plan.pages.length - 1].past;
          if (!past || plan.pages.length > 1) continue;
          trimmed++;
          const { html } = await render(design, { plan });
          await page.setContent(html);
          const sheets = async (bytes: Uint8Array) => {
            const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
            try {
              return (await task.promise).numPages;
            } finally {
              await task.destroy();
            }
          };
          expect(await sheets(await page.pdf({ preferCSSPageSize: true })), `${name}, ${margin}, ${height}`).toBe(await sheets(pdf));
          // It still reaches the footer: only what's past the foot is left out.
          const [foot, footer] = await page.evaluate(() => [document.querySelector("#block")!.getBoundingClientRect().bottom, [...document.querySelectorAll("p")].find((p) => p.textContent === "Footer")!.getBoundingClientRect().top]);
          if (name.includes("filled")) expect(Math.abs(footer - foot), `${name}, ${margin}, ${height}: to the footer`).toBeLessThan(2.1);
        }
      }
      expect(trimmed, name).toBeGreaterThan(3);
    }
  } finally {
    await browser.close();
  }
});

it("keeps a column where its Row places it when only room under it is past the foot", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const alignItems of ["start", "center", "end"] as const) {
      for (const kind of ["List", "Column"]) {
        const design = (
          <Document size="Letter" margin={48} style={{ fontSize: 14, lineHeight: "18px" }}>
            <Column style={{ height: 850 }}><Text>Payment schedule</Text></Column>
            <Row style={{ alignItems }}>
              <Column style={{ padding: [0, 0, 5, 0] }}>
                <Text>One<LineBreak />Two<LineBreak />Three<LineBreak />Four<LineBreak />Five<LineBreak />Six</Text>
              </Column>
              {kind === "List" ? (
                <List id="terms" style={{ padding: [0, 0, 5, 0] }}><ListItem>First term</ListItem><ListItem>Last term</ListItem></List>
              ) : (
                <Column id="terms" style={{ padding: [0, 0, 5, 0] }}><Text>First term</Text><Text>Last term</Text></Column>
              )}
            </Row>
          </Document>
        );
        const { plan } = await renderPdf(design);
        expect([plan.pages.length, Object.keys(plan.pages[0].past ?? {}).length > 0]).toEqual([1, true]);
        const y = (await layoutDocument(design)).nodes.find(({ id }) => id === "terms")!.y;
        await page.setContent((await render(design, { plan })).html);
        const sheet = (await page.locator(".elements-page").boundingBox())!;
        const terms = (await page.locator("#terms").boundingBox())!;
        expect(Math.abs(terms.y - sheet.y - y), `${kind}, ${alignItems}`).toBeLessThan(4);
        const task = getDocument({ data: new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true })), verbosity: 0 });
        expect((await task.promise).numPages, `${kind}, ${alignItems}`).toBe(1);
        await task.destroy();
      }
    }
  } finally {
    await browser.close();
  }
});

it("prints a page with no margin on one sheet when the room under its last line crosses the paper's edge", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [height, alignItems, under] of [[986, undefined, 21], [984, "center", 21], [972, "end", 21], [986, "end", 5]] as const) {
      const design = (
        <Document size="Letter" margin={0} style={{ fontSize: 14, lineHeight: "18px" }}>
          <Column style={{ height }}><Text>Payment schedule</Text></Column>
          <Row style={alignItems ? { alignItems } : {}}>
            <Column style={{ padding: [0, 0, under, 0] }}><Text id="amounts">One<LineBreak />Two<LineBreak />Three<LineBreak />Four</Text></Column>
            <Column id="terms" style={{ padding: [0, 0, 8, 0] }}><Text>First term</Text><Text>Last term</Text></Column>
          </Row>
        </Document>
      );
      const { plan } = await renderPdf(design);
      expect(plan.pages).toHaveLength(1);
      const y = (await layoutDocument(design)).nodes.find(({ id }) => id === "amounts")!.y;
      await page.setContent((await render(design, { plan })).html);
      const sheet = (await page.locator(".elements-page").boundingBox())!;
      // Where its PDF has it, give or take the room lifted off the edge.
      expect(Math.abs((await page.locator("#amounts").boundingBox())!.y - sheet.y - y), `${height}, ${alignItems}`).toBeLessThan(5);
      const task = getDocument({ data: new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true })), verbosity: 0 });
      expect((await task.promise).numPages, `${height}, ${alignItems}`).toBe(1);
      await task.destroy();
    }
  } finally {
    await browser.close();
  }
});
