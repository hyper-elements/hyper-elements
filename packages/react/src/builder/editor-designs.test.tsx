/**
 * Designs as the builder's editor saves them, read back with fromDesign(): what each block holds comes back as the
 * editor shows it, or `report` says what didn't.
 */
import { readdirSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import type { Node } from "@hyper-elements/core";
import { Button, Column, Document, Email, Heading, Html, LineBreak, Link, List, ListItem, MergeTag, PageHeader, render, Row, Section, Span, Table, TableCell, TableRow, Text } from "../primitives";
import { collectTemplate } from "../primitives/collect";
import { checkTemplate } from "./check";
import { fromDesign, toDesign } from "./index";
import { issuesOf } from "./report";
import { sides } from "./read-values";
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

describe("a < or > in a tag's quoted value, in a tool's text", () => {
  /** A design of the tool with the text given, read; a table's is its one cell's. */
  const textOf = (type: string, text: string) => {
    const tool = toolOf(type === "text" ? "paragraph" : type);
    tool.type = type;
    if (type === "table") tool.values.table.rows[0].cells = [{ ...tool.values.table.rows[0].cells[0], text, textJson: undefined }];
    else Object.assign(tool.values, { text, textJson: undefined });
    return fromDesign(holding(tool));
  };
  const tools = ["text", "heading", "button", "table"];
  const link = (title: string, quote = '"') => `Go <a title=${quote}${title}${quote} href="https://x.test/new">View offer</a> now`;

  it.each(tools)("a link's title in a %s: its words and its link, none of its markup", async (type) => {
    for (const text of [link("Special > Deal"), link("Special > Deal", "'"), `<p>${link("</p>")}</p>`, `<p>${link("<p>")}</p>`, `<p>${link("<br>")}</p>`]) {
      const back = textOf(type, text);
      const out = await render(back.element as ReactElement);
      const body = new JSDOM(out.html).window.document.body;
      expect(body.textContent!.replace(/\s+/g, " ").trim(), text).toBe("Go View offer now");
      // (A button is one link, of its own.)
      if (type === "button") continue;
      expect(back.report, text).toEqual([]);
      expect([...body.querySelectorAll("a")].map((a) => [a.title, a.href]), text).toEqual([[/title=(["'])(.*?)\1/.exec(text)![2], "https://x.test/new"]]);
      expect(out.text.toLowerCase().replace(/\s+/g, " "), text).toContain("go view offer (https://x.test/new) now");
    }
  });

  // Each is read as it is with the value's < and > as entities, which is the same value.
  it.each([
    ["a link's URL", '<p>Go <a href="https://x.test/?when=a>b">View offer</a> now</p>'],
    ["an image's alternate text", '<p>See <img src="https://x.test/a.png" alt="A > B" width="20"> now</p>'],
    ["a paragraph's own attribute", '<p data-when="a > b" style="text-align:center">One</p><p>Two</p>'],
    ["a heading's", '<h2 title="a > b">Big</h2><p>Two</p>'],
    ["a class", '<p>Go <span class="a>b">there</span> now</p>'],
    ["a link in a list", '<ul><li>One <a title="</li>" href="https://x.test/new">link</a></li><li>Two</li></ul>'],
    ["a list's markup in a list's link", '<ul><li>One <a title="<ul></ul>" href="https://x.test/new">link</a></li><li>Two</li></ul>'],
    ["a nested list's, its direction after it", '<ul><li>One<ul title="a > b" dir="rtl"><li>In</li></ul></li></ul>'],
    ["lines that are each a span", '<span dir="ltr"><b class="</span>">One</b></span><span dir="ltr">Two</span>'],
    ["a painted span", '<span style="display:block;padding:4px"><b class="</span>">One</b> two</span>'],
    ["a run with no words, in a paragraph that's nothing then", '<p>One</p><p><span class="<br>"></span></p><p>Two</p>'],
  ])("in %s", async (_, text) => {
    const escaped = text.replace(/="([^"]*)"/g, (value) => value.replace(/</g, "&lt;").replace(/>/g, "&gt;"));
    expect(escaped).not.toBe(text);
    for (const type of tools) {
      const [raw, same] = [textOf(type, text), textOf(type, escaped)];
      expect(raw.report, type).toEqual(same.report);
      const [got, wanted] = [await render(raw.element as ReactElement), await render(same.element as ReactElement)];
      expect(got.text, type).toBe(wanted.text);
      // What's kept as markup is kept as it's written.
      expect(new JSDOM(got.html).window.document.body.innerHTML, type).toBe(new JSDOM(wanted.html).window.document.body.innerHTML);
    }
  });

  it("in a heading's rich text: its text with them as they are is the same, so its merge tag keeps its label; and its lines, where it's HTML", () => {
    const pasted = { type: "custom_node", version: 1, text: "pasted", tagName: "span", style: "", attributes: { class: "a>b" } };
    const tag = { type: "merge_tag", version: 1, detail: 0, format: 0, mode: "token", style: "", text: "{{first_name}}", properties: { name: "First Name", value: "{{first_name}}", sample: "Ana" } };
    const tool = toolOf("heading");
    Object.assign(tool.values, { text: '<span><span class="a>b">pasted</span> {{first_name}}</span>', textJson: lexical([pasted, words(" "), tag]) });
    expect(read(holding(tool)).root.children[0].children).toEqual([{ type: "Span", props: { attrs: { class: "a>b" } }, children: ["pasted"] }, " ", { type: "MergeTag", props: { name: "first_name", label: "First Name", sample: "Ana" } }]);
    Object.assign(tool.values, { text: undefined, textDirection: "ltr", textJson: JSON.stringify({ __html: '<span dir="ltr"><i class="</span>">One</i> two</span>' }) });
    const { root, report } = read(holding(tool));
    expect([root.children[0].type, root.children[0].children, report]).toEqual(["Heading", [{ type: "Span", props: { attrs: { class: "</span>" } }, style: { fontStyle: "italic" }, children: ["One"] }, " two"], []]);
  });

  it("many links beside each other aren't read as nested, and long malformed text is read in one pass", () => {
    const row = `<p>${link("a > <b>").repeat(100)}</p>`;
    expect(textOf("text", row).report).toEqual([]);
    for (const text of ['<a title="'.repeat(40_000), '<a title=">"'.repeat(40_000), `<p><a title="Special>${"word <b>x</b> ".repeat(20_000)}</p>`]) {
      const started = performance.now();
      for (const type of ["heading", "table"]) textOf(type, text);
      expect(performance.now() - started).toBeLessThan(3000);
    }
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

  it("reads a merge tag in another syntax, or with a fallback or filters, as a MergeTag's tag, written back as the editor's merge tag", () => {
    // The issue's cases: a smart merge tag with its label and sample, a Liquid tag with a fallback typed as text, a
    // smart merge tag in another syntax, and tags typed as text in other syntaxes (text, as they're written alike).
    const liquid = '{{ name | default: "friend" }}';
    const out = paragraph(
      { ...mergeTag({ name: "First Name", value: "{{first_name}}", sample: "Ana" }), text: "{{first_name}}" },
      words(` ${liquid} `),
      { ...mergeTag({ name: "First", value: "*|FNAME|*" }), text: "*|FNAME|*" },
      words(" [unsubscribe] %%name%%")
    );
    expect(out.report).toEqual([]);
    expect(out.root.children[0].children).toEqual([
      { type: "MergeTag", props: { name: "first_name", label: "First Name", sample: "Ana" } },
      " ",
      { type: "MergeTag", props: { tag: liquid } },
      " ",
      { type: "MergeTag", props: { tag: "*|FNAME|*", label: "First" } },
      " [unsubscribe] %%name%%",
    ]);
    // Written back as the editor's merge tags, and read back the same.
    const tool = toolOf("paragraph");
    tool.values.textJson = lexical([{ ...mergeTag({ name: "First", value: "*|FNAME|*" }), text: "*|FNAME|*" }, words(` ${liquid}`)]);
    const written = toDesign(fromDesign(holding(tool)).element);
    expect(written.report).toEqual([]);
    const nodes = JSON.parse(contents(written.design).find((tool) => tool.type === "paragraph")!.values.textJson).root.children[0].children;
    expect(nodes.filter((node: { type: string }) => node.type === "merge_tag").map((node: { text: string; properties: unknown }) => [node.text, node.properties])).toEqual([
      ["*|FNAME|*", { name: "First", value: "*|FNAME|*" }],
      [liquid, { name: liquid, value: liquid }],
    ]);
    expect(read(written.design).root.children[0].children).toEqual([{ type: "MergeTag", props: { tag: "*|FNAME|*", label: "First" } }, " ", { type: "MergeTag", props: { tag: liquid } }]);
    // A tag holding markup is its text, and a {{ }} holding markup an email service's tag kept as written.
    const markup = paragraph(words("Hi "), { ...mergeTag({ name: "Bold", value: "<b>x</b>" }), text: "<b>x</b>" });
    expect(markup.report).toEqual([expect.stringContaining("the labels and samples of its merge tags holding markup, which are read as their text: left out")]);
    expect(markup.root.children[0].children).toEqual(["Hi <b>x</b>"]);
    expect(paragraph(words("{{ a <b }}")).report).toEqual([expect.stringContaining("an email service's tag, kept as written")]);
  });

  it("says a merge tag's label and sample are left out where another of its name has others", () => {
    const out = paragraph(mergeTag({ name: "First Name", value: "{{first_name}}" }), words(" "), mergeTag({ name: "Given name", value: "{{first_name}}" }));
    expect(out.report).toEqual([expect.stringContaining("a merge tag's label or sample other than the first's of its name or tag: left out")]);
    expect(out.root.children[0].children.map((child: { props?: unknown }) => child.props ?? child)).toEqual([{ name: "first_name", label: "First Name" }, " ", { name: "first_name", label: "First Name" }]);
  });

  describe("a merge tag beside others, in a link, or too long", () => {
    /** The design read and rendered as an Email, then saved with toDesign(), reopened and rendered again: the same Email. */
    async function readSavedAndReopened(design: unknown, saidOnSaving: unknown[] = []) {
      const opened = fromDesign(design);
      const first = await render(opened.element as ReactElement);
      const saved = toDesign(opened.element);
      expect(saved.report).toEqual(saidOnSaving);
      const again = await render(fromDesign(saved.design).element as ReactElement);
      expect(again.html).toBe(first.html);
      // (A heading's words are in capitals in the plain text, a tag that's only its text with them.)
      if (!saidOnSaving.length) expect(again.text).toBe(first.text);
      return { report: opened.report, root: collectTemplate(opened.element).document!.root as any, html: first.html, text: first.text, saved: saved.design };
    }
    /** A tool of the type with the text given, as rich text (its nodes) or as markup. */
    const textIn = (type: string, text: string | unknown[]) => {
      const tool = toolOf(type === "text" ? "paragraph" : type);
      tool.type = type;
      delete tool.values.text;
      delete tool.values.textJson;
      tool.values[typeof text === "string" ? "text" : "textJson"] = typeof text === "string" ? text : lexical(text);
      return holding(tool);
    };
    const cellHolding = (values: Record<string, unknown>) => {
      const tool = toolOf("table");
      const cells = tool.values.table.rows[0].cells;
      cells[0] = { ...cells[0], textJson: undefined, ...values };
      return holding(tool);
    };
    const smart = (text: string, name = text) => ({ ...mergeTag({ name, value: text }), text });

    it.each(["paragraph", "heading", "button"])("the same characters typed beside the editor's merge tag stay text, in a %s", async (type) => {
      // (A heading's and a button's text are saved as markup, which holds a tag in this syntax as its text only.)
      const saidOnSaving = type === "paragraph" ? [] : [expect.stringContaining("merge tag in another syntax than {{ }} in a heading or a button, which is its text there: left out")];
      const out = await readSavedAndReopened(textIn(type, [words("Type [unsubscribe] to leave, or "), smart("[unsubscribe]", "Unsubscribe"), words(". Not [unsubscribe].")]), saidOnSaving);
      expect(out.report).toEqual([]);
      expect(out.root.children[0].children).toEqual(["Type [unsubscribe] to leave, or ", { type: "MergeTag", props: { tag: "[unsubscribe]", label: "Unsubscribe" } }, ". Not [unsubscribe]."]);
      expect(out.html).toContain("Type [unsubscribe] to leave, or [unsubscribe]. Not [unsubscribe].");
      expect(out.text.toLowerCase()).toContain("type [unsubscribe] to leave, or [unsubscribe]. not [unsubscribe].");
    });

    it("and in a table cell, and beside one in a style of its own; saved, one of them is the editor's merge tag", async () => {
      const typed = [words("Type [unsubscribe], or "), { ...smart("[unsubscribe]"), style: "color: #ff0000" }];
      const cell = await readSavedAndReopened(cellHolding({ textJson: lexical(typed), text: undefined }));
      expect(cell.report).toEqual([]);
      expect(cell.root.children[0].children[0].children[0].children).toEqual(["Type [unsubscribe], or ", expect.objectContaining({ type: "Span", children: [{ type: "MergeTag", props: { tag: "[unsubscribe]" } }] })]);
      const text = await readSavedAndReopened(textIn("paragraph", typed));
      const nodes = JSON.parse(contents(text.saved)[0].values.textJson).root.children[0].children;
      expect(nodes.map((node: { type: string; text: string }) => [node.type, node.text])).toEqual([["extended-text", "Type [unsubscribe], or "], ["merge_tag", "[unsubscribe]"]]);
    });

    it("a toSafeHtml that leaves out characters it doesn't know, the marks on the editor's merge tags with them, leaves each a merge tag", () => {
      const toSafeHtml = (html: string) => html.replace(/[^\x00-\x7f]/gu, "");
      for (const type of ["paragraph", "button"]) {
        const { element } = fromDesign(textIn(type, [words("Leave: "), smart("[unsubscribe]", "Unsubscribe")]), { toSafeHtml });
        expect((collectTemplate(element).document!.root as any).children[0].children).toEqual(["Leave: ", { type: "MergeTag", props: { tag: "[unsubscribe]", label: "Unsubscribe" } }]);
      }
    });

    it("a {{name}} typed beside the editor's merge tag of that name has none of its label", async () => {
      const out = await readSavedAndReopened(textIn("paragraph", [words("{{first_name}} is "), mergeTag({ name: "First Name", value: "{{first_name}}", sample: "Ana" })]));
      expect(out.report).toEqual([]);
      expect(out.root.children[0].children).toEqual([{ type: "MergeTag", props: { name: "first_name" } }, " is ", { type: "MergeTag", props: { name: "first_name", label: "First Name", sample: "Ana" } }]);
    });

    it("one with quotes in a link's URL is kept as written, not escaped, so the service still reads it", async () => {
      const url = "{{ unsubscribe_url | default: 'https://example.com/u' }}";
      const link = { type: "link", version: 1, format: "", indent: 0, direction: null, url, target: null, rel: null, title: null, children: [words("Unsubscribe")] };
      const designs = { "its text": textIn("paragraph", `<p>Hi {{ name | default: "friend" }}, <a href="${url}">Unsubscribe</a></p>`), "its rich text": textIn("paragraph", [words("Hi "), link]), "an older text tool": textIn("text", `<p><a href="${url}">Unsubscribe</a></p>`) };
      for (const [from, design] of Object.entries(designs)) {
        const out = await readSavedAndReopened(design);
        expect(out.html, from).toContain(`href="${url}"`);
        expect(out.html, from).not.toContain("&#39;");
        expect(out.text, from).toContain("Unsubscribe");
        expect(out.report, from).toEqual([expect.stringMatching(/^rows\[0\]\.columns\[0\]\.contents\[0\]: its text has what a Text doesn't hold \(an email service's tag, kept as written\): it's an Html block of its markup$/)]);
      }
      // One with nothing to escape is a Link, as before.
      const plain = await readSavedAndReopened(textIn("paragraph", '<p><a href="{{unsubscribe_url}}">Unsubscribe</a></p>'));
      expect(plain.report).toEqual([]);
      expect(plain.root.children[0].children).toEqual([{ type: "Link", props: { href: "{{unsubscribe_url}}" }, children: ["Unsubscribe"] }]);
      // A button's link and a table cell's have no markup to be kept as: it's said.
      const button = toolOf("button");
      button.values.href = { name: "web", values: { href: url, target: "_self" } };
      const said = "has an email service's tag, which the builder's exporters keep as written and Elements writes escaped: the service won't fill it in";
      expect((await readSavedAndReopened(holding(button))).report).toEqual([`rows[0].columns[0].contents[0]: its link ${said}`]);
      expect((await readSavedAndReopened(cellHolding({ text: `<p><a href="${url}">Unsubscribe</a></p>` }))).report).toEqual([`rows[0].columns[0].contents[0]: a table cell's link ${said}`]);
    });

    it("a button's label with a fallback in quotes is a MergeTag, written as it is: nothing said", async () => {
      const out = await readSavedAndReopened(textIn("button", 'Hi {{ name | default: "you" }}'));
      expect(out.report).toEqual([]);
      expect(out.root.children[0].children).toEqual(["Hi ", { type: "MergeTag", props: { tag: '{{ name | default: "you" }}' } }]);
      expect(out.html).toContain('Hi {{ name | default: "you" }}');
    });

    it("a service's logic in a table cell is said where writing it as text changes it", async () => {
      const said = "rows[0].columns[0].contents[0]: a table cell's text has an email service's tag, which the builder's exporters keep as written and Elements writes escaped: the service won't fill it in";
      for (const text of ["{% if total > 100 %}Free{% endif %}", "{% if a &amp;&amp; b %}Free{% endif %}", "<%= name %>", "{{ <b>name</b> }}"]) {
        expect((await readSavedAndReopened(cellHolding({ text }))).report, text).toEqual([said]);
      }
      for (const text of ["{% if vip %}Hi{% endif %} 5 > 4", '{% if a == "x" %}Hi{% endif %}', "{{name}} & co"]) {
        expect((await readSavedAndReopened(cellHolding({ text }))).report, text).toEqual([]);
      }
      // Typed as rich text, whose quotes are written as entities.
      expect((await readSavedAndReopened(cellHolding({ textJson: lexical([words('{% if a == "x" %}Hi{% endif %}')]), text: undefined }))).report).toEqual([]);
      // One of the editor's is a MergeTag, written as it is; the same typed beside it isn't.
      const logic = "{% if total > 100 %}";
      const cell = (typed: unknown[]) => fromDesign(cellHolding({ textJson: lexical(typed), text: undefined }), { displayMode: "email" });
      const own = cell([smart(logic, "Big order"), words("Free")]);
      expect(own.report).toEqual([]);
      expect((await render(own.element)).html).toContain(logic);
      expect(cell([smart(logic, "Big order"), words(logic)]).report).toEqual([said]);
    });

    it("one longer than a MergeTag takes is kept as it's written, and said", async () => {
      const tag = `{{ name | default: "${"x".repeat(1001)}" }}`;
      const long = "a merge tag longer than a MergeTag takes (a name of 200 characters, a tag of 1000)";
      const path = "rows[0].columns[0].contents[0]";
      // As text, typed as rich text, and as the editor's merge tag.
      for (const text of [`Hi ${tag}!`, [words(`Hi ${tag}!`)], [words("Hi "), smart(tag, "Name"), words("!")]]) {
        for (const type of ["paragraph", "heading"]) {
          const out = await readSavedAndReopened(textIn(type, text));
          expect(new JSDOM(out.html).window.document.body.textContent).toContain(`Hi ${tag}!`);
          expect(out.text).toContain(`Hi ${tag}!`);
          expect(out.report.at(-1)).toBe(`${path}: its text has what a ${type === "heading" ? "Heading" : "Text"} doesn't hold (${long}, kept as written): it's an Html block of its markup`);
        }
      }
      // A button's label and a table cell hold no markup: its text.
      const label = await readSavedAndReopened(textIn("button", `Hi ${tag}!`));
      expect(label.root.children[0].children).toEqual([`Hi ${tag}!`]);
      expect(label.report).toEqual([`${path}: its label has ${long}: it's written as its text, escaped`]);
      const cell = await readSavedAndReopened(cellHolding({ text: `<p>Hi ${tag}!</p>` }));
      expect(cell.root.children[0].children[0].children[0].children).toEqual([`Hi ${tag}!`]);
      expect(cell.report).toEqual([`${path}: a table cell's text has ${long}: it's written as its text, escaped`]);
      // The editor's in another syntax is its text, its label said; a name too long is too.
      const other = `*|${"X".repeat(1001)}|*`;
      const fname = await readSavedAndReopened(textIn("paragraph", [words("Hi "), smart(other, "Name")]));
      expect(fname.root.children[0].children).toEqual([`Hi ${other}`]);
      expect(fname.report).toEqual([`${path}: the label and sample of ${long}, which is read as its text: left out`]);
      const name = await readSavedAndReopened(textIn("paragraph", `Hi {{${"a".repeat(201)}}}`));
      expect(name.text).toBe(`Hi {{${"a".repeat(201)}}}`);
      expect(name.report).toEqual([expect.stringContaining(`${long}, kept as written`)]);
      // As long as it takes, it's one.
      const most = `{{ name | default: "${"x".repeat(1000 - 24)}" }}`;
      expect(most.length).toBe(1000);
      expect((await readSavedAndReopened(textIn("paragraph", `Hi ${most}`))).root.children[0].children).toEqual(["Hi ", { type: "MergeTag", props: { tag: most } }]);
    });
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
    const other = read(holding(tool));
    expect(other.report).toEqual([]);
    expect(other.root.children[0].children[0].children[0].children).toEqual(["Hi ", { type: "MergeTag", props: { tag: "*|FNAME|*", label: "First" } }]);
    cell.textJson = lexical([words("Hi "), { ...mergeTag({ name: "Bold", value: "<b>x</b>" }), text: "<b>x</b>" }]);
    cell.text = "<p>Hi &lt;b&gt;x&lt;/b&gt;</p>";
    expect(read(holding(tool)).report).toEqual([expect.stringContaining("a table cell's rich text: the labels and samples of its merge tags holding markup, which are read as their text: left out")]);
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

  it("a list's markers and direction, on the List, and written back", () => {
    const listOf = (list: Record<string, unknown>, ...items: Record<string, unknown>[]) => ({
      type: "extended-list",
      version: 1,
      format: "",
      indent: 0,
      direction: null,
      ...list,
      children: items.map((item, i) => ({ type: "extended-listitem", version: 1, format: "", indent: 0, direction: null, value: i + 1, ...item })),
    });
    const roman = listOf({ listType: "number", tag: "ol", start: 1, listStyleType: "lower-roman" }, { children: [words("i")] });
    const rtl = listOf({ listType: "bullet", tag: "ul", direction: "rtl" }, { direction: "rtl", children: [words("r")] }, { children: [words("s")] });
    const out = paragraphs({ textJson: rich(roman, rtl) });
    expect(out.report).toEqual([]);
    const [first, second] = out.root.children[0].children;
    expect(first).toMatchObject({ type: "List", props: { type: "number", marker: "lower-roman" }, children: [{ type: "ListItem", children: ["i"] }] });
    // Its items' direction is the list's: none of their own.
    expect(second).toMatchObject({ type: "List", props: { dir: "rtl" }, children: [{ type: "ListItem", children: ["r"] }, { type: "ListItem", children: ["s"] }] });
    expect(second.children.map((item: { props?: unknown }) => item.props)).toEqual([undefined, undefined]);
    // A marker that's the list's own, and other markers: none, and said.
    expect(paragraphs({ textJson: rich(listOf({ listType: "bullet", tag: "ul", listStyleType: "disc" }, { children: [words("d")] })) }).root.children[0].children[0].props).toBeUndefined();
    const other = paragraphs({ textJson: rich(listOf({ listType: "bullet", tag: "ul", listStyleType: "armenian" }, { children: [words("a")] })) });
    expect(other.report).toEqual([expect.stringContaining("(a list's markers armenian)")]);

    // Written back as the editor holds them: the marker, and the direction on the list and each item.
    const tool = toolOf("paragraph");
    tool.values.textJson = rich(roman, rtl);
    const back = toDesign(fromDesign(holding(tool)).element);
    expect(back.report).toEqual([]);
    const lists = contents(back.design).flatMap((tool) => (JSON.parse(tool.values.textJson ?? "{}").root?.children ?? []) as Array<Record<string, any>>);
    expect(lists[0]).toMatchObject({ type: "extended-list", listType: "number", listStyleType: "lower-roman", direction: null });
    expect(lists[1]).toMatchObject({ type: "extended-list", listType: "bullet", direction: "rtl" });
    expect(lists[1].listStyleType).toBeUndefined();
    expect(lists[1].children.map((item: { direction: unknown }) => item.direction)).toEqual(["rtl", "rtl"]);
    // And read back the same.
    const again = read(back.design);
    expect(again.report).toEqual([]);
    const listsIn = (node: any): unknown[] => (node?.type === "List" ? [{ props: node.props, children: node.children }] : (node?.children ?? []).flatMap(listsIn));
    expect(listsIn(again.root)).toEqual(listsIn(out.root));
  });

  it("a list's and an item's ltr where what they're in is rtl, aligned as their block is; none where it's what they'd take", () => {
    const item = (text: string, direction: string | null, more: object = {}) => ({ type: "extended-listitem", version: 1, format: "", indent: 0, direction, value: 1, children: [words(text)], ...more });
    const list = (direction: string | null, ...children: unknown[]) => ({ type: "extended-list", version: 1, format: "", indent: 0, direction, listType: "bullet", tag: "ul", start: 1, children });
    const readIn = (body: string | undefined, values: Record<string, unknown>, ...lists: unknown[]) => {
      const tool = toolOf("paragraph");
      Object.assign(tool.values, { textJson: rich(...lists), text: undefined, ...values });
      const design = holding(tool);
      if (body) (design.body.values as Record<string, unknown>).textDirection = body;
      const out = read(design);
      expect(out.report).toEqual([]);
      const given = (node: any): unknown => [node.props?.dir ?? null, node.style?.textAlign ?? null, ...(node.children ?? []).filter((child: any) => ["List", "ListItem"].includes(child.type)).map(given)];
      return given(out.root.children[0]);
    };
    // In an rtl Email: the list's, or only an item's. The editor's block says it's at the right, whatever its words' direction.
    expect(readIn("rtl", { textAlign: "right" }, list("ltr", item("a", "ltr"), item("b", "rtl")))).toEqual(["ltr", "right", [null, null], ["rtl", null]]);
    expect(readIn("rtl", { textAlign: "right" }, list(null, item("a", "ltr"), item("b", null)))).toEqual([null, "right", ["ltr", "right"], [null, null]]);
    // In an rtl tool of an ltr Email, and in an ltr one of an rtl Email, which a list with nothing to say takes.
    expect(readIn(undefined, { textDirection: "rtl", textAlign: "right" }, list("ltr", item("a", "ltr")))).toEqual(["ltr", "right", [null, null]]);
    expect(readIn("rtl", { textDirection: "ltr", textAlign: "left" }, list("ltr", item("a", "ltr")))).toEqual(["ltr", null, [null, null]]);
    expect(readIn("rtl", { textDirection: "ltr", textAlign: "left" }, list(null, item("a", null)))).toEqual(["ltr", null, [null, null]]);
    // In an rtl list of an ltr Email, and a list nested in an item of its own direction (as the editor nests one).
    expect(readIn(undefined, {}, list("rtl", item("a", "rtl"), item("", "ltr", { children: [list(null, item("b", null))] })))).toEqual(["rtl", "left", [null, null, ["ltr", null, [null, null]]]]);
    // In an ltr Email, the editor's ltr on each is nothing to say.
    expect(readIn(undefined, {}, list("ltr", item("a", "ltr"), item("", "ltr", { children: [list("ltr", item("b", "ltr"))] })))).toEqual([null, null, [null, null, [null, null, [null, null]]]]);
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

describe("run styles the editor saves: a text shadow, data- attributes, a size in em or %, pre-wrap", () => {
  /** The issue's run: its words in a style. */
  const T = (text: string, format: number, style: string) => ({ ...words(text), format, style });
  /** The run as toDesign() writes it: the editor's own text node. */
  const W = (text: string, style: string) => ({ ...T(text, 0, style), type: "extended-text" });
  /** A paragraph tool holding the runs given, read; and what toDesign() writes of what it's read as. */
  const runs = (...children: unknown[]) => {
    const tool = toolOf("paragraph");
    tool.values.textJson = lexical(children);
    tool.values.text = "";
    const out = read(holding(tool));
    const again = toDesign(fromDesign(holding(tool)).element);
    const json = contents(again.design)[0].values.textJson;
    return { ...out, again: { report: again.report, runs: json && JSON.parse(json).root.children[0].children } };
  };

  it("reads each into a Span, and writes it back as the editor saved it", async () => {
    const shadow = runs(T("sh", 0, "text-shadow: 1px 1px 2px #000;"));
    expect([shadow.report, shadow.root.children[0].children]).toEqual([[], [{ type: "Span", style: { textShadow: "1px 1px 2px #000000" }, children: ["sh"] }]]);
    expect(shadow.again).toEqual({ report: [], runs: [W("sh", "text-shadow:1px 1px 2px #000000")] });
    // A node of the editor's own, as it saves a pasted element with data- attributes.
    const pasted = { type: "custom_node", version: 1, text: "cn", tagName: "span", style: "color: red", attributes: { "data-foo": "bar", class: "brand" } };
    const custom = runs(pasted);
    expect([custom.report, custom.root.children[0].children]).toEqual([[], [{ type: "Span", props: { attrs: { "data-foo": "bar", class: "brand" } }, style: { color: "red" }, children: ["cn"] }]]);
    expect(custom.again).toEqual({ report: [], runs: [{ ...pasted, style: "color:red" }] });
    for (const size of ["1.5em", "150%"]) {
      const sized = runs(T("fs", 0, `font-size: ${size};`));
      expect([sized.report, sized.root.children[0].children]).toEqual([[], [{ type: "Span", style: { fontSize: size }, children: ["fs"] }]]);
      expect(sized.again).toEqual({ report: [], runs: [W("fs", `font-size:${size}`)] });
    }
    const tabbed = runs(T("a\tb  c", 0, "white-space: pre-wrap;"));
    expect([tabbed.report, tabbed.root.children[0].children]).toEqual([[], [{ type: "Span", style: { whiteSpace: "pre-wrap" }, children: ["a\tb  c"] }]]);
    expect(tabbed.again).toEqual({ report: [], runs: [W("a\tb  c", "white-space:pre-wrap")] });
    // Drawn so in an Email: the size in px of the text's (16px), the spaces as they are.
    const tool = toolOf("paragraph");
    tool.values.textJson = lexical([T("fs", 0, "font-size: 1.5em;"), T(" a  b", 0, "white-space: pre-wrap;")]);
    const { html } = await render(fromDesign(holding(tool)).element as ReactElement);
    expect(html).toContain('<span style="font-size:24px;line-height:36px">fs</span><span style="white-space:pre-wrap">&nbsp;a&nbsp; b</span>');
  });

  it("keeps the text an Html block where a run's value is none of those (a shadow in em, a size in rem, white-space: nowrap)", () => {
    for (const style of ["text-shadow: 1em 1em #000", "font-size: 1.5rem", "white-space: nowrap"]) {
      const out = runs(T("x", 0, style));
      expect(out.root.children[0].type).toBe("Html");
      expect(out.report).toEqual([expect.stringContaining(`(${style}): it's an Html block of its markup`)]);
    }
  });
});

describe("styled links, icons and right-to-left items, as the editor saved them", () => {
  // Saved by the builder's editor after an edit in each tool: its text tool's markup, its paragraph tool's rich text.
  const design = JSON.parse(readFileSync(join(__dirname, "__fixtures__/designs/styled-links.builder-editor.json"), "utf8"));
  const only = (id: string) => ({ ...design, body: { ...design.body, rows: design.body.rows.filter((row: { id: string }) => row.id === `row-${id}`) } });
  const types = (id: string) => (read(only(id)).root.children[0].children as Array<{ type: string }>).map((node) => node.type);
  const drawn = async (id: string) => render(fromDesign(only(id)).element as ReactElement);

  it("a link styled as a button is a Button, the editor's direction on its paragraph or not", () => {
    for (const id of ["text-button", "paragraph-button"]) {
      expect(types(id), id).toEqual(["Text", "Button"]);
      expect(read(only(id)).root.children[0].children[1], id).toMatchObject({ props: { href: { href: "https://shop.test/", target: "_blank" } }, style: { backgroundColor: "#0879a1", color: "#ffffff", padding: { top: 12, right: 24, bottom: 12, left: 24 }, borderRadius: 4, lineHeight: 1.4 }, children: ["Shop now"] });
    }
  });

  it("one as wide as its column, not seen, or in another direction stays as it's drawn", async () => {
    for (const [id, kept] of [["text-full-width", "width: 100%"], ["paragraph-full-width", "width:100%"], ["text-no-size", "font-size: 0px"], ["text-not-visible", "visibility: hidden"], ["text-rtl-button", 'dir="rtl"'], ["paragraph-rtl-button", 'dir="rtl"']] as const) {
      expect(types(id), id).toEqual(["Text", "Html"]);
      expect((await drawn(id)).html, id).toContain(kept);
    }
    for (const id of ["text-no-size", "text-not-visible"]) expect((await drawn(id)).text, id).not.toContain("https://shop.test/");
  });

  it("an icon's element and a list item's direction stay", async () => {
    expect((await drawn("text-icon")).html).toContain('<span class="fa fa-check" data-state="paid"');
    expect((await drawn("text-rtl-list")).html.match(/<(li|td|p)[^>]* dir="rtl"/g)).toHaveLength(2);
  });

  it("is drawn the same once it's saved and reopened", async () => {
    /** Each element with words of its own (and each link and cell that draws a box), as it's drawn. */
    const shown = (html: string) => html.slice(html.indexOf("<body")).match(/<(?:a|p|span|ol|li|h\d)\b[^>]*>|<td[^>]*bgcolor[^>]*>/g);
    for (const { id } of design.body.rows as Array<{ id: string }>) {
      // A right-to-left Text aligned left is written without its alignment, and reads back aligned right.
      if (id === "row-paragraph-rtl-button") continue;
      const first = fromDesign(only(id.slice(4))).element;
      const [opened, again] = await Promise.all([first, fromDesign(toDesign(first).design).element].map((element) => render(element as ReactElement)));
      expect(shown(again!.html), id).toEqual(shown(opened!.html));
      expect(again!.text, id).toBe(opened!.text);
    }
  });
});

describe("a link drawn as a button, alone in its paragraph", () => {
  const BUTTON = "display: inline-block; padding: 12px 24px; background-color: #0879a1; color: #ffffff; border-radius: 4px; text-decoration: none; font-weight: bold";
  const link = (style: string, text = "Shop now") => ({ type: "extended-link", version: 1, format: "", indent: 0, direction: null, url: "https://shop.test/", target: "_blank", rel: null, style, children: [words(text)] });
  const paragraph = (children: unknown[], format = "") => ({ type: "paragraph", version: 1, format, indent: 0, direction: null, children });
  const tool = (...paragraphs: unknown[]) => {
    const made = toolOf("paragraph");
    made.values.textJson = JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: null, children: paragraphs } });
    made.values.text = "";
    return holding(made);
  };
  const shopNow = (style: Record<string, unknown> = {}) => ({
    type: "Button",
    props: { href: { href: "https://shop.test/", target: "_blank" } },
    style: { fontSize: 16, lineHeight: 1.5, color: "#ffffff", backgroundColor: "#0879a1", padding: { top: 12, right: 24, bottom: 12, left: 24 }, borderRadius: 4, fontWeight: 700, ...style },
    children: ["Shop now"],
  });

  it("is a Button, in its paragraph's alignment, its words and link the link's", async () => {
    const out = read(tool(paragraph([link(BUTTON)], "center")));
    expect(out.root.children).toEqual([{ id: "tx", ...shopNow({ alignSelf: "center" }) }]);
    expect(out.report).toEqual(["rows[0].columns[0].contents[0]: its text's 1st block, a paragraph, holds only a link drawn as a button: it's a Button"]);
    // Drawn as a button: its padding and background on its cell, which classic Outlook draws.
    const { html } = await render(fromDesign(tool(paragraph([link(BUTTON)]))).element as ReactElement);
    expect(html).toMatch(/<td align="center" bgcolor="#0879a1" style="background-color:#0879a1;border-radius:4px;mso-padding-alt:12px 24px"><a href="https:\/\/shop.test\/"/);
  });

  it("is a Button where the editor says its paragraph's direction, its block's own", () => {
    const ltr = { ...paragraph([{ ...link(BUTTON), direction: "ltr" }]), direction: "ltr" };
    expect(read(tool(ltr)).root.children).toEqual([{ id: "tx", ...shopNow() }]);
    expect(read(tool({ ...ltr, direction: "rtl" })).root.children[0].type).toBe("Html");
  });

  it("among other paragraphs, a Button between them; one with words beside it an Html block of its own; what a Button doesn't hold said", () => {
    const out = read(
      tool(
        paragraph([words("Intro words")]),
        paragraph([link(`${BUTTON}; box-shadow: 0 2px 4px rgba(0,0,0,.3); transition: all .2s; margin: 8px 0`)]),
        paragraph([words("Outro, "), link(BUTTON, "inline")]),
        paragraph([link("display:inline-block;padding:10px 20px;background:linear-gradient(90deg, #ff0080, #7928ca);color:#fff;text-decoration:none")])
      )
    );
    expect(out.root.children[0].children.map((node: any) => node.type)).toEqual(["Text", "Button", "Html", "Button"]);
    expect(out.root.children[0].children[1]).toEqual(shopNow());
    expect(out.root.children[0].children[3]).toEqual({ ...shopNow(), style: (({ fontWeight: _, ...rest }) => rest)(shopNow({ backgroundColor: "#ff0080", padding: { top: 10, right: 20, bottom: 10, left: 20 }, borderRadius: 0 }).style) });
    expect(out.report).toEqual([
      "rows[0].columns[0].contents[0]: its text's 2nd block, a paragraph, holds only a link drawn as a button: it's a Button",
      "rows[0].columns[0].contents[0]: its text's 2nd block's link has what a Button doesn't hold (box-shadow: 0 2px 4px rgba(0,0,0,.3), transition: all .2s, margin: 8px 0): left out",
      "rows[0].columns[0].contents[0]: its text's 3rd block, a paragraph, has what a Text doesn't hold (display: inline-block, padding: 12px 24px, border-radius: 4px): that block is an Html block of its markup",
      "rows[0].columns[0].contents[0]: its text's 4th block, a paragraph, holds only a link drawn as a button: it's a Button",
      "rows[0].columns[0].contents[0]: its text's 4th block's link has a gradient background (linear-gradient(90deg, #ff0080, #7928ca)): its Button's is its first color, #ff0080",
    ]);
  });

  it("isn't one where the link shows no words: an Html block of its markup, its URL not in the plain text", async () => {
    const unread = "has what a Text doesn't hold (display: inline-block, padding: 12px 24px, border-radius: 4px)";
    // No runs in it (its own text isn't shown), spaces only, and a line break only.
    for (const children of [[], [words("")], [words(" \u00a0\u200b")], [{ type: "linebreak", version: 1 }]]) {
      const empty = { ...link(BUTTON), text: "Details", children };
      const alone = tool(paragraph([empty]));
      const among = tool(paragraph([words("Before")]), paragraph([empty]), paragraph([words("After")]));
      for (const [design, text, report] of [
        [alone, "", `rows[0].columns[0].contents[0]: its text ${unread}: it's an Html block of its markup`],
        [among, "Before After", `rows[0].columns[0].contents[0]: its text's 2nd block, a paragraph, ${unread}: that block is an Html block of its markup`],
      ] as const) {
        const opened = fromDesign(design);
        expect(opened.report).toEqual([report]);
        const saved = toDesign(opened.element);
        expect(saved.report).toEqual([]);
        for (const element of [opened.element, fromDesign(saved.design).element]) {
          const written = await render(element as ReactElement);
          expect(written.text.replace(/[\s\u200b]+/g, " ").trim()).toBe(text);
          // Its link is still in the HTML, drawn as it was.
          expect(written.html).toMatch(/<a style="display: inline-block; padding: 12px 24px;[^"]*" href="https:\/\/shop\.test\/"/);
        }
      }
    }
    // A merge tag is words.
    const tagged = read(tool(paragraph([{ ...link(BUTTON), children: [words("{{cta}}")] }])));
    expect(tagged.root.children[0]).toMatchObject({ type: "Button", children: [{ type: "MergeTag", props: { name: "cta" } }] });
  });

  it("has its paragraph's line height, where it has one of its own", () => {
    const made = toolOf("paragraph");
    delete made.values.textJson;
    made.values.text = `<p style="line-height:200%"><a href="https://shop.test/" style="${BUTTON}">Shop now</a></p>`;
    expect(read(holding(made)).root.children[0]).toMatchObject({ type: "Button", style: { lineHeight: 2 } });
  });

  it("isn't one where the link draws no box, or its paragraph holds what isn't its link's", () => {
    // A link in a color of its own only: a Link in a Text, as before.
    expect(read(tool(paragraph([link("color: #ff0000")]))).root.children[0]).toMatchObject({ type: "Text", children: [{ type: "Link" }] });
    // A comment beside it: an Html block, as before.
    expect(read(tool(paragraph([link(`${BUTTON}`), words("<!-- x -->")]))).root.children[0].type).toBe("Html");
  });
});

describe("a design in one of its languages", () => {
  /** A design toDesign() wrote, its paragraph and button in French and its heading in no other language. */
  const translated = () => {
    const design = written();
    const [, button, paragraph] = contents(design);
    paragraph.values._languages = { fr: { text: "<p>Bonjour</p>", textJson: lexical([words("Bonjour")]) }, "pt-BR": { textJson: lexical([words("Olá")]) } };
    button.values._languages = { fr: { text: "Cliquez" } };
    return design;
  };

  it("reads each tool's text in the language given, and the design's own where a tool has none in it, which it says", () => {
    const design = translated();
    const before = JSON.stringify(design);
    const out = fromDesign(design, { language: "fr" });
    const blocks = (collectTemplate(out.element).document!.root as any).children;
    expect(blocks.slice(0, 3).map((block: any) => [block.type, block.children])).toEqual([
      ["Heading", ["Heading words"]],
      ["Button", ["Cliquez"]],
      ["Text", ["Bonjour"]],
    ]);
    expect(out.issues.filter((issue) => issue.message.includes("language") || issue.message.includes("translations"))).toEqual([
      { code: "builder/written-otherwise", path: "rows[0].columns[0].contents[0]", id: "hd", message: `its text isn't in "fr": it's in the design's own language` },
      { code: "builder/written-otherwise", path: "rows[0].columns[0].contents[3]", id: expect.any(String), message: `its text isn't in "fr": it's in the design's own language` },
    ]);
    // A language with its text alone: its own rich text isn't the other language's.
    const portuguese = fromDesign(design, { language: "pt-BR" });
    expect((collectTemplate(portuguese.element).document!.root as any).children[2].children).toEqual(["Olá"]);
    expect(JSON.stringify(design)).toBe(before);
  });

  it.each(["heading", "button", "paragraph", "text"])("reads a %s's translation that's only its rich text, or only its text: the other is the other language's", async (type) => {
    const tool = toolOf(type === "text" ? "paragraph" : type);
    tool.type = type;
    Object.assign(tool.values, {
      text: "<span>Hello</span>",
      textJson: lexical([words("Hello")]),
      _languages: { fr: { textJson: lexical([words("Bonjour, "), { ...words("Ana"), format: 1 }]) }, "pt-BR": { text: "<span>Olá</span>" }, es: { text: "<span>Hola</span>", textJson: lexical([words("Hola")]) } },
    });
    for (const [language, text] of [["fr", "Bonjour, Ana"], ["pt-BR", "Olá"], ["es", "Hola"]] as const) {
      const out = fromDesign(holding(tool), { language });
      expect(out.report).toEqual([]);
      const first = await render(out.element as ReactElement);
      const saved = toDesign(out.element);
      expect(saved.report).toEqual([]);
      const again = await render(fromDesign(saved.design).element as ReactElement);
      for (const { html, text: plain } of [first, again]) {
        expect(new JSDOM(html).window.document.body.textContent!.trim(), language).toBe(text);
        // (A heading's words are in capitals in the plain text, and a button's URL after them.)
        expect(plain.toLowerCase().replace(" (https://example.com)", ""), language).toBe(text.toLowerCase());
      }
    }
  });

  it("without one reads the design's own text, and says each tool's translations aren't read", () => {
    const out = fromDesign(translated());
    expect((collectTemplate(out.element).document!.root as any).children[2].children).toEqual(["Text words"]);
    expect(out.report.filter((line) => line.includes("translations"))).toEqual([
      "rows[0].columns[0].contents[1]: its translations (fr) aren't read: only its own text is",
      "rows[0].columns[0].contents[2]: its translations (fr, pt-BR) aren't read: only its own text is",
    ]);
  });

  it("throws for a language the design has no text in, naming those it has", () => {
    expect(() => fromDesign(translated(), { language: "de" })).toThrow(new TypeError(`fromDesign()'s language "de" isn't one the design has text in: it has "fr", "pt-BR"`));
    expect(() => fromDesign(written(), { language: "fr" })).toThrow(new TypeError(`fromDesign()'s language "fr" isn't one the design has text in: it has no translations`));
  });
});

describe("a display condition, a row's and a tool's", () => {
  // The issue's condition, as the editor saves it.
  const members = { type: "custom", label: "Members", description: "Members only", before: "{{#member}}", after: "{{/member}}" };
  const vip = { type: "segment", label: "VIP", before: "{% if vip %}", after: "{% endif %}" };
  const rowOf = (design: any) => design.body.rows[0].values;
  /** The design toDesign() writes of what fromDesign() read, and the conditions on its rows and tools. */
  const back = (design: unknown) => {
    const again = toDesign(fromDesign(design).element);
    expect(again.report).toEqual([]);
    return { rows: again.design.body.rows.map((row: any) => row.values.displayCondition), tools: contents(again.design).map((tool) => tool.values.displayCondition ?? null) };
  };

  it("reads a tool's onto what it's read as, and writes it back on the tool", async () => {
    const tool = toolOf("paragraph");
    tool.values.displayCondition = members;
    const design = holding(tool);
    const out = read(design);
    expect(out.report).toEqual([]);
    expect(out.root.children).toEqual([expect.objectContaining({ type: "Text", displayCondition: members })]);
    expect(out.code).toContain('displayCondition={{ before: "{{#member}}", after: "{{/member}}", label: "Members", description: "Members only", type: "custom" }}');
    const { html, text } = await render(fromDesign(design).element as ReactElement);
    expect(html).toMatch(/\{\{#member\}\}<p [^>]*>Text words<\/p>\{\{\/member\}\}/);
    expect(text).toBe("{{#member}}Text words{{/member}}");
    expect(back(design)).toEqual({ rows: [null], tools: [members] });
  });

  it("reads a row's around what it's read as, and writes it back on the row; one inside the other, both", () => {
    const design = holding(toolOf("paragraph"));
    rowOf(design).displayCondition = members;
    const out = read(design);
    expect(out.report).toEqual([]);
    expect(out.root.children).toEqual([expect.objectContaining({ type: "Section", displayCondition: members, children: [expect.objectContaining({ type: "Text" })] })]);
    expect(back(design)).toEqual({ rows: [members], tools: [null] });
    // A row's and its tool's.
    contents(design)[0].values.displayCondition = vip;
    expect(read(design).root.children).toEqual([expect.objectContaining({ type: "Section", displayCondition: members, children: [expect.objectContaining({ type: "Text", displayCondition: vip })] })]);
    expect(back(design)).toEqual({ rows: [members], tools: [vip] });
    // A row of columns: on its Row.
    const columns = toDesign(
      <Email>
        <Row>
          <Column><Text>A</Text></Column>
          <Column><Text>B</Text></Column>
        </Row>
      </Email>
    ).design as any;
    rowOf(columns).displayCondition = members;
    expect(read(columns).root.children).toEqual([expect.objectContaining({ type: "Row", displayCondition: members })]);
    expect(back(columns)).toEqual({ rows: [members], tools: [null, null] });
  });

  it("holds a text tool's paragraphs under one, and says what it can't write as it is", () => {
    const tool = toolOf("paragraph");
    tool.values.textJson = lexical([words("One")], [words("Two")]);
    tool.values.text = "<p>One</p><p>Two</p>";
    tool.values.displayCondition = members;
    const out = read(holding(tool));
    expect(out.report).toEqual([]);
    expect(out.root.children).toEqual([expect.objectContaining({ type: "Column", displayCondition: members, children: [expect.objectContaining({ type: "Text" }), expect.objectContaining({ type: "Text" })] })]);
    // Each paragraph a tool of its own, under the condition.
    expect(back(holding(tool)).tools).toEqual([members, members]);

    const marked = toolOf("paragraph");
    marked.values.displayCondition = { ...members, before: "<!-- if member -->" };
    const lost = read(holding(marked));
    expect(lost.report).toEqual([expect.stringMatching(/^rows\[0\]\.columns\[0\]\.contents\[0\]: its display condition's before holds markup: "<!" starts a tag, which Elements doesn't write as it is: left out, so it's shown to everyone$/)]);
    expect(lost.root.children[0].displayCondition).toBeUndefined();
    marked.values.displayCondition = { before: "{{#a}}", after: "{{/a}}", id: 7 };
    expect(read(holding(marked)).report).toEqual([expect.stringMatching(/its display condition's id isn't read: left out$/)]);
    marked.values.displayCondition = { label: "Everyone" };
    expect(read(holding(marked)).root.children[0].displayCondition).toEqual({ before: "", after: "", label: "Everyone" });
  });

  describe("on a row, and on the middle of three paragraphs: written around that much of an Email, and the same once saved and reopened", () => {
    /** How many times `part` is in `text`. */
    const count = (text: string, part: string) => text.split(part).length - 1;
    /** What an Email writes between the condition's before and after. */
    const between = (html: string) => html.slice(html.indexOf("{{#member}}") + "{{#member}}".length, html.indexOf("{{/member}}"));
    /**
     * The Email as a browser parses it, which moves text a table can't hold out of it: the before and the after each in
     * one text node, the two side by side under one element. Gives the words between them, and all the words in order.
     */
    function parsed(html: string) {
      const dom = new JSDOM(html).window.document;
      const texts: CharacterData[] = [];
      const walker = dom.createTreeWalker(dom.body, 0x4 /* text */);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as CharacterData);
      const open = texts.filter((node) => node.data.includes("{{#member}}"));
      const close = texts.filter((node) => node.data.includes("{{/member}}"));
      expect([open.length, close.length]).toEqual([1, 1]);
      expect(open[0].parentNode).toBe(close[0].parentNode);
      const inside: string[] = [];
      for (let node = open[0].nextSibling; node && node !== close[0]; node = node.nextSibling) inside.push(node.textContent ?? "");
      return { inside: inside.join(""), words: dom.body.textContent! };
    }
    /** The design read, rendered as an Email; saved with toDesign(), reopened, and rendered again. */
    async function readSavedAndReopened(design: unknown) {
      const opened = fromDesign(design);
      expect(opened.report).toEqual([]);
      const first = await render(opened.element as ReactElement);
      const saved = toDesign(opened.element);
      expect(saved.report).toEqual([]);
      const reopened = fromDesign(saved.design);
      expect(reopened.report).toEqual([]);
      const again = await render(reopened.element as ReactElement);
      return { ...first, saved: saved.design as any, again };
    }

    it("a row's wraps everything the row writes, and nothing of the rows beside it", async () => {
      // Three rows, as the editor saves them; the condition on the second, which holds two paragraphs.
      const design = toDesign(
        <Email>
          <Section><Text>Everyone sees this</Text></Section>
          <Section><Text>Members only</Text><Text>Member price</Text></Section>
          <Section><Text>Everyone sees this too</Text></Section>
        </Email>
      ).design as any;
      design.body.rows[1].values.displayCondition = members;
      const { html, text, saved, again } = await readSavedAndReopened(design);

      expect(count(html, "{{#member}}")).toBe(1);
      expect(count(html, "{{/member}}")).toBe(1);
      // Where a browser keeps them: around both paragraphs of the row, the rows beside it before and after.
      const { inside, words } = parsed(html);
      expect(inside).toBe("Members onlyMember price");
      expect(words.indexOf("Everyone sees this")).toBeLessThan(words.indexOf("{{#member}}"));
      expect(words.indexOf("Everyone sees this too")).toBeGreaterThan(words.indexOf("{{/member}}"));
      const row = between(html);
      // The row's whole table, opened after the before and closed before the after, Outlook's own table for it too.
      expect(row).toMatch(/^<table [^>]*>[\s\S]*<\/table>$/);
      for (const tag of ["table", "tr", "td"]) expect(count(row, `<${tag} `) + count(row, `<${tag}>`)).toBe(count(row, `</${tag}>`));
      expect(count(row, "<!--[if mso]>")).toBe(2);
      expect(row).toContain(">Members only</p>");
      expect(row).toContain(">Member price</p>");
      expect(row).not.toContain("Everyone sees this");
      expect(html.indexOf(">Everyone sees this</p>")).toBeLessThan(html.indexOf("{{#member}}"));
      expect(html.indexOf(">Everyone sees this too</p>")).toBeGreaterThan(html.indexOf("{{/member}}"));
      expect(text).toBe("Everyone sees this\n\n{{#member}}Members only\n\nMember price{{/member}}\n\nEveryone sees this too");

      // Saved, the condition is on the same row, which holds the same two paragraphs; reopened, the same Email.
      expect(saved.body.rows.map((row: any) => row.values.displayCondition)).toEqual([null, members, null]);
      expect(saved.body.rows[1].columns.flatMap((column: any) => column.contents.map((tool: any) => [tool.type, tool.values.displayCondition ?? null]))).toEqual([["paragraph", null], ["paragraph", null]]);
      expect(again.html).toBe(html);
      expect(again.text).toBe(text);
    });

    it("a paragraph's wraps that paragraph only: the one before it is before the condition, the one after it after", async () => {
      // One row of three paragraphs, as the editor saves them; the condition on the middle one.
      const design = toDesign(
        <Email>
          <Text>Everyone sees this</Text>
          <Text>Members only</Text>
          <Text>Everyone sees this too</Text>
        </Email>
      ).design as any;
      expect(contents(design).map((tool) => tool.type)).toEqual(["paragraph", "paragraph", "paragraph"]);
      contents(design)[1].values.displayCondition = members;
      const { html, text, saved, again } = await readSavedAndReopened(design);

      expect(count(html, "{{#member}}")).toBe(1);
      expect(count(html, "{{/member}}")).toBe(1);
      // Where a browser keeps them: around the middle paragraph's words only, the first's before and the last's after.
      const { inside, words } = parsed(html);
      expect(inside).toBe("Members only");
      expect(words.indexOf("Everyone sees this")).toBeLessThan(words.indexOf("{{#member}}"));
      expect(words.indexOf("Everyone sees this too")).toBeGreaterThan(words.indexOf("{{/member}}"));
      // The middle paragraph's whole element, and nothing else.
      expect(between(html)).toMatch(/^<p [^>]*>Members only<\/p>$/);
      expect(html.indexOf(">Everyone sees this</p>")).toBeLessThan(html.indexOf("{{#member}}"));
      expect(html.indexOf(">Everyone sees this too</p>")).toBeGreaterThan(html.indexOf("{{/member}}"));
      expect(text).toBe("Everyone sees this\n\n{{#member}}Members only{{/member}}\n\nEveryone sees this too");

      // Saved, the condition is on the same tool of the same row; reopened, the same Email.
      expect(saved.body.rows).toHaveLength(1);
      expect(contents(saved).map((tool) => [tool.type, tool.values.displayCondition ?? null])).toEqual([["paragraph", null], ["paragraph", members], ["paragraph", null]]);
      expect(again.html).toBe(html);
      expect(again.text).toBe(text);
    });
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

  it("keeps the direction of a list straight in a list, where the item it goes in has another", () => {
    const text = '<ul dir="rtl"><li dir="ltr">One</li><ul><li>Two</li></ul><li>Three</li><ul><li>Four</li></ul></ul>';
    const list = JSON.stringify(read(holding(holdingText("text", text))).root.children[0]);
    // Two is right to left, as its list's items are; Four goes in an item that is too, so it needs nothing said.
    expect(list).toMatch(/"One",\{"type":"List","props":\{"dir":"rtl"\}/);
    expect(list).toMatch(/"Three",\{"type":"List","style"/);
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

  it("a copied block's anchor that's the body's id too is the block's, and the body gives way", () => {
    const design = written();
    const [heading, button, paragraph] = contents(design);
    design.body.values._meta = { htmlID: "annual", htmlClassNames: "u_body" };
    heading.values._meta.htmlID = "plan";
    paragraph.values._meta.htmlID = "plan";
    paragraph.values.anchor = "annual";
    button.values.href = { name: "web", values: { href: "#annual" } };
    const out = read(design);
    expect(out.root.id).toBeUndefined();
    expect(idsIn(out.root).slice(0, 3)).toEqual([
      ["Heading", "plan"],
      ["Button", "bt"],
      ["Text", "annual"],
    ]);
    expect(JSON.stringify(out.root)).toContain('"#annual"');
    expect(out.report.join()).toContain('its id "annual" is also a row\'s, a column\'s or a block\'s');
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

  it("keeps a body's own id as its root's, and the one the builder numbers only where something refers to it", () => {
    const design = written();
    design.body.values._meta = { htmlID: "page", htmlClassNames: "u_body" };
    expect(read(design).report).toEqual([]);
    expect(read(design).root.id).toBe("page");
    design.body.values._meta.htmlID = "u_body";
    expect(read(design).report).toEqual([]);
    expect(read(design).root.id).toBeUndefined();
    // One a template doesn't take is changed into one it does.
    design.body.values._meta.htmlID = "9 page";
    expect(read(design).root.id).toBe("id-9-page");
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
    paragraph.values.textJson = lexical([{ ...words("Spaced"), style: "margin-top: 4px;" }]);
    design.body.rows[0].columns[0].contents.push({ type: "survey", values: { _meta: { htmlID: "u_content_survey_1" } } } as never);
    const out = fromDesign(design);
    expect(out.issues.map(line)).toEqual(out.report);
    const at = (place: number) => out.issues.filter((issue) => issue.path === `rows[0].columns[0].contents[${place}]`);
    expect(at(0)).toEqual([]);
    expect(at(1)).toEqual([expect.objectContaining({ code: "builder/link-unset", id: button.values._meta.htmlID })]);
    expect(at(2)).toEqual([expect.objectContaining({ code: "builder/markup", id: paragraph.values._meta.htmlID })]);
    expect(at(4)).toEqual([expect.objectContaining({ code: "builder/block-left-out", id: "u_content_survey_1" })]);
    expect(out.issues.find((issue) => issue.message.includes("margin-top"))).toBeDefined();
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
    expect(out.issues).toEqual([{ code: "builder/left-out", path: "rows[0].columns[0].contents[0]", id: tool.values._meta.htmlID, field: "_languages", message: "its translations (fr) aren't read: only its own text is" }]);
  });

  it("a line about what a template doesn't take of what's read: its place in the element, and the id of the node it's in", () => {
    const tool = toolOf("paragraph");
    tool.type = "text";
    delete tool.values.textJson;
    tool.values.text = '<p>Read <a href="javascript:alert(1)">this</a></p>';
    // Its field is the node's part and name.
    expect(fromDesign(holding(tool)).issues).toEqual([{ code: "builder/left-out", path: "root.children[0].children[1]", id: "tx", field: "props.href", message: expect.stringContaining("javascript:alert(1)") }]);
  });

  it("a field on a line about one value: two values of one block are two issues of the same code and path, told apart by their fields", () => {
    const shadowed = (first: string, second: string) => {
      const button = toolOf("button");
      button.values[first] = first === "textShadow" ? "1px 1px 2px #000" : "0 0 2px #000";
      button.values[second] = second === "textShadow" ? "1px 1px 2px #000" : "0 0 2px #000";
      return fromDesign(holding(button)).issues.map(({ code, path, field }) => ({ code, path, field }));
    };
    const at = "rows[0].columns[0].contents[0]";
    expect(shadowed("textShadow", "boxShadow")).toEqual([
      { code: "builder/left-out", path: at, field: "textShadow" },
      { code: "builder/left-out", path: at, field: "boxShadow" },
    ]);
    // In the other order, each is known by its field alone, not by where it is in the list or by its message.
    expect(shadowed("boxShadow", "textShadow")).toEqual([
      { code: "builder/left-out", path: at, field: "boxShadow" },
      { code: "builder/left-out", path: at, field: "textShadow" },
    ]);
    // A value on phones, where the design holds it.
    const phone = toolOf("button");
    phone.values._override = { mobile: { textShadow: "1px 1px red" } };
    expect(fromDesign(holding(phone)).issues).toEqual([expect.objectContaining({ path: at, field: "_override.mobile.textShadow" })]);
    // A row's own value.
    const row = written();
    row.body.rows[0].values.textShadow = "1px 1px red";
    expect(fromDesign(row).issues).toEqual([expect.objectContaining({ path: "rows[0]", field: "textShadow" })]);
    // A column's own value: its column, not its row, so one value in each of two columns is two issues told apart.
    const columned = written();
    const [only] = columned.body.rows;
    const columnOf = (id: string, values: object) => ({ ...only.columns[0], values: { ...only.columns[0].values, _meta: { htmlID: id, htmlClassNames: "u_column" }, ...values } });
    columned.body.rows = [{ ...only, cells: [1, 1], columns: [columnOf("u_column_1", { borderRadius: "4em" }), columnOf("u_column_2", { borderRadius: "2em", minWidth: "wide", _override: { mobile: { minWidth: "wider" } } })] }];
    expect(fromDesign(columned).issues.map(({ code, path, id, field }) => [code, path, id, field])).toEqual([
      ["builder/left-out", "rows[0].columns[0]", "u_column_1", "borderRadius"],
      ["builder/left-out", "rows[0].columns[1]", "u_column_2", "minWidth"],
      ["builder/left-out", "rows[0].columns[1]", "u_column_2", "_override.mobile.minWidth"],
      ["builder/left-out", "rows[0].columns[1]", "u_column_2", "borderRadius"],
    ]);
    // A row of one column says it at the column too.
    const single = written();
    single.body.rows[0].columns[0].values = { ...single.body.rows[0].columns[0].values, borderRadius: "4em" };
    expect(fromDesign(single).issues).toEqual([{ code: "builder/left-out", path: "rows[0].columns[0]", id: single.body.rows[0].columns[0].values._meta.htmlID, field: "borderRadius", message: 'its border radius "4em" isn\'t one Elements draws: left out' }]);
    // A style in a text, which makes the text an Html block of its markup: the CSS property.
    const paragraph = toolOf("paragraph");
    paragraph.values.textJson = lexical([{ ...words("Shadowed"), style: "filter: blur(1px);" }]);
    expect(fromDesign(holding(paragraph)).issues).toEqual([expect.objectContaining({ code: "builder/markup", path: at, field: "filter" })]);
    // Two styles in a text: one line, about the block, so of no one value.
    paragraph.values.textJson = lexical([{ ...words("Shadowed"), style: "filter: blur(1px); mix-blend-mode: multiply;" }]);
    expect(fromDesign(holding(paragraph)).issues).toEqual([expect.not.objectContaining({ field: expect.anything() })]);
    // A style of a link drawn as a button that a Button doesn't hold, and the link of each item of a menu.
    const drawn = toolOf("paragraph");
    delete drawn.values.textJson;
    drawn.values.text = '<p><a href="https://example.com" style="background-color:#000;color:#fff;padding:10px;transition:all 1s">Buy</a></p>';
    expect(fromDesign(holding(drawn)).issues).toContainEqual(expect.objectContaining({ code: "builder/left-out", path: at, field: "transition" }));
    const menu: Tool = { type: "menu", values: { menu: { items: ["a", "b"].map((key) => ({ key, text: key, link: `https://example.com/{{${key}|default:'x'}}` })) } } };
    expect(fromDesign(holding(menu)).issues.map(({ code, field }) => [code, field])).toEqual([0, 1].map((i) => ["builder/written-otherwise", `menu.items[${i}].link`]));
    // What the markup of a text kept as an Html block can't hold: each value on a line of its own, whether all of the
    // text is that block or one paragraph of it is.
    const lost = (tool: string, text: string, values: object) => {
      const kept = toolOf(tool);
      delete kept.values.textJson;
      Object.assign(kept.values, { text }, values);
      return fromDesign(holding(kept)).issues.filter(({ message }) => message.includes("kept in its markup")).map(({ code, path, field }) => [code, path, field]);
    };
    const phoneSize = { _override: { mobile: { fontSize: "14px" } } };
    for (const [tool, text] of [["heading", "{% if vip %}Hi{% endif %}"], ["paragraph", "<p>{% if vip %}Hi{% endif %}</p>"], ["paragraph", '<p>One</p><p class="x">Two</p>']] as const) {
      expect(lost(tool, text, phoneSize)).toEqual([["builder/left-out", at, "_override.mobile.fontSize"]]);
      expect(lost(tool, text, { _override: { mobile: { fontSize: "14px", lineHeight: "150%", backgroundColor: "#ff0000" } } })).toEqual([
        ["builder/left-out", at, "_override.mobile.fontSize"],
        ["builder/left-out", at, "_override.mobile.lineHeight"],
        ["builder/left-out", at, "_override.mobile.backgroundColor"],
      ]);
    }
    // Not a value its markup does hold; one it can't on desktops is known by its own key.
    expect(lost("heading", "{% if vip %}Hi{% endif %}", { backgroundColor: "#ff0000" })).toEqual([]);
    expect(lost("paragraph", "<ul><li>{% if vip %}Hi{% endif %}</li></ul>", { indent: "30px" })).toEqual([["builder/left-out", at, "indent"]]);
    // A value read that the template doesn't take: the node's part and name.
    const report: string[] = [];
    checkTemplate({ type: "Email", children: [{ type: "Text", style: { letterSpacing: "wide" }, mobile: { letterSpacing: "wide" }, children: ["Hi"] }] }, report);
    expect(issuesOf(report, {}, () => undefined).map(({ path, field }) => ({ path, field }))).toEqual([
      { path: "root.children[0]", field: "style.letterSpacing" },
      { path: "root.children[0]", field: "mobile.letterSpacing" },
    ]);
    // A whole block, and the whole design: none.
    const image = holding({ type: "image", values: { src: { url: "" }, _meta: { htmlID: "u_content_image_1" } } });
    expect(fromDesign(image).issues).toEqual([expect.not.objectContaining({ field: expect.anything() })]);
    expect(fromDesign(written(), { name: "my-email" }).issues).toEqual([expect.not.objectContaining({ field: expect.anything() })]);
  });

  it("every line of the designs saved in the builder, the same as report's", () => {
    const folder = join(__dirname, "__fixtures__", "designs");
    for (const file of readdirSync(folder)) {
      const design = JSON.parse(readFileSync(join(folder, file), "utf8"));
      for (const displayMode of ["email", "web", "document"] as const) {
        const out = fromDesign(design, { displayMode });
        expect(out.issues.map(line), file).toEqual(out.report);
        for (const issue of out.issues) {
          if ("field" in issue) expect(issue.field, file).toMatch(/\S/);
          expect(["builder/left-out", "builder/block-left-out", "builder/link-unset", "builder/written-otherwise", "builder/markup"], file).toContain(issue.code);
          expect(issue.path === "" || /^(root|body|rows|headers|footers)\b/.test(issue.path), `${file}: ${issue.path}`).toBe(true);
        }
      }
    }
  });
});

describe("the root's id", () => {
  it("is the body's id in the builder's design, and read back from it", () => {
    const design = toDesign(
      <Email id="newsletter">
        <Text>Hi</Text>
      </Email>
    );
    expect(design.design.body.values._meta).toEqual({ htmlID: "newsletter", htmlClassNames: "u_body" });
    expect(read(design.design).root.id).toBe("newsletter");
    // None is the builder's own.
    expect(toDesign(<Email><Text>Hi</Text></Email>).design.body.values._meta.htmlID).toBe("u_body");
  });

  /** Each id in the design, the body's first. */
  const numbered = (design: unknown) => {
    const { body } = design as { body: Record<string, any> };
    const item = (held: any): string[] => [held.values._meta.htmlID, ...(held.columns ?? held.contents ?? []).flatMap(item)];
    return [body.values._meta.htmlID, ...["headers", "rows", "footers"].flatMap((part) => (body[part] ?? []).flatMap(item))] as string[];
  };
  /** A template saved as the builder's design and opened again: each element's id, the root's too, and its links. */
  const reopened = (design: unknown) => {
    const { root, issues } = { ...read(design), issues: fromDesign(design).issues };
    const ids: Array<[string, string]> = [];
    const links: string[] = [];
    const visit = (node: Node) => {
      if (node.id) ids.push([node.type, node.id]);
      if (typeof node.props?.href === "string") links.push(node.props.href);
      for (const child of node.children ?? []) if (typeof child !== "string") visit(child);
    };
    visit(root);
    return { ids, links, issues };
  };

  it("leaves u_body to the element a template gave it to: the body has the first after it that's free", () => {
    for (const taken of [[], ["u_body_2"]]) {
      const { design } = toDesign(
        <Email>
          <Text>
            <Link href="#u_body">Jump</Link>
          </Text>
          <Text id="u_body">Target</Text>
          {taken.map((id) => (
            <Text id={id} key={id}>
              Another
            </Text>
          ))}
        </Email>
      );
      const ids = numbered(design);
      expect(ids[0]).toBe(taken.length ? "u_body_3" : "u_body_2");
      expect(new Set(ids).size).toBe(ids.length);
      // Saved and opened again: the link goes to its target, and the root has no id it wasn't given.
      expect(reopened(design)).toEqual({ ids: ["u_body", ...taken].map((id) => ["Text", id]), links: ["#u_body"], issues: [] });
      expect(reopened(toDesign(fromDesign(design).element).design)).toEqual(reopened(design));
    }
    // One in an Html block's markup is taken too.
    const markup = toDesign(
      <Email>
        <Html html='<h2 id="u_body">Target</h2><a href="#u_body">Jump</a>' />
      </Email>
    ).design;
    expect(numbered(markup)[0]).toBe("u_body_2");
    expect(reopened(markup).ids).toEqual([]);
    // And one in a text's rich text, which no markup shows.
    const rich = toDesign(
      <Email>
        <Text>
          <Link href="#u_body">Jump</Link>
        </Text>
        <Text>
          <Span attrs={{ id: "u_body" }}>Target</Span>
        </Text>
      </Email>
    ).design;
    expect(numbered(rich)[0]).toBe("u_body_2");
    expect(reopened(rich).ids).toEqual([]);
    rich.body.values._meta.htmlID = "u_body";
    expect(reopened(rich).ids).toEqual([]);
    // An id in rich text that isn't read, as the text's `text` is in its place, takes no one's: the body keeps it.
    const stale = JSON.parse(lexical([{ type: "custom_node", version: 1, tagName: "span", text: "Old", attributes: { id: "newsletter" } }]));
    for (const [type, text, ids] of [
      ["text", "<p>New</p>", [["Email", "newsletter"]]],
      ["heading", "New", [["Email", "newsletter"]]],
      ["paragraph", "<p>Old</p>", []],
    ] as const) {
      const design = holding({ type, values: { text, textJson: JSON.stringify(stale) } });
      design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#newsletter">Top</a></p>' } });
      (design.body.values as { _meta: object })._meta = { htmlID: "newsletter", htmlClassNames: "u_body" };
      expect(reopened(design).ids, type).toEqual(ids);
    }
    // Nor one a table cell or a button doesn't keep.
    const shop = JSON.parse(lexical([{ type: "link", version: 1, url: "https://example.com/", customAttrs: { id: "newsletter" }, children: [words("Shop")] }]));
    const named = { root: { ...shop.root, children: [{ ...shop.root.children[0], children: [{ type: "custom_node", version: 1, tagName: "span", text: "Old", attributes: { id: "newsletter" } }] }] } };
    const cell = (textJson: object) => ({ type: "table", values: { columns: 1, enableHeader: false, table: { headers: [], footers: [], rows: [{ cells: [{ textJson: JSON.stringify(textJson), width: 100 }], height: 20 }] } } });
    for (const tool of [cell(shop), cell(named), { type: "button", values: { href: { name: "web", values: { href: "https://example.com", target: "_blank" } }, textJson: JSON.stringify(named) } }]) {
      const design = holding(tool as unknown as Tool);
      design.body.rows[0].columns[0].contents.push({ type: "text", values: { text: '<p><a href="#newsletter">Top</a></p>' } });
      (design.body.values as { _meta: object })._meta = { htmlID: "newsletter", htmlClassNames: "u_body" };
      expect(reopened(design)).toMatchObject({ ids: [["Email", "newsletter"]], links: expect.arrayContaining(["#newsletter"]) });
    }
    // A link to an id in rich text goes there, not to a later block with that anchor.
    const pricing = holding({ type: "paragraph", values: { textJson: JSON.stringify(stale).replaceAll("newsletter", "pricing") } });
    pricing.body.rows[0].columns[0].contents.push(
      { type: "text", values: { text: "<p>One</p>", _meta: { htmlID: "cta" } } },
      { type: "text", values: { text: "<p>Two</p>", anchor: "pricing", _meta: { htmlID: "cta" } } },
      { type: "text", values: { text: '<p><a href="#pricing">Go</a></p>' } }
    );
    expect(reopened(pricing).links).toEqual(["#pricing"]);
    // Nor to another than that block, where the rich text is a cell's, which drops it.
    pricing.body.rows[0].columns[0].contents[0] = cell(JSON.parse(JSON.stringify(shop).replaceAll("newsletter", "pricing"))) as unknown as Tool;
    expect(reopened(pricing)).toMatchObject({ ids: [["Text", "cta"], ["Text", "pricing"]], links: expect.arrayContaining(["#pricing"]) });
    // The body's id, where it isn't one a template takes: said once, as what it is.
    const digit = holding({ type: "html", values: { html: '<div id="9intro">Target</div><a href="#9intro">Go</a>' } });
    (digit.body.values as { _meta: object })._meta = { htmlID: "9intro", htmlClassNames: "u_body" };
    expect(fromDesign(digit).issues.filter(({ path }) => path === "body").map(({ message }) => message)).toEqual([expect.stringContaining("that one keeps it")]);
    const stripped = fromDesign(digit, { toSafeHtml: (html) => html.replace(' id="9intro"', "") });
    expect((stripped.element.props as { id?: string }).id).toBe("id-9intro");
    expect(stripped.issues.filter(({ path }) => path === "body").map(({ message }) => message)).toEqual([expect.stringContaining('it\'s "id-9intro"')]);
    // Nor is it kept where the markup that's written has what it would be renamed to: links to it go there.
    for (const id of ["café", "caf"]) {
      const accented = JSON.parse(JSON.stringify(digit).replace('"htmlID":"9intro"', `"htmlID":"${id}"`).replace('id=\\"9intro', 'id=\\"café').replace("#9intro", `#${encodeURIComponent(id)}`)) as typeof digit;
      const { element, issues, code } = fromDesign(accented, { toSafeHtml: (html) => html.replaceAll("é", "") });
      expect([(element.props as { id?: string }).id, issues.filter(({ path }) => path === "body").length], id).toEqual([undefined, 1]);
      expect(code, id).toMatch(/#caf[^%\w]/);
    }
    // An id like it that an author gave the root is the root's.
    expect(reopened(toDesign(<Email id="u_body_2"><Text>Hi</Text></Email>).design).ids).toEqual([["Email", "u_body_2"]]);
  });

  it("numbers nothing as the root's id: a link to it goes to the root, opened again", () => {
    const { design } = toDesign(
      <Email id="u_row_1">
        <Text>
          <Link href="#u_row_1">To the top</Link>
        </Text>
      </Email>
    );
    const ids = numbered(design);
    expect(ids.slice(0, 2)).toEqual(["u_row_1", "u_row_2"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(reopened(design)).toEqual({ ids: [["Email", "u_row_1"]], links: ["#u_row_1"], issues: [] });
    // A Document's header and footer rows too.
    const paper = toDesign(
      <Document id="u_header_1">
        <PageHeader>
          <Text>Top</Text>
        </PageHeader>
        <Text>Body</Text>
      </Document>
    ).design;
    expect(new Set(numbered(paper)).size).toBe(numbered(paper).length);
    expect(numbered(paper)).toContain("u_header_2");
  });

  it("opens a design whose body already has u_body beside an element of that id: links go to the element", () => {
    const { design } = toDesign(
      <Email>
        <Text>
          <Link href="#u_body">Jump</Link>
        </Text>
        <Text id="u_body">Target</Text>
      </Email>
    );
    // As saved before the body's id gave way to it.
    design.body.values._meta.htmlID = "u_body";
    expect(numbered(design).filter((id) => id === "u_body")).toHaveLength(2);
    expect(reopened(design)).toEqual({ ids: [["Text", "u_body"]], links: ["#u_body"], issues: [] });
    // An element's anchor is its id, so it's kept the same way.
    const anchored = toDesign(
      <Email>
        <Text>
          <Link href="#u_body">Jump</Link>
        </Text>
        <Text>Target</Text>
      </Email>
    ).design;
    anchored.body.rows[0].columns[0].contents[1].values.anchor = "u_body";
    expect(reopened(anchored)).toEqual({ ids: [["Text", "u_body"]], links: ["#u_body"], issues: [] });
    // Where nothing else has it, a link to it goes to the root, as in the builder.
    delete anchored.body.rows[0].columns[0].contents[1].values.anchor;
    expect(reopened(anchored)).toEqual({ ids: [["Email", "u_body"]], links: ["#u_body"], issues: [] });
  });
});

describe("a table cell's paragraphs, lists and headings, as blocks", () => {
  const T = (text: string) => ({ ...words(text), type: "extended-text" });
  const P = (children: unknown[], format = "") => ({ type: "extended-paragraph", version: 1, format, indent: 0, direction: "ltr", textFormat: 0, textStyle: "", isInlineTool: false, children });
  const json = (...children: unknown[]) => JSON.stringify({ root: { type: "root", version: 1, format: "", indent: 0, direction: "ltr", children } });
  const cells = (...textJsons: string[]) => {
    const tool = toolOf("table");
    tool.values.table.rows = [{ ...tool.values.table.rows[0], cells: textJsons.map((textJson) => ({ ...tool.values.table.rows[0].cells[0], textJson, text: undefined })) }];
    return read(holding(tool));
  };

  it("reads the builder's paragraphs and lists in a cell as Text and List blocks, each in its own alignment", () => {
    const list = { type: "extended-list", version: 1, format: "", indent: 0, direction: "ltr", listType: "bullet", tag: "ul", start: 1, children: [{ type: "extended-listitem", version: 1, format: "", indent: 0, direction: "ltr", value: 1, children: [T("cell item")] }] };
    const link = { type: "extended-link", version: 1, format: "", indent: 0, direction: "ltr", url: "https://x.test", target: "_blank", rel: null, children: [T("cl")] };
    const { code, report } = cells(json(P([T("P1")]), P([T("P2")], "center")), json(list, P([link])));
    expect(code).toContain(`<TableCell dir="ltr">
            <Text>P1</Text>
            <Text style={{ textAlign: "center" }}>P2</Text>
          </TableCell>`);
    // The space the builder draws around its list (1em above and below) is between its blocks, and above the first its padding.
    expect(code).toContain(`<TableCell style={{ gap: 16, padding: [16, 0, 0, 0] }}>
            <List style={{ indent: 40 }}>
              <ListItem>cell item</ListItem>
            </List>
            <Text dir="ltr"><Link href={{ href: "https://x.test", target: "_blank" }}>cl</Link></Text>
          </TableCell>`);
    expect(report).toEqual([]);
  });

  it("reads paragraphs alike as lines of the cell's words, as before", () => {
    const { code, report } = cells(json(P([T("One")]), P([T("Two")])));
    expect(code).toContain(`<TableCell dir="ltr">One<LineBreak />Two</TableCell>`);
    expect(report).toEqual([]);
  });

  it("reads a larger space between a cell's blocks as the padding of the one below it, and says its paragraphs' indent", () => {
    const html = '<p>A</p><p style="margin-top:10px">B</p><p style="margin-top:20px;padding-inline-start:40px">C</p>';
    const tool = toolOf("table");
    tool.values.table.rows = [{ ...tool.values.table.rows[0], cells: [{ ...tool.values.table.rows[0].cells[0], text: html, textJson: undefined }] }];
    const { code, report } = read(holding(tool));
    expect(code).toContain("<TableCell style={{ gap: 10 }}>");
    expect(code).toContain("<Text style={{ padding: [10, 0, 0, 0] }}>C</Text>");
    expect(report).toEqual([
      "rows[0].columns[0].contents[0]: a table cell's paragraphs' indent: left out",
    ]);
  });

  it("its paragraphs' color is the cell's where they share one, and each one's own where they don't; a background is its paragraph's", async () => {
    const [red, green, blue, black, yellow] = ["#ff0000", "#00ff00", "#0000ff", "#000000", "#ffff00"];
    const p = (text: string, style = "") => `<p style="${style}">${text}</p>`;
    /** Each word of the design's table rendered, with its color and what's behind it: as read, and saved and reopened. */
    const shown = async (text: string | undefined, values: Record<string, unknown> = {}) => {
      const tool = toolOf("table");
      tool.values.table.rows = [{ ...tool.values.table.rows[0], cells: [{ ...tool.values.table.rows[0].cells[0], textJson: undefined, text, ...values }] }];
      const opened = fromDesign(holding(tool));
      expect(opened.report).toEqual([]);
      const saved = toDesign(opened.element);
      expect(saved.report).toEqual([]);
      const [first, again] = await Promise.all([opened, fromDesign(saved.design)].map(async ({ element }) => {
        const { html, text: plain } = await render(element as ReactElement);
        const { window } = new JSDOM(html);
        const own = (at: Element | null, name: string): string => (at ? (at as HTMLElement).style.getPropertyValue(name) || own(at.parentElement, name) : "");
        const texts = [...window.document.querySelectorAll("td, td *")].flatMap((at) => [...at.childNodes].filter((node) => node.nodeType === 3 && node.textContent!.trim()).map((node) => [node.textContent!.trim(), own(at, "color"), (at.closest("[style*='background-color']") as HTMLElement | null)?.style.backgroundColor ?? ""]));
        return { texts, plain };
      }));
      expect(again).toEqual(first);
      return first.texts;
    };
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
    expect(await shown(p("A", `color:${red}`))).toEqual([["A", rgb(red), ""]]);
    expect(await shown(p("A", `color:${red}`) + p("B", `color:${red}`))).toEqual([["A", rgb(red), ""], ["B", rgb(red), ""]]);
    // Over the cell's own color, and the part's own over the cell's.
    expect(await shown(p("A", `color:${red}`), { color: blue })).toEqual([["A", rgb(red), ""]]);
    expect(await shown(p("A", `color:${black}`), { color: blue })).toEqual([["A", rgb(black), ""]]);
    expect(await shown(p("A", `color:${red}`) + p("B", `color:${green}`) + p("C"), { color: blue })).toEqual([["A", rgb(red), ""], ["B", rgb(green), ""], ["C", rgb(blue), ""]]);
    // As its rich text.
    expect(await shown(undefined, { textJson: json({ ...P([T("A")]), style: `color: ${red}` }) })).toEqual([["A", rgb(red), ""]]);
    // A background, behind its paragraph only: the paragraph is a Text of its own.
    expect(await shown(p("A", `background-color:${yellow}`))).toEqual([["A", rgb(black), rgb(yellow)]]);
    expect(await shown(p("A", `background-color:${yellow};color:${red}`) + p("B", `background-color:${yellow};color:${red}`))).toEqual([["A", rgb(red), rgb(yellow)], ["B", rgb(red), rgb(yellow)]]);
  });

  it("writes a cell's blocks as the builder's paragraphs, headings and lists, and reads them back as they were", async () => {
    const design = (
      <Document margin={96}>
        <Table>
          <TableRow header>
            <TableCell>Name</TableCell>
            <TableCell>Notes</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Words</TableCell>
            <TableCell dir="rtl" style={{ gap: 8, color: "#334155" }}>
              <Heading level={3}>A heading</Heading>
              <Text style={{ textAlign: "center", fontSize: 18, color: "#b91c1c" }}>
                Centered <Span style={{ fontWeight: 700 }}>words</Span>
              </Text>
              <List>
                <ListItem>One</ListItem>
                <ListItem>Two</ListItem>
              </List>
              <Text dir="ltr">Last</Text>
            </TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const written = toDesign(design);
    expect(written.report).toEqual([]);
    const cell = contents(written.design as any).find((tool) => tool.type === "table")!.values.table.rows[0].cells[1];
    expect(cell.gap).toBe("8px");
    const nodes = JSON.parse(cell.textJson).root.children;
    expect(nodes.map((node: any) => [node.type, node.direction, node.format])).toEqual([
      ["extended-heading", "rtl", ""],
      ["extended-paragraph", "rtl", "center"],
      ["extended-list", "rtl", ""],
      // (Its words start at the left, where the cell's start at the right.)
      ["extended-paragraph", "ltr", "left"],
    ]);
    const back = fromDesign(written.design, { displayMode: "document" });
    expect(back.report).toEqual([]);
    // Its direction the first block's, each block's styles its own; drawn the same.
    expect(back.code).toContain(`<TableCell dir="rtl" style={{ color: "#334155", textAlign: "right", gap: 8 }}>
            <Heading level={3} style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.25 }}>A heading</Heading>
            <Text style={{ lineHeight: 1.5, fontSize: 18, color: "#b91c1c", textAlign: "center" }}>{"Centered "}<Span style={{ fontWeight: 700 }}>words</Span></Text>
            <List>
              <ListItem>One</ListItem>
              <ListItem>Two</ListItem>
            </List>
            <Text dir="ltr" style={{ textAlign: "left" }}>Last</Text>
          </TableCell>`);
    expect(await render(back.element)).toEqual(await render(design));
  });

  it("keeps a cell of blocks a table cell in an Email, where the builder's table draws it as it is: with no gap", () => {
    const cell = (gap?: number) =>
      toDesign(
        <Email>
          <Table>
            <TableRow>
              <TableCell style={{ gap }}>
                <Text>One</Text>
                <Text style={{ textAlign: "right" }}>Two</Text>
              </TableCell>
            </TableRow>
          </Table>
        </Email>
      );
    expect(contents(cell().design as any).map((tool) => tool.type)).toEqual(["table"]);
    expect(cell().report).toEqual([]);
    expect(contents(cell(8).design as any).map((tool) => tool.type)).toEqual(["html"]);
    expect(cell(8).report).toEqual([expect.stringContaining("a cell's gap between its blocks")]);
  });

  describe("spaced as the builder's editor draws them", () => {
    const list = (items: unknown[], tag = "ul") => ({ type: "extended-list", version: 1, format: "", indent: 0, direction: "ltr", listType: tag === "ul" ? "bullet" : "number", tag, start: 1, children: items.map((children, i) => ({ type: "extended-listitem", version: 1, format: "", indent: 0, direction: "ltr", value: i + 1, children })) });
    const link = { type: "extended-link", version: 1, format: "", indent: 0, direction: "ltr", url: "https://x.test", target: "_blank", rel: null, children: [T("cl")] };
    const heading = (tag: string, children: unknown[]) => ({ type: "extended-heading", version: 1, tag, format: "", indent: 0, direction: "ltr", children });
    const P1 = P([T("P1")]);
    const bullets = list([[T("cell item")]]);
    /** A table of one row of these cells, with these values of its own. */
    const tableOf = (textJsons: string[], values: object = {}) => {
      const tool = toolOf("table");
      const [first] = tool.values.table.rows;
      Object.assign(tool.values, values);
      tool.values.table.rows = [{ ...first, cells: textJsons.map((textJson) => ({ ...first.cells[0], textJson, text: undefined })) }];
      return tool;
    };
    const kinds: Record<string, { cells: string[]; values?: object }> = {
      "two paragraphs, one centered, beside a list and a paragraph": { cells: [json(P1, P([T("P2")], "center")), json(bullets, P([link]))] },
      "a list alone": { cells: [json(bullets)] },
      "a list between paragraphs": { cells: [json(P1, bullets, P([link]))] },
      "a list in a list, and a numbered one after it": { cells: [json(list([[T("One")], [list([[T("In it")]])], [T("Two")]]), list([[T("First")]], "ol"))] },
      "a heading, a list and a paragraph": { cells: [json(heading("h4", [T("Title")]), bullets), json(heading("h3", [T("Title")]), P1)] },
      "at the table's own size and padding": { cells: [json(bullets, P1), json(heading("h2", [T("Title")]))], values: { contentFontSize: "14px", contentPadding: "7px 9px" } },
    };
    for (const displayMode of ["email", "web", "document"] as const) {
      it.each(Object.entries(kinds))(`is the builder's table again, as it was, in ${displayMode} mode: %s`, async (_, { cells: textJsons, values }) => {
        const tool = tableOf(textJsons, values);
        const opened = fromDesign(holding(tool), { displayMode });
        expect(opened.report).toEqual([]);
        const saved = toDesign(opened.element);
        // (What a Document's page says isn't the table's.)
        expect(saved.report.filter((line) => !line.startsWith("root: the page"))).toEqual([]);
        const [kept, ...others] = contents(saved.design as any);
        expect([kept.type, others]).toEqual(["table", []]);
        // The builder draws each cell as it did: the same paragraphs, lists and headings in the same padding, with none of the space it draws itself added.
        const made = kept.values.table.rows[0].cells;
        const blocksOf = (textJson: string) => JSON.parse(textJson).root.children.map((node: any) => [node.type, node.tag, node.children.length]);
        expect(made.map((cell: any) => [blocksOf(cell.textJson), cell.padding])).toEqual(textJsons.map((textJson) => [blocksOf(textJson), undefined]));
        expect(sides(kept.values.contentPadding)).toEqual(sides(tool.values.contentPadding));
        // Opened again, it's the same design, sent the same, and saved the same.
        const again = fromDesign(saved.design, { displayMode });
        expect(again.report).toEqual([]);
        expect(again.code).toBe(opened.code);
        expect(await render(again.element as ReactElement)).toEqual(await render(opened.element as ReactElement));
        expect(toDesign(again.element).design).toEqual(saved.design);
      });
    }

    it("in a header too, whose words are at the page's line height", () => {
      const tool = tableOf([json(P1)]);
      const [row] = tool.values.table.rows;
      tool.values.enableHeader = true;
      tool.values.table.headers = [{ ...row, cells: [{ ...row.cells[0], textJson: json(bullets) }] }];
      const opened = fromDesign(holding(tool));
      const saved = toDesign(opened.element);
      expect([opened.report, saved.report, contents(saved.design as any).map(({ type }) => type)]).toEqual([[], [], ["table"]]);
      expect(fromDesign(saved.design).code).toBe(opened.code);
    });

    it("only where every space is the editor's: any other is kept, the table an HTML block, or said", () => {
      const NONE = "none of its own";
      const indented = (indent: number | typeof NONE) => (indent === NONE ? {} : { indent });
      const save = (cell: { gap?: number; padding?: number | number[]; fontSize?: number; lineHeight?: number }, indent: number | typeof NONE, inner = indent) => {
        const content = (
          <Table>
            <TableRow>
              <TableCell style={cell as object}>
                <List style={indented(indent)}>
                  <ListItem>One<List style={indented(inner)}><ListItem>In it</ListItem></List></ListItem>
                </List>
                <Text>After</Text>
              </TableCell>
            </TableRow>
          </Table>
        );
        const { design, report } = toDesign(<Email>{content}</Email>);
        const [tool] = contents(design as any);
        const said = toDesign(<Document margin={96}>{content}</Document>).report.map((line) => /the builder's text holds no (.*): left out/.exec(line)?.[1]);
        return { type: tool.type, why: /as it is \((.*)\): it's/.exec(report.join())?.[1], said: said[0], cell: tool.values.table?.rows[0].cells[0] };
      };
      // As the editor draws it: the space above the list is in the cell's padding, which is written without it.
      expect(save({ gap: 16, padding: [20, 8, 20, 8] }, 40)).toMatchObject({ type: "table", why: undefined, said: undefined, cell: { padding: "4px 8px 20px" } });
      expect(save({ gap: 16, padding: [20, 8, 20, 8] }, 40).cell).not.toHaveProperty("gap");
      const [indent, gap, styles] = ["a List's indent in a table cell", "a cell's gap between its blocks", "the text styles of a list in a table cell that aren't its cell's fields"];
      // A gap, an indent or a padding that isn't what the editor draws.
      expect(save({ gap: 15, padding: 20 }, 40)).toMatchObject({ type: "html", why: `${indent}; ${gap}`, said: indent });
      expect(save({ gap: 16, padding: 15 }, 40)).toMatchObject({ type: "html", why: `${indent}; ${gap}`, said: indent });
      expect(save({ gap: 16, padding: 20 }, 32, 40)).toMatchObject({ type: "html", why: `${indent}; ${gap}`, said: indent });
      expect(save({ gap: 16, padding: 20 }, 40, NONE)).toMatchObject({ type: "html", why: `${indent}; ${gap}`, said: indent });
      expect(save({ padding: 20 }, NONE, 40)).toMatchObject({ type: "html", why: indent, said: indent });
      // Elements' own indent and no gap, as before: a hidden property says so.
      expect(save({ padding: 20 }, NONE)).toMatchObject({ type: "table", why: undefined, said: undefined, cell: { gap: "0px", padding: "20px" } });
      expect(save({ padding: 20 }, 24, NONE)).toMatchObject({ type: "table", cell: { gap: "0px" } });
      // A size or a line height of the cell's own, which its list has no place for in the builder's rich text.
      expect(save({ fontSize: 20 }, NONE)).toMatchObject({ type: "html", why: styles, said: styles });
      expect(save({ lineHeight: 2 }, NONE)).toMatchObject({ type: "html", why: styles, said: styles });
    });
  });

  it("says what of a block in a cell its rich text can't hold", () => {
    const { report } = toDesign(
      <Email>
        <Table>
          <TableRow>
            <TableCell style={{ fontWeight: 700 }}>
              <Text style={{ padding: 4 }}>Padded</Text>
              <List style={{ indent: 32 }}>
                <ListItem>One</ListItem>
              </List>
            </TableCell>
          </TableRow>
        </Table>
      </Email>
    );
    expect(report.join("\n")).toMatch(/a Text's padding in a table cell/);
    expect(report.join("\n")).toMatch(/a List's indent in a table cell/);
    expect(report.join("\n")).toMatch(/the text styles of a list in a table cell/);
  });
});
