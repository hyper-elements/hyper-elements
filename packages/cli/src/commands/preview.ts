/**
 * `preview`: an Email as each email client draws it, from the project's @hyper-elements/email-clients
 * (`renderInEmailClients()`), one file per client and variant. The parent writes the files, and draws them in a
 * browser where `--findings` asks. The previews it skips (a client with no model, a dark mode not measured) are `info`
 * diagnostics, `cli/preview-skipped`.
 *
 * An Email's pictures are drawn (pictures.ts) and linked under `--assets-url` where it's given (`dev`'s own); else
 * under a stand-in, then beside the previews, in `assets/`, where the parent writes them.
 */
import { errorLine } from "../errors";
import type { Diagnostic } from "../protocol";
import { BESIDE, pictureFiles, STAND_IN_URL, withPictures } from "./pictures";
import { cliDiagnostic, elementsErrorDiagnostics, hasErrors, UsageFailure, type CommandResult, type TemplateContext } from "./shared";

/** `STAND_IN_URL` where a picture's name follows it. */
const STOOD_IN = /http:\/\/a\/(?=[0-9a-f]{32}-[a-z0-9]+\.png)/gi;

/**
 * `standIn`: its pictures' URL isn't where they'll be hosted (the stand-in, or dev's own server), so the template's
 * image domains don't hold it.
 */
export async function previewTemplate(context: TemplateContext, standIn = context.options.assetsUrl === undefined): Promise<CommandResult> {
  const { element, root, options, emailClients } = context;
  if (!emailClients?.renderInEmailClients) {
    return {
      status: "error",
      usage: true,
      diagnostics: [
        cliDiagnostic(
          "email-clients-missing",
          "error",
          "preview draws an email as each email client does with @hyper-elements/email-clients, which isn't installed where this design is",
          "npm i -D @hyper-elements/email-clients",
        ),
      ],
    };
  }
  if (root !== "Email") {
    return { status: "skipped", diagnostics: [cliDiagnostic("not-an-email", "info", `preview draws an Email as the email clients do; this design's root is ${root === null ? "none Elements knows" : `a ${root}`}`)] };
  }
  const render = emailClients.renderInEmailClients;
  const baseUrl = options.assetsUrl ?? STAND_IN_URL;
  let result;
  let said: Diagnostic[];
  try {
    const tried = await withPictures(context, baseUrl, (assets) =>
      render(element, {
        ...(options.clients ? { emailClients: options.clients } : {}),
        ...(options.dark ? { dark: true } : {}),
        ...(options.fonts ? { fonts: options.fonts } : {}),
        ...(assets ? { assets } : {}),
      }),
      undefined,
      standIn,
    );
    if ("failed" in tried) return olderClients(tried.failed);
    result = tried.value;
    said = tried.diagnostics;
    if (tried.drawn && !result.files) {
      said = [...said, cliDiagnostic("preview-pictures", "warning", "This @hyper-elements/email-clients doesn't return an Email's pictures, so its previews show them as broken images", "update @hyper-elements/email-clients")];
    }
  } catch (error) {
    const diagnostics = elementsErrorDiagnostics(error);
    if (diagnostics) return { status: "error", diagnostics };
    // A client it doesn't know (--clients): what the run was asked can't be done.
    if (error instanceof TypeError && options.clients) {
      throw new UsageFailure(errorLine(error).replace(/^\[Elements\] /, "").replace("renderInEmailClients({ emailClients })", "--clients"));
    }
    throw error;
  }
  const skipped = result.skipped.map((skip) => ({
    ...cliDiagnostic("preview-skipped", "info", `No ${skip.dark ? "dark " : ""}preview of ${skip.client}: ${skip.reason}`),
    clients: [skip.client],
  }));
  const diagnostics = [...said, ...result.diagnostics, ...skipped];
  const pictures = pictureFiles(result.files);
  // Under the stand-in, each picture is linked beside the previews: as long, so the blocks' marks still fall right.
  const linked = (html: string) => (baseUrl === STAND_IN_URL ? html.replace(STOOD_IN, BESIDE) : html);
  return {
    status: hasErrors(diagnostics) ? "error" : "ok",
    diagnostics,
    previews: result.previews.map(({ id, client, filename, html }) => ({ id, client, filename, html: linked(html) })),
    ...(pictures ? { pictures } : {}),
  };
}

/**
 * An email-clients that doesn't pass `assets` to render() fails as if none were given: it's the one to update, said
 * once (render() names each picture).
 */
export function olderClients(failed: CommandResult): CommandResult {
  const first = failed.diagnostics.findIndex((d) => d.code === "email/canvas-assets");
  if (first < 0) return failed;
  return {
    ...failed,
    diagnostics: failed.diagnostics.flatMap((d, i) =>
      d.code !== "email/canvas-assets" ? [d] : i === first ? [cliDiagnostic("preview-pictures", "error", "This @hyper-elements/email-clients can't draw an Email's pictures (a Canvas, or an Svg on its own)", "update @hyper-elements/email-clients")] : [],
    ),
  };
}
