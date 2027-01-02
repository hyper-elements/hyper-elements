/**
 * PDF output for Elements: a `<Document>` written as a PDF on the server, without a browser or the network. Its
 * pages, header and footer and page numbers are the print HTML's, laid out at the same widths. The writer builds the
 * pages as plain data (the core's src/pdf/model.ts); an engine's adapter draws them (react-pdf's, react-pdf.tsx beside
 * it, the only file that imports one), so the engine can change without the writer changing.
 *
 *   const { pdf } = await renderPdf(<Invoice />, { fonts: [{ family: "Inter", src: interRegular }] });
 *
 * Nothing is fetched: an image is a data: URI, or its bytes are given in `images` by its URL; a web font's file is
 * given in `fonts`. A template that needs one it isn't given is an error (an image) or drawn in a standard PDF font (a
 * font), and says so. templateAssets() lists the fonts and images a template names, for a tool that loads them.
 */
import { assetParts, counts, firstNumber, isFontStylesheet, LAYOUT_VERSION, markerOf, markerText, mergeTagText, pdfFamily, reactPdf, thumbnailOf, writeDocument, type Asset, type Font, type FontEntry } from "@hyper-elements/core/pdf";
import type { FontFace } from "@hyper-elements/core";
import { ElementsError, prepare, type Diagnostic, type ResolvedNode, type Snapshot } from "@hyper-elements/react";
import type { ReactElement } from "react";

export interface PdfFont {
  /** The family a template names in its fontFamily stacks ("Inter"). */
  family: string;
  /** The font file (TTF, OTF or WOFF; not WOFF2). */
  src: Uint8Array | ArrayBuffer;
  weight?: number;
  style?: "normal" | "italic";
}

export interface PdfOptions {
  /** Font files, by the family the template names: PDF output loads none itself. */
  fonts?: PdfFont[];
  /** Image files (PNG or JPEG; an SVG's alt text is shown instead), by the URL the template gives: PDF output loads none itself. */
  images?: Record<string, Uint8Array | ArrayBuffer>;
  /** When the PDF says it was made (a fixed date by default, so a template makes the same file every time). */
  date?: Date;
}

export interface PdfResult {
  /** The PDF file. */
  pdf: Uint8Array;
  /** Warnings and notes (errors are thrown). */
  diagnostics: Diagnostic[];
}

/** The date a PDF says it was made by default: fixed, so the same template makes the same bytes. */
const FIXED_DATE = new Date(Date.UTC(2026, 0, 1));

/** A Document written as a PDF. Rejects with an `ElementsError` listing the problems if it has errors. */
export async function renderPdf(element: ReactElement | Snapshot, options: PdfOptions = {}): Promise<PdfResult> {
  const { root, diagnostics, said } = documentOf(element);
  const found: Diagnostic[] = [];
  const fonts = fontFiles(root, options.fonts ?? [], found);
  const images = imageSources(root, options.images ?? {}, found);
  if (found.some((d) => d.severity === "error")) throw new ElementsError([...diagnostics, ...said(found)]);
  found.push(...missingFaces(root, fonts, options.fonts ?? []), ...beyondStandard(root, new Set(fonts.map((font) => font.family))));
  const pages = writeDocument(root, { families: new Set(fonts.map((font) => font.family)), fonts, image: (src) => images.get(src), date: options.date ?? FIXED_DATE });
  return { pdf: await reactPdf(pages), diagnostics: [...diagnostics, ...said(found)] };
}

export interface TemplateAssets {
  /** The Document's own font faces (its `fonts` prop), as it gives them: a file for each goes in renderPdf's `fonts`, by its family, weight and style. */
  fonts: FontFace[];
  /** Each image's URL as the template gives it (an Image's `src`, a Video's thumbnail), once, in the order they're drawn: its file goes in renderPdf's `images`, by that URL. */
  images: string[];
}

/**
 * The font and image sources renderPdf() looks for in a Document, from the walks it makes itself: what a tool loads and
 * gives it in `fonts` and `images`. An image's data: URI is drawn as it is; a font's is a file to give like any other
 * (renderPdf() reads only the font files it's given). Rejects a template as renderPdf() does: with errors, or with a
 * root other than a Document.
 */
