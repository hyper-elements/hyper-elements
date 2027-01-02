/**
 * A design with errors: validate() goes on past each one, finding what every stage finds, and render() returns every
 * diagnostic validate() gives. With `errors: "omit"`, render() writes the design without each element that has an
 * error, and says what it left out.
 */
import React, { type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { Canvas, Column, defineElement, Document, Email, Heading, Html, Image, Layer, Page, render, Row, Section, snapshot, Table, TableCell, TableRow, Text, token, validate, type Diagnostic } from "./index";
import { template } from "../template";
import { gallery } from "./examples/gallery";
import { stress } from "./examples/stress";

const Broken = defineElement({
  type: "acme.Broken",
  label: "Broken",
  props: {},
  render: () => {
    throw new Error("boom");
  },
});

const picture = <Canvas width={40} height={40} alt="Red" style={{ backgroundColor: "#ff0000" }} />;
const unknownProp = { nope: 1 } as object;

/** A Page with an error in each of three stages: reading (a prop), expanding (a render that throws), and layout (a warning). */
const design = (
  <Page>
    <Section>
      <Text {...unknownProp}>Left out</Text>
      <Text>Kept</Text>
      <Broken />
      <Row>
        <Column>
          <Image src="https://example.com/a.png" alt="" style={{ width: 9999 }} />
        </Column>
      </Row>
    </Section>
  </Page>
);

/** The same Page as its author would write it without what has errors: what render() leaves out writes this. */
const without = (
  <Page>
    <Section>
      <Text>Kept</Text>
      <Row>
        <Column>
          <Image src="https://example.com/a.png" alt="" style={{ width: 9999 }} />
        </Column>
      </Row>
    </Section>
  </Page>
);

const brief = (list: Diagnostic[]) => list.map((d) => [d.severity, d.code, d.path]);
const thrown = async (promise: Promise<unknown>): Promise<Diagnostic[]> => {
  try {
    await promise;
  } catch (error) {
    return (error as { diagnostics: Diagnostic[] }).diagnostics;
  }
  throw new Error("expected it to reject");
};

describe("a design with errors", () => {
  it("validate() goes on past each error, finding what every stage finds", () => {
    expect(brief(validate(design).diagnostics)).toEqual([
      ["error", "prop/unknown", "root.children[0].children[0].props.nope"],
      ["error", "custom/render", "root.children[0].children[2]"],
      ["warning", "layout/overflow", "root.children[0].children[3].children[0].children[0]"],
    ]);
  });

  it("render() refuses it, with every problem validate() finds", async () => {
    expect(await thrown(render(design))).toEqual(validate(design).diagnostics);
  });

  it("render() with errors: \"omit\" writes it without each element that has an error, and lists them", async () => {
    const result = await render(design, { errors: "omit" });
    expect(result.omitted).toEqual([
      { path: "root.children[0].children[0]", type: "Text", cause: { code: "prop/unknown", path: "root.children[0].children[0].props.nope" } },
      { path: "root.children[0].children[2]", type: "acme.Broken", cause: { code: "custom/render", path: "root.children[0].children[2]" } },
    ]);
    expect(result.html).toContain("Kept");
    expect(result.html).not.toContain("Left out");
    // What it wrote is the design without them: the same HTML.
    expect(result.html).toBe((await render(without)).html);
    expect(result.text).toBe((await render(without)).text);
    // Every problem is said, at the paths the design has: leaving an element out moves no other's.
    expect(result.diagnostics).toEqual(expect.arrayContaining(validate(design).diagnostics));
    expect(brief(result.diagnostics)).toContainEqual(["warning", "layout/overflow", "root.children[0].children[3].children[0].children[0]"]);
  });

  it("omits an element's id with it", async () => {
    const result = await render(
      <Email>
        <Text id="gone" {...unknownProp}>
          A
        </Text>
        <Text id="here">B</Text>
      </Email>,
      { errors: "omit" }
    );
    expect(result.omitted).toEqual([{ path: "root.children[0]", type: "Text", id: "gone", cause: { code: "prop/unknown", path: "root.children[0].props.nope" } }]);
    expect(result.html).toContain('id="here"');
    expect(result.html).not.toContain('id="gone"');
  });

  it("leaves out only a value on the root (as reading it does): the root is never left out", async () => {
    const root = (
      <Email style={{ ...({ nope: 1 } as object) }}>
        <Text>Hello</Text>
      </Email>
    );
    expect(brief(validate(root).diagnostics).filter(([severity]) => severity === "error")).toEqual([["error", "style/unknown", "root.style.nope"]]);
    const result = await render(root, { errors: "omit" });
    expect(result.omitted).toEqual([]);
    expect(result.html).toContain("Hello");
    expect(brief(result.diagnostics)).toContainEqual(["error", "style/unknown", "root.style.nope"]);
    await expect(render(root)).rejects.toThrow(/style\/unknown/);
  });

  it("says what follows from leaving an element out, with the error that did", async () => {
    // An email Layer's Image is as wide as the Layer: this one isn't, so it's left out, and the Layer has a Column alone.
    const layered = (
      <Email>
        <Layer>
          <Image src={{ src: "https://example.com/hero.jpg", width: 600, height: 300 }} alt="" style={{ width: 200 }} />
          <Column>
            <Heading>Over it</Heading>
          </Column>
        </Layer>
      </Email>
    );
    const { diagnostics } = validate(layered);
    const caused = diagnostics.filter((d) => d.cause);
    expect(caused.length).toBeGreaterThan(0);
    // Each cause is in the same list.
    for (const d of caused) expect(diagnostics.some((other) => other.code === d.cause!.code && other.path === d.cause!.path && !other.cause)).toBe(true);
    expect(caused[0]).toMatchObject({ code: "email/layer", path: "root.children[0]", cause: { code: "email/layer", path: "root.children[0].children[0].style.width" } });
    const result = await render(layered, { errors: "omit" });
    expect(result.omitted.map((o) => o.path)).toEqual(["root.children[0].children[0]", "root.children[0]"]);
    expect(result.omitted[1].cause).toEqual(caused[0].cause && { code: caused[0].code, path: caused[0].path });
    expect(result.html).not.toContain("Over it");
  });

  it("leaves out only the text where an element goes, and goes on checking", async () => {
    const stray = (more?: React.ReactNode) => (
      <Page>
        <Section>
          oops<Text>OK</Text>
          {more}
        </Section>
      </Page>
    );
    const text = ["error", "children/text-not-allowed", "root.children[0].children[0]"];
    const alone = await render(stray(), { errors: "omit" });
    expect(brief(alone.diagnostics)).toEqual([text]);
    expect(alone.omitted).toEqual([]);
    expect(alone.html).toBe((await render(<Page><Section><Text>OK</Text></Section></Page>)).html);
    // What's wrong past it is found.
    const { diagnostics, omitted } = await render(stray(<Broken />), { errors: "omit" });
    expect(brief(diagnostics)).toEqual([text, ["error", "custom/render", "root.children[0].children[2]"]]);
    expect(omitted!.map((o) => o.type)).toEqual(["acme.Broken"]);
    expect(await thrown(render(stray(<Broken />)))).toEqual(diagnostics);
    // In what a custom element renders, the same: it's drawn without the text.
    const Card = defineElement({ type: "acme.Card", label: "Card", props: {}, render: () => <Section>oops<Text>Card</Text></Section>, placement: "section" });
    const card = await render(<Page><Card /></Page>, { errors: "omit" });
    expect(brief(card.diagnostics)).toEqual([["error", "children/text-not-allowed", "root.children[0](acme.Card).children[0]"]]);
    expect([card.omitted, card.html.includes("Card")]).toEqual([[], true]);
  });

  it("says what follows at a later stage too: an email Layer whose Image has a wrong prop", async () => {
    const { diagnostics, omitted } = await render(
      <Email>
        <Layer>
          <Image src={{ src: "https://example.com/hero.jpg", width: 600, height: 300 }} alt="" {...unknownProp} />
          <Column>
            <Heading>Over it</Heading>
          </Column>
        </Layer>
      </Email>,
      { errors: "omit" }
    );
    const cause = { code: "prop/unknown", path: "root.children[0].children[0].props.nope" };
    expect(diagnostics.filter((d) => d.severity === "error")).toMatchObject([cause, { code: "email/layer", path: "root.children[0]", cause }]);
    expect(omitted!.map((o) => o.path)).toEqual(["root.children[0].children[0]", "root.children[0]"]);
  });

  it("takes errors: \"throw\" or \"omit\", and nothing else", async () => {
    await expect(render(without, { errors: "throw" })).resolves.toMatchObject({ html: expect.any(String) });
    await expect(render(without, { errors: "skip" as never })).rejects.toThrow(/render\/errors/);
  });

  it("still throws where nothing can be written: no root", async () => {
    await expect(render(<>{null}</>, { errors: "omit" })).rejects.toThrow(/jsx\/root/);
  });

  it("rejects a template whole where assets.url gives a bad address, its place said", async () => {
    const Offer = template({ id: "acme.Offer", version: "1.0.0", label: "Offer", root: "Email", fields: {}, example: {}, render: () => <Email>{picture}</Email> });
    const assets = { url: () => "https:/cdn.example.com/a.png" };
    const error = await render(<Offer />, { errors: "omit", assets }).then(() => undefined, (e: { diagnostics: Diagnostic[] }) => e);
    expect(error?.diagnostics.map((d) => [d.code, d.location])).toEqual([["render/assets", { indexes: [0] }]]);
    // One that's no template is written without it.
    expect((await render(<Email>{picture}</Email>, { errors: "omit", assets })).omitted).toMatchObject([{ path: "root.children[0]", type: "Canvas" }]);
  });

  it("asks assets.url on the caller's own assets, as a class's", async () => {
    class Host {
      prefix = "https://cdn.example.com/";
      url(asked: { width: number }) {
        return `${this.prefix}${asked.width}.png`;
      }
    }
    expect((await render(<Email>{picture}</Email>, { assets: new Host() })).html).toContain('src="https://cdn.example.com/40.png"');
  });

  it("doesn't ask assets.url for a picture that's left out", async () => {
    const asked: string[] = [];
    const bad = <Canvas width={300} height={150} alt="" style={{ backgroundColor: "not-a-color" } as never} />;
    const { omitted, pictures } = await render(<Email>{bad}<Image src="https://example.com/a.png" alt="" style={{ width: 9999 }} /></Email>, { errors: "omit", assets: { url: ({ path }) => (asked.push(path), "https://cdn.example.com/a.png") } });
    expect([omitted?.map(({ path }) => path), pictures, asked]).toEqual([["root.children[0]"], undefined, []]);
  });

  it("says where a picture that can't be drawn is", async () => {
    const draw = { draw: () => Promise.reject(new Error("no fonts")), key: "k", suffix: "2x", extension: "png", contentType: "image/png" } as never;
    const error = await render(<Email>{picture}</Email>, { assets: { url: () => "https://cdn.example.com/a.png", draw } }).then(() => undefined, (e: { diagnostics: Diagnostic[] }) => e);
    expect(error?.diagnostics.map((d) => [d.code, d.location])).toEqual([["email/canvas-draw", { indexes: [0] }]]);
  });

  it("gives a refused plugin no cause, whatever else is wrong", () => {
    const { diagnostics } = validate(<Page><Text>Hello <b>you</b></Text></Page>, { plugins: [{ name: "x" } as never] });
    const plugin = diagnostics.filter((d) => d.code.startsWith("plugin/"));
    expect(plugin).toHaveLength(1);
    expect(plugin[0]).not.toHaveProperty("cause");
  });

  it("locates a display condition", () => {
    const { diagnostics } = validate(<Page><Text displayCondition={{ before: "{{#vip}}", after: "{{/vip}}" }}>VIP</Text></Page>);
    expect(diagnostics.find((d) => d.code === "displayCondition/not-written")?.location).toEqual({ indexes: [0], key: "displayCondition" });
  });

  it("reads a snapshot the same way", async () => {
    const captured = snapshot(design);
    expect(validate(captured).diagnostics).toEqual(validate(design).diagnostics);
    expect((await render(captured, { errors: "omit" })).html).toBe((await render(design, { errors: "omit" })).html);
  });
});

describe("one call for output and every diagnostic", () => {
  it("render() returns what validate() finds, a Document's PDF problems too", async () => {
    const doc = (
      <Document>
        <Document.Page>
          <Html html="<p>hi</p>" />
        </Document.Page>
      </Document>
    );
    expect(brief(validate(doc).diagnostics)).toEqual([["warning", "pdf/unsupported", "root.children[0].children[0]"]]);
    expect((await render(doc)).diagnostics).toEqual(expect.arrayContaining(validate(doc).diagnostics));
  });

  const corpus: Array<[string, ReactElement]> = [
    ...Object.entries(gallery).map(([name, template]): [string, ReactElement] => [`gallery ${name}`, template]),
    ...Object.entries(stress).flatMap(([name, entry]): Array<[string, ReactElement]> =>
      entry.roots === "screen"
        ? [
            [`stress ${name} as an Email`, entry.template(Email)],
            [`stress ${name} as a Page`, entry.template(Page)],
          ]
        : [[`stress ${name}`, entry.template]]
    ),
  ];

  it.each(corpus)("%s: render() gives every diagnostic validate() gives, in its order", async (_, template) => {
    const validated = validate(template).diagnostics;
    const rendered = (await render(template)).diagnostics;
    // validate()'s, then what only the written output shows.
    expect(rendered.slice(0, validated.length)).toEqual(validated);
  });
});

describe("what isn't an element's own error", () => {
  const codes = (found: readonly Diagnostic[]) => found.filter((d) => d.severity === "error").map((d) => [d.code, d.path]);
  const wrongColor = { color: "not a color" } as object;

  it("text beside a TableCell's blocks is left out alone, and the rest is checked and drawn", async () => {
    const mixed = (
      <Email>
        <Table>
          <TableRow>
            <TableCell>
              Stray
              <Text>Keep</Text>
            </TableCell>
          </TableRow>
        </Table>
        <Text style={wrongColor}>Wrong</Text>
        <Text>Good</Text>
      </Email>
    );
    const stray = ["children/text-not-allowed", "root.children[0].children[0].children[0].children[0]"];
    expect(codes(validate(mixed).diagnostics)).toEqual([stray, ["style/invalid", "root.children[1].style.color"]]);
    const { text, omitted } = await render(mixed, { errors: "omit" });
    expect(text).toBe("Keep\n\nGood");
    expect(omitted!.map(({ path }) => path)).toEqual(["root.children[1]"]);
  });

  it("a snapshot is read past a wrong value on its root and HTML where an element goes, as the design is", async () => {
    for (const given of [
      <Email style={{ color: () => "red" } as object}>
        <Text style={wrongColor}>Wrong</Text>
        <Text>Good</Text>
      </Email>,
      <Page>
        <div>Stray</div>
        <Text style={wrongColor}>Wrong</Text>
        <Text>Good</Text>
      </Page>,
    ]) {
      const snap = snapshot(given);
      expect(codes(validate(snap).diagnostics).map(([, path]) => path)).toEqual(codes(validate(given).diagnostics).map(([, path]) => path));
      expect(codes(validate(snap).diagnostics)).toHaveLength(2);
      const written = await render(snap, { errors: "omit" });
      expect(written.text).toBe("Good");
      expect(written.omitted).toEqual((await render(given, { errors: "omit" })).omitted);
      await expect(render(snap)).rejects.toThrow("2 errors");
    }
  });

  it("a box of the root's with a side a snapshot can't hold is left out whole, as the design's is", async () => {
    const themed = (theme: object, props: object = {}) => (
      <Email theme={theme as never}>
        <Heading level={2}>Head</Heading>
        <Text {...props}>Invoice</Text>
      </Email>
    );
    for (const wrong of [NaN, () => 1] as never[]) {
      for (const given of [
        <Document margin={{ top: wrong, left: 20 }}>
          <Text>Invoice</Text>
        </Document>,
        <Canvas width={200} height={100} alt="" style={{ padding: { top: wrong, left: 20 } }}>
          <Text>Invoice</Text>
        </Canvas>,
        // Each of a root's own styles is its own, and a border or a font is one value.
        <Page style={{ width: wrong, color: "#123456" } as never}>
          <Text>Invoice</Text>
        </Page>,
        <Email fonts={[{ family: "Inter", src: "https://example.com/inter.woff2", weight: wrong }]}>
          <Text>Invoice</Text>
        </Email>,
        themed({ elements: { Text: { border: { width: wrong, style: "dashed", color: "#ff0000" } } } }),
        themed({ elements: { Text: { borderRadius: { topLeft: wrong, bottomRight: 20 }, backgroundColor: "#eeeeee" } } }),
        <Page style={{ gap: 96, mobile: { gap: 8, fontSize: wrong } }}>
          <Text>A</Text>
          <Text>B</Text>
        </Page>,
        themed({ fonts: { brand: { family: "Georgia, serif", display: wrong } } }, { style: { fontFamily: token("fonts.brand.family") } }),
        // Variants, named styles and a prop's values are each their own, whatever they're called.
        themed({ elements: { Text: { variants: { left: { color: "#123456" }, right: { color: wrong } } } } }, { variant: "left" }),
        themed({ styles: { top: { color: wrong }, "bottom-left": { color: "#123456", padding: { top: wrong, left: 4 } } } }, { style: { apply: ["bottom-left"] } }),
        themed({ elements: { Heading: { by: { level: { 1: { color: wrong }, 2: { color: "#123456", fontSize: 31 } } } } } }),
        themed({ elements: { Text: { padding: { top: wrong, left: 33 }, color: "#123456" } } }),
        themed({ elements: { Text: { mobile: { padding: { top: wrong, left: 33 }, fontSize: 11 } } } }),
      ]) {
        expect((await render(snapshot(given), { errors: "omit" })).html).toBe((await render(given, { errors: "omit" })).html);
      }
      // (Corners, and groups that would be a token without what's wrong in them, alone and over the theme's own.)
      for (const card of [{ topLeft: wrong, bottomRight: 20 }, { topLeft: wrong }, { topLeft: 8, bottom: wrong }, { small: wrong }, { $token: "radii.pill", x: wrong }]) {
        for (const theme of [{ radii: { card } }, { radii: { card: 8, pill: 4 }, formats: { email: { radii: { card } } } }]) {
          const given = themed(theme, { style: { borderRadius: token("radii.card") } });
          expect((await render(snapshot(given), { errors: "omit" })).html).toBe((await render(given, { errors: "omit" })).html);
        }
      }
      // (One beside a group's `$token`, which is no token there, is kept.)
      for (const colors of [{ other: "#000000", brand: { $token: "colors.other", primary: "#123456", bad: wrong } }, { $token: "colors.a", brand: { primary: "#123456", bad: wrong } }]) {
        const given = themed({ colors }, { style: { color: token("colors.brand.primary") } });
        const { html } = await render(snapshot(given), { errors: "omit" });
        expect(html).toContain("#123456");
        expect(html).toBe((await render(given, { errors: "omit" })).html);
      }
      // A theme's tokens are each their own, whatever they're called.
      const tokens = snapshot(
        <Email theme={{ spacing: { top: wrong, left: 33 } }}>
          <Text style={{ padding: { left: token("spacing.left") } }}>Invoice</Text>
        </Email>
      );
      expect(codes(validate(tokens).diagnostics)).toEqual([["jsx/value", "root.theme.spacing.top"]]);
    }
  });

  it("a theme with long names nested past the limit is read in a moment", () => {
    const chain = (): object => {
      let deep: object = { a: 1 };
      for (let i = 0; i < 70; i++) deep = { g: deep };
      return deep;
    };
    // One name with its group's in it many times, and one that's long, each over many values past the limit.
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, chain()]));
    for (const group of ["radii", "fonts", "colors", "styles", "elements"]) {
      const theme = { [group]: { [`x${`.${group}.`.repeat(10_000)}`]: many, ["a".repeat(80_000)]: many } } as never;
      const from = process.cpuUsage();
      snapshot(<Email theme={theme}><Text>x</Text></Email>);
      const { user, system } = process.cpuUsage(from);
      // Matching each value's path with an expression took seconds or more. A name `elements` doesn't have is compared
      // with each it has, which on a slow machine, with coverage, takes over a second for these.
      expect((user + system) / 1000, group).toBeLessThan(group === "elements" ? 3000 : 1000);
    }
  }, 30_000);

  it("a token that refers to a broken one is said once, with its cause, where the theme has another root's format", () => {
    const theme = { colors: { a: "zzz", b: token("colors.a") }, formats: { page: { colors: { c: "#ffffff" } } } } as never;
    const found = validate(<Email theme={theme}><Text>Hi</Text></Email>).diagnostics.filter((d) => d.severity === "error");
    expect(found.map(({ path, cause }) => [path, cause?.path])).toEqual([["root.theme.colors.a", undefined], ["root.theme.colors.b", "root.theme.colors.a"]]);
  });
});
