/**
 * What each command does with a template's element, in the child process.
 */
import type { ValuesImages } from "../assets";
import type { ElementsMain, EmailClientsModule } from "../elements";
import type { ChildOptions, Diagnostic, ResultMessage, Root } from "../protocol";

export interface TemplateContext {
  element: unknown;
  root: Root | null;
  elements: ElementsMain;
  options: ChildOptions;
  /** The template's file (absolute) and the run's folder. */
  file: string;
  cwd: string;
  /** Loads a module as the template resolves it (through its loader module): Elements' other entries. */
  load(specifier: string): Promise<unknown>;
  /** Resolves a specifier as the template does: a file URL or a path. */
  resolve(specifier: string): string;
  /**
   * The plugins to check it with: email-clients' where the template's project has email-clients, and lint's for an Email
   * or a Page unless `--no-lint` (each made once per process), with what the CLI says about them.
   */
  plugins(): Promise<PluginsFor>;
  /** The project's email-clients, where it has it (loaded for `check` and `preview`). */
  emailClients?: EmailClientsModule;
  /** inspect()'s result, which the child reads the root from. */
  inspection: { root: string | null; valid: boolean; diagnostics: Diagnostic[] };
  /**
   * An Email template design's images, by src, and the folder each is read from: its values file's. Its HTML keeps them
   * as written; its pictures draw them from there, as its files are checked.
   */
  imageFolders?: ReadonlyMap<string, string>;
  /** A values file's images, by src as the design lists them: its data, loaded inside its project or from the public internet. */
  fromValues?: ValuesImages;
  /** A template's design (a values file, a template module): drawn strict (Decision 19). */
  strict?: boolean;
  /** A template format's scale, where `--scale` gives none. */
  scale?: number;
}

export type CommandResult = Pick<ResultMessage, "status" | "diagnostics" | "outputs" | "binary" | "error" | "previews" | "pictures" | "inspection" | "usage">;

/** What the run was asked can't be done for this template (exit 2). */
export class UsageFailure extends Error {}

/** Whether diagnostics hold an error. */
export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

/**
 * The plugins a template is checked with, and what the CLI says about them: `diagnostics` always, `ran` only where core
 * ran the plugins' checks, such as which copy of lint checked it: a template without errors, or (with an Elements that
 * checks what's left once the elements with errors are left out) one with lint's findings.
 */
export interface PluginsFor {
  plugins: unknown[];
  diagnostics: Diagnostic[];
  ran: Diagnostic[];
}

/** Lint's findings: only @hyper-elements/lint writes these codes. */
const LINTED = /^(?:email|page)\/lint-/;

/** What Elements found, then what the CLI says about the plugins it ran with. */
export function withPluginNotes(diagnostics: readonly Diagnostic[], { diagnostics: notes, ran }: Pick<PluginsFor, "diagnostics" | "ran">): Diagnostic[] {
  const checked = !hasErrors(diagnostics) || diagnostics.some((d) => LINTED.test(d.code));
  return [...diagnostics, ...notes, ...(checked ? ran : [])];
}

/** An ElementsError (from any copy of Elements): its diagnostics. */
export function elementsErrorDiagnostics(error: unknown): Diagnostic[] | undefined {
  const value = error as { name?: unknown; diagnostics?: unknown } | null;
  return value && value.name === "ElementsError" && Array.isArray(value.diagnostics) ? (value.diagnostics as Diagnostic[]) : undefined;
}

/** A CLI diagnostic: `cli/…`, at no path in the template. */
export function cliDiagnostic(code: string, severity: Diagnostic["severity"], message: string, fix?: string): Diagnostic {
  return { code: `cli/${code}`, severity, message, path: "", ...(fix ? { fix } : {}) };
}
