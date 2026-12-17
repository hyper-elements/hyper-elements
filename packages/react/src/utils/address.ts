/**
 * Where an address goes, read as a browser reads it, for what holds a design to its domains: a template's link and
 * image rules (template/rules.ts) and render()'s check of where an Email's pictures are hosted (primitives/render.ts).
 */

export const SERVICE_TAG = /<%[\s\S]*?%>|\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/;
const SERVICE_TAGS = new RegExp(SERVICE_TAG.source, "g");
/** What a tag is read as: a character no URL holds, so where one is shows in what's read. */
const TAG = "";

/** Whether a host matches a domain rule: `acme.com` itself, or `*.acme.com`'s subdomains (one label or more). */
export function hostMatches(host: string, domain: string): boolean {
  const rule = domain.toLowerCase();
  if (rule.startsWith("*.")) {
    const base = rule.slice(2);
    return host.endsWith(`.${base}`) && host.length > base.length + 1;
  }
  return host === rule;
}

/**
 * Where an address goes, as far as its literal text says. A sending service's tag stands for any text, so a host
 * with one in it (or next to it, `acme.com{{x}}`) can't be read, nor a scheme a tag might make http(s); a literal host
 * before one is read as a browser reads it (`https://evil.example/?id={{id}}` goes to evil.example).
 */
export type Address =
  | { kind: "host"; host: string; credentials: boolean }
  | { kind: "tagged-host" }
  | { kind: "scheme"; scheme: string }
  | { kind: "relative" }
  | { kind: "invalid" };

export function readAddress(href: string): Address {
  if (!SERVICE_TAG.test(href)) {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
    if (!scheme) return { kind: "relative" };
    if (scheme !== "http" && scheme !== "https") return { kind: "scheme", scheme };
    try {
      const url = new URL(href);
      return { kind: "host", host: url.hostname, credentials: Boolean(url.username || url.password) };
    } catch {
      return { kind: "invalid" };
    }
  }
  // As a URL parser reads it: tabs and line breaks dropped, spaces and control characters trimmed from the ends.
  // eslint-disable-next-line no-control-regex
  const text = href.replace(SERVICE_TAGS, TAG).replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
  const scheme = new RegExp(`^([a-z${TAG}][a-z0-9+.\\-${TAG}]*):`, "i").exec(text)?.[1];
  if (!scheme) {
    // Text a tag could still finish as a scheme (`http{{s}}`, or a tag first) goes wherever the tag says.
    const before = text.slice(0, text.indexOf(TAG));
    return /^([a-z][a-z0-9+.-]*)?$/i.test(before) ? { kind: "tagged-host" } : { kind: "relative" };
  }
  const literal = !scheme.includes(TAG) && scheme.toLowerCase();
  if (literal && literal !== "http" && literal !== "https") return { kind: "scheme", scheme: literal };
  // http(s), or a scheme a tag may make one: the authority is what follows any slashes, up to the next / \ ? or #.
  const authority = /^[^/\\?#]*/.exec(text.slice(scheme.length + 1).replace(/^[/\\]+/, ""))![0];
  const at = authority.lastIndexOf("@");
  const hostPort = authority.slice(at + 1);
  const host = hostPort.startsWith("[") ? hostPort.slice(0, hostPort.indexOf("]") + 1) : hostPort.split(":")[0]!;
  // An empty host (`https://:{{port}}/`) is no host at all, which URL refuses below.
  if (host.includes(TAG)) return { kind: "tagged-host" };
  try {
    return { kind: "host", host: new URL(`http://${host}/`).hostname, credentials: at >= 0 };
  } catch {
    return { kind: "invalid" };
  }
}
