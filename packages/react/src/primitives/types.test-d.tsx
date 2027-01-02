/**
 * Type contract of the primitives (checked by `pnpm typecheck`): their props'
 * types come from the component definitions that validate them.
 */
import { Button, Column, Email, Heading, Image, Link, Menu, Rect, Text, Row, Section, Span, Svg } from "./index";
import type { ParagraphProps, TextProps } from "./index";
import { BLOCK_MAP_VERSION, PLUGIN_API, prepare, render, validate } from "./index";
import type { BlockMap, BlockMapEntry, Diagnostic, ElementsPlugin, EmailAssets, EmailAssetsOption, EmailAssetsUrlOption, PictureDrawer, PluginDiagnostic, PluginInput, PluginOutput, RenderedFile, RenderResult, ValidateOptions } from "./index";
import { toDesign, type ToDesignOptions } from "../builder";

// A block of text's props, by its name, and by 0.2's that a migrated module may still import.
export const textProps: TextProps = { style: { fontSize: 14, mobile: { fontSize: 12 } }, children: "Hi" };
export const paragraphProps: ParagraphProps = textProps;
export const fromProps = <Text {...textProps} />;
// @ts-expect-error A style that isn't one: the type is the component's, not a loose object.
export const notAStyle: TextProps = { style: { notAStyle: 1 } };

export const ok = (
  <Email
    width={600}
    previewText="Hi"
    fonts={[
      { family: "Inter", src: "https://fonts.example.com/inter-400.woff2", weight: 400 },
      { family: "Inter", src: "https://fonts.example.com/inter-700.woff2", weight: "bold", style: "normal" },
      { family: "Inter Variable", src: "https://fonts.example.com/inter.woff2", weight: "100 900", format: "woff2" },
      { family: "Inter Variable", src: "https://fonts.example.com/inter-italic.woff2", weight: [100, 900], style: "italic" },
    ]}
    style={{ backgroundColor: "#f4f4f4", gap: 16, fontFamily: "Inter, Arial, sans-serif" }}
  >
    <Section style={{ backgroundColor: "#111", padding: [24, 16] }}>
      <Image src={{ src: "https://example.com/logo.png", width: 120 }} alt="Logo" style={{ width: 120 }} />
    </Section>
    <Heading level={2} style={{ fontSize: "28px", lineHeight: "120%", mobile: { fontSize: 22 } }}>
      Title
    </Heading>
    <Row stackOnMobile={false} style={{ gap: 20 }}>
      <Column style={{ width: "40%", padding: "8px 16px", border: "1px solid #ccc", borderRadius: 4 }}>
        <Text>Left</Text>
      </Column>
      <Column style={{ flex: 2 }}>
        <Text dir="rtl">
          Read <Link href={{ href: "https://example.com", target: "_blank" }} title="Docs" aria-label="Read the docs">this</Link>
          <Span style={{ verticalAlign: "super" }}>1</Span>
        </Text>
        <Button href="https://example.com" style={{ fontWeight: "bold", hover: { backgroundColor: "#000" } }}>
          Go
        </Button>
      </Column>
    </Row>
  </Email>
);

// A display condition: the sending service's tags around a block, and an editor's data.
export const conditioned = (
  <Section displayCondition={{ before: "{% if vip %}", after: "{% endif %}", label: "VIP", description: "VIPs only", type: "segment" }}>
    <Text displayCondition={{ before: "{{#member}}", after: "{{/member}}" }}>x</Text>
  </Section>
);
// @ts-expect-error a display condition has its tags after it too
export const halfCondition = <Text displayCondition={{ before: "{% if vip %}" }}>x</Text>;

// @ts-expect-error compat is what Elements 0.2's components' lowering gave the writers, not a prop of a template
export const noCompat = <Text compat={{ className: "mine" }}>Words</Text>;

// @ts-expect-error a Button needs an href
export const noHref = <Button>Go</Button>;

// @ts-expect-error an Image needs a src
export const noSrc = <Image alt="x" />;

// @ts-expect-error headings go from 1 to 6
export const level = <Heading level={7}>x</Heading>;

