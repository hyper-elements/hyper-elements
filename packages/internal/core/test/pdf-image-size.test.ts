/** An image file's size read from its data URI as react-pdf reads it: its base64 as written, wrapped in lines or not. */
import { imageSize } from "../src/pdf/image-size";

// A PNG of one pixel, and a JPEG's header with a frame of 3 by 2 (its bytes from the start to the frame's size).
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const wrapped = (base64: string, width: number, end = "\n") => base64.match(new RegExp(`.{1,${width}}`, "g"))!.join(end);

describe("imageSize()", () => {
  it("reads a PNG's size whether its base64 is on one line or wrapped in lines, with any line ending", () => {
    expect(imageSize(`data:image/png;base64,${PNG}`)).toEqual({ width: 1, height: 1 });
    for (const [width, end] of [[56, "\n"], [76, "\r\n"], [64, "\n"], [4, " "], [13, "\n"]] as const) {
      expect(imageSize(`data:image/png;base64,${wrapped(PNG, width, end)}`), `${width} ${JSON.stringify(end)}`).toEqual({ width: 1, height: 1 });
      expect(imageSize(`data:image/png;base64,${wrapped(PNG, width, end)}\n`), `${width} ${JSON.stringify(end)}, a line break after`).toEqual({ width: 1, height: 1 });
    }
  });

  it("doesn't read a PNG cut short, wrapped or not: react-pdf leaves it out", () => {
    const cut = PNG.slice(0, 64);
    expect(imageSize(`data:image/png;base64,${cut}`)).toBeUndefined();
    expect(imageSize(`data:image/png;base64,${wrapped(cut, 56)}`)).toBeUndefined();
  });
});
