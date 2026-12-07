/**
 * The writing half of toDesign(): a template as the builder's rows, columns and blocks (raise.ts), each with its exact
 * values and hidden properties, written as the builder's design JSON (design.ts).
 */
import type React from "react";
import { writeParts, type Design } from "./design";
import { withValuesHashes } from "./drawn-from";
import { withFontStylesheets } from "./fonts";
import { raise } from "./raise";

export type { Design };

export interface DesignResult {
  /** The builder's design JSON, for loadDesign(). */
  design: Design;
  /**
   * What the builder can't hold as it is (a block of HTML, a style left out), and what it changes when it loads the
   * design (an email wider than 900px, a document's page): one line each.
   */
  report: string[];
}

export function writeDesign(element: React.ReactElement): DesignResult {
  const { body, report } = raise(element);
  if (!body) throw new Error(`[Elements] This template can't go to the builder:\n${report.join("\n")}`);
  // Hashed last: nothing is added to a block's values after it.
  return { design: withValuesHashes(withFontStylesheets(writeParts(body))), report };
}