// A width in em, rem or calc() is a Page's (on another root it's an error when the template is read).
export const em = <Column style={{ width: "2em", maxWidth: "min(100%, 40rem)", padding: "1rem 2rem" }} />;
// @ts-expect-error a width is a length: a number with a unit it takes, or calc(), min(), max(), clamp()
export const unit = <Column style={{ width: "2ems" }} />;
// @ts-expect-error a word a width doesn't take
export const word = <Column style={{ width: "big" }} />;

// @ts-expect-error no margins: space between siblings is the parent's gap
export const margin = <Text style={{ margin: 8 }}>x</Text>;

// @ts-expect-error an Image has no text color
export const imageColor = <Image src="https://example.com/a.png" style={{ color: "#000" }} />;

// @ts-expect-error font weights are 100 to 900 in hundreds
export const weight = <Text style={{ fontWeight: 450 }}>x</Text>;

// A web font is the root's, not a fontFamily's.
// @ts-expect-error fontFamily is a stack
export const fontInStyle = <Text style={{ fontFamily: { name: "Inter", src: "https://fonts.example.com/inter.woff2" } }}>x</Text>;
// @ts-expect-error a variable font's range is two weights, its lowest and its highest
export const threeWeights = <Email fonts={[{ family: "Inter", src: "https://fonts.example.com/inter.woff2", weight: [100, 400, 900] }]} />;
// @ts-expect-error a font's format is woff2, woff, truetype or opentype
export const wrongFormat = <Email fonts={[{ family: "Inter", src: "https://fonts.example.com/inter.eot", format: "eot" }]} />;
// @ts-expect-error a Span is raised or lowered: baseline, super or sub
export const wrongRaise = <Span style={{ verticalAlign: "top" }}>x</Span>;


// Phone and hover styles inside style, each block typed to what the component takes there.
export const blocks = (
  <Email>
    <Heading style={{ fontSize: 32, mobile: { fontSize: 24, textAlign: "center" } }}>Title</Heading>
    <Button href="https://example.com" style={{ backgroundColor: "#111827", hover: { backgroundColor: "#374151", color: "#ffffff" }, mobile: { width: "100%" } }}>
      Go
    </Button>
    <Link href="https://example.com" style={{ hover: { textDecoration: "underline" } }}>
      a link
    </Link>
  </Email>
);
// @ts-expect-error A style that can't be set for phones.
export const notOnPhones = <Text style={{ mobile: { backgroundColor: "#000000" } }}>Hi</Text>;
// @ts-expect-error A Heading has no hover styles: not even an empty block.
export const noHoverBlock = <Heading style={{ hover: {} }}>Title</Heading>;
// @ts-expect-error A Heading has no hover styles.
export const noHoverStyle = <Heading style={{ hover: { fontSize: 16 } }}>Title</Heading>;
// @ts-expect-error A Button's hover styles are its colors.
export const notAHoverStyle = <Button href="https://example.com" style={{ hover: { padding: 8 } }}>Go</Button>;
// @ts-expect-error Nor does a Menu have any.
export const menuHover = <Menu items={[{ text: "Docs", href: "https://example.com" }]} style={{ hover: {} }} />;
// @ts-expect-error A shape takes no phone styles.
export const shapeOnPhones = <Svg width={40} height={20}><Rect width={40} height={20} style={{ mobile: { fill: "red" } }} /></Svg>;
const shapeStyle = { mobile: { fill: "red" } };
// @ts-expect-error Not from a variable either.
export const shapeFromVariable = <Svg width={40} height={20}><Rect width={40} height={20} style={shapeStyle} /></Svg>;
// The mobile={…} and hover={…} props are gone: phone and hover styles are blocks of style.
// @ts-expect-error No mobile prop.
export const noMobileProp = <Heading mobile={{ fontSize: 20 }}>Title</Heading>;
// @ts-expect-error No hover prop.
export const noHoverProp = <Button href="https://example.com" hover={{ backgroundColor: "#000000" }}>Go</Button>;
// Other libraries' ways of writing a condition aren't props or styles either.
// @ts-expect-error No _hover prop (Chakra's).
export const chakraHover = <Button href="https://example.com" _hover={{ backgroundColor: "#000000" }}>Go</Button>;
// @ts-expect-error No _hover style.
export const chakraHoverStyle = <Button href="https://example.com" style={{ _hover: { backgroundColor: "#000000" } }}>Go</Button>;
// @ts-expect-error No md breakpoint.
export const tailwindBreakpoint = <Text style={{ md: { fontSize: 18 } }}>Hi</Text>;