export function templateAssets(element: ReactElement | Snapshot): TemplateAssets {
  const { root } = documentOf(element);
  return { fonts: [...facesOf(root)], images: [...new Set(imagesOf(root).map(({ src }) => src))] };
}

/** Given to prepare(): what's found on the tree it lays out, said where the template has it (its children as given), with its `location`. */
const FOUND = Symbol.for("hyper-elements.found-in-layout");
type Said = (found: readonly Diagnostic[]) => Diagnostic[];

/** The Document a template is, with prepare()'s diagnostics; a template with errors, or another root, throws. */
function documentOf(element: ReactElement | Snapshot): { root: ResolvedNode; diagnostics: Diagnostic[]; said: Said } {
  const prepared = prepare(element, { [FOUND]: true } as never) as ReturnType<typeof prepare> & { [FOUND]?: Said };
  const { root, diagnostics, layout } = prepared;
  readable(layout, "pdf");
  if (!root) throw new ElementsError(diagnostics);
  if (root.type !== "Document") {
    throw new ElementsError([...diagnostics, { code: "pdf/root", severity: "error", message: `PDF output is a Document's: this template is a ${root.type}`, path: "root", location: { indexes: [] } }]);
  }
  return { root, diagnostics, said: prepared[FOUND] ?? ((found) => [...found]) };
}

/**
 * The tree prepare() gives, read as this entry's copy of the core lays it out: from another copy of Elements that
 * writes another layout version (a second install of the package, or an older one beside it), it's refused rather than
 * drawn wrong.
 */
function readable(layout: unknown, output: "pdf" | "image"): void {
  if (layout === LAYOUT_VERSION) return;
  throw new ElementsError([
    {
      code: `${output}/version`,
      severity: "error",
      message: `@hyper-elements/react/${output} reads layout version ${LAYOUT_VERSION}; the main entry writes ${typeof layout === "number" ? layout : "none"}: update @hyper-elements/react`,
      path: "root",
    },
  ]);
}

// ─── Fonts ─────────────────────────────────────────────────────────────────

function base64(bytes: Uint8Array | ArrayBuffer): string {
  return Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes).toString("base64");
}

/** A WOFF2 file, by its first bytes: a PDF draws TTF, OTF and WOFF files, not these. */
const woff2 = (bytes: Uint8Array) => String.fromCharCode(...bytes.subarray(0, 4)) === "wOF2";

/** The Document's own font entries (its `fonts` prop): binary faces and stylesheet URLs. */
const fontEntriesOf = (root: ResolvedNode): FontEntry[] => (root.props.fonts as FontEntry[] | undefined) ?? [];

/** The Document's own binary font faces (its `fonts` prop): the files renderPdf's fonts option gives. */
const facesOf = (root: ResolvedNode): FontFace[] => fontEntriesOf(root).filter((entry): entry is FontFace => !isFontStylesheet(entry));

