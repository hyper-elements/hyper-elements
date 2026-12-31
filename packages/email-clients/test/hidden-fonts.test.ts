import { fontFamilies } from "../src/runtime/hidden-fonts";

describe("font families from computed CSS", () => {
  it("keeps a comma inside a quoted name and compares names without case", () => {
    expect(fontFamilies(new Set(['"Brand, Serif", ARIAL', "Arial"]))).toEqual(new Set(["brand, serif", "arial"]));
  });

  it("leaves a stack with CSS escapes to the font model", () => {
    expect(fontFamilies(new Set(["Arial", String.raw`Font\26 Name`]))).toBeUndefined();
  });
});
