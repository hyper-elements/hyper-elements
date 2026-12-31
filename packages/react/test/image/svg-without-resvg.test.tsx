/**
 * An SVG is Satori's alone: resvg only makes a PNG of it. So a page that shows a Canvas as SVG needs no resvg (the
 * website's Open Graph image generator never loads its WebAssembly), and neither does measuring one.
 */
import { Canvas, Circle, G, Heading, Layer, Rect, Svg } from "@hyper-elements/react";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { layoutImage, renderImage } from "../../src/image";

// resvg as its WebAssembly build is before its module is loaded: making a renderer throws.
vi.mock("@resvg/resvg-js", () => ({
  Resvg: class {
    constructor() {
      throw new Error("resvg isn't loaded");
    }
  },
}));

const require = createRequire(import.meta.url);
const FONT = readFileSync(join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const fonts = [{ family: "Liberation Sans", src: FONT }];

// See-through shapes, which a PNG's drawing measures with resvg: on the drawing, in a group, and wholly outside it.
const card = (
  <Canvas width={300} height={120} style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
    <Layer style={{ height: 120 }}>
      <Svg width={300} height={120}>
        <Circle cx={20} cy={20} r={4} style={{ fill: "#4f46e5", opacity: 0.35 }} />
        <G transform="translate(10 0)">
          <Circle cx={40} cy={20} r={5} style={{ fill: "#4f46e5", opacity: 0.35 }} />
        </G>
        <Rect x={900} y={0} width={10} height={10} style={{ fill: "#4f46e5", opacity: 0.35 }} />
      </Svg>
      <Heading level={1} fit={{ sizes: [40, 30, 20] }}>
        Launch night
      </Heading>
    </Layer>
  </Canvas>
);

describe("without resvg", () => {
  it("draws a Canvas with see-through shapes as SVG, every shape in it", async () => {
    const svg = new TextDecoder().decode((await renderImage(card, { fonts, format: "svg" })).image);
    // Satori writes a drawing as an image of its own, its markup in the address.
    const drawing = decodeURIComponent(svg);
    expect(drawing).toContain('r="4"');
    expect(drawing).toContain('r="5"');
    expect(drawing).toContain('x="900"');
  });

  it("measures it", async () => {
    expect((await layoutImage(card, { fonts })).fits[0]?.chosen).toBe(40);
  });

  it("can't make a PNG of it (the control)", async () => {
    await expect(renderImage(card, { fonts })).rejects.toThrow("resvg isn't loaded");
  });
});