/** The font files given, by the family the template names (lowercased); a file a PDF can't draw, or a web font not given, noted. */
function fontFiles(root: ResolvedNode, given: PdfFont[], found: Diagnostic[]): Font[] {
  const files = given.map((font) => ({ font, data: font.src instanceof ArrayBuffer ? new Uint8Array(font.src) : font.src }));
  // react-pdf embeds the glyphs a PDF draws as the file stores them (fontkit unpacks a WOFF's). A WOFF2 stores its
  // outlines transformed (Google Fonts' and most others do), and its letters come out blank, with no error.
  const drawn = files.filter(({ data }) => !woff2(data));
  const families = new Set(drawn.map(({ font }) => font.family.toLowerCase()));
  for (const { font, data } of files) {
    if (!woff2(data)) continue;
    const meanwhile = families.has(font.family.toLowerCase()) ? `${font.family}'s other files` : "a standard PDF font";
    found.push({ code: "pdf/font", severity: "warning", message: `${font.family}'s file is WOFF2: a PDF draws TTF, OTF and WOFF files. Its text is drawn in ${meanwhile} meanwhile`, path: "root.props.fonts" });
  }
  // A family given only as WOFF2 is said above, not as one not given.
  const named = new Set(given.map((font) => font.family.toLowerCase()));
  const reportedStylesheets = new Set<string>();
  for (const entry of fontEntriesOf(root)) {
    if (named.has(entry.family.toLowerCase())) continue;
    if (isFontStylesheet(entry)) {
      const key = `${entry.family.toLowerCase()}\0${entry.stylesheet}`;
      if (reportedStylesheets.has(key)) continue;
      reportedStylesheets.add(key);
      found.push({
        code: "pdf/font",
        severity: "warning",
        message: `PDF output loads no font stylesheets (${entry.stylesheet}): give ${entry.family}'s file in renderPdf's fonts option. Its text is drawn in a standard PDF font meanwhile`,
        path: "root.props.fonts",
      });
      continue;
    }
    found.push({
      code: "pdf/font",
      severity: "warning",
      message: `PDF output loads no fonts: give ${entry.family}'s file in renderPdf's fonts option. Its text is drawn in a standard PDF font meanwhile`,
      path: "root.props.fonts",
    });
  }
  return drawn.map(({ font, data }) => ({ family: font.family.toLowerCase(), data, weight: font.weight ?? 400, style: font.style ?? "normal" }));
}

/**
 * Text in a weight or style of a family whose file for it isn't given: drawn in the nearest given (react-pdf finds the
 * nearest weight; the adapter, a style), as an image's is.
 */
function missingFaces(root: ResolvedNode, fonts: Font[], given: PdfFont[]): Diagnostic[] {
  const out = new Map<string, Diagnostic>();
  const families = new Set(fonts.map((font) => font.family));
  const visit = (node: ResolvedNode) => {
    if (node.hidden?.desktop) return;
    const family = pdfFamily(String(node.text.fontFamily), families);
    if (families.has(family) && node.children.some((child) => typeof child === "string" && child.trim())) {
      const faces = fonts.filter((font) => font.family === family);
      const { fontWeight: weight, fontStyle: style } = node.text;
      const key = `${family}|${weight}|${style}`;
      if (!faces.some((face) => face.weight === weight && face.style === style) && !out.has(key)) {
        const name = given.find((font) => font.family.toLowerCase() === family)?.family ?? family;
        const has = faces.map((face) => `${face.weight}${face.style === "italic" ? " italic" : ""}`).join(", ");
        out.set(key, {
          code: "pdf/font-weight",
          severity: "warning",
          message: `Text in ${name} at ${weight}${style === "italic" ? " italic" : ""}, which is given at ${has} only: it's drawn in the nearest. Give that file in renderPdf's fonts option`,
          path: node.path,
          ...(node.id ? { nodeId: node.id } : {}),
        });
      }
    }
    for (const child of node.children) if (typeof child !== "string") visit(child);
  };
  visit(root);
  return [...out.values()];
}

/** What a standard PDF font draws, as react-pdf writes its text (Windows-1252): Western European characters. */
const WIN_ANSI = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const drawnInStandard = (char: string) => {
  const code = char.codePointAt(0)!;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI.includes(char) || char === "\n" || char === "\t" || char === "\r";
};

/** What a node draws in its own font: its words, a MergeTag's tag, a ListItem's marker (its List is `parent`, which it's the `item`th of). */
function drawnText(node: ResolvedNode, parent: ResolvedNode | undefined, item: number): string {
  if (node.type === "MergeTag") return mergeTagText(node.props);
  const words = node.children.filter((child) => typeof child === "string").join("");
  if (node.type !== "ListItem" || !parent) return words;
  const marker = markerOf(parent.props);
  return markerText(marker, counts(marker) ? firstNumber(parent.props) + item : 0) + words;
}

