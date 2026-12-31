/**
 * Designs as the builder's editor saves them, read back with fromDesign(): what each block holds comes back as the
 * editor shows it, or `report` says what didn't.
 */
import { readdirSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { Button, Email, Heading, Html, LineBreak, Link, MergeTag, render, Span, Table, TableCell, TableRow, Text } from "../primitives";
import { collectTemplate } from "../primitives/collect";
import { checkTemplate } from "./check";
import { fromDesign, toDesign } from "./index";
import { issuesOf } from "./report";
import { decode } from "./values";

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
/** Lexical's JSON for the paragraphs given, each a list of its nodes. */
const lexical = (...paragraphs: unknown[][]) =>
  JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: null, children: paragraphs.map((children) => ({ type: "paragraph", version: 1, format: "", indent: 0, direction: null, children })) } });
const words = (text: string) => ({ type: "text", version: 1, detail: 0, format: 0, mode: "normal", style: "", text });

describe("links the editor fills in from their values", () => {
  it("keeps a link whose URL is #, and takes an anchor's with nothing after its # for none", async () => {
    const image = (action: unknown) => fromDesign(holding({ type: "image", values: { src: { url: "https://example.com/a.png", width: 90, height: 24 }, action } }));
    const web = { name: "web", attrs: { href: "{{href}}", target: "_self" }, values: { href: "#", target: "_self" } };
    expect((await render(image(web).element)).html).toContain('<a href="#"');
    expect((await render(image({ name: "anchor", attrs: { href: "#{{href}}" }, values: { href: "" } }).element)).html).not.toContain("<a ");
    const tool = toolOf("button");
    tool.values.href = web;
    expect(fromDesign(holding(tool)).report).toEqual([]);
  });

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

  it("a field of a built-in link type the design has no value for is empty, as one saved as \"\" is; a link with none is no link", () => {
    const email = { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" };
    expect(hrefOf(button({ name: "email", attrs: email, values: { email: "ana@example.com" } }))).toBe("mailto:ana@example.com");
    expect(hrefOf(button({ name: "email", attrs: email, values: { email: "ana@example.com", subject: "Hi" } }))).toBe("mailto:ana@example.com?subject=Hi");
    expect(hrefOf(button({ name: "email", values: { email: "ana@example.com" } }))).toBe("mailto:ana@example.com");
    for (const link of [
      { name: "phone", attrs: { href: "tel:{{phone}}" }, values: {} },
      { name: "phone", attrs: { href: "tel:{{phone}}" }, values: { phone: "" } },
      { name: "sms", attrs: { href: "sms:{{phone}}" }, values: {} },
      { name: "email", attrs: email, values: {} },
    ]) {
      const out = button(link);
      expect(hrefOf(out), JSON.stringify(link)).toBe("#");
      expect(out.report.join("\n"), JSON.stringify(link)).toContain("its link is empty");
    }
    // A placeholder that isn't one of the type's own fields is the email service's merge tag still.
    expect(hrefOf(button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&cc={{rep}}" }, values: { email: "ana@example.com" } }))).toBe("mailto:ana@example.com?cc={{rep}}");
    expect(hrefOf(button({ name: "call", attrs: { href: "tel:{{phone}}" }, values: {} }))).toBe("tel:{{phone}}");
  });

  it("a link type of the embedder's own named as something every object has (constructor, toString) is read, and the rest of the design", () => {
    for (const name of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]) {
      const link = { name, values: { x: "1" } };
      const image = { type: "image", values: { src: { url: "https://example.com/a.png", width: 100, height: 50 }, action: link } };
      const menu = { type: "menu", values: { menu: { items: [{ key: "1", text: "Home", link }] } } };
      const tool = toolOf("button");
      tool.values.href = link;
      const design = holding(tool);
      design.body.rows[0].columns[0].contents.push(image, menu, toolOf("paragraph"));
      expect(JSON.stringify(read(design).root), name).toContain("Text words");
    }
  });

  it("a merge tag in a field stays a merge tag", () => {
    expect(hrefOf(button({ name: "email", attrs: { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" }, values: { email: "{{rep_email}}", subject: "Order {{order_id}}", body: "" } }))).toBe("mailto:{{rep_email}}?subject=Order%20{{order_id}}");
    // A web link's URL that's a merge tag, the placeholder's own name or another, as the editor keeps it.
    for (const tag of ["{{url}}", "{{href}}"]) {
      const out = button({ name: "web", attrs: { href: "{{href}}", target: "{{target}}" }, values: { href: tag, target: "_blank" } });
      expect(hrefOf(out), tag).toBe(tag);
      expect(out.report, tag).toEqual([]);
    }
    // A placeholder with no value is still no link.
    expect(button({ name: "web", attrs: { href: "{{href}}", target: "{{target}}" }, values: { target: "_blank" } }).report.join("\n")).toContain("its link is empty");
  });

  it("a link type of the embedder's own keeps its URL, a merge tag the email service fills in; an empty URL field is still no link", () => {
    const unsubscribe = { name: "unsubscribe", attrs: { href: "{{unsubscribe_url}}", target: "_blank" }, values: {} };
    const out = button(unsubscribe);
    expect(hrefOf(out)).toBe("{{unsubscribe_url}}");
    expect(out.report).toEqual([]);
    // And once saved and reopened.
    const saved = toDesign(fromDesign(holding({ ...toolOf("button"), values: { ...toolOf("button").values, href: unsubscribe } })).element);
    expect(saved.report).toEqual([]);
    const again = read(saved.design);
    expect(hrefOf(again)).toBe("{{unsubscribe_url}}");
    expect(again.report).toEqual([]);
    // A built-in web link or anchor with no value in its field is still none.
    for (const empty of [
      { name: "web", attrs: { href: "{{href}}", target: "{{target}}" }, values: {} },
      { name: "anchor", attrs: { href: "#{{href}}", target: "_self" }, values: {} },
    ]) {
      expect(button(empty).report.join("\n"), empty.name).toContain("its link is empty");
    }
  });

  it("a merge tag as a link's URL stays one in a built-in link type too, and so does a placeholder's name typed into the URL field", () => {
    const web = { href: "{{href}}", target: "{{target}}" };
    for (const [link, tag] of [
      // A merge tag as the URL of a web link, whose own field is empty.
      [{ name: "web", attrs: { href: "{{unsubscribe_url}}" }, values: { href: "" } }, "{{unsubscribe_url}}"],
      // A placeholder's name typed into the URL field on purpose: the field has a value, so it's a merge tag.
      [{ name: "web", attrs: web, values: { href: "{{custom}}", target: "_blank" } }, "{{custom}}"],
      [{ name: "custom", attrs: { href: "{{custom}}" }, values: { custom: "{{url}}" } }, "{{url}}"],
    ] as const) {
      const out = button(link);
      expect(hrefOf(out), JSON.stringify(link)).toBe(tag);
      expect(out.report, JSON.stringify(link)).toEqual([]);
    }
  });

  it("a placeholder for a URL field ({{href}}, {{url}}, {{custom}}) with no value is no link in an embedder's link type too", () => {
    for (const link of [
      { name: "custom", attrs: { href: "{{custom}}" }, values: {} },
      { name: "track", attrs: { href: "{{url}}" }, values: {} },
      { name: "track", attrs: { href: "{{href}}" }, values: {} },
    ]) {
      const out = button(link);
      expect(hrefOf(out), JSON.stringify(link)).toBe("#");
      expect(out.report.join("\n"), JSON.stringify(link)).toContain("its link is empty");
    }
  });

  it("half an emoji in a value (text cut short) is the character a browser draws for it, and the design is read", () => {
    for (const cut of ["Hi \ud83d", "\ude00 Hi"]) {
      const drawn = encodeURIComponent(cut.replace(/[\ud83d\ude00]/, "\ufffd"));
      const attrs = { href: "mailto:{{email}}?subject={{subject}}&body={{body}}" };
      expect(hrefOf(button({ name: "email", attrs, values: { email: "a@b.co", subject: cut, body: "" } }))).toBe(`mailto:a@b.co?subject=${drawn}`);
      expect(hrefOf(button({ name: "email", attrs, values: { email: "a@b.co", subject: "", body: cut } }))).toBe(`mailto:a@b.co?body=${drawn}`);
      expect(hrefOf(button({ name: "search", attrs: { href: "https://x.test/?q={{q}}" }, values: { q: cut } }))).toBe(`https://x.test/?q=${drawn}`);
    }
    expect(hrefOf(button({ name: "search", attrs: { href: "https://x.test/?q={{q}}" }, values: { q: "\ud83d\ude00" } }))).toBe("https://x.test/?q=%F0%9F%98%80");
  });

  it("a web link reads as before, and an anchor with no name is no link", () => {
    expect(button({ name: "web", attrs: { href: "{{href}}", target: "{{target}}" }, values: { href: "https://example.com/a?b=1&c=2", target: "_blank" } }).root.children[0].props.href).toEqual({ href: "https://example.com/a?b=1&c=2", target: "_blank" });
    expect(hrefOf(button({ name: "web", values: { href: "https://example.com", target: "_self" } }))).toBe("https://example.com");
    expect(button({ name: "anchor", attrs: { href: "#{{href}}", target: "_self" }, values: { href: "" } }).report.join("\n")).toContain("its link is empty");
  });
});

describe("text the editor shows, where a tool's rich text holds other words", () => {
  const shown = (out: ReturnType<typeof read>) => JSON.stringify(out.root);

  it("a heading's and a button's text, which the editor shows in place of rich text it isn't the export of", () => {
    for (const type of ["heading", "button"]) {
      const tool = toolOf(type);
      tool.values.text = "<span>New words</span>";
      tool.values.textJson = lexical([words("Old words")]);
      const out = read(holding(tool));
      expect(shown(out), type).toContain("New words");
      expect(shown(out), type).not.toContain("Old words");
    }
  });

  it("a heading's, a button's and a table cell's text, where only a link's destination or a space between words is another", () => {
    const linked = (url: string, words_: string) => ({ type: "link", version: 1, format: "", indent: 0, direction: null, url, target: "_blank", rel: null, title: null, children: [words(words_)] });
    for (const type of ["heading", "button"]) {
      const tool = toolOf(type);
      tool.values.text = '<span><a href="https://example.com/new" target="_blank">Read more</a></span>';
      tool.values.textJson = lexical([linked("https://example.com/old", "Read more")]);
      expect(shown(read(holding(tool))), type).not.toContain("example.com/old");
      tool.values.text = "<span>Nowhere</span>";
      tool.values.textJson = lexical([words("Now here")]);
      expect(shown(read(holding(tool))), type).toContain('"Nowhere"');
    }
    const tool = toolOf("table");
    const cell = tool.values.table.rows[0].cells[0];
    cell.text = '<p><a href="https://example.com/new">Cell words</a></p>';
    cell.textJson = lexical([linked("https://example.com/old", "Cell words")]);
    const out = shown(read(holding(tool)));
    expect(out).toContain("example.com/new");
    expect(out).not.toContain("example.com/old");
  });

  it("a heading's, a button's and a table cell's text, where only a link's attributes or a line break are others", () => {
    const old = { type: "extended-link", version: 1, format: "", indent: 0, direction: null, url: "https://example.com", target: "_blank", rel: "noopener", title: "Old", children: [words("Go")] };
    const text = '<a href="https://example.com" target="_self" rel="nofollow" title="New">Go</a>';
    const both = (type: string, html: string, json: string) => {
      const tool = toolOf(type);
      Object.assign(type === "table" ? tool.values.table.rows[0].cells[0] : tool.values, { text: html, textJson: json });
      return shown(read(holding(tool)));
    };
    for (const type of ["heading", "table"]) {
      const out = both(type, text, lexical([old]));
      expect(out, type).toContain('"title":"New"');
      expect(out, type).toContain('"target":"_self"');
      expect(out, type).toContain('"rel":"nofollow"');
      expect(out, type).not.toContain("Old");
    }
    for (const type of ["heading", "button", "table"]) {
      expect(both(type, "Buy<br>now please", lexical([words("Buy now"), { type: "linebreak", version: 1 }, words("please")])), type).toContain('["Buy",{"type":"LineBreak"},"now please"]');
      // The same attributes in another order, or a break written another way, are the same text: its rich text (its italic) is read.
      expect(both(type, "Buy <br />now", lexical([words("Buy"), { type: "linebreak", version: 1 }, { ...words("now"), format: 2 }])), type).toContain('"fontStyle":"italic"');
    }
    expect(both("heading", '<a title="Old" rel="noopener" target="_blank" href="https://example.com">Go</a> on', lexical([old, { ...words(" on"), format: 2 }]))).toContain('"fontStyle":"italic"');
  });

  it("a heading's and a table cell's text, where the same link is on other words", async () => {
    const linked = { type: "link", version: 1, format: "", indent: 0, direction: null, url: "https://example.org/accept", target: "_blank", rel: null, title: null, children: [words("Decline")] };
    const text = '<a href="https://example.org/accept">Accept</a> or Decline';
    const richText = lexical([words("Accept or "), linked]);
    const linkedWords = async (design: unknown) => {
      const back = fromDesign(design);
      const anchors = [...new JSDOM((await render(back.element)).html).window.document.querySelectorAll("a")];
      return anchors.map((a) => [a.textContent, a.getAttribute("href")]);
    };
    const heading = toolOf("heading");
    heading.values.text = text;
    heading.values.textJson = richText;
    expect(await linkedWords(holding(heading))).toEqual([["Accept", "https://example.org/accept"]]);
    const table = toolOf("table");
    const cell = table.values.table.rows[0].cells[0];
    cell.text = `<p>${text}</p>`;
    cell.textJson = richText;
    expect(await linkedWords(holding(table))).toEqual([["Accept", "https://example.org/accept"]]);
    // Where the link is on the same words, a space at its edge inside it or not, its rich text (its italic read), as before.
    heading.values.textJson = lexical([{ ...linked, children: [words("Accept")] }, { ...words(" or Decline"), format: 2 }]);
    heading.values.text = '<a href="https://example.org/accept" target="_blank">Accept </a>or Decline';
    expect(shown(read(holding(heading)))).toContain('"fontStyle":"italic"');
  });

  it("a heading's rich text, where its text holds the same words", () => {
    const tool = toolOf("heading");
    tool.values.text = "<span>Same   words&nbsp;</span>";
    tool.values.textJson = lexical([{ ...words("Same words"), format: 2 }]);
    // Its rich text's italic is read: only the words are compared.
    expect(shown(read(holding(tool)))).toContain('"fontStyle":"italic"');
  });

  it("a table cell's text, which the editor makes its rich text again from", () => {
    const tool = toolOf("table");
    const cell = tool.values.table.rows[0].cells[0];
    cell.text = "<p>New cell</p>";
    const out = read(holding(tool));
    expect(shown(out)).toContain("New cell");
    expect(shown(out)).not.toContain("Cell words");
    // Where they hold the same words, its rich text.
    cell.text = "<p>Cell words</p>";
    expect(shown(read(holding(tool)))).toContain("Cell words");
  });
});

describe("rich text from before the editor's list migration", () => {
  it("a bulletlist and a numberedlist are Lists, as the migration makes them", () => {
    const item = (text: string) => ({ type: "listitem", version: 1, value: 1, format: "", indent: 0, direction: null, children: [words(text)] });
    const tool = toolOf("paragraph");
    tool.values.textJson = JSON.stringify({
      root: {
        type: "root", version: 1, format: "", indent: 0, direction: null,
        children: [
          { type: "bulletlist", version: 1, format: "", indent: 0, direction: null, children: [item("One"), item("Two")] },
          { type: "numberedlist", version: 1, format: "", indent: 0, direction: null, start: 3, children: [item("Three")] },
        ],
      },
    });
    const out = read(holding(tool));
    expect(out.report).toEqual([]);
    // Its one block, as the builder's text tool: a Column, the two lists in it.
    expect(out.root.children).toHaveLength(1);
    const [bullets, numbers] = out.root.children[0].children;
    expect(bullets).toMatchObject({ type: "List", children: [{ type: "ListItem", children: ["One"] }, { type: "ListItem", children: ["Two"] }] });
    expect(bullets.props?.type).toBeUndefined();
    expect(numbers).toMatchObject({ type: "List", props: { type: "number", start: 3 }, children: [{ type: "ListItem", children: ["Three"] }] });
  });
});

describe("rich text the editor's export writes otherwise than its nodes", () => {
  const paragraph = (...children: unknown[]) => {
    const tool = toolOf("paragraph");
    tool.values.textJson = lexical(children);
    return read(holding(tool));
  };
  const lineBreak = { type: "linebreak", version: 1 };
  const mergeTag = (properties: Record<string, string>) => ({ type: "merge_tag", version: 1, detail: 0, format: 0, mode: "normal", style: "", text: "{{first_name}}", properties });

  it("a tab, as a tab character in its words", () => {
    const out = paragraph(words("a"), { type: "tab", version: 1, detail: 2, format: 0, mode: "normal", style: "", text: "\t" }, words("b"));
    expect(out.report).toEqual([]);
    expect(out.root.children[0]).toMatchObject({ type: "Text", children: ["a\tb"] });
  });

  it("a run in the code format, which the export writes as its words, in its other formats", () => {
    const out = paragraph({ ...words("Code"), format: 16 }, words(" and "), { ...words("bold"), format: 17 });
    expect(out.report).toEqual([]);
    expect(out.root.children[0]).toMatchObject({ type: "Text", children: ["Code and ", { type: "Span", style: { fontWeight: 700 }, children: ["bold"] }] });
  });

  it("a line break last in its block, as the empty line the editor shows (its export writes it twice)", () => {
    expect(paragraph(words("line"), lineBreak).root.children[0]).toMatchObject({ type: "Text", children: ["line", { type: "LineBreak" }, { type: "LineBreak" }] });
    // One between words is one; a block of a line break only is an empty line, as before.
    expect(paragraph(words("a"), lineBreak, words("b")).root.children[0]).toMatchObject({ type: "Text", children: ["a", { type: "LineBreak" }, "b"] });
    expect(paragraph(lineBreak).root.children[0].children).toEqual(["\u200b"]);
  });

  it("and toDesign() writes a line break last in a Text as none, as Elements draws it", () => {
    const paragraphOf = (element: ReactElement) => JSON.parse(contents(toDesign(<Email>{element}</Email>).design)[0].values.textJson).root.children[0].children.map((child: { type: string }) => child.type);
    expect(paragraphOf(<Text>line<LineBreak /></Text>)).toEqual(["extended-text"]);
    expect(paragraphOf(<Text>line<LineBreak /><LineBreak /></Text>)).toEqual(["extended-text", "linebreak"]);
  });

  it("a merge tag's label and sample, on its MergeTag, never written, and written back as the editor's merge tag", async () => {
    const out = paragraph(words("Hi "), mergeTag({ name: "First Name", value: "{{first_name}}", sample: "Ana" }));
    expect(out.report).toEqual([]);
    expect(out.root.children[0]).toMatchObject({ type: "Text", children: ["Hi ", { type: "MergeTag", props: { name: "first_name", label: "First Name", sample: "Ana" } }] });
    expect(out.root.children[0].children[1].props).toEqual({ name: "first_name", label: "First Name", sample: "Ana" });
    // One with neither, or a label that's its name: its name only.
    expect(paragraph(words("Hi "), mergeTag({ value: "{{first_name}}" })).root.children[0].children[1]).toEqual({ type: "MergeTag", props: { name: "first_name" } });
    expect(paragraph(words("Hi "), mergeTag({ name: "first_name", value: "{{first_name}}" })).root.children[0].children[1]).toEqual({ type: "MergeTag", props: { name: "first_name" } });
    const element = (
      <Email>
        <Text id="tx">
          Hi <MergeTag name="first_name" label="First Name" sample="Ana" />, <MergeTag name="plan" sample="Pro" /> and <MergeTag name="city" />
        </Text>
        <Button href="https://x.test">
          Go, <MergeTag name="first_name" label="First Name" />
        </Button>
      </Email>
    );
    const html = (await render(element)).html;
    expect(html).toContain("{{first_name}}");
    expect(html).not.toMatch(/First Name|Ana|Pro/);
    const written = toDesign(element);
    // A button's text is markup, which holds a merge tag's name only.
    expect(written.report).toEqual([expect.stringContaining("the builder's text holds no merge tag's label or sample in a heading or a button: left out")]);
    const design = written.design;
    const items = JSON.parse(contents(design).find((tool) => tool.type === "paragraph")!.values.textJson).root.children[0].children;
    expect(items.filter((item: { type: string }) => item.type === "merge_tag").map((item: { properties: unknown }) => item.properties)).toEqual([
      { name: "First Name", value: "{{first_name}}", sample: "Ana" },
      { name: "plan", value: "{{plan}}", sample: "Pro" },
    ]);
    const back = fromDesign(design);
    expect(back.report).toEqual([]);
    const [text, button] = (collectTemplate(back.element).document!.root as any).children;
    expect(text.children.filter((child: unknown) => typeof child !== "string")).toEqual([
      { type: "MergeTag", props: { name: "first_name", label: "First Name", sample: "Ana" } },
      { type: "MergeTag", props: { name: "plan", sample: "Pro" } },
      { type: "MergeTag", props: { name: "city" } },
    ]);
    expect(button.children[1]).toEqual({ type: "MergeTag", props: { name: "first_name" } });
  });

  it("keeps the label and sample of a merge tag named as an object's own property is", () => {
    for (const name of ["constructor", "__proto__", "first_name"]) {
      const paragraph = toolOf("paragraph");
      paragraph.values.textJson = lexical([{ type: "merge_tag", version: 1, format: 0, style: "", text: `{{${name}}}`, properties: { name: "Label", sample: "Sample", value: `{{${name}}}` } }]);
      const out = read(holding(paragraph));
      expect(out.report, name).toEqual([]);
      expect(JSON.stringify(out.root), name).toContain(`{"name":"${name}","label":"Label","sample":"Sample"}`);
    }
  });

  it("writes a raised or lowered merge tag as its text, its label and sample left out, so it stays raised", () => {
    const written = toDesign(
      <Email>
        <Text>
          x<Span style={{ verticalAlign: "super" }}>
            <MergeTag name="power" label="Power" sample="2" />
          </Span>
        </Text>
      </Email>
    );
    expect(written.report).toEqual([expect.stringContaining("the builder's text holds no merge tag's label or sample in a superscript or a subscript: left out")]);
    const back = fromDesign(written.design);
    expect(back.report).toEqual([]);
    const text = (collectTemplate(back.element).document!.root as any).children[0];
    expect(text.children).toEqual(["x", { type: "Span", style: { verticalAlign: "super" }, children: [{ type: "MergeTag", props: { name: "power" } }] }]);
  });

  it("says a merge tag's label and sample are left out where it isn't read as a MergeTag, or another of its name has others", () => {
    const other = { ...mergeTag({ name: "First", value: "*|FNAME|*" }), text: "*|FNAME|*" };
    expect(paragraph(words("Hi "), other).report).toEqual([expect.stringContaining("the labels and samples of its merge tags not written {{name}}, which are read as their text: left out")]);
    const out = paragraph(mergeTag({ name: "First Name", value: "{{first_name}}" }), words(" "), mergeTag({ name: "Given name", value: "{{first_name}}" }));
    expect(out.report).toEqual([expect.stringContaining("a merge tag's label or sample other than the first's of its name: left out")]);
    expect(out.root.children[0].children.map((child: { props?: unknown }) => child.props ?? child)).toEqual([{ name: "first_name", label: "First Name" }, " ", { name: "first_name", label: "First Name" }]);
  });

  it("says a checklist's checked items are left out: it's read as a List", () => {
    const tool = toolOf("paragraph");
    const item = (text: string, checked: boolean) => ({ type: "extended-listitem", version: 1, value: 1, checked, format: "", indent: 0, direction: null, children: [words(text)] });
    tool.values.textJson = JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: null, children: [{ type: "extended-list", version: 1, listType: "check", tag: "ul", start: 1, format: "", indent: 0, direction: null, children: [item("Done", true), item("To do", false)] }] } });
    const out = read(holding(tool));
    expect(out.root.children[0]).toMatchObject({ type: "List", children: [{ type: "ListItem", children: ["Done"] }, { type: "ListItem", children: ["To do"] }] });
    expect(out.report).toEqual([expect.stringContaining("its checklist's checked items, which a List doesn't hold: left out")]);
  });

  it("reads a table cell's merge tag with its label, and says what its rich text holds that's left out", () => {
    const tool = toolOf("table");
    const cell = tool.values.table.rows[0].cells[0];
    cell.textJson = lexical([words("Hi "), mergeTag({ name: "First Name", value: "{{first_name}}" })]);
    cell.text = "<p>Hi {{first_name}}</p>";
    const out = read(holding(tool));
    expect(out.report).toEqual([]);
    expect(out.root.children[0].children[0].children[0].children).toEqual(["Hi ", { type: "MergeTag", props: { name: "first_name", label: "First Name" } }]);
    cell.textJson = lexical([words("Hi "), { ...mergeTag({ name: "First", value: "*|FNAME|*" }), text: "*|FNAME|*" }]);
    cell.text = "<p>Hi *|FNAME|*</p>";
    expect(read(holding(tool)).report).toEqual([expect.stringContaining("a table cell's rich text: the labels and samples of its merge tags not written {{name}}, which are read as their text: left out")]);
  });
});

describe("what the editor draws that Elements holds, read so (where its text was an Html block of its markup)", () => {
  const paragraphs = (values: Record<string, unknown>) => {
    const tool = toolOf("paragraph");
    Object.assign(tool.values, values);
    return read(holding(tool));
  };
  const block = (children: unknown[], style?: string) => ({ type: "extended-paragraph", version: 1, format: "", indent: 0, direction: null, textFormat: 0, textStyle: "", ...(style ? { style } : {}), children });
  const rich = (...children: unknown[]) => JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: null, children } });
  const legacy = (text: string, type = "text") => {
    const tool = toolOf(type === "heading" ? "heading" : "paragraph");
    tool.type = type;
    delete tool.values.textJson;
    tool.values.text = text;
    return read(holding(tool));
  };

  it("a paragraph's own background, behind its words: its block's padding is around it", () => {
    const out = paragraphs({ textJson: rich(block([words("Shaded")], "background-color: #ffff00"), block([words("Plain")])), containerPadding: "10px" });
    expect(out.report).toEqual([]);
    // Its block's padding a Column's, around its paragraphs: the shaded one's background only behind its words.
    const [tool] = out.root.children;
    expect(tool).toMatchObject({ type: "Column", style: { padding: { top: 10, right: 10, bottom: 10, left: 10 } } });
    const [shaded, plain] = tool.children;
    expect(shaded).toMatchObject({ type: "Text", style: { backgroundColor: "#ffff00" }, children: ["Shaded"] });
    expect(shaded.style.padding).toBeUndefined();
    expect(plain).toEqual({ type: "Text", children: ["Plain"] });
    // A transparent background is none: the paragraph stays a Text, with nothing said.
    const clear = paragraphs({ textJson: rich(block([words("Clear")], "background-color: transparent"), block([words("Plain")])) });
    expect(clear.report).toEqual([]);
    expect(clear.root.children[0].children[0]).toEqual({ type: "Text", children: ["Clear"] });
    // An earlier `!important` one wins over a later transparent one: that paragraph stays its markup, red behind it.
    const important = paragraphs({ textJson: rich(block([words("Red")], "background-color: #ff0000 !important; background-color: transparent"), block([words("Plain")])) });
    expect(important.report).toEqual(["rows[0].columns[0].contents[0]: its text's 1st block, a paragraph, has what a Text doesn't hold (a paragraph's style with !important): that block is an Html block of its markup"]);
    expect(important.root.children[0].children[0]).toMatchObject({ type: "Html", props: { html: expect.stringContaining("background-color: #ff0000 !important") } });
  });

  it("a link's class, data- attributes, download and rel, in its attrs", async () => {
    const link = { type: "extended-link", version: 1, url: "https://x.test/f.pdf", target: "_blank", rel: "nofollow", className: "cta", customAttrs: { "data-id": "7" }, download: "f.pdf", format: "", indent: 0, direction: null, children: [words("Get it")] };
    const tool = toolOf("paragraph");
    tool.values.textJson = rich(block([link]));
    const back = fromDesign(holding(tool));
    expect(back.report).toEqual([]);
    expect((collectTemplate(back.element).document!.root.children![0] as any).children[0]).toMatchObject({ type: "Link", props: { attrs: { class: "cta", "data-id": "7", download: "f.pdf", rel: "nofollow" } }, children: ["Get it"] });
    const a = new JSDOM((await render(back.element)).html).window.document.querySelector("a")!;
    expect(["class", "data-id", "download", "rel", "target"].map((name) => a.getAttribute(name))).toEqual(["cta", "7", "f.pdf", "nofollow", "_blank"]);
  });

  it("a link's data- attributes whose names have a digit, an underscore or a dot", async () => {
    const customAttrs = { "data-id_1": "123", "data-step1": "2", "data-a.b": "c" };
    const link = { type: "extended-link", version: 1, url: "https://x.test/", customAttrs, format: "", indent: 0, direction: null, children: [words("Get it")] };
    const tool = toolOf("paragraph");
    tool.values.textJson = rich(block([link]));
    const back = fromDesign(holding(tool));
    expect(back.report).toEqual([]);
    const a = new JSDOM((await render(back.element)).html).window.document.querySelector("a")!;
    expect(Object.keys(customAttrs).map((name) => a.getAttribute(name))).toEqual(["123", "2", "c"]);
  });

  it("a link's noreferrer where it opens in its own window, in text, rich text and a table's cell: kept, and said where it's written back", async () => {
    const paragraph = toolOf("paragraph");
    paragraph.values.textJson = rich(block([{ type: "extended-link", version: 1, url: "https://x.test/", target: "_self", rel: "noreferrer", format: "", indent: 0, direction: null, children: [words("Go")] }]));
    const table = toolOf("table");
    Object.assign(table.values.table.rows[0].cells[0], { text: '<a href="https://x.test/" rel="noreferrer">Go</a>', textJson: undefined });
    const legacyText = { type: "text", values: { text: '<p><a href="https://x.test/" target="_self" rel="noreferrer">Go</a></p>' } };
    for (const tool of [paragraph, table, legacyText]) {
      const back = fromDesign(holding(tool));
      expect(back.report, tool.type).toEqual([]);
      const rels = async (element: ReactElement) => [...new JSDOM((await render(element)).html).window.document.querySelectorAll("a")].map((a) => a.getAttribute("rel"));
      expect(await rels(back.element), tool.type).toEqual(["noreferrer"]);
      expect(toDesign(back.element).report.join("\n"), tool.type).toContain("other attributes on a link");
    }
    // noopener alone changes nothing there: left out, nothing said.
    legacyText.values.text = '<p><a href="https://x.test/" rel="noopener">Go</a></p>';
    expect(JSON.stringify(read(holding(legacyText)).root)).not.toContain("noopener");
  });

  it("a link opening in its frame's parent or the whole window, its target in its href, and written back so", async () => {
    const link = (target: string) => ({ type: "extended-link", version: 1, url: `https://x.test/${target}`, target, format: "", indent: 0, direction: null, children: [words(target)] });
    const tool = toolOf("paragraph");
    tool.values.textJson = rich(block([link("_parent"), words(" "), link("_top")]));
    const button = toolOf("button");
    button.values.href = { name: "web", values: { href: "https://x.test/go", target: "_parent" } };
    for (const [design, links] of [
      [holding(tool), [{ type: "Link", props: { href: { href: "https://x.test/_parent", target: "_parent" } } }, " ", { type: "Link", props: { href: { href: "https://x.test/_top", target: "_top" } } }]],
      [holding(button), undefined],
    ] as const) {
      const back = fromDesign(design);
      expect(back.report).toEqual([]);
      const root = collectTemplate(back.element).document!.root as any;
      if (links) expect(root.children[0].children).toMatchObject(links);
      else expect(root.children[0]).toMatchObject({ type: "Button", props: { href: { href: "https://x.test/go", target: "_parent" } } });
      // Drawn with its target, and no rel: it doesn't open a new window.
      const anchors = [...new JSDOM((await render(back.element)).html).window.document.querySelectorAll("a")];
      expect(anchors.map((a) => [a.getAttribute("target"), a.getAttribute("rel")])).toEqual(links ? [["_parent", null], ["_top", null]] : [["_parent", null]]);
      // Written back with it, and read again the same.
      expect(fromDesign(toDesign(back.element).design).code).toBe(back.code);
    }
    // A link held as a hidden property reads its target as a Link's href does: none for _self, as a link has none.
    const held = (target: string) => decode("link", { name: "web", values: { href: "https://x.test/", target } });
    expect([held("_parent"), held("_top"), held("_self"), held("_other")]).toEqual([{ href: "https://x.test/", target: "_parent" }, { href: "https://x.test/", target: "_top" }, "https://x.test/", "https://x.test/"]);
  });

  it("a run's own line height, on its Span, a superscript's too, and written back so", async () => {
    const run = (text: string, style: string, format = 0) => ({ ...words(text), format, style });
    const tool = toolOf("paragraph");
    tool.values.textJson = rich(block([words("Tall "), run("run", "line-height: 200%;"), words(" and x"), run("2", "line-height: 140%;", 64), words(" and y"), run("3", "", 64)]));
    const back = fromDesign(holding(tool));
    expect(back.report).toEqual([]);
    const text = (collectTemplate(back.element).document!.root as any).children[0];
    expect(text.children.filter((child: unknown) => typeof child !== "string")).toEqual([
      { type: "Span", style: { lineHeight: 2 }, children: ["run"] },
      { type: "Span", style: { verticalAlign: "super", lineHeight: 1.4 }, children: ["2"] },
      { type: "Span", style: { verticalAlign: "super" }, children: ["3"] },
    ]);
    // A superscript keeps the line height it has; one with none has none.
    const sups = [...new JSDOM((await render(back.element)).html).window.document.querySelectorAll("sup")].map((sup) => sup.style.lineHeight);
    expect(sups).toEqual([expect.stringMatching(/px$/), "0"]);
    expect(fromDesign(toDesign(back.element).design).code).toBe(back.code);
  });

  it("an underline and a strike in one run's style, as a Span of each (as its format bits are read)", () => {
    const out = paragraphs({ textJson: rich(block([{ ...words("Both"), style: "text-decoration: underline line-through;" }])) });
    expect(out.report).toEqual([]);
    expect(out.root.children[0].children).toEqual([{ type: "Span", style: { textDecoration: "underline" }, children: [{ type: "Span", style: { textDecoration: "line-through" }, children: ["Both"] }] }]);
  });

  it("an image in a legacy text tool's text, as an Image in its Text (a heading's still its markup)", () => {
    const out = legacy('<p><img src="https://x.test/a.png" width="20"></p>');
    expect(out.report).toEqual([]);
    expect(out.root.children[0]).toMatchObject({ type: "Text", children: [{ type: "Image", props: { src: "https://x.test/a.png" }, style: { width: 20 } }] });
    expect(legacy('<p><img src="https://x.test/a.png" width="20" onerror="x()"></p>').report.join("\n")).toContain("an image with attributes an Image doesn't take");
    expect(legacy('<img src="https://x.test/a.png">', "heading").report.join("\n")).toContain("it's an Html block of its markup");
  });

  it("an image in a styled run, which a Span doesn't hold, keeps its paragraph as markup (one in a link is the Link's)", async () => {
    const tool = toolOf("paragraph");
    tool.type = "text";
    delete tool.values.textJson;
    tool.values.text = '<p><span style="font-weight: 700"><img src="https://x.test/a.png" width="20" alt="A"></span></p>';
    const back = fromDesign(holding(tool));
    expect(back.report.join("\n")).toContain("an image in a styled run");
    expect(new JSDOM((await render(back.element)).html).window.document.querySelector("img")?.getAttribute("alt")).toBe("A");
    const linked = legacy('<p><a href="https://x.test"><img src="https://x.test/a.png" width="20"></a></p>');
    expect(linked.report).toEqual([]);
    expect(linked.root.children[0]).toMatchObject({ type: "Text", children: [{ type: "Link", children: [{ type: "Image", props: { src: "https://x.test/a.png" } }] }] });
  });

  it("an image in a legacy text tool's line, in that line on a Page as in an Email, linked or not", async () => {
    const img = '<img src="https://x.test/a.png" width="16" height="16">';
    for (const image of [img, `<a href="https://x.test">${img}</a>`])
      for (const html of [`<p>${image}</p>`, `<p>Support ${image} Call</p>`, `<p>One</p><p>${image}</p>`])
        for (const textAlign of ["left", "center", "right"])
          for (const displayMode of ["web", "email"] as const) {
            const tool = toolOf("paragraph");
            tool.type = "text";
            delete tool.values.textJson;
            Object.assign(tool.values, { text: html, textAlign });
            const back = fromDesign(holding(tool), { displayMode });
            expect(back.report).toEqual([]);
            const drawn = new JSDOM((await render(back.element)).html).window.document.querySelector("img")!;
            expect([html, textAlign, displayMode, drawn.style.display]).toEqual([html, textAlign, displayMode, "inline-block"]);
          }
  });

  it("a paragraph's or heading's own line height, alignment and size on phones too, where the tool has others there", () => {
    const parts = (html: string, mobile: Record<string, unknown>, lineHeight = "150%") => {
      const tool = toolOf("paragraph");
      tool.type = "text";
      delete tool.values.textJson;
      Object.assign(tool.values, { text: html, fontSize: "16px", lineHeight, textAlign: "left", _override: { mobile } });
      const back = fromDesign(holding(tool));
      expect(back.report).toEqual([]);
      return (collectTemplate(back.element).document!.root as any).children[0].children.map((child: any) => [child.style?.lineHeight, child.mobile]);
    };
    const mobile = { fontSize: "14px", lineHeight: "100%", textAlign: "center" };
    const all = { fontSize: 14, lineHeight: 1, textAlign: "center" };
    const { lineHeight: _line, ...others } = all;
    expect(parts('<p>a</p><p style="line-height: 150%">b</p><p style="text-align: left">c</p>', mobile)).toEqual([[undefined, all], [1.5, others], [undefined, { fontSize: 14, lineHeight: 1 }]]);
    // Without a unit, a multiple.
    expect(parts('<p>a</p><p style="line-height: 1.75">b</p>', {})).toEqual([[undefined, undefined], [1.75, undefined]]);
    // A heading's size is a share of the text's, its line height the text's length: of the phone's there.
    expect(parts("<p>a</p><h2>b</h2>", { fontSize: "20px" })[1][1]).toEqual({ fontSize: 30, lineHeight: "30px" });
    expect(parts("<p>a</p><h2>b</h2>", { lineHeight: "200%" })[1][1]).toEqual({ lineHeight: "32px" });
    // A multiple is the heading's own size's, where a percentage is the text's.
    expect(parts("<p>a</p><h2>b</h2>", { lineHeight: "1.1" })[1][1]).toEqual({ lineHeight: 1.1 });
    expect(parts("<p>a</p><h2>b</h2>", { lineHeight: 1.1 })[1][1]).toEqual({ lineHeight: 1.1 });
    expect(parts("<p>a</p><h2>b</h2>", { lineHeight: "110%" })[1][1]).toEqual({ lineHeight: "17.6px" });
    expect(parts("<p>a</p><h2>b</h2>", { fontSize: "20px" }, "1.1")[1]).toEqual([1.1, { fontSize: 30, lineHeight: 1.1 }]);
    expect(parts('<p>a</p><h2 style="font-size: 20px; line-height: 1.2">b</h2>', { fontSize: "14px", lineHeight: "200%" })[1]).toEqual([1.2, undefined]);
  });

  it("a list's gap on phones, where its markup has one of its own", () => {
    const tool = toolOf("paragraph");
    tool.type = "text";
    delete tool.values.textJson;
    Object.assign(tool.values, { text: '<ol><li>a</li><li style="margin-top: 24px">b</li></ol>', _override: { mobile: { gap: "4px" } } });
    const back = fromDesign(holding(tool));
    const find = (node: any): any => (node.type === "List" ? node : (node.children ?? []).filter((child: any) => typeof child === "object").map(find).find(Boolean));
    expect(find(collectTemplate(back.element).document!.root)).toMatchObject({ style: { gap: 24 }, mobile: { gap: 4 } });
  });

  it("a run's own line height, size and letter spacing on phones too, where the tool has others there", async () => {
    for (const displayMode of ["web", "email"] as const)
      for (const [style, mobile, css] of [
        ["line-height: 150%", { lineHeight: "100%" }, displayMode === "web" ? "line-height:1.5" : ""],
        ["font-size: 16px", { fontSize: "14px" }, "font-size:16px"],
        ["letter-spacing: 0px", { letterSpacing: "2px" }, "letter-spacing:0"],
      ] as const) {
        const tool = toolOf("paragraph");
        tool.type = "text";
        delete tool.values.textJson;
        Object.assign(tool.values, { text: `<p>a <span style="${style}">b</span></p>`, fontSize: "16px", lineHeight: "150%", _override: { mobile } });
        const { html } = await render(fromDesign(holding(tool), { displayMode }).element);
        expect(/<span([^>]*)>b</.exec(html)?.[1]).toContain(css);
      }
  });

  it("white space between a legacy text tool's paragraphs, which it doesn't draw, as nothing", () => {
    const out = legacy("<div>\n<div>inlineFontControls</div>\n</div>");
    expect(out.report).toEqual([]);
    expect(out.root.children[0]).toMatchObject({ type: "Text", children: ["inlineFontControls"] });
  });
});

describe("a text tool of several paragraphs: one block, read a paragraph at a time", () => {
  const text = (html: string, values: Record<string, unknown> = {}) => {
    const tool = toolOf("paragraph");
    delete tool.values.textJson;
    Object.assign(tool.values, { text: html, containerPadding: "12px 20px", ...values });
    return tool;
  };
  /** A design of a heading, then the tool given, in one column. */
  const besideHeading = (tool: Tool) => {
    const design = holding(tool);
    design.body.rows[0].columns[0].contents.unshift(toolOf("heading"));
    return design;
  };
  const tools = (design: unknown) => contents(JSON.parse(JSON.stringify(design))).map((tool) => [tool.type, tool.values._meta?.htmlID, tool.values.containerPadding, tool.values._override?.mobile?.hideMobile]);

  it("is one Column, the tool's id, padding and hiding on it, each paragraph in it spaced by its own margins", () => {
    const design = besideHeading(text('<p>One</p><p style="margin-top: 8px">Two</p><p>Three</p>', { _override: { mobile: { containerPadding: "4px", hideMobile: true } } }));
    const out = read(design);
    expect(out.report).toEqual([]);
    const [, tool] = out.root.children;
    expect(tool).toMatchObject({ type: "Column", id: "tx", style: { padding: { top: 12, right: 20, bottom: 12, left: 20 } }, mobile: { padding: { top: 4, right: 4, bottom: 4, left: 4 } }, hidden: { mobile: true } });
    expect(tool.children).toMatchObject([
      { type: "Text", children: ["One"] },
      { type: "Text", style: { padding: { top: 8, right: 0, bottom: 0, left: 0 } }, children: ["Two"] },
      { type: "Text", children: ["Three"] },
    ]);
    expect([tool.children[0].id, tool.children[0].style?.padding, tool.children[0].hidden]).toEqual([undefined, undefined, undefined]);
    // Back in the builder: its paragraphs in the column it was in (not a row of their own), its id the first one's,
    // each hidden on phones; a second trip changes nothing.
    const back = toDesign(fromDesign(design).element);
    expect(back.report).toEqual([]);
    expect(back.design.body.rows).toHaveLength(1);
    expect(tools(back.design)).toEqual([
      ["heading", "hd", "0px", undefined],
      ["paragraph", "tx", "12px 20px 0px", true],
      ["paragraph", "u_content_paragraph_2", "8px 20px 0px", true],
      ["paragraph", "u_content_paragraph_3", "0px 20px 12px", true],
    ]);
    expect(tools(toDesign(fromDesign(back.design).element).design)).toEqual(tools(back.design));
  });

  it("keeps text with a comment that has tags in it as one Html block, so what's commented out stays so", async () => {
    for (const markup of ["<p>Shown</p><!-- <p>Draft</p> -->", "<!-- <p>Draft</p> --><p>Shown</p>", "<p>Shown</p><!--[if mso]><p>Draft</p><![endif]-->", "<p>Shown <!-- </p><p>Draft --></p>", "<p>Shown</p><!-- <p>Draft"]) {
      const { document } = new JSDOM((await render(fromDesign(holding(text(markup))).element)).html).window;
      expect([markup, document.body.textContent!.trim()]).toEqual([markup, "Shown"]);
    }
    // One with none is in a block of its own, and the others are read.
    const [tool] = (collectTemplate(fromDesign(holding(text("<p>One</p><!-- note --><p>Two</p>"))).element).document!.root as any).children;
    expect(tool.children.map((child: any) => child.type)).toEqual(["Text", "Html", "Text"]);
  });

  it("keeps an image in a link Elements doesn't write, in a text's markup", async () => {
    for (const href of ["file:///old.pdf", "javascript:alert(1)"]) {
      const back = fromDesign(holding(text(`<p><a href="${href}">See <img src="https://example.com/a.png"></a></p>`)));
      expect(back.report).toEqual([expect.stringContaining("an image in a link Elements doesn't write")]);
      expect((await render(back.element)).html).toContain("https://example.com/a.png");
    }
    // In one it writes, it's an Image; words alone in one it doesn't are words.
    const types = (markup: string) => JSON.stringify(collectTemplate(fromDesign(holding(text(markup))).element).document!.root);
    expect(types('<p><a href="https://example.com"><img src="https://example.com/a.png"></a></p>')).toContain('"type":"Image"');
    expect(types('<p><a href="file:///old.pdf">Words</a></p>')).toMatch(/"type":"Span".*Words/);
  });

  it("writes an underline and a strike on one run, both, and reads them back", () => {
    const both = (element: ReactElement) => {
      const design = toDesign(element).design;
      expect(JSON.stringify(design)).toContain("text-decoration:underline line-through");
      return fromDesign(design).element;
    };
    const back = both(fromDesign(holding(text('<p>a <span style="text-decoration: underline line-through">both</span></p>'))).element);
    both(back);
    both(<Email><Text><Span style={{ textDecoration: "line-through" }}><Span style={{ textDecoration: "underline" }}>both</Span></Span></Text></Email>);
  });

  it("keeps a paragraph it can't read as an Html block of its own markup, and reads the others", async () => {
    const design = holding(text('<p>One</p><p style="text-shadow: 1px 1px 2px #000000">Two</p><p>Three</p>'));
    const back = fromDesign(design);
    expect(back.report).toEqual(["rows[0].columns[0].contents[0]: its text's 2nd block, a paragraph, has what a Text doesn't hold (a paragraph with attributes of its own): that block is an Html block of its markup"]);
    expect(back.issues).toEqual([{ code: "builder/markup", path: "rows[0].columns[0].contents[0]", id: "tx", message: expect.stringContaining("that block is an Html block of its markup") }]);
    const [tool] = (collectTemplate(back.element).document!.root as any).children;
    expect(tool).toMatchObject({ type: "Column", id: "tx" });
    expect(tool.children.map((child: any) => [child.type, child.children ?? []])).toEqual([
      ["Text", ["One"]],
      ["Html", []],
      ["Text", ["Three"]],
    ]);
    expect(tool.children[1].props.html).toContain('<p style="text-shadow: 1px 1px 2px #000000;margin:0">Two</p>');
    expect((await render(back.element)).html).toContain("text-shadow: 1px 1px 2px #000000");
    // Back in the builder: a paragraph, an HTML block and a paragraph, the tool's id the first one's.
    expect(tools(toDesign(back.element).design).map(([type, id]) => [type, id])).toEqual([
      ["paragraph", "tx"],
      ["html", "u_content_html_1"],
      ["paragraph", "u_content_paragraph_2"],
    ]);
  });

  it("keeps an empty paragraph with a class of its own as an Html block of its markup, and reads the others", () => {
    const back = fromDesign(holding(text('<p>One</p><p>Two</p><p class="MsoNormal"></p>')));
    expect(back.report).toEqual(["rows[0].columns[0].contents[0]: its text's 3rd block, a paragraph, has what a Text doesn't hold (a paragraph with attributes of its own): that block is an Html block of its markup"]);
    const [tool] = (collectTemplate(back.element).document!.root as any).children;
    expect(tool).toMatchObject({ type: "Column", id: "tx" });
    expect(tool.children.map((child: any) => [child.type, child.children ?? []])).toEqual([
      ["Text", ["One"]],
      ["Text", ["Two"]],
      ["Html", []],
    ]);
    expect(tool.children[2].props.html).toContain('class="MsoNormal"></p>');
    // An empty paragraph with nothing of its own is nothing, as before.
    expect((collectTemplate(fromDesign(holding(text("<p>One</p><p>Two</p><p></p>"))).element).document!.root as any).children[0].children.map((child: any) => child.type)).toEqual(["Text", "Text"]);
  });

  it("draws the margins of a paragraph kept as its markup once: as the space around it, none in its markup", async () => {
    const back = fromDesign(holding(text('<p>One</p><p style="margin-top: 24px; text-shadow: 1px 1px #000">Two</p><p>Three</p>', { containerPadding: "0px" })), { displayMode: "web" });
    const [tool] = (collectTemplate(back.element).document!.root as any).children;
    expect(tool.children[1]).toMatchObject({ type: "Column", style: { padding: { top: 24, bottom: 0 } }, children: [{ type: "Html" }] });
    expect(tool.children[1].children[0].props.html).toContain('<p style="margin-top: 24px; text-shadow: 1px 1px #000;margin:0">Two</p>');
    // Above "Two" on the page: 24px, from its own margin to the box its text tool is.
    const two = Array.from(new JSDOM((await render(back.element)).html).window.document.querySelectorAll("p")).find((p) => p.textContent === "Two")!;
    let above = 0;
    for (let at: HTMLElement | null = two; at && at.tagName !== "BODY"; at = at.parentElement) above += (parseFloat(at.style.marginTop) || 0) + (parseFloat(at.style.paddingTop) || 0);
    expect(above).toBe(24);
  });

  it("keeps an element with paragraphs in it (a table's cells, a styled box) whole, and what follows it outside", async () => {
    const table = "<table><tbody><tr><td><p>Left</p></td><td><p>Right</p></td></tr></tbody></table>";
    const separate = { type: "text", values: { text: "<p>Separate</p>" } };
    for (const [html, kept, inside] of [
      [`${table}<p>After</p><p>Again</p>`, "table", "LeftRight"],
      [`<p>Before</p>${table}<p>After</p>`, "table", "LeftRight"],
      ['<div style="color: red"><p>In</p></div><p>After</p>', "div[style*=red]", "In"],
    ]) {
      const design = holding(text(html));
      design.body.rows[0].columns[0].contents.push(separate);
      for (const displayMode of ["email", "web"] as const) {
        const back = fromDesign(design, { displayMode });
        const [tool] = (collectTemplate(back.element).document!.root as any).children;
        expect(tool.children.filter((child: any) => child.type === "Html"), html).toHaveLength(1);
        expect(tool.children.filter((child: any) => child.type === "Text").length, html).toBe(html.match(/<p>(Before|After|Again)/g)!.length);
        const page = new JSDOM((await render(back.element)).html).window.document;
        const element = [...page.querySelectorAll(kept)].filter((one) => one.getAttribute("role") !== "presentation").pop()!;
        expect(element.textContent, `${displayMode} ${html}`).toBe(inside);
        for (const word of ["After", "Separate"]) expect(page.body.textContent).toContain(word);
      }
    }
    // A bare div or span is nothing of its own: the paragraphs in it are Texts.
    const bare = read(holding(text("<div><p>One</p><p>Two</p></div>")));
    expect(bare.report).toEqual([]);
    expect(bare.root.children[0].children.filter((child: any) => child.children?.length)).toMatchObject([{ type: "Text", children: ["One"] }, { type: "Text", children: ["Two"] }]);
  });

  it("keeps only the paragraph it can't read as markup where they share a background, padding and radius, which paint it too", () => {
    const paint = "background-color: #eeeeee; padding: 12px; border-radius: 8px; border-top: 1px solid #000000; font-style: italic";
    const painted = read(holding(text(`<p style="${paint}">One</p><p class="x" style="${paint}">Two</p><p style="${paint}">Three</p>`)));
    const fields = read(holding(text('<p>One</p><p class="x">Two</p><p>Three</p>', { backgroundColor: "#eeeeee", padding: "12px", borderRadius: "8px" })));
    for (const out of [painted, fields]) {
      expect(out.report).toEqual([expect.stringContaining("its text's 2nd block, a paragraph")]);
      const parts = out.root.children[0].children;
      expect(parts.map((part: any) => part.type)).toEqual(["Text", "Html", "Text"]);
      for (const part of [parts[0], parts[2]]) expect(part.style).toMatchObject({ backgroundColor: "#eeeeee", borderRadius: 8 });
      // (Its paragraph draws it where it did in the text; its text's own is around it.)
      const whole = new JSDOM(parts[1].props.html).window.document.body.firstElementChild as HTMLElement;
      const box = out === painted ? whole.querySelector("p")! : whole;
      expect([box.style.backgroundColor, box.style.padding, box.style.borderRadius, box.textContent]).toEqual(["rgb(238, 238, 238)", expect.stringMatching(/^12px/), "8px", "Two"]);
      if (out === painted) expect([box.style.borderTopWidth, box.style.fontStyle]).toEqual(["1px", "italic"]);
    }
    // Where none is read, all of it is one block of its markup, painted as its fields say.
    const one = read(holding(text('<p class="x">One</p>', { backgroundColor: "#eeeeee" })));
    expect(one.report).toEqual([expect.stringContaining("it's an Html block of its markup")]);
    expect(JSON.stringify(one.root)).toContain("background-color:#eee");
  });

  it("draws what its paragraphs share on them alone, not on a list, a heading or a line beside them", () => {
    const paint = "background-color: #ff0000; padding: 12px; font-style: italic";
    const p = (words: string, own = "") => `<p${own} style="${paint}">${words}</p>`;
    for (const before of [p("One"), p("One") + p("Two"), p("One") + p("Two", ' class="x"')]) {
      for (const beside of ["<ul><li>Plain</li></ul>", "<h2>Plain</h2>", "Plain", '<ul class="x"><li>Plain</li></ul>', '<div class="x">Plain</div>']) {
        // The tool's own background is still behind all of it.
        for (const own of [false, true]) {
          const parts = read(holding(text(before + beside, own ? { backgroundColor: "#00ff00" } : {}))).root.children[0].children;
          const [first, last] = [parts[0], parts[parts.length - 1]];
          expect(first.style, before + beside).toMatchObject({ backgroundColor: "#ff0000", fontStyle: "italic" });
          expect(JSON.stringify(last), before + beside).toContain("Plain");
          expect(JSON.stringify(last), before + beside).not.toMatch(/#ff0000|italic|12px/);
          expect(/background-?color"?:"?#00ff00/i.test(JSON.stringify(last)), before + beside).toBe(own);
        }
      }
    }
  });

  it("reads the background that wins where an !important one comes before another", () => {
    for (const tail of ["", '<p class="x" style="background-color: #ff0000 !important; background-color: #0000ff">Two</p>']) {
      const out = read(holding(text(`<p style="background-color: #ff0000 !important; background-color: #0000ff">One</p>${tail}`)));
      const all = JSON.stringify(out.root);
      expect(all).toContain('"backgroundColor":"#ff0000"');
      expect(all).not.toContain('"backgroundColor":"#0000ff"');
    }
  });

  it("reads an !important value as the one that wins, a heading's color and a kept paragraph's margin too", () => {
    const heading = read(holding(text('<h2 style="color:#ffffff!important;color:#000000">One</h2><p>Two</p>')));
    expect(JSON.stringify(heading.root)).toContain('"color":"#ffffff"');
    const kept = JSON.stringify(read(holding(text('<p>One</p><p class="x" style="margin:20px 0 !important">Two</p>'))).root);
    expect(kept).toContain("margin:20px 0 !important;margin:0!important");
    expect(kept).toContain('"top":20');
  });

  it("keeps what paints each paragraph on those in a table's cells too, not once around the table", () => {
    const p = (words: string) => `<p style="background-color:#dadada;padding:12px;border-radius:8px">${words}</p>`;
    const out = read(holding(text(`${p("Before")}<table><tr><td>${p("Left")}</td><td>${p("Right")}</td></tr></table>${p("After")}`)));
    const parts = out.root.children[0].children;
    expect(parts.map((part: any) => part.type)).toEqual(["Text", "Html", "Text"]);
    const page = new JSDOM(parts[1].props.html).window.document;
    expect([...page.querySelectorAll("p")].map((one) => [one.textContent, one.style.padding, one.style.borderRadius, one.style.backgroundColor])).toEqual([["Left", "12px", "8px", "rgb(218, 218, 218)"], ["Right", "12px", "8px", "rgb(218, 218, 218)"]]);
    expect((page.body.firstElementChild as HTMLElement).style.backgroundColor).toBe("");
  });

  it("is one Html block of its markup still, where no paragraph of it is read", () => {
    const out = read(holding(text('<p style="text-shadow: 1px 1px 2px #000000">One</p><p class="note">Two</p>')));
    expect(out.report).toEqual([expect.stringContaining("its text has what a Text doesn't hold (a paragraph with attributes of its own): it's an Html block of its markup")]);
    const [tool] = out.root.children;
    const html = tool.type === "Html" ? tool : tool.children[0];
    expect(html.type).toBe("Html");
    expect(html.props.html).toContain("One</p>");
    expect(html.props.html).toContain("Two</p>");
  });
});

describe("a tool's text, its blocks and words found as a browser finds them", () => {
  /** A text tool, a button or a table's cell holding `text`. */
  const holdingText = (type: string, text: string) => {
    if (type === "text") return { type, values: { text, containerPadding: "10px" } };
    const tool = toolOf(type);
    const values = type === "table" ? tool.values.table.rows[0].cells[0] : tool.values;
    values.text = text;
    delete values.textJson;
    return tool;
  };
  const shown = async (type: string, text: string) => {
    const back = fromDesign(holding(holdingText(type, text)));
    const out = await render(back.element);
    const { body } = new JSDOM(out.html.replace(/<!--[\s\S]*?-->/g, "")).window.document;
    // What a browser doesn't draw: hidden elements, and what isn't text. (And a list's markers.)
    for (const el of [...body.querySelectorAll('style, script, [aria-hidden], [hidden], [style*="display:none"], [style*="display: none"]')]) el.remove();
    return { html: out.html, text: out.text, words: body.textContent!.replace(/[\s\u00a0\u200b-\u200f\u034f\ufeff]+/g, " ").trim(), links: [...body.querySelectorAll("a")].map((a) => a.getAttribute("href")), images: body.querySelectorAll("img").length, report: back.report };
  };

  it("shows no words of a comment, or of what's hidden, wherever it is", async () => {
    const none = [
      "<p>Shown</p><!-- < p>Draft< /p> -->",
      "<p>Shown</p><!-- <p>Draft</p> -->",
      "<p>Shown <!-- <b>Draft</b> --></p>",
      "<p>Shown</p><div hidden/><p>Draft</p></div>",
      '<p>Shown</p><div style="display:none"/><p>Draft</p></div>',
      '<p>Shown</p><div style="display:none"><style>/* </div> */</style><p>Draft</p></div>',
      '<p>Shown</p><div style="display:none" title="></div>"><p>Draft</p></div>',
      "<p>Shown</p><p hidden>Draft</p>",
      "<p>Shown</p><h2 hidden>Draft</h2>",
      "<p>Shown</p><ul hidden><li>Draft</li></ul>",
      "<ul><li>Shown</li><!-- <li>Draft</li> --></ul>",
      "<ul><li>Shown</li><li hidden>Draft</li></ul>",
    ];
    for (const type of ["text", "button", "table"]) for (const text of none) expect([type, text, (await shown(type, text)).words]).toEqual([type, text, "Shown"]);
  });

  it("reads a list with a comment between its items as a List, beside an image too", async () => {
    const out = await shown("text", '<p><img src="https://i.test/a.png"></p><ul><li>One</li><!-- <li>Old offer</li> --><li>Two</li></ul>');
    expect(out).toMatchObject({ words: "OneTwo", images: 1 });
    expect(out.html).not.toContain("Old offer");
  });

  it("fills in a list's merge tag, and writes its link in the plain text, where a comment or an !important one is near", async () => {
    const text = '<p style="text-align:left!important">News</p><ul><!-- <br> --><li>Hi {{first_name}} <a href="https://example.com/out">Unsubscribe</a></li></ul>';
    const back = fromDesign(holding(holdingText("text", text)));
    const out = await render(back.element, { mergeTag: () => "Ana" });
    expect(out.html).toContain("Ana");
    expect(out.html).not.toContain("{{first_name}}");
    expect(out.text).toContain("Hi Ana Unsubscribe (https://example.com/out)");
  });

  it("keeps words, links and images between a list's items, a line of a table's cell too", async () => {
    for (const type of ["text", "table"]) {
      expect((await shown(type, "<ul><li>One</li><p>Terms apply</p><li>Two</li></ul>")).words.replace(/ /g, "")).toBe("OneTermsapplyTwo");
      expect(await shown(type, '<ul><li>One</li><a href="https://example.com/more">More</a></ul>')).toMatchObject({ links: ["https://example.com/more"] });
    }
  });

  it("reads a list straight in a list, in a table's cell as lines", async () => {
    for (const type of ["text", "table"]) expect((await shown(type, "<ul><li>One</li><ul><li>Two</li></ul><li>Three</li></ul>")).words.replace(/ /g, "")).toBe("OneTwoThree");
  });

  it("draws an image in a link in a link Elements doesn't write", async () => {
    expect(await shown("text", '<p><a href="https://example.com"><a href="file:///old.pdf"><img src="https://i.test/a.png"></a></a></p>')).toMatchObject({ images: 1 });
    expect(await shown("text", '<p><a href="file:///old.pdf"><a href="https://example.com"><img src="https://i.test/a.png"></a></a></p>')).toMatchObject({ images: 1, links: expect.arrayContaining(["https://example.com"]) });
  });

  it("shows a button's or a cell's words where the display that wins shows them, and none where it hides them", async () => {
    const styled = (style: string) => `<span style="${style}">Shop</span>now`;
    const shows = ["display:none;display:inline!important", "display:none; display:block", "display:none!important; display:block !important", "x-display:none", "display:none;display:inline flow-root /* phones */"];
    const hides = ["display:none", "display:block;DISPLAY : NONE", "display:none!important;display:block", "display:none;display:", "display:none;display:bogus", "display:/* a */none"];
    for (const type of ["button", "table"]) {
      for (const style of shows) expect([type, style, (await shown(type, styled(style))).words]).toEqual([type, style, "Shopnow"]);
      for (const style of hides) expect([type, style, (await shown(type, styled(style))).words]).toEqual([type, style, "now"]);
      // A style's display wins over `hidden`, as in a browser.
      expect((await shown(type, '<b hidden style="display:inline">Shop</b>now')).words).toBe("Shopnow");
    }
  });

  it("keeps a list with an item for Outlook alone as its markup", async () => {
    for (const item of ['<li class="mso">Outlook only</li>', "<li>Outlook only</li>"]) {
      const out = await shown("text", `<ul><li>News</li><!--[if mso]>${item}<![endif]--></ul>`);
      expect(out.html).toContain(`<!--[if mso]>${item}<![endif]-->`);
      expect(out.words).toBe("News");
      expect(out.report).toHaveLength(1);
    }
  });

  it("fills a merge tag and keeps a link's address in text with an item for Outlook alone", async () => {
    const link = '<a href="https://example.com/out">Unsubscribe</a>';
    const item = "<!--[if mso]><li>Outlook only</li><![endif]-->";
    const rendered = async (text: string) => {
      const { element, report } = fromDesign(holding(holdingText("text", text)));
      const out = await render(element, { mergeTag: () => "Ana" });
      // What Outlook reads of a conditional comment, and what every other client does.
      const outlook = out.html.replace(/<!--\[if mso\]>([\s\S]*?)<!\[endif\]-->/g, "$1");
      const others = out.html.replace(/<!--[\s\S]*?-->/g, "");
      return { ...out, outlook, others, report };
    };
    // Beside the list: only the list is its markup, and only Outlook shows the item.
    const beside = await rendered(`<p>Hi {{first_name}} ${link}</p><ul><li>News</li>${item}</ul><p>Bye {{first_name}}</p>`);
    expect(beside.html).toContain("Hi Ana");
    expect(beside.html).toContain("Bye Ana");
    expect(beside.html).not.toContain("{{");
    expect(beside.text).toContain("https://example.com/out");
    expect(beside.outlook).toContain("Outlook only");
    expect(beside.others).not.toContain("Outlook only");
    expect(beside.others).toContain("News");
    expect(beside.report).toHaveLength(1);
    // In the list: everyone shows the item, rather than an unfilled tag.
    const within = await rendered(`<ul><li>Hi {{first_name}} ${link}</li>${item}</ul>`);
    expect(within.html).toContain("Hi Ana");
    expect(within.html).not.toContain("{{");
    expect(within.text).toContain("https://example.com/out");
    expect(within.outlook).toContain("Outlook only");
    expect(within.others).toContain("Outlook only");
  });

  it("keeps the words after a self-closed svg", async () => {
    for (const type of ["text", "button", "table"]) for (const svg of ['<svg width="16" height="16" />', "<svg/>", "<svg></svg>", "<svg></svg>".repeat(80)]) expect([type, (await shown(type, `${svg} Download`)).words]).toEqual([type, "Download"]);
  });

  it("ends a hidden item, cell or row with no end tag of its own where the next one starts", async () => {
    const none = ["<ul><li hidden>Draft<li>Shown</li></ul>", "<ul><li hidden>Draft<ul><li>Draft</ul><li>Shown</li></ul>", "<table><tr hidden><td>Draft<tr><td>Shown</table>", '<table><tr style="display:none"><td>Draft</td><tr><td>Shown</td></tr></table>', "<table><tr><td hidden>Draft<td>Shown</table>", "<table><tr><th hidden>Draft<table><tr><td>Draft</table><td>Shown</table>"];
    for (const type of ["button", "table"]) for (const text of none) expect([type, text, (await shown(type, text)).words]).toEqual([type, text, "Shown"]);
  });

  it("reads huge or badly nested text in a moment, and never runs out of stack", () => {
    const repeated = (unit: string, size = 200_000) => unit.repeat(size / unit.length);
    const texts = [
      ...["<ul><li></x></x>", "<ul></x><li>x</li>", "<ul><li>a</li></x>", "<div></x>", "<div><ul></div>", "<b></i>", "<b><i></b></x>", "<p><b></p></i>"].map((unit) => repeated(unit)),
      `<p style="${repeated("margin:0!important;", 1_000_000)}">Done</p>`,
      `<p style="color:red${" ".repeat(100_000)}x">Done</p>`,
      `<ul><li>One</li>${repeated("<br>", 1_000_000)}<li>Two</li></ul>`,
      `<p>${repeated("a<br>", 1_000_000)}</p>`,
    ];
    for (const type of ["text", "button", "table"]) {
      for (const text of texts) {
        // Hundreds of thousands of line breaks take about a second, and several with coverage on a busy machine.
        const limit = text.includes("<br>") ? 20_000 : 5_000;
        const start = Date.now();
        fromDesign(holding(holdingText(type, text)));
        expect([type, text.slice(0, 40), Date.now() - start < limit]).toEqual([type, text.slice(0, 40), true]);
      }
    }
  }, 120_000);

  it("keeps a `>` in a quoted value in its tag, and a `<` that starts no tag as text", async () => {
    expect((await shown("text", '<p>Shown <a href="https://example.com" title="a>b">here</a></p>')).words).toBe("Shown here");
    expect((await shown("text", "<p>1 < 2</p><p>Next</p>")).words.replace(/ /g, "")).toBe("1<2Next");
  });
});

describe("a design's ids, where the editor writes them", () => {
  /** Each id in a template read, with its node's type, in order. */
  const idsIn = (node: any): string[][] => [...(node.id ? [[node.type, node.id]] : []), ...(node.children ?? []).flatMap((child: any) => (typeof child === "string" ? [] : idsIn(child)))];
  /** Each link's target in a template read, in order. */
  const linksIn = (node: any): string[] => [...(node.props?.href ? [node.props.href.href ?? node.props.href] : []), ...(node.children ?? []).flatMap((child: any) => (typeof child === "string" ? [] : linksIn(child)))];

  it("keeps an id the builder numbered where the design refers to it (a link, a selector, a script), and no other", () => {
    const design = written();
    const [heading, button, paragraph, table] = contents(design);
    heading.values._meta.htmlID = "u_content_heading_1";
    button.values._meta.htmlID = "u_content_button_1";
    paragraph.values._meta.htmlID = "u_content_paragraph_1";
    table.values._meta.htmlID = "u_content_table_1";
    design.body.rows[0].values._meta.htmlID = "u_row_1";
    design.body.rows[0].columns[0].contents.push(
      { type: "text", values: { text: '<p><a href="#u_content_heading_1">Back to top</a> or <a href="#u_row_1">the row</a></p>', _meta: { htmlID: "u_content_text_2" } } },
      { type: "html", values: { html: "<style>#u_content_button_1 a { color: red }</style><script>document.getElementById('u_content_paragraph_1')</script>" } }
    );
    const out = read(design);
    expect(out.report).toEqual([]);
    // (The table's id nothing refers to: none, as the editor writes none in an email.)
    expect(idsIn(out.root)).toEqual([
      ["Section", "u_row_1"],
      ["Heading", "u_content_heading_1"],
      ["Button", "u_content_button_1"],
      ["Text", "u_content_paragraph_1"],
    ]);
  });

  it("keeps a numbered id a link refers to as a browser reads it (`&lowbar;`, `%5F`), and an id the builder didn't number", () => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    heading.values._meta.htmlID = "u_content_heading_1";
    button.values._meta.htmlID = "u_content_button_1";
    paragraph.values._meta.htmlID = "u_content_intro";
    design.body.rows[0].columns[0].contents.push({ type: "html", values: { html: '<a href="#u&lowbar;content_heading_1">Top</a> <a href="#u%5Fcontent_button_1">Buy</a>' } });
    const out = read(design);
    expect(out.report).toEqual([]);
    expect(idsIn(out.root)).toEqual([
      ["Heading", "u_content_heading_1"],
      ["Button", "u_content_button_1"],
      ["Text", "u_content_intro"],
      ["Table", "tb"],
    ]);
  });

  it("a block's id on the box its padding is in, as the editor writes it, and back on its tool", async () => {
    const image = { type: "image", values: { src: { url: "https://example.com/a.png", width: 100, height: 50 }, containerPadding: "20px", _meta: { htmlID: "hero", htmlClassNames: "u_content_image" } } };
    const design = holding(image);
    const out = read(design);
    expect(out.report).toEqual([]);
    expect(idsIn(out.root)).toEqual([["Column", "hero"]]);
    const page = new JSDOM((await render(fromDesign(design).element)).html).window.document;
    expect(page.querySelector("#hero img")).not.toBeNull();
    expect(contents(toDesign(fromDesign(design).element).design).map((tool) => [tool.type, tool.values._meta.htmlID, tool.values.containerPadding])).toEqual([["image", "hero", "20px"]]);
  });

  it.each([["plan-2"], ["annual"]])("a link to the anchor %s of a copied block goes to the copy, not to the block whose id it copied", async (anchor) => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    heading.values._meta.htmlID = "plan";
    paragraph.values._meta.htmlID = "plan";
    paragraph.values.anchor = anchor;
    button.values.href = { name: "web", values: { href: `#${anchor}` } };
    design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#plan">The first</a></p>' } });
    const out = read(design);
    expect(idsIn(out.root)).toEqual([
      ["Heading", "plan"],
      ["Button", "bt"],
      ["Text", anchor],
      ["Table", "tb"],
    ]);
    const { html } = await render(fromDesign(design).element);
    expect(html).toContain(`href="#${anchor}"`);
    expect(html).toContain('href="#plan"');
    expect(out.report).toEqual([]);
  });

  it.each([
    ["an Html block after it with its id leaves a block its id", [["Annual", "plan", "annual"], ["html"]], [["Text", "plan"]], "#plan"],
    ["an Html block before it with its id leaves a block its anchor", [["html"], ["Annual", "plan", "annual"]], [["Text", "annual"]], "#annual"],
    ["the first copy written has the id, where the block it copied is empty", [["", "plan"], ["Annual", "plan", "annual"], ["Monthly", "plan"]], [["Text", "plan"], ["Text", "plan-2"]], "#plan"],
    ["the only copy written has the id, where the block it copied is empty", [["", "plan"], ["Annual", "plan", "annual"]], [["Text", "plan"]], "#plan"],
    ["a copy that's empty takes no id of a block after it", [["", "plan"], ["", "plan", "annual"], ["Annual", "annual"], ["Plan", "plan"]], [["Text", "annual"], ["Text", "plan"]], "#annual"],
    ["a copy of a copy has its own anchor", [["Monthly", "plan"], ["Annual", "plan", "annual"], ["Team", "annual", "team"]], [["Text", "plan"], ["Text", "annual"], ["Text", "team"]], "#annual"],
  ])("%s", (_, blocks, ids, annual) => {
    const design = written();
    design.body.rows[0].columns[0].contents = [
      ...blocks.map(([words, htmlID, anchor]) => (words === "html" ? { type: "html", values: { html: '<div id="plan">Table</div>' } } : { type: "text", values: { text: `<p>${words}</p>`, _meta: { htmlID }, ...(anchor ? { anchor } : {}) } })),
      { type: "text", values: { text: '<p><a href="#plan">Plan</a> <a href="#annual">Annual</a></p>' } },
    ];
    const out = read(design);
    expect(idsIn(out.root)).toEqual(ids);
    expect([...JSON.stringify(out.root).matchAll(/"href":"([^"]*)"/g)].map((link) => link[1])).toEqual(["#plan", annual]);
    expect(out.report.join()).not.toContain("go nowhere");
  });

  it.each(["htmlID", "anchor"])("an %s that's no text, however deep, is none", (key) => {
    const deep = JSON.parse("[".repeat(20_000) + "]".repeat(20_000));
    const design = written();
    const [heading] = contents(design);
    heading.values = { ...heading.values, _meta: {}, ...(key === "anchor" ? { anchor: deep } : { _meta: { htmlID: deep } }) };
    expect(idsIn(read(design).root)[0]).not.toEqual(["Heading", expect.anything()]);
  });

  it("a copy with the same anchor too keeps links to it on the first block", () => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    for (const tool of [heading, paragraph]) {
      tool.values._meta.htmlID = "plan";
      tool.values.anchor = "annual";
    }
    button.values.href = { name: "web", values: { href: "#annual" } };
    const out = read(design);
    expect(idsIn(out.root).slice(0, 3)).toEqual([
      ["Heading", "plan"],
      ["Button", "bt"],
      ["Text", "plan-2"],
    ]);
    expect(JSON.stringify(out.root)).toContain('"#plan"');
  });

  it("a row's or a tool's anchor is its id where it has none of its own; beside one, the design's links to it go to that id", () => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    design.body.rows[0].values.anchor = "pricing";
    heading.values.anchor = "top";
    paragraph.values._meta.htmlID = "u_content_paragraph_9";
    paragraph.values.anchor = "intro";
    button.values.href = { name: "web", values: { href: "#top" } };
    design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#pricing">Pricing</a> and <a href="#intro">the intro</a></p>' } });
    const out = read(design);
    expect(out.report).toEqual(['rows[0].columns[0].contents[0]: its anchor "top" is its id, "hd": the design\'s links to it go there']);
    expect(idsIn(out.root)).toEqual([
      ["Section", "pricing"],
      ["Heading", "hd"],
      ["Button", "bt"],
      ["Text", "intro"],
      ["Table", "tb"],
    ]);
    // The button's link to the heading's anchor goes to its id; the text's to the row's and its own anchor, as they are.
    expect(linksIn(out.root)).toEqual(["#hd", "#pricing", "#intro"]);
  });

  it("an id a template doesn't take is one it does, and the design's links to it are too: said", () => {
    const design = written();
    const [heading, button, paragraph, table] = contents(design);
    heading.values._meta.htmlID = "9intro";
    paragraph.values._meta.htmlID = "my intro";
    table.values._meta.htmlID = "???";
    button.values.href = { name: "web", values: { href: "#9intro" } };
    design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#my%20intro">Jump</a></p>' } }, { type: "html", values: { html: '<a href="#9intro">Up</a> <a href=#9intro data-href="#9intro">Top</a> <a href="&#35;9intro">Start</a> <code data-copy="href=#9intro">href=#9intro</code>' } });
    const out = read(design);
    expect(out.report).toEqual([
      'rows[0].columns[0].contents[0]: its id "9intro" isn\'t one a template takes (a letter, then letters, digits, - and _): it\'s "id-9intro", and the design\'s links to it are too',
      'rows[0].columns[0].contents[2]: its id "my intro" isn\'t one a template takes (a letter, then letters, digits, - and _): it\'s "my-intro", and the design\'s links to it are too',
      'rows[0].columns[0].contents[3]: its id "???" isn\'t one a template takes (a letter, then letters, digits, - and _): it\'s "id", and the design\'s links to it are too',
    ]);
    expect(idsIn(out.root)).toEqual([
      ["Heading", "id-9intro"],
      ["Button", "bt"],
      ["Text", "my-intro"],
      ["Table", "id"],
    ]);
    expect(linksIn(out.root)).toEqual(["#id-9intro", "#my-intro"]);
    expect(out.root.children.find((node: any) => node.type === "Html" || node.children?.[0]?.type === "Html")).toMatchObject({ children: [{ props: { html: '<a href="#id-9intro">Up</a> <a href=#id-9intro data-href="#9intro">Top</a> <a href="#id-9intro">Start</a> <code data-copy="href=#9intro">href=#9intro</code>' } }] });
  });

  it("anchors that differ only by the spaces around them are each their own links' target, and so are ones in no Latin letter", () => {
    for (const [first, second, ids] of [
      [" intro", "  intro", ["intro", "intro-2"]],
      ["  intro", "intro", ["intro-2", "intro"]],
      ["تسجيل", "登録", ["id", "id-2"]],
    ] as const) {
      const design = written();
      const { button } = Object.fromEntries(contents(design).map((tool) => [tool.type, tool]));
      const to = (href: string) => ({ ...structuredClone(button), values: { ...structuredClone(button.values), _meta: {}, href: { name: "anchor", attrs: { href: "#{{href}}" }, values: { href } } } });
      const at = (anchor: string) => ({ type: "text", values: { text: `<p>${anchor}</p>`, anchor } });
      const links = [first, second].map((anchor) => `<a href="#${anchor}">a</a> <a href="#${encodeURIComponent(anchor)}">b</a>`).join(" ");
      design.body.rows[0].columns[0].contents = [to(first), to(second), { type: "text", values: { text: `<p>${links}</p>` } }, { type: "html", values: { html: links } }, at(first), at(second)] as Tool[];
      const out = read(design);
      const [one, two] = ids.map((id) => `#${id}`);
      expect(idsIn(out.root), first).toEqual(ids.map((id) => ["Text", id]));
      expect(linksIn(out.root), first).toEqual([one, two, one, one, two, two]);
      expect([...JSON.stringify(out.root).matchAll(/href=\\"(#[^"\\]*)/g)].map((match) => match[1]), first).toEqual([one, one, two, two]);
      expect(out.report.every((line) => line.includes("the design's links to it are too")), out.report.join("\n")).toBe(true);
    }
  });

  it("a link's spaces at its end are none of the id it goes to, as in a browser, but where `%20`", () => {
    for (const [anchors, links] of [
      [[" intro", " intro "], [["# intro ", "#intro"], ["#%20intro%20", "#intro-2"], ["# intro", "#intro"]]],
      [["intro", " intro "], [["#intro ", "#intro"], ["# intro ", "#intro-2"], ["#%20intro%20", "#intro-2"]]],
      [["intro", "intro "], [["#intro ", "#intro"], ["#intro%20", "#intro-2"], ["#intro", "#intro"]]],
    ] as const) {
      const design = written();
      const html = links.map(([href]) => `<a href="${href}">a</a>`).join(" ");
      design.body.rows[0].columns[0].contents = [{ type: "text", values: { text: `<p>${html}</p>` } }, { type: "html", values: { html } }, ...anchors.map((anchor) => ({ type: "text", values: { text: "<p>x</p>", anchor } }))] as Tool[];
      const out = read(design);
      expect(linksIn(out.root)).toEqual(links.map(([, to]) => to));
      expect([...JSON.stringify(out.root).matchAll(/href=\\"(#[^"\\]*)/g)].map((match) => match[1])).toEqual(links.map(([, to]) => to));
    }
  });

  it("a link goes where a browser takes it in the design: to an anchor, an id or an Html block's own id, by its spaces and by which is first", () => {
    // Where each name leads, in the design's order: [name, where].
    type Targets = Array<[string, string]>;
    const goes = (targets: Targets, href: string) => {
      const fragment = href.replace(/^\s*#/, "").trimEnd();
      return [encodeURI(decodeURI(fragment)), decodeURIComponent(fragment)].map((name) => targets.find(([id]) => id === name)?.[1]).find((where) => where !== undefined);
    };
    const links = ["#intro", "# intro", "#%20intro", "#intro%20", "#intro ", "#9intro"];
    const names = ["intro", " intro", "intro ", "9intro"];
    const html = (id: string) => ({ tool: { type: "html", values: { html: `<div id="${id}">Html</div>` } }, targets: [[id, "Html"]] as Targets });
    const words = (label: string, anchor?: string, own?: string) => ({
      tool: { type: "text", values: { text: `<p>${label}</p>`, ...(anchor === undefined ? {} : { anchor }), ...(own === undefined ? {} : { _meta: { htmlID: own } }) } },
      targets: [anchor, own].flatMap((name): Targets => (name === undefined ? [] : [[name, label]])),
    });
    const wrong: string[] = [];
    let held = 0;
    const check = (...blocks: Array<{ tool: object; targets: Targets }>) => {
      const design = written();
      design.body.rows[0].columns[0].contents = [{ type: "html", values: { html: links.map((href) => `<a href="${href}">a</a>`).join("") } }, ...blocks.map((block) => block.tool)] as Tool[];
      const out: Targets = [];
      const now: string[] = [];
      const words = (node: any): string => (node.children ?? []).map((child: any) => (typeof child === "string" ? child : words(child))).join("");
      const visit = (node: any) => {
        if (node.id) out.push([node.id, words(node)]);
        for (const [, name, value] of String(node.props?.html ?? "").matchAll(/ (id|href)="([^"]*)"/g)) name === "id" ? out.push([value, "Html"]) : now.push(value);
        for (const child of node.children ?? []) if (typeof child !== "string") visit(child);
      };
      visit(read(design).root);
      const targets = blocks.flatMap((block) => block.targets);
      links.forEach((href, i) => {
        const to = goes(targets, href);
        // (An item keeps its own id where something before it has the same: a link to its anchor goes to that, as the id does.)
        const own = blocks.find((block) => block.targets.some(([, label]) => label === to))?.targets.at(-1)![0];
        if (own === undefined || goes(targets, `#${encodeURIComponent(own)}`) !== to) return;
        held++;
        if (goes(out, now[i]) !== to) wrong.push(`${JSON.stringify(targets)}: ${href} goes to ${goes(out, now[i])} (${now[i]}), not ${to}`);
      });
    };
    let n = 0;
    for (const id of names)
      for (const anchor of [undefined, ...names])
        for (const own of [undefined, "details", ...names]) {
          check(html(id), words("Text", anchor, own));
          check(words("Text", anchor, own), html(id));
          // (Every fifth with a third block: each name meets each other's.)
          if (n++ % 5) continue;
          for (const other of [...names.map((name) => words("Other", name)), words("Other", undefined, id), words("Other", id, "more")]) {
            check(words("Text", anchor, own), other);
            check(html(id), other, words("Text", anchor, own));
            check(other, words("Text", anchor, own), html(id));
          }
        }
    expect(held).toBeGreaterThan(1000);
    expect(wrong).toEqual([]);
  });

  it("a link goes past an id a browser makes no element of, or that isn't written, to the one that has it", () => {
    const anchored = { type: "text", values: { text: "<p>Prices</p>", anchor: "pricing", _meta: { htmlID: "details" } } };
    const start = '<a href="#pricing">Prices</a>';
    const to = (...contents: object[]) => {
      const design = written();
      design.body.rows[0].columns[0].contents = [{ type: "html", values: { html: start } }, ...contents] as Tool[];
      return [...JSON.stringify(read(design).root).matchAll(/href=\\"(#[^"\\]*)/g)].map((match) => match[1]);
    };
    const html = (markup: string) => ({ type: "html", values: { html: markup } });
    for (const markup of ['<!-- <div id="pricing">Old</div> -->', '<!--[if mso]><div id="pricing">x</div><![endif]-->', '<script>"<b id=pricing>"</script>', '<style>/* <b id="pricing"> */</style>', '<template><b id="pricing">x</b></template>', '<textarea><b id="pricing">x</b></textarea>', '<p>x</p><!-- <b id="pricing">'])
      expect([markup, to(html(markup), anchored)]).toEqual([markup, ["#details"]]);
    for (const markup of ['<div id="pricing">New</div>', '<!--[if !mso]><!--><div id="pricing">x</div><!--<![endif]-->', '<!-- a --><b id="pricing">x</b><!-- b -->', '<style id="pricing"></style>', "<!--><b id=pricing>x</b>"])
      expect([markup, to(html(markup), anchored)]).toEqual([markup, ["#pricing"]]);
    // An empty paragraph's anchor is written on nothing: the next that has it.
    expect(to({ type: "paragraph", values: { text: "<p></p>", anchor: "pricing", _meta: { htmlID: "gone" } } }, anchored)).toEqual(["#details"]);
    // A text with an id in its markup is an Html block with it.
    const worded = { type: "text", values: { text: '<p><span id="pricing">Words</span></p>' } };
    expect(JSON.stringify(read({ body: { values: {}, rows: [{ cells: [1], values: {}, columns: [{ values: {}, contents: [worded] }] }] } }).root)).toContain('id=\\"pricing\\"');
    expect(to(worded, anchored)).toEqual(["#pricing"]);
  });

  it("an id or an anchor with spaces around it, which links to it may have too, is found by them once it has none", () => {
    for (const [anchor, id] of [[" my intro ", "my-intro"], [" 9intro", "id-9intro"], ["intro ", "intro"]]) {
      const design = written();
      const [heading, button, paragraph] = contents(design);
      paragraph.values._meta.htmlID = "u_content_paragraph_1";
      paragraph.values.anchor = anchor;
      button.values.href = { name: "anchor", attrs: { href: "#{{href}}" }, values: { href: anchor } };
      heading.values.text = heading.values.textJson = undefined;
      design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: `<p><a href="#${anchor}">a</a> <a href="#${encodeURIComponent(anchor)}">b</a></p>` } }, { type: "html", values: { html: `<a href="#${anchor}">c</a>` } });
      const out = read(design);
      expect(idsIn(out.root), anchor).toContainEqual(["Text", id]);
      expect(linksIn(out.root), anchor).toEqual([`#${id}`, `#${id}`, `#${id}`]);
      expect(JSON.stringify(out.root), anchor).toContain(`<a href=\\"#${id}\\">c</a>`);
    }
  });

  it("a table's rows' and cells' ids a template doesn't take are ones it does, and links to them go there", () => {
    const table = toolOf("table");
    const row = (id: string, cell: string) => ({ ...structuredClone(table.values.table.rows[0]), id, cells: [{ ...structuredClone(table.values.table.rows[0].cells[0]), id: cell }] });
    Object.assign(table.values, { enableHeader: true, enableFooter: true, table: { ...table.values.table, headers: [row("1head", "2head")], rows: [row("1row", "good"), row("u_row_9", "2cell")], footers: [row("1foot", "2foot")] } });
    const design = holding(table);
    const ids = ["1head", "2head", "1row", "good", "2cell", "1foot", "2foot"];
    design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: `<p>${ids.map((id) => `<a href="#${id}">${id}</a>`).join(" ")}</p>` } });
    const out = read(design);
    const now = ["id-1head", "id-2head", "id-1row", "good", "id-2cell", "id-1foot", "id-2foot"];
    expect(idsIn(out.root).filter(([type]) => type !== "Table").map(([, id]) => id)).toEqual(now);
    expect(linksIn(out.root)).toEqual(now.map((id) => `#${id}`));
    expect(out.report).toHaveLength(6);
    expect(out.report[0]).toContain(`its header row 1's id "1head" isn't one a template takes`);
    expect(out.report[3]).toContain(`its row 2's cell 1's id "2cell"`);
  });

  it("a table's header or footer that isn't drawn takes no link from what has its id", () => {
    const table = toolOf("table");
    const row = { ...structuredClone(table.values.table.rows[0]), id: "9intro" };
    Object.assign(table.values, { enableHeader: false, enableFooter: false, table: { ...table.values.table, headers: [row], footers: [row] } });
    const design = holding(table);
    design.body.rows[0].columns[0].contents.push({ type: "html", values: { html: '<div id="9intro">Intro</div><a href="#9intro">Read</a>' } });
    const out = read(design);
    expect(JSON.stringify(out.root)).toContain('href=\\"#9intro\\"');
    expect(out.report).toEqual([]);
  });

  it("an anchor with spaces around it takes no link from another's without", () => {
    for (const own of [undefined, "details"]) for (const turned of [false, true]) {
      const target = (anchor: string, htmlID?: string) => ({ type: "text", values: { text: "<p>Words</p>", anchor, ...(htmlID ? { _meta: { htmlID } } : {}) } });
      const link = { type: "html", values: { html: '<a href="#signup">Start</a> <a href="#%20signup%20">Spaced</a> <a href="# signup ">Same</a>' } };
      const both = [target("signup", "hero"), target(" signup ", own)];
      const design = holding(link);
      design.body.rows[0].columns[0].contents.push(...(turned ? both.reverse() : both));
      const out = read(design);
      const html = JSON.stringify(out.root);
      expect([...html.matchAll(/href=\\"([^"\\]*)/g)].map((match) => match[1]), `${own} ${turned}`).toEqual(["#hero", `#${own ?? "signup-2"}`, `#${own ?? "signup-2"}`]);
      for (const id of ["hero", own ?? "signup-2"]) expect(idsIn(out.root).filter(([, held]) => held === id), id).toHaveLength(1);
    }
  });

  it("a changed id is none the design has already: a table cell's, or one in an Html block's markup", () => {
    const design = toDesign(
      <Email>
        <Heading id="hd">Introduction</Heading>
        <Button href="#9intro">Read it</Button>
        <Table>
          <TableRow>
            <TableCell id="id-9intro">Cell words</TableCell>
          </TableRow>
        </Table>
      </Email>
    ).design;
    contents(design)[0].values._meta.htmlID = "9intro";
    design.body.rows[0].columns[0].contents.push({ type: "html", values: { html: '<p id="id-9intro-2">Markup</p><h2 id="id-9intro&#45;3">More</h2>' } });
    const out = read(design);
    expect(out.report).toEqual(['rows[0].columns[0].contents[0]: its id "9intro" isn\'t one a template takes (a letter, then letters, digits, - and _): it\'s "id-9intro-4", and the design\'s links to it are too']);
    expect(idsIn(out.root)).toEqual([
      ["Heading", "id-9intro-4"],
      ["TableCell", "id-9intro"],
    ]);
    expect(linksIn(out.root)).toEqual(["#id-9intro-4"]);
    // `&lowbar;` is a `_` to a browser too: `9_intro` doesn't become the id the markup has already.
    const under = toDesign(
      <Email>
        <Heading>Introduction</Heading>
      </Email>
    ).design;
    contents(under)[0].values._meta.htmlID = "9_intro";
    under.body.rows[0].columns[0].contents.push({ type: "html", values: { html: '<h2 id="id-9&lowbar;intro">Other heading</h2>' } });
    expect(idsIn(read(under).root)).toEqual([["Heading", "id-9_intro-2"]]);
  });

  it("toDesign() numbers its blocks past the ids a template has, and its counters from there", () => {
    const design = toDesign(
      <Email>
        <Text>
          <Link href="#u_content_paragraph_1">The introduction</Link> and <Link href="#u_content_paragraph_7">the end</Link>
        </Text>
        <Text id="u_content_paragraph_1">Introduction</Text>
        <Text id="u_content_paragraph_7">The end</Text>
        <Html html="<p>Earlier</p>" />
        <Html html='<h2 id="u_content_html_1">Its markup has an id</h2>' />
        <Html html='<h2 id="u&lowbar;content&UnderBar;html_4">So does this one, as a browser reads it</h2>' />
      </Email>
    ).design;
    expect(contents(design).map((tool) => tool.values._meta.htmlID)).toEqual(["u_content_paragraph_2", "u_content_paragraph_1", "u_content_paragraph_7", "u_content_html_2", "u_content_html_3", "u_content_html_5"]);
    expect(design.counters.u_content_paragraph).toBe(7);
  });

  it("a numbered id the design refers to stays on what it's on, through toDesign() and back: a column's, a padded block's", () => {
    const paragraph = toolOf("paragraph");
    paragraph.values._meta.htmlID = "u_content_paragraph_1";
    const columned = holding(paragraph);
    columned.body.rows[0].columns[0].values._meta = { htmlID: "u_column_42", htmlClassNames: "u_column" };
    const image = { type: "image", values: { src: { url: "https://example.com/a.png", width: 100, height: 50 }, containerPadding: "20px", _meta: { htmlID: "u_header_42", htmlClassNames: "u_content_image" } } };
    const padded = holding(image);
    for (const design of [columned, padded]) design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#u_column_42">The column</a> and <a href="#u_header_42">the image</a></p>' } });
    const back = (design: unknown) => idsIn(read(toDesign(fromDesign(design).element).design).root);
    expect(idsIn(read(columned).root)).toEqual([["Column", "u_column_42"]]);
    expect(back(columned)).toEqual([["Text", "u_column_42"]]);
    expect(idsIn(read(padded).root)).toEqual([["Column", "u_header_42"]]);
    expect(back(padded)).toEqual([["Column", "u_header_42"]]);
  });

  it("says an id or an anchor nothing written holds (an empty paragraph's): links to it go nowhere", () => {
    const design = written();
    design.body.rows[0].columns[0].contents.push({ type: "paragraph", values: { text: "<p></p>", anchor: "details" } }, { type: "paragraph", values: { text: '<p><a href="#details">The details</a></p>' } });
    expect(read(design).report).toEqual(['rows[0].columns[0].contents[4]: its anchor "details" is on nothing that\'s written: left out, and links to it go nowhere']);
  });

  it("says a body's own id is left out: a root has none", () => {
    const design = written();
    design.body.values._meta = { htmlID: "page", htmlClassNames: "u_body" };
    expect(read(design).report).toEqual(['body: its id "page" isn\'t written: a root has no id in Elements: left out']);
    design.body.values._meta.htmlID = "u_body";
    expect(read(design).report).toEqual([]);
  });
});

