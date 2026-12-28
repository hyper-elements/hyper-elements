import { flowPage } from "../src/pdf/flow";
import type { Block, Page } from "../src/pdf/model";
import type { MeasuredBlock } from "../src/plan";

describe("flowPage", () => {
  it("plans Rows deep in one another in time that doesn't double with each: what's too tall in padded ones, read a few times a Row", () => {
    let reads = 0;
    let block: Block = { path: "image", kind: "image", src: "test", style: { width: 40, height: 900 } };
    const blocks: MeasuredBlock[] = [
      {
        path: "image",
        x: 0,
        y: 0,
        width: 40,
        get height() {
          reads++;
          return 900;
        },
      },
    ];
    let height = 900;
    for (let i = 0; i < 20; i++) {
      const paddingBottom = 1 + (i % 3);
      block = { path: `row${i}`, kind: "box", splits: "columns", style: { flexDirection: "row", width: 100, paddingBottom }, children: [block] };
      height += paddingBottom;
      blocks.push({ path: `row${i}`, x: 0, y: 0, width: 100, height });
    }
    const page: Page = { width: 200, height: 800, contentHeight: 700, background: "#ffffff", margin: { left: 50, top: 50, right: 50, bottom: 50 }, content: [block] };
    expect(flowPage(page, { room: { top: 0, bottom: 700 }, blocks }, 0)).toHaveLength(1);
    expect(reads).toBeLessThan(2000);
  });
});
