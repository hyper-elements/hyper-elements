/**
 * A page's SVG (a paginator's `svg`): each box's border and each image drawn where the PDF has them. Its text is checked
 * beside the tests of what draws it (pdf.test.tsx, flow.test.tsx), and the whole page against Chromium in browser/.
 */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Column, Document, Image, Layer, Section, Text } from "@hyper-elements/react";
import type { ReactElement } from "react";
import { createPaginator, renderPdf } from "../../src/pdf";
import { dashes, images } from "./operators";
import { png } from "./png";

type Attributes = Record<string, string>;

/** The elements with these names in the first page's SVG, in order: each one's attributes. */
async function drawn(design: ReactElement, ...names: string[]) {
  const { svg, layout } = (await createPaginator()).paginate(design, { layout: true, svg: true });
  const elements = [...svg![0]!.matchAll(/<(\w+)((?: [\w:-]+="[^"]*")*)\/?>/g)]
    .filter(([, name]) => names.includes(name))
    .map(([, name, attributes]): [string, Attributes] => [name, Object.fromEntries([...attributes.matchAll(/ ([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))]);
  // A block's box, in points as the SVG is.
  const box = (id: string) => {
    const { x, y, width, height } = layout!.nodes.find((node) => node.id === id)!;
    return { x: x * 0.75, y: y * 0.75, width: width * 0.75, height: height * 0.75 };
  };
  return { elements, box };
}

const side = (width: number, color: string, style: "solid" | "dashed" | "dotted" = "solid") => ({ width, color, style });

describe("a page's SVG", () => {
  it("draws a solid border that's the same on every side as one line inside its box", async () => {
    const same = side(4, "#2563eb");
    const { elements, box } = await drawn(
      <Document>
        <Section id="box" style={{ padding: 12, border: { top: same, right: same, bottom: same, left: same } }}>
          <Text>In a box</Text>
        </Section>
      </Document>,
      "rect"
    );
    const stroked = elements.filter(([, { stroke }]) => stroke);
    expect(stroked).toHaveLength(1);
    const [[, line]] = stroked;
    expect(line).toMatchObject({ fill: "none", stroke: "#2563eb", "stroke-width": "3" });
    expect(line["stroke-dasharray"]).toBeUndefined();
    // Its middle is half its width inside the box's edges.
    const { x, y, width, height } = box("box");
    expect(Number(line.x)).toBeCloseTo(x + 1.5, 1);
    expect(Number(line.y)).toBeCloseTo(y + 1.5, 1);
    expect(Number(line.width)).toBeCloseTo(width - 3, 1);
    expect(Number(line.height)).toBeCloseTo(height - 3, 1);
  });

  it.each(["dashed", "dotted"] as const)("draws a %s border's dashes and gaps as long as the PDF's, each side's from its own start", async (style) => {
    const same = side(4, "#2563eb", style);
    const design = (borderRadius?: number) => (
      <Document>
        <Column id="box" style={{ padding: 12, borderRadius, border: { top: same, right: same, bottom: same, left: same } }}>
          <Text>In a box</Text>
        </Column>
      </Document>
    );
    const { pdf } = await renderPdf(design());
    const inPdf = await dashes(await (await getDocument({ data: pdf.slice(), verbosity: 0 }).promise).getPage(1));
    expect(inPdf).toHaveLength(4);
    const { elements, box } = await drawn(design(), "line");
    expect(elements.map(([, line]) => line["stroke-dasharray"].split(" ").map(Number))).toEqual(inPdf);
    // The top's start down the left side, a border's width of its first dash; each other's at its corner, around the box.
    expect(elements.map(([, line]) => line["stroke-dashoffset"])).toEqual(["3", undefined, undefined, undefined]);
    const { x, y, width, height } = box("box");
    const starts = elements.map(([, line]) => [Number(line.x1), Number(line.y1)]);
    [[x, y + 1.5], [x + width - 1.5, y], [x + width, y + height - 1.5], [x + 1.5, y + height]].forEach((corner, i) => corner.forEach((value, j) => expect(starts[i][j], `side ${i}`).toBeCloseTo(value, 1)));
    const round = (await drawn(design(16), "path")).elements.filter(([, { stroke }]) => stroke);
    expect(round.map(([, line]) => line["stroke-dasharray"].split(" ").map(Number))).toEqual([inPdf[0]]);
  });

  it("rounds a border with its box's corners, its middle's radius half its width less", async () => {
    const same = side(4, "#2563eb");
    const { elements, box } = await drawn(
      <Document>
        <Column id="box" style={{ padding: 12, backgroundColor: "#eeeeee", borderRadius: 16, border: { top: same, right: same, bottom: same, left: same } }}>
          <Text>In a box</Text>
        </Column>
      </Document>,
      "path"
    );
    const { x, y, width } = box("box");
    const [fill, line] = elements.map(([, attributes]) => attributes);
    expect(fill).toMatchObject({ fill: "#eeeeee" });
    expect(line).toMatchObject({ fill: "none", stroke: "#2563eb", "stroke-width": "3" });
    // Each outline starts after its top left corner, goes to its top right one, and turns it: 12 points, then 10.5.
    const start = (path: string) => /^M([\d.]+) ([\d.]+)H([\d.]+)A([\d.]+) ([\d.]+) /.exec(path)!.slice(1).map(Number);
    for (const [path, inset, radius] of [[fill.d, 0, 12], [line.d, 1.5, 10.5]] as const) {
      const [fromX, fromY, toX, ...radii] = start(path);
      expect(fromX).toBeCloseTo(x + inset + radius, 1);
      expect(fromY).toBeCloseTo(y + inset, 1);
      expect(toX).toBeCloseTo(x + width - inset - radius, 1);
      expect(radii).toEqual([radius, radius]);
    }
  });

  it("draws sides that differ each on its own, inside its edge of the box, and no side that isn't there", async () => {
    const { elements, box } = await drawn(
      <Document>
        <Section id="all" style={{ padding: 12, border: { top: side(8, "#111111"), right: side(4, "#222222", "dashed"), bottom: side(2, "#333333", "dotted"), left: side(4, "#444444") } }}>
          <Text>Four sides</Text>
        </Section>
        <Column id="two" style={{ padding: 12, border: { top: side(2, "#555555"), left: side(4, "#666666") } }}>
          <Text>Two sides</Text>
        </Column>
      </Document>,
      "line"
    );
    const lines = Object.fromEntries(elements.map(([, { stroke, ...line }]) => [stroke, line]));
    expect(Object.keys(lines).sort()).toEqual(["#111111", "#222222", "#333333", "#444444", "#555555", "#666666"]);
    const at = (color: string, width: number, [x1, y1, x2, y2]: number[], dashes?: string) => {
      const line = lines[color];
      expect([line["stroke-width"], line["stroke-dasharray"]], color).toEqual([String(width), dashes]);
      [line.x1, line.y1, line.x2, line.y2].forEach((value, i) => expect(Number(value), `${color} ${i}`).toBeCloseTo([x1, y1, x2, y2][i], 1));
    };
    const all = box("all");
    const [right, bottom] = [all.x + all.width, all.y + all.height];
    at("#111111", 6, [all.x, all.y + 3, right, all.y + 3]);
    at("#222222", 3, [right - 1.5, all.y, right - 1.5, bottom], "6 3.6");
    at("#333333", 1.5, [right, bottom - 0.75, all.x, bottom - 0.75], "1.5 1.8");
    at("#444444", 3, [all.x + 1.5, bottom, all.x + 1.5, all.y]);
    const two = box("two");
    at("#555555", 1.5, [two.x, two.y + 0.75, two.x + two.width, two.y + 0.75]);
    at("#666666", 3, [two.x + 1.5, two.y + two.height, two.x + 1.5, two.y]);
  });

  it.each([
    ["color", side(4, "#dc2626")],
    ["width", side(2, "#2563eb")],
    ["style", side(4, "#2563eb", "dashed")],
  ] as const)("draws each side on its own where one differs only in its %s", async (_, other) => {
    const same = side(4, "#2563eb");
    const { elements } = await drawn(
      <Document>
        <Section style={{ border: { top: same, right: same, bottom: other, left: same } }}>
          <Text>In a box</Text>
        </Section>
      </Document>,
      "rect",
      "line"
    );
    const lines = elements.filter(([, { stroke }]) => stroke);
    expect(lines.map(([name]) => name)).toEqual(["line", "line", "line", "line"]);
    const drawnAs = ({ width, color, style }: typeof other) => ({ stroke: color, "stroke-width": String(width * 0.75), "stroke-dasharray": style === "dashed" ? "6 3.6" : undefined });
    const sides = lines.map(([, line]) => ({ stroke: line.stroke, "stroke-width": line["stroke-width"], "stroke-dasharray": line["stroke-dasharray"] }));
    expect(sides.filter((found) => JSON.stringify(found) === JSON.stringify(drawnAs(other)))).toHaveLength(1);
    expect(sides.filter((found) => JSON.stringify(found) === JSON.stringify(drawnAs(same)))).toHaveLength(3);
  });

  it("draws each image with its file, where the PDF draws it: filling its box, cropped to it (a Layer's), or in a line of text", async () => {
    const wide = png(40, 10);
    const design = (
      <Document style={{ gap: 8 }}>
        <Image src={{ src: wide, width: 40, height: 10 }} alt="As its file" style={{ width: 200 }} />
        <Image src={{ src: wide, width: 40, height: 10 }} alt="Stretched" style={{ width: 100, height: 100 }} />
        <Layer style={{ width: 160, height: 90 }}>
          <Image src={{ src: wide, width: 40, height: 10 }} alt="Behind a Layer" />
          <Text>Over it</Text>
        </Layer>
        <Text>
          In a line <Image src={{ src: wide, width: 40, height: 10 }} alt="" />
        </Text>
      </Document>
    );
    const { elements } = await drawn(design, "image");
    expect(elements.map(([, image]) => image.preserveAspectRatio)).toEqual(["none", "none", "xMidYMid slice", "xMidYMax meet"]);
    expect(elements.every(([, image]) => image.href === wide)).toBe(true);
    const { pdf } = await renderPdf(design);
    const inPdf = await images(await (await getDocument({ data: pdf.slice(), verbosity: 0 }).promise).getPage(1));
    expect(inPdf).toHaveLength(elements.length);
    elements.forEach(([, image], i) => {
      const [x, y, width, height] = [image.x, image.y, image.width, image.height].map(Number);
      const file = inPdf[i];
      if (image.preserveAspectRatio === "none") {
        expect(x).toBeCloseTo(file.x, 1);
        expect(y).toBeCloseTo(file.y, 1);
        expect(width).toBeCloseTo(file.width, 1);
        expect(height).toBeCloseTo(file.height, 1);
        return;
      }
      // The file as the SVG fits it in its box (the larger or the smaller of the two scales): as large as in the PDF, in
      // the same place.
      const scale = image.preserveAspectRatio.endsWith("slice") ? Math.max(width / 40, height / 10) : Math.min(width / 40, height / 10);
      expect(scale * 40).toBeCloseTo(file.width, 1);
      expect(scale * 10).toBeCloseTo(file.height, 1);
      expect(x + (width - scale * 40) / 2).toBeCloseTo(file.x, 1);
      const below = height - scale * 10;
      expect(y + (image.preserveAspectRatio.includes("YMax") ? below : below / 2)).toBeCloseTo(file.y, 1);
    });
  });
});
