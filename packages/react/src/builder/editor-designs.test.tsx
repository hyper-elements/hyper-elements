/**
 * Designs as the builder's editor saves them, read back with fromDesign(): what each block holds comes back as the
 * editor shows it, or `report` says what didn't.
 */
import { describe, expect, it } from "vitest";
import { Button, Email, Heading, Table, TableCell, TableRow, Text } from "../primitives";
import { collectTemplate } from "../primitives/collect";
import { fromDesign, toDesign } from "./index";

type Tool = { type: string; values: Record<string, any> };
const contents = (design: { body: { rows: Array<{ columns: Array<{ contents: Tool[] }> }> } }): Tool[] => design.body.rows.flatMap((row) => row.columns.flatMap((column) => column.contents));

/** A design toDesign() wrote of one Heading, Button, Text and Table, to edit as the editor saves them. */
const written = () =>
  toDesign(
    <Email>
      <Heading id="hd">Heading words</Heading>
      <Button id="bt" href="https://example.com">
        Button words
      </Button>
      <Text id="tx">Text words</Text>
      <Table id="tb">
        <TableRow>
          <TableCell>Cell words</TableCell>
        </TableRow>
      </Table>
    </Email>
  ).design;

/** A design holding only the tool given (one of written()'s, edited, or one as the editor saves it). */
function holding(tool: Tool) {
  const design = written();
  design.body.rows = [{ ...design.body.rows[0], cells: [1], columns: [{ ...design.body.rows[0].columns[0], contents: [tool] }] }];
  return design;
}
const toolOf = (type: string): Tool => structuredClone(contents(written()).find((tool) => tool.type === type)!);
/** The blocks fromDesign() reads, as plain data. */
const read = (design: unknown) => {
  const back = fromDesign(design);
  return { root: collectTemplate(back.element).document!.root as any, report: back.report, code: back.code };
};
describe("links the editor fills in from their values", () => {
  const button = (href: unknown) => {
    const tool = toolOf("button");
    tool.values.href = href;
    return read(holding(tool));
  };
  const hrefOf = (out: ReturnType<typeof read>) => {
    const link = out.root.children[0].props.href;
    return typeof link === "string" ? link : link.href;
  };

  it("an email's address, subject and body, its subject and body URI-encoded", () => {
    const out = button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" }, values: { email: "ana@example.com", subject: "Hi there", body: "See you & soon" } });
    expect(hrefOf(out)).toBe("mailto:ana@example.com?subject=Hi%20there&body=See%20you%20%26%20soon");
    expect(out.report).toEqual([]);
  });

  it("an email without a subject or body leaves them out, as the editor does for Outlook", () => {
    expect(hrefOf(button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" }, values: { email: "ana@example.com", subject: "", body: "" } }))).toBe("mailto:ana@example.com");
    expect(hrefOf(button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" }, values: { email: "ana@example.com", subject: "", body: "Hello" } }))).toBe("mailto:ana@example.com?body=Hello");
  });

  it("a phone, a text message and an anchor, saved with their template or without it", () => {
    expect(hrefOf(button({ name: "phone", attrs: { href: "tel:{{phone}}" }, values: { phone: "+15550100" } }))).toBe("tel:+15550100");
    expect(hrefOf(button({ name: "sms", attrs: { href: "sms:{{phone}}" }, values: { phone: "+15550100" } }))).toBe("sms:+15550100");
    expect(hrefOf(button({ name: "anchor", attrs: { href: "#{{href}}", target: "_self" }, values: { href: "top" } }))).toBe("#top");
    expect(hrefOf(button({ name: "email", values: { email: "ana@example.com", subject: "Hi", body: "" } }))).toBe("mailto:ana@example.com?subject=Hi");
    expect(hrefOf(button({ name: "phone", values: { phone: "+15550100" } }))).toBe("tel:+15550100");
  });

  it("a merge tag in a field stays a merge tag", () => {
    expect(hrefOf(button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" }, values: { email: "{{rep_email}}", subject: "Order {{order_id}}", body: "" } }))).toBe("mailto:{{rep_email}}?subject=Order%20{{order_id}}");
  });

  it("a web link reads as before, and an anchor with no name is no link", () => {
    expect(button({ name: "web", attrs: { href: "{{href}}", target: "{{target}}" }, values: { href: "https://example.com/a?b=1&c=2", target: "_blank" } }).root.children[0].props.href).toEqual({ href: "https://example.com/a?b=1&c=2", target: "_blank" });
    expect(hrefOf(button({ name: "web", values: { href: "https://example.com", target: "_self" } }))).toBe("https://example.com");
    expect(button({ name: "anchor", attrs: { href: "#{{href}}", target: "_self" }, values: { href: "" } }).report.join("\n")).toContain("its link is empty");
  });
});
