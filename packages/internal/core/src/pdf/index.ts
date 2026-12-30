/**
 * What the PDF output of `@hyper-elements/react/pdf` is made of: a Document as pages to draw (the writer), and the
 * react-pdf adapter that draws them. This entry is separate from the core's main one so that nothing that imports the
 * core loads react-pdf.
 */
export * from "./model";
// What the entry's reader (src/pdf in @hyper-elements/react) takes from the core too, so its bundle holds one copy of it.
export { assetParts, LAYOUT_VERSION, type Asset, type FontFace } from "../index";
export { pdfFamily } from "./styles";
export { reactPdf } from "./react-pdf";
export { designPrint, hasher, isComplete } from "../plan";
export { damaged, imageSize } from "./image-size";
export { keeping, KeptSources, SourceCache, sourcesKept } from "./source-cache";
export { fontsKey, pageHash, sourceHash } from "./page-hash";
export { agrees as textkitAgrees, createLayout, LineCache, reactPdfLayout, type Layout, type Textkit } from "./react-pdf-measure";
export { base64, digest, fingerprint, nativeBase64, sha256 } from "./bytes";
export { flowDocument, linedAround, ownSizes, planPages, thumbnailOf, writeDocument, type WriteContext } from "./write";
export { LEAST_ROOM } from "./flow";
export { blocksOf, measure } from "./measure";
export { ROUNDING, visibleEnd } from "./visible";
export { apartStarts, drawnOffsets, laidText, lineEnds, runsText } from "./runs";
export type { LineEdges } from "./carets";
export { drawPage, type Drawn, type DrawnSide, type DrawnWord, type Rounded } from "./drawing";
