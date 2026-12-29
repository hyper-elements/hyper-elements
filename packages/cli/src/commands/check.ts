/**
 * `check`: validate() with email-clients' plugin where the template's project has @hyper-elements/email-clients, and
 * lint's (unless --no-lint); with `--rendered`, render() as well (writing nothing), for the checks only the written
 * HTML has: an Email's pictures are drawn, linked under `--assets-url` or a stand-in.
 */
import { STAND_IN_URL, withPictures } from "./pictures";
import { elementsErrorDiagnostics, hasErrors, withPluginNotes, type CommandResult, type TemplateContext } from "./shared";

export async function checkTemplate(context: TemplateContext): Promise<CommandResult> {
  const { element, elements, options } = context;
  const made = await context.plugins();
  const plugins = made.plugins.length ? { plugins: made.plugins } : {};
  let diagnostics;
  if (options.rendered) {
    try {
      // render() gives what validate() does, and its plugins' checks of the written HTML.
      // Under the stand-in (no --assets-url), there's no host for the template's image domains to hold.
      const tried = await withPictures(context, options.assetsUrl ?? STAND_IN_URL, (assets) => elements.render(element, { ...plugins, ...(assets ? { assets } : {}) }), undefined, options.assetsUrl === undefined);
      if ("failed" in tried && tried.failed.error !== undefined) return tried.failed;
      diagnostics = "failed" in tried ? tried.failed.diagnostics : [...tried.diagnostics, ...tried.value.diagnostics];
    } catch (error) {
      diagnostics = elementsErrorDiagnostics(error);
      if (!diagnostics) throw error;
    }
  } else {
    diagnostics = elements.validate(element, plugins).diagnostics;
  }
  diagnostics = withPluginNotes(diagnostics, made);
  return { status: hasErrors(diagnostics) ? "error" : "ok", diagnostics };
}
