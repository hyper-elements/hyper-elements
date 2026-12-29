/**
 * `dev`, in the child process: what the page shows of one template. An Email's or a Page's HTML (an Email's plain text
 * too, and its email client checks where the project has @hyper-elements/email-clients), a Document's PDF, a Canvas's
 * image, as `render` writes them; and an Email's previews in the email clients, as `preview` writes them. The parent
 * writes the files in its own folder and serves them, an Email's pictures under `assetsUrl` (its own).
 */
import { missingUrl, pictureFiles, withPictures } from "../commands/pictures";
import { previewTemplate } from "../commands/preview";
import { renderTemplate } from "../commands/render";
import { elementsErrorDiagnostics, hasErrors, withPluginNotes, type CommandResult, type TemplateContext } from "../commands/shared";
import type { Diagnostic } from "../protocol";

export async function devTemplate(context: TemplateContext): Promise<CommandResult> {
  const { element, root, elements } = context;
  if (root !== "Email") return renderTemplate(context);
  // An Email: rendered with the email client checks where the project has them, and lint's, as `check --rendered` gives them.
  const made = await context.plugins();
  const plugins = made.plugins.length ? { plugins: made.plugins } : {};
  let result;
  let drawn: Diagnostic[];
  try {
    // Its pictures are linked under dev's own server (commands/dev.ts), not where they'll be hosted.
    const tried = await withPictures(context, context.options.assetsUrl, (assets) => elements.render(element, { ...plugins, ...(assets ? { assets } : {}) }), missingUrl, true);
    if ("failed" in tried) return { ...tried.failed, diagnostics: withPluginNotes(tried.failed.diagnostics, made) };
    result = tried.value;
    drawn = tried.diagnostics;
  } catch (error) {
    const diagnostics = elementsErrorDiagnostics(error);
    if (diagnostics) return { status: "error", diagnostics: withPluginNotes(diagnostics, made) };
    throw error;
  }
  const diagnostics: Diagnostic[] = [...drawn, ...withPluginNotes(result.diagnostics, made)];
  const outputs = { html: result.html, txt: result.text };
  const pictures = pictureFiles(result.files);
  const drawnFiles = pictures ? { pictures } : {};
  if (hasErrors(diagnostics) || !context.emailClients?.renderInEmailClients) return { status: hasErrors(diagnostics) ? "error" : "ok", diagnostics, outputs, ...drawnFiles };
  // The previews: what renderInEmailClients() says that the checks above didn't, once.
  const previews = await previewTemplate(context, true);
  const said = new Set(diagnostics.map((d) => JSON.stringify(d)));
  for (const d of previews.diagnostics) if (!said.has(JSON.stringify(d))) diagnostics.push(d);
  return { status: hasErrors(diagnostics) ? "error" : "ok", diagnostics, outputs, previews: previews.previews, ...drawnFiles, ...(previews.usage ? { usage: true } : {}) };
}
