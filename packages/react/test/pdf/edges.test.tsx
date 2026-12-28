/**
 * A page that ends in room past its foot with nothing seen in it, and a Row with a column as wide as what it holds: what's
 * seen on the page stays, and what's measured without drawing is what's drawn.
 */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Column, Document, Link, Row, Section, Text, render } from "@hyper-elements/react";
import { createPaginator, layoutDocument, paginate, renderPdf } from "../../src/pdf";

it("keeps a box's bottom border where the spacer after it runs past the page", async () => {
  const design = (
    <Document>
      <Section style={{ border: { bottom: "4px solid #ff0000" } }}><Text>Payment received</Text></Section>
      <Column style={{ height: 1100 }} />
    </Document>
  );
  const { plan, pdf } = await renderPdf(design);
  expect(plan.pages).toHaveLength(1);
  const page = await (await getDocument({ data: pdf, verbosity: 0 }).promise).getPage(1);
  const ops = await page.getOperatorList();
  expect(ops.argsArray.some((args) => args && Array.from(args).includes("#ff0000"))).toBe(true);
  const { html } = await render(design, { plan });
  expect(html).toContain("border-bottom:4px solid #f00");
});

it("keeps a link's target where the spacer after it runs past the page", async () => {
  const design = (
    <Document>
      <Text><Link href="#signature">Jump to signature</Link></Text>
      <Column id="signature" style={{ height: 80 }} />
      <Column style={{ height: 1100 }} />
    </Document>
  );
  const { plan } = await renderPdf(design);
  expect(plan.pages).toHaveLength(1);
  const { html } = await render(design, { plan });
  expect(html).toContain('href="#signature"');
  expect(html).toContain('id="signature"');
});

it("keeps a text of a percentage width in its column, beside one as wide as its label", async () => {
  const design = (
    <Document>
      <Row>
        <Column style={{ flex: "none" }}><Text>Terms and conditions of the sale</Text></Column>
        <Column id="remaining">
          <Text id="terms" style={{ width: "75%", textAlign: "right" }}>USD 12,480</Text>
        </Column>
      </Row>
    </Document>
  );
  const { nodes, pages } = await layoutDocument(design);
  const remaining = nodes.find(({ id }) => id === "remaining")!;
  const terms = nodes.find(({ id }) => id === "terms")!;
  expect(terms.x + terms.width).toBeLessThanOrEqual(pages[0].width);
  expect(terms.x + terms.width).toBeLessThanOrEqual(remaining.x + remaining.width + 0.1);
});

it("paginates a share under 1 as the PDF is drawn", async () => {
  const design = (
    <Document>
      <Row>
        <Text style={{ flex: "none" }}>Terms and conditions of the sale</Text>
        <Text id="terms" style={{ flex: 0.5 }}>
          {"Payment is due thirty days from invoice. ".repeat(120)}
        </Text>
      </Row>
    </Document>
  );
  const exact = await renderPdf(design);
  const measured = await paginate(design);
  expect(measured.diagnostics).toEqual([]);
  expect(measured.plan.pages.length).toBe(exact.plan.pages.length);
});

it("measures a share under 1 as the PDF is drawn", async () => {
  const design = (
    <Document>
      <Row>
        <Text style={{ flex: "none" }}>Terms and conditions of the sale</Text>
        <Text id="terms" style={{ flex: 0.5 }}>Payment terms</Text>
      </Row>
    </Document>
  );
  const exact = await layoutDocument(design);
  const editing = (await createPaginator()).paginate(design, { layout: true });
  expect(editing.diagnostics).toEqual([]);
  expect(editing.layout!.nodes.find(({ id }) => id === "terms")!.width).toBeCloseTo(exact.nodes.find(({ id }) => id === "terms")!.width, 1);
});

it("keeps the id of a spacer past the page's foot", async () => {
  const design = (
    <Document>
      <Text><Link href="#end">Jump to the end</Link></Text>
      <Column style={{ height: 1100 }} />
      <Column id="end" style={{ height: 80 }} />
    </Document>
  );
  const { plan } = await renderPdf(design);
  expect(plan.pages).toHaveLength(1);
  expect((await render(design, { plan })).html).toContain('id="end"');
});