// Plugins: the option on validate() and render() (not prepare()), a plugin's hooks, and a diagnostic's fields.
export const plugin: ElementsPlugin = {
  name: "example",
  api: PLUGIN_API,
  check: (input: PluginInput): PluginDiagnostic[] => [{ code: "email/example", severity: "info", message: input.root.type, path: input.root.path, clients: ["gmail"] }],
  checkOutput: (output: PluginOutput): PluginDiagnostic[] => (output.stylesheet.length > 16_384 ? [{ code: "email/example-size", severity: "warning", message: "big", path: "root" }] : []),
};
export const validated = validate(ok, { plugins: [plugin] });
export const rendered = render(ok, { plugins: [], pretty: true });
export const validateOptions: ValidateOptions = { plugins: [plugin] };
export const prepared = prepare(ok);
// @ts-expect-error prepare() takes no plugins
export const preparedWithPlugins = prepare(ok, { plugins: [plugin] });
// @ts-expect-error emailClients moved to @hyper-elements/email-clients' plugin
export const movedOption = validate(ok, { emailClients: ["gmail"] });
// @ts-expect-error a plugin's diagnostic is a note or a warning, never an error
export const errorDiagnostic: PluginDiagnostic = { code: "email/x", severity: "error", message: "x", path: "root" };
export const mapped = render(ok, { blockMap: true }).then((r) => {
  const blocks: BlockMap | undefined = r.blocks;
  const entry: BlockMapEntry | undefined = blocks?.entries[0];
  const offset: number | undefined = entry?.offset;
  return [blocks?.version === BLOCK_MAP_VERSION, blocks?.unit === "utf8", entry?.path, entry?.nodeId, offset] as const;
});
export const fields = (d: Diagnostic): [readonly string[] | undefined, string | undefined, string | undefined] => [d.clients, d.fix, d.see];

// ─── Templates: a template's props and values come from its fields ─────────

import { field, template, type TemplateProps, type Values } from "../template/index";
import { prop } from "./index";

const Launch = template({
  id: "acme.Launch",
  version: "1.0.0",
  label: "Launch",
  root: "Canvas",
  formats: { square: { width: 1080, height: 1080 }, landscape: { width: 1200, height: 675 } },
  fields: {
    headline: prop.text({ label: "Headline", required: true, maxLength: 90 }),
    features: prop.list(prop.text({ label: "Feature" }), { label: "Features", min: 3, max: 3 }),
    launchDate: prop.date({ label: "Launch date", required: true }),
    promo: prop.object({ text: prop.text({ label: "Text", required: true }) }, { label: "Promo" }),
    locale: prop.choice(["en-US", "de-DE"], { label: "Language", default: "en-US" }),
    photo: field.image({ label: "Photo", required: true, fit: "cover" }),
  },
  example: { headline: "Hi", launchDate: "2026-12-03", photo: { src: "https://a.example/p.png", width: 10, height: 10 } },
  render(v, { format }) {
    // Values: a list is always an array, an optional object may be undefined, a default is always there.
    const features: string[] = v.features;
    const promo: { text: string } | undefined = v.promo;
    const locale: "en-US" | "de-DE" = v.locale;
    const width: number = v.photo.width;
    // @ts-expect-error a format is one of its names
    const wrong: "other" = format;
    void [features, promo, locale, width, wrong];
    return <Email />;
  },
});

