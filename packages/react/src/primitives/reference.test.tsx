/**
 * The docs an author or an agent reads first: GUIDE.md (the guide), REFERENCE.md and the agent skill
 * at the repository's root (skills/hyper-elements/SKILL.md, the guide) are what the definitions write
 * (UPDATE_REFERENCE=1 rewrites them), each has every component the entry exports, and the README's design, which
 * the guide shows too, is readme-example.tsx, which renders with no errors or warnings.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as entry from "./index";
import Receipt from "./readme-example";
import { primitivesGuide, primitivesReference, primitivesSkill } from "./reference";
import { describeComponents } from "../inspect/index";

const root = join(__dirname, "../..");
const read = (file: string) => readFileSync(join(root, file), "utf8");
/** The skill `npx skills add hyper-elements/hyper-elements` installs, at the repository's root. */
const SKILL = "../../skills/hyper-elements/SKILL.md";

const example = () => read("src/primitives/readme-example.tsx").replace('from "./index";', 'from "@hyper-elements/react";');
const components = Object.entries(entry).filter(([name, value]) => typeof value === "function" && (value as { displayName?: string }).displayName === name);

describe("GUIDE.md, REFERENCE.md and the skill", () => {
  it.each([
    ["GUIDE.md", () => primitivesGuide(example())],
    ["REFERENCE.md", () => primitivesReference()],
    [SKILL, () => primitivesSkill(example())],
  ])("%s is what the component definitions write", (file, write) => {
    const written = write();
    if (process.env.UPDATE_REFERENCE) writeFileSync(join(root, file), written);
    expect(read(file)).toBe(written);
  });

  it("each has every component the entry exports", () => {
    expect(components.length).toBeGreaterThan(30);
    const guide = read("GUIDE.md");
    const reference = read("REFERENCE.md");
    const skill = read(SKILL);
    for (const [name] of [...components, ["Document.Page"]]) {
      expect(guide, name).toContain(`- **${name}**: `);
      expect(reference, name).toContain(`### ${name}\n`);
      expect(skill, name).toContain(`- **${name}**: `);
    }
  });

  it("the skill is the guide, under the frontmatter a skill needs", () => {
    const skill = read(SKILL);
    const frontmatter = /^---\nname: hyper-elements\ndescription: ([^\n]+)\n---\n/.exec(skill);
    expect(frontmatter).not.toBeNull();
    // A plain YAML value: no ": " or " #" in it, which would end it early.
    expect(frontmatter![1]).not.toMatch(/: | #/);
    expect(frontmatter![1]).toMatch(/emails.*pages.*documents.*PDFs.*images/);
    const guide = read("GUIDE.md");
    expect(skill.endsWith(guide.slice(guide.indexOf("## How a design is written")))).toBe(true);
    expect(skill).toContain("## Templates from Unlayer Elements");
    expect(skill).toContain("npx @hyper-elements/migrate src/emails --from unlayer-elements");
    expect(skill).toContain("npm install @hyper-elements/react react react-dom");
  });

  it("the skill and GUIDE.md name the same guide id, which an agent compares to know the skill is the installed guide", () => {
    const id = /hyper-elements guide ([0-9a-f]{8})/;
    const inGuide = id.exec(read("GUIDE.md").split("\n").slice(0, 5).join("\n"));
    const inSkill = id.exec(read(SKILL));
    expect(inGuide).not.toBeNull();
    expect(inSkill?.[1]).toBe(inGuide![1]);
    // A different guide gives a different id.
    expect(primitivesGuide(example().replace("ships tomorrow", "ships today"))).not.toContain(inGuide![0]);
  });

  it("says where an image's src comes from: a real URL or a placeholder that loads, never a made-up one", () => {
    const guide = read("GUIDE.md");
    expect(guide).toMatch(/Never make one up: `example\.com`/);
    expect(guide).toContain("https://placehold.co/");
    expect(read(SKILL)).toContain("https://placehold.co/");
  });

  it("says what a list prop's items are, and the mistakes agents made on their first try", () => {
    const guide = read("GUIDE.md");
    expect(guide).toContain("items* (a list of items, each { text, href })");
    expect(guide).toContain("icons* (a list of icons, each { name, href })");
    expect(guide).toMatch(/## Common mistakes\n[\s\S]*A `Menu`'s items are `\{ text, href \}`[\s\S]*## A whole design/);
  });

  it("keeps the guide short enough to read whole before writing a design", () => {
    // Raised by what themes took (their section, and the design's theme): 20,000 and 22,000 before. Then by the
    // command line's line beside the render example: 22,500 and 24,500 before. The skill's by what an agent does
    // before writing (install the package, compare the guide's id): 24,750 before. Both by where an image's src comes
    // from (agents made one up, and the email showed broken images): 22,800 and 25,500 before. Then by the line
    // pointing to templates: 23,400 and 26,100 before. Then by what a Canvas and an Svg are in an email (a linked
    // PNG, render()'s assets: a Canvas's alt, a Link around one, an Image's background where it doesn't load): 23,520
    // before. Then by an Svg's groups and transforms (G, and each shape's transform): 23,640 and 26,220 before. A
    // MergeTag's label and sample and a Span's line height (53 characters in each) fit under these. Then by a List's
    // marker and dir (117 characters in each): 24,000 and 26,600 before. Then by a MergeTag's tag (48): 24,100 and
    // 26,710 before. Then by a display condition (129): 24,150 and 26,760 before. Then by a Span's run styles (182):
    // 24,280 and 26,890 before. Then by a TableCell's blocks (64): 24,460 and 27,070 before. Then by stylesheet
    // entries in fontFaces (35 characters in each): 24,546 and 27,156 measured (LF).
    expect(read("GUIDE.md").length).toBeLessThan(24_600);
    expect(read(SKILL).length).toBeLessThan(27_200);
  });
});

describe("roots", () => {
  /** The roots REFERENCE.md says a component goes in, from its "Not in …" or "Only in …" line (none: every root). */
  const referenceRoots = (reference: string, type: string): string[] => {
    const heading = type === "DocumentPage" ? "Document.Page" : type;
    const section = reference.split(`\n### ${heading}\n`)[1]!.split("\n### ")[0];
    const all = ["Email", "Page", "Document", "Canvas"];
    const not = /Not in an? (\w+)\./.exec(section)?.[1];
    const only = /Only in ([^.]+)\./.exec(section)?.[1];
    if (not) return all.filter((root) => root !== not);
    if (only) return all.filter((root) => new RegExp(`\\b${root}\\b`).test(only));
    return all;
  };

  it("are the same in REFERENCE.md and describeComponents(), for each root", () => {
    const reference = read("REFERENCE.md");
    for (const root of ["Email", "Page", "Document", "Canvas"] as const) {
      const described = describeComponents({ root }).components.filter((c) => !c.categories.includes("root")).map((c) => c.type);
      const listed = describeComponents().components.filter((c) => !c.categories.includes("root") && referenceRoots(reference, c.type).includes(root)).map((c) => c.type);
      expect(listed, root).toEqual(described);
    }
  });

  it("list phone styles only for components under a root with phones", () => {
    const guide = read("GUIDE.md");
    for (const c of describeComponents().components) {
      const line = guide.split("\n").find((l) => l.startsWith(`- **${c.type === "DocumentPage" ? "Document.Page" : c.type}**:`))!;
      const phones = c.roots.some((root) => root === "Email" || root === "Page");
      if (!phones) expect(line, c.type).not.toMatch(/Phones:/);
    }
  });
});

describe("the README's design", () => {
  it("is readme-example.tsx, as an author imports it", () => {
    expect(read("README.md")).toContain(example().trim());
    expect(read("GUIDE.md")).toContain(example().trim());
    expect(read(SKILL)).toContain(example().trim());
  });

  it("renders with no errors or warnings (notes about Outlook are fine)", async () => {
    const { html, text, diagnostics } = await entry.render(<Receipt />);
    expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
    expect(html).toContain("View your order");
    expect(text).toContain("Order #10482 ships tomorrow.");
  });
});
