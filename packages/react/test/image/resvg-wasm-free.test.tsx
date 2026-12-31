/**
 * Drawing with resvg's WebAssembly build (/image/browser's), here in Node: every renderer, box and image it makes is
 * let go of (free()) once it's read, or its memory stays taken until the page closes, growing as a design is edited
 * and drawn again. Its Node addon has no free(), and the same code draws with it.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Canvas, Circle, Column, Image, Svg, Text } from "@hyper-elements/react";
import { renderImage } from "../../src/image";
import { loadResvg } from "../../src/image/browser/resvg";

// What resvg makes, each with whether it was let go of.
const { made } = vi.hoisted(() => ({ made: new Map<object, boolean>() }));

vi.mock("@resvg/resvg-js", async () => {
  const { Resvg } = await import("../../src/image/browser/resvg");
  const kept = <T extends object | undefined>(value: T): T => {
    if (!value) return value;
    const own = value as unknown as { free(): void };
    const free = own.free.bind(own);
    own.free = () => {
      made.set(own, true);
      free();
    };
    made.set(own, false);
    return value;
  };
  class Counted extends Resvg {
    constructor(...args: ConstructorParameters<typeof Resvg>) {
      super(...args);
      kept(this);
    }
    override getBBox() {
      return kept(super.getBBox());
    }
    override render() {
      return kept(super.render());
    }
  }
  return { Resvg: Counted };
});

const require = createRequire(import.meta.url);
const WASM = readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm"));
const FONT = readFileSync(join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const fonts = [{ family: "Liberation Sans", src: FONT }];
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));

describe("drawing with resvg's WebAssembly build", () => {
  beforeAll(() => loadResvg(WASM));
  beforeEach(() => made.clear());

  const leftOver = () => [...made.values()].filter((freed) => !freed).length;

  it("lets go of each renderer, box and image it makes, for a card", async () => {
    const card = (
      <Canvas width={300} height={120} style={{ fontFamily: "Liberation Sans", backgroundColor: "#1e1b4b", color: "#fde68a", padding: 20 }}>
        <Text style={{ fontSize: 28 }}>Launch night</Text>
      </Canvas>
    );
    await renderImage(card, { fonts });
    // A renderer, the box around what it draws, and its image.
    expect(made.size).toBe(3);
    expect(leftOver()).toBe(0);
  });

  it("and for each part it measures: a see-through shape in a drawing, content far past the edge", async () => {
    const src = { src: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`, width: 600, height: 300 };
    const far = (
      <Canvas width={600} height={250} style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
        <Svg width={40} height={40}>
          <Circle cx={20} cy={20} r={16} style={{ fill: "#fde68a", opacity: 0.5 }} />
          <Circle cx={400} cy={20} r={16} style={{ fill: "#fde68a", opacity: 0.5 }} />
        </Svg>
        <Image src={src} alt="" />
        <Image src={src} alt="" />
        <Column style={{ height: 100, backgroundColor: "#cc0000" }} />
        <Text>Far below</Text>
      </Canvas>
    );
    await renderImage(far, { fonts });
    // The drawing's two shapes, each part of the canvas, and the canvas twice (as it is, and without what's far).
    expect(made.size).toBeGreaterThan(10);
    expect(leftOver()).toBe(0);
  });
});