describe("the report as data", () => {
  /** A line of the report as text, from its data. */
  const line = (issue: { path: string; message: string }) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message);

  it("each line in report's order, with its code, its place and its tool's id", () => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    heading.values._meta.htmlID = "title";
    button.values.href = { name: "web", values: { href: "" } };
    paragraph.values.textJson = lexical([{ ...words("Shadowed"), style: "text-shadow: 1px 1px 2px #000;" }]);
    design.body.rows[0].columns[0].contents.push({ type: "survey", values: { _meta: { htmlID: "u_content_survey_1" } } } as never);
    const out = fromDesign(design);
    expect(out.issues.map(line)).toEqual(out.report);
    const at = (place: number) => out.issues.filter((issue) => issue.path === `rows[0].columns[0].contents[${place}]`);
    expect(at(0)).toEqual([]);
    expect(at(1)).toEqual([expect.objectContaining({ code: "builder/link-unset", id: button.values._meta.htmlID })]);
    expect(at(2)).toEqual([expect.objectContaining({ code: "builder/markup", id: paragraph.values._meta.htmlID })]);
    expect(at(4)).toEqual([expect.objectContaining({ code: "builder/block-left-out", id: "u_content_survey_1" })]);
    expect(out.issues.find((issue) => issue.message.includes("text-shadow"))).toBeDefined();
  });

  it("each line with the code it's given: an image with no URL, a page break beside a column, a link a Button can't write, a name", () => {
    const image = holding({ type: "image", values: { src: { url: "" }, _meta: { htmlID: "u_content_image_1" } } });
    expect(fromDesign(image).issues).toEqual([{ code: "builder/block-left-out", path: "rows[0].columns[0].contents[0]", id: "u_content_image_1", message: "an image with no URL in the builder: left out" }]);
    const broken = written();
    const row = broken.body.rows[0];
    broken.body.rows = [{ ...row, cells: [1, 1], columns: [{ ...row.columns[0], contents: [{ type: "page_break", values: {} }, ...row.columns[0].contents.slice(2, 3)] }, { ...row.columns[0], contents: row.columns[0].contents.slice(2, 3) }] }];
    expect(fromDesign(broken, { displayMode: "document" }).issues).toEqual([{ code: "builder/block-left-out", path: "rows[0]", id: "u_row_1", message: "a page break in a column beside others: a page break is the Document's, between its pages: left out" }]);
    const button = toolOf("button");
    button.values.href = { name: "web", values: { href: "javascript:alert(1)" } };
    expect(fromDesign(holding(button)).issues).toEqual([expect.objectContaining({ code: "builder/link-unset", message: 'its link "javascript:alert(1)" isn\'t one Elements writes: it\'s "#"' })]);
    // A link a Button or a Menu's item can't hold leaves it with none ("#"); an image's leaves the image as it is.
    const held = { name: "web", attrs: { href: "https://example.com", class: "x", onclick: "y()" }, values: {} };
    button.values.href = held;
    const menu = { type: "menu", values: { menu: { items: [{ key: "1", text: "Home", link: held }] }, _meta: { htmlID: "mn" } } };
    const linked = { type: "image", values: { src: { url: "https://example.com/a.png", width: 100, height: 50 }, action: held, _meta: { htmlID: "im" } } };
    expect([button, menu, linked].map((tool) => fromDesign(holding(tool)).issues.map((issue) => issue.code))).toEqual([["builder/link-unset"], ["builder/link-unset"], ["builder/left-out"]]);
    // An image whose URL Elements doesn't write is left out whole.
    const file = holding({ type: "image", values: { src: { url: "file:///a.png", width: 100, height: 50 } } });
    expect(fromDesign(file).issues.map((issue) => issue.code)).toContain("builder/block-left-out");
    expect(fromDesign(written(), { name: "my-email" }).issues).toEqual([{ code: "builder/written-otherwise", path: "", message: 'the component\'s name "my-email" isn\'t one JavaScript can write: it\'s named Template' }]);
    // (A node read as no element, which the reading makes none of, is left out before it's written.)
    const report: string[] = [];
    checkTemplate({ type: "Email", children: [{ type: "Nope" }] }, report);
    expect(issuesOf(report, {}, () => undefined)).toEqual([{ code: "builder/block-left-out", path: "root.children[0]", message: '"Nope" isn\'t an element: left out' }]);
  });

  it("a line about a value the template doesn't hold is left out, about the whole design has no place", () => {
    const tool = toolOf("button");
    tool.values._languages = { fr: { text: "Bonjour" } };
    const design = holding(tool);
    delete (design as { body?: unknown }).body;
    expect(fromDesign(design).issues).toEqual([{ code: "builder/left-out", path: "", message: "the design has no body: an empty template" }]);
    const out = fromDesign(holding(tool));
    expect(out.issues).toEqual([{ code: "builder/left-out", path: "rows[0].columns[0].contents[0]", id: tool.values._meta.htmlID, message: "its translations (fr) aren't read: only its own text is" }]);
  });

  it("a line about what a template doesn't take of what's read: its place in the element, and the id of the node it's in", () => {
    const tool = toolOf("paragraph");
    tool.type = "text";
    delete tool.values.textJson;
    tool.values.text = '<p>Read <a href="javascript:alert(1)">this</a></p>';
    expect(fromDesign(holding(tool)).issues).toEqual([{ code: "builder/left-out", path: "root.children[0].children[1]", id: "tx", message: expect.stringContaining("javascript:alert(1)") }]);
  });

  it("every line of the designs saved in the builder, the same as report's", () => {
    const folder = join(__dirname, "__fixtures__", "designs");
    for (const file of readdirSync(folder)) {
      const design = JSON.parse(readFileSync(join(folder, file), "utf8"));
      for (const displayMode of ["email", "web", "document"] as const) {
        const out = fromDesign(design, { displayMode });
        expect(out.issues.map(line), file).toEqual(out.report);
        for (const issue of out.issues) {
          expect(["builder/left-out", "builder/block-left-out", "builder/link-unset", "builder/written-otherwise", "builder/markup"], file).toContain(issue.code);
          expect(issue.path === "" || /^(root|body|rows|headers|footers)\b/.test(issue.path), `${file}: ${issue.path}`).toBe(true);
        }
      }
    }
  });
});