export const launchDesign = (
  <Launch format="square" headline="Orbit" launchDate="2026-12-03" features={["a", "b", "c"]} photo={{ src: "https://a.example/p.png", width: 10, height: 10 }} />
);
// @ts-expect-error a required field is a required prop
export const missingHeadline = <Launch launchDate="2026-12-03" photo={{ src: "https://a.example/p.png", width: 10, height: 10 }} />;
// @ts-expect-error a field it doesn't have isn't a prop
export const unknownProp = <Launch headline="Orbit" launchDate="2026-12-03" photo={{ src: "https://a.example/p.png", width: 10, height: 10 }} headlineFont="Comic Sans" />;
// @ts-expect-error a text field takes text
export const numberForText = <Launch headline={3} launchDate="2026-12-03" photo={{ src: "https://a.example/p.png", width: 10, height: 10 }} />;
// @ts-expect-error format is one of its format names
export const unknownFormat = <Launch format="portrait" headline="Orbit" launchDate="2026-12-03" photo={{ src: "https://a.example/p.png", width: 10, height: 10 }} />;
export const launchProps: TemplateProps<typeof Launch> = { headline: "Orbit", launchDate: "2026-12-03", photo: { src: "https://a.example/p.png", width: 10, height: 10 } };
export const launchValues = (values: Values<typeof Launch>): string[] => values.features;

// A slot takes JSX; blocks are a union keyed by type.
const WithSlot = template({
  id: "acme.WithSlot",
  version: "1.0.0",
  label: "With slot",
  root: "Email",
  fields: {
    body: field.slot({ label: "Body", required: true, allow: [Column, Text] }),
    sections: prop.blocks(
      { hero: prop.object({ title: prop.text({ label: "Title", required: true }) }, { label: "Hero" }), quote: prop.object({ text: prop.text({ label: "Text", required: true }) }, { label: "Quote" }) },
      { label: "Sections" }
    ),
  },
  example: { body: <Column /> },
  render: (v) => {
    const titles: string[] = v.sections.map((block) => (block.type === "hero" ? block.title : block.text));
    void titles;
    return <Email>{v.body}</Email>;
  },
});
export const slotDesign = <WithSlot body={<Column><Text>Hi</Text></Column>} sections={[{ type: "hero", title: "One" }, { type: "quote", text: "Two" }]} />;
// @ts-expect-error a slot takes JSX, not text
export const slotText = <WithSlot body="text" />;
// @ts-expect-error a block's type is one of its types
export const badBlock = <WithSlot body={<Column />} sections={[{ type: "video", title: "x" }]} />;

// toDesign() as a callback, as before it took options: map's index isn't an option.
export const designs = [<Email key="a" />, <Email key="b" />].map(toDesign);
// Options that may be left out, passed on as they are.
export const passedOn = (options: ToDesignOptions | undefined) => toDesign(<Email />, options);

// An Email's pictures: what was written for `{ baseUrl, draw }` compiles as it did before `url`. The option can be
// extended, its draw is there, and a file written by hand has no hash.
export interface HostedAssets extends EmailAssetsOption {
  bucket: string;
}
export const drawerOf = (assets: EmailAssetsOption): PictureDrawer => assets.draw;
export const fileByHand: RenderedFile = { name: "a-2x.png", contentType: "image/png", bytes: new Uint8Array(), width: 300, height: 100 };
// What render() returns has one, and a result made by hand, of files without one, is a result.
export const hashOf = (result: RenderResult): string | undefined => result.files?.[0]?.hash;
export const withFiles = (result: RenderResult, files: RenderedFile[]): RenderResult => ({ ...result, files: [...(result.files ?? []), ...files, fileByHand] });
declare const draw: PictureDrawer;
export const assetsForms: EmailAssets[] = [{ baseUrl: "https://cdn.example.com/email/", draw }, { url: (picture) => `blob:${picture.hash}` }, { url: () => "a.png", draw }];
export const linkedBy = (assets: EmailAssetsUrlOption) => render(<Email />, { assets });
// @ts-expect-error baseUrl names each file by what draws it, so it needs draw
export const noDraw: EmailAssets = { baseUrl: "https://cdn.example.com/email/" };
// @ts-expect-error the files are under baseUrl or where url says, not both
export const bothPlaces: EmailAssets = { baseUrl: "https://cdn.example.com/email/", draw, url: () => "a.png" };