/** Text drawn in a standard PDF font (no file given for its stack) with characters it can't draw: once a font. */
function beyondStandard(root: ResolvedNode, families: ReadonlySet<string>): Diagnostic[] {
  const out = new Map<string, Diagnostic>();
  const visit = (node: ResolvedNode, parent?: ResolvedNode, item = 0) => {
    if (node.hidden?.desktop) return;
    const family = pdfFamily(String(node.text.fontFamily), families);
    if (!families.has(family) && !out.has(family)) {
      const char = [...drawnText(node, parent, item)].find((c) => !drawnInStandard(c));
      if (char) {
        out.set(family, {
          code: "pdf/font",
          severity: "warning",
          message: `Text in ${family} has characters a standard PDF font can't draw ("${char}"): it draws Western European characters only, and no font file is given for this text's fontFamily. Give one that has them in renderPdf's fonts option. They come out as other characters meanwhile`,
          path: node.path,
          ...(node.id ? { nodeId: node.id } : {}),
        });
      }
    }
    let at = 0;
    for (const child of node.children) if (typeof child !== "string") visit(child, node, at++);
  };
  visit(root);
  return [...out.values()];
}

// ─── Images ────────────────────────────────────────────────────────────────

/** What an image file is, from its first bytes: PNG, JPEG or SVG, or undefined. */
function mime(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  const head = new TextDecoder().decode(bytes.subarray(0, 256)).trimStart();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "image/svg+xml";
  return undefined;
}

/** What react-pdf's Image draws: PNG and JPEG (an SVG, it leaves out without an error). */
const DRAWN = /^data:image\/(png|jpeg|jpg)[;,]/;
const SVG = /^data:image\/svg\+xml[;,]/;

/**
 * Each image's source as the pages hold it, without the network: a data URI. An image without one is an error; an
 * SVG, which a PDF can't draw, a warning (its alt text is shown in its box).
 */
function imageSources(root: ResolvedNode, given: Record<string, Uint8Array | ArrayBuffer>, found: Diagnostic[]): Map<string, string> {
  const out = new Map<string, string>();
  const bytes = (src: string) => (given[src] instanceof ArrayBuffer ? new Uint8Array(given[src] as ArrayBuffer) : (given[src] as Uint8Array | undefined));
  /** The image's data URI, "svg" for an SVG, or undefined where there's none. */
  const resolve = (src: string): string | undefined => {
    if (out.has(src)) return out.get(src);
    if (DRAWN.test(src)) out.set(src, src);
    else if (SVG.test(src)) return "svg";
    else if (given[src]) {
      const type = mime(bytes(src)!);
      if (type === "image/svg+xml") return "svg";
      if (type) out.set(src, `data:${type};base64,${base64(bytes(src)!)}`);
    }
    return out.get(src);
  };
  for (const { node, src, thumbnail } of imagesOf(root)) {
    const source = resolve(src);
    if (thumbnail) continue;
    const where = { path: `${node.path}.props.src`, ...(node.id ? { nodeId: node.id } : {}) };
    if (source === "svg") {
      found.push({
        code: "pdf/image",
        severity: "warning",
        message: "A PDF draws PNG and JPEG images, not SVG: give this one as a PNG or JPEG (its file in renderPdf's images option, by its URL, or a data: URI). Its alt text is shown in its box meanwhile",
        ...where,
      });
    } else if (!source) {
      found.push({
        code: "pdf/image",
        severity: "error",
        message: given[src] ? "This image's file isn't a PNG or JPEG, the formats a PDF draws" : "PDF output loads no images: give this one's file in renderPdf's images option (by its URL), or its src as a data: URI",
        ...where,
      });
    }
  }
  return out;
}

/**
 * Each image the pages draw, in order, with the node it's on: an Image's src, and a Video's thumbnail (drawn where its
 * file is given, else the Video's a link with its title). Content hidden on desktop isn't drawn.
 */
function imagesOf(root: ResolvedNode): Array<{ node: ResolvedNode; src: string; thumbnail: boolean }> {
  const out: Array<{ node: ResolvedNode; src: string; thumbnail: boolean }> = [];
  const visit = (node: ResolvedNode) => {
    if (node.hidden?.desktop) return;
    if (node.type === "Image") out.push({ node, src: assetParts(node.props.src as Asset).src, thumbnail: false });
    if (node.type === "Video") {
      const thumbnail = thumbnailOf(node);
      if (thumbnail) out.push({ node, src: thumbnail, thumbnail: true });
    }
    for (const child of node.children) if (typeof child !== "string") visit(child);
  };
  visit(root);
  return out;
}
