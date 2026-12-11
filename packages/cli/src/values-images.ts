/**
 * What a values file's images may load, where the CLI reads or draws them (a Canvas, a Document, an Email's pictures).
 * A values file is data, which an agent may write: unlike its template's own images (reviewed code), its files are read
 * only inside its project, and its URLs fetched only from the public internet, never this machine or its network.
 *
 * - A file: its path, and where its links lead, inside the project's folder: its workspace's root, else the nearest
 *   folder with a package.json, else the values file's own.
 * - A URL: http or https at each redirect too, whose host is a public address, or a name whose every address is one:
 *   not localhost, a loopback, private, link-local, shared (100.64/10), multicast or reserved address, nor one of those
 *   in an IPv6 address (IPv4-mapped, NAT64, 6to4). The connection goes to the addresses checked, so a name can't answer
 *   otherwise when it's looked up again.
 */
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { existsSync, realpathSync } from "node:fs";
import { request as httpRequest, type IncomingMessage, type RequestOptions } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { dirname, join, sep } from "node:path";
import { brotliDecompressSync, gunzipSync, inflateRawSync, inflateSync } from "node:zlib";
import { workspaceRoot } from "@hyper-elements/template-loader";

/** How many redirects a values file's URL may follow. */
const MAX_REDIRECTS = 5;
/** The most a values file's image may be, as sent and once decompressed: one that's more isn't read (nor held in memory). */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round(bytes / 1024 / 1024)} MB` : `${bytes} bytes`);
const tooLarge = (limit: number) => `it's larger than ${size(limit)}, the most a values file's image may be`;
/** Whether zlib stopped past `maxOutputLength`. */
const pastLimit = (error: unknown) => (error as { code?: unknown } | null)?.code === "ERR_BUFFER_TOO_LARGE";

/** A values file's project: its workspace's root, else the nearest folder with a package.json, else its own folder. */
export function projectOf(folder: string): string {
  const top = workspaceRoot(folder);
  if (top) return top;
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "package.json"))) return dir;
    if (dirname(dir) === dir) return folder;
  }
}

const within = (root: string, path: string) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * A values file's image file to read, where it's inside its project: the file its path leads to (its links followed),
 * or the path as given where there's none (reading it says so). Else why it isn't read.
 */
export function containedFile(project: string, path: string): { path: string } | { why: string } {
  if (path.includes("\0")) return { why: "its path holds a NUL character" };
  if (!within(project, path)) return { why: "it leads out of the values file's project" };
  let real: string;
  try {
    real = realpathSync(path);
  } catch {
    return { path };
  }
  let root = project;
  try {
    root = realpathSync(project);
  } catch {
    // (the project's folder holds the file, so it's there)
  }
  return within(root, real) ? { path: real } : { why: "it links out of the values file's project" };
}

// ─── Addresses ──────────────────────────────────────────────────────────────

/** IPv4 blocks that aren't the public internet: [first address, prefix length]. */
const NOT_PUBLIC_V4: ReadonlyArray<readonly [number, number]> = [
  [0x00000000, 8], // this network (0.0.0.0/8)
  [0x0a000000, 8], // private
  [0x64400000, 10], // shared (carrier-grade NAT)
  [0x7f000000, 8], // loopback
  [0xa9fe0000, 16], // link-local (cloud metadata services)
  [0xac100000, 12], // private
  [0xc0000000, 24], // IETF protocol assignments
  [0xc0000200, 24], // documentation
  [0xc0586300, 24], // 6to4 relay anycast
  [0xc0a80000, 16], // private
  [0xc6120000, 15], // benchmarking
  [0xc6336400, 24], // documentation
  [0xcb007100, 24], // documentation
  [0xe0000000, 4], // multicast
  [0xf0000000, 4], // reserved, and broadcast
];

const v4 = (address: string) => address.split(".").reduce((n, part) => n * 256 + Number(part), 0);
const publicV4 = (n: number) => !NOT_PUBLIC_V4.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)));

/** An IPv6 address's eight 16-bit groups (an IPv4 address at its end read as two). */
function groups(address: string): number[] | undefined {
  let text = address.toLowerCase().replace(/%.*$/, "");
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail) {
    const n = v4(tail[1]);
    text = `${text.slice(0, tail.index)}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`;
  }
  const [head, rest] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = rest ? rest.split(":") : [];
  const fill = rest === undefined ? 0 : 8 - left.length - right.length;
  const parts = [...left, ...Array<string>(Math.max(fill, 0)).fill("0"), ...right].map((part) => parseInt(part, 16));
  return parts.length === 8 && parts.every((n) => n >= 0 && n <= 0xffff) ? parts : undefined;
}

function publicV6(g: number[]): boolean {
  const inner = (at: number) => g[at] * 65536 + g[at + 1];
  const zeros = (from: number, to: number) => g.slice(from, to).every((n) => n === 0);
  // An IPv4 address in it: mapped (::ffff:0:0/96), NAT64 (64:ff9b::/96), 6to4 (2002::/16).
  if (zeros(0, 5) && g[5] === 0xffff) return publicV4(inner(6));
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return publicV4(inner(6));
  if (g[0] === 0x2002) return publicV4(inner(1));
  // Global unicast (2000::/3), but the IETF's protocol assignments (2001::/23: Teredo, benchmarking and others) and
  // documentation (2001:db8::/32, 3fff::/20).
  if (g[0] < 0x2000 || g[0] > 0x3fff) return false;
  if (g[0] === 0x2001 && (g[1] < 0x0200 || g[1] === 0x0db8)) return false;
  return !(g[0] === 0x3fff && g[1] < 0x1000);
}

/** Whether an IP address is on the public internet. */
export function publicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return publicV4(v4(address));
  if (family === 6) {
    const found = groups(address);
    return !!found && publicV6(found);
  }
  return false;
}

/** A URL's host, where it's on the public internet: its addresses (looked up once), or why it isn't fetched. */
export async function publicHost(url: URL): Promise<{ addresses: LookupAddress[] } | { why: string }> {
  if (url.protocol !== "http:" && url.protocol !== "https:") return { why: `a values file's image is fetched over http or https only, not ${url.protocol}` };
  if (url.username || url.password) return { why: "it carries credentials (user@host)" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return { why: `${host} is this machine, and a values file's image is fetched from the public internet only` };
  const family = isIP(host);
  if (family) return publicAddress(host) ? { addresses: [{ address: host, family }] } : { why: `${host} is a private or reserved address, and a values file's image is fetched from the public internet only` };
  let found: LookupAddress[];
  try {
    found = await lookup(host, { all: true, verbatim: true });
  } catch {
    return { why: `its host ${host} couldn't be looked up` };
  }
  if (!found.length) return { why: `its host ${host} couldn't be looked up` };
  const inner = found.find((entry) => !publicAddress(entry.address));
  if (inner) return { why: `${host} is at ${inner.address}, a private or reserved address, and a values file's image is fetched from the public internet only` };
  return { addresses: found };
}

// ─── Fetching ───────────────────────────────────────────────────────────────

/** One request, its connection made to the addresses given (checked), no redirect followed. */
function pinned(url: URL, addresses: readonly LookupAddress[], signal: AbortSignal): Promise<IncomingMessage> {
  const lookupChecked = ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    if (options.all) callback(null, addresses.map((entry) => ({ ...entry })));
    else callback(null, addresses[0].address, addresses[0].family);
  }) as unknown as RequestOptions["lookup"];
  return new Promise((done, failed) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { signal, lookup: lookupChecked, headers: { accept: "*/*", "user-agent": "hyper-elements-cli" } }, done);
    request.on("error", failed);
    request.end();
  });
}

/** A response's bytes, up to `limit`: past it, the response is dropped as it arrives, and that's the failure. */
function bodyOf(response: IncomingMessage, limit: number): Promise<Uint8Array | { failure: string }> {
  return new Promise((done, failed) => {
    const chunks: Buffer[] = [];
    let received = 0;
    response.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received <= limit) return void chunks.push(chunk);
      chunks.length = 0;
      response.destroy();
      done({ failure: tooLarge(limit) });
    });
    response.on("end", () => (response.complete ? done(new Uint8Array(Buffer.concat(chunks))) : failed(Object.assign(new Error("cut short"), { code: "ECONNRESET" }))));
    response.on("error", failed);
    response.on("aborted", () => failed(Object.assign(new Error("cut short"), { code: "ECONNRESET" })));
  });
}

/**
 * A response's bytes before its content coding (gzip, deflate, br), as fetch() gives them: a server may compress a
 * file it stores compressed whether or not it was asked to. Codings are undone last first, each to `limit` at most (a
 * few bytes can decompress to gigabytes).
 */
export function decoded(body: Uint8Array, encoding: string | undefined, limit = MAX_IMAGE_BYTES): Uint8Array | { failure: string } {
  let bytes = Buffer.from(body);
  const capped = { maxOutputLength: limit };
  const codings = (encoding ?? "").split(",").map((coding) => coding.trim().toLowerCase()).filter((coding) => coding && coding !== "identity");
  for (const coding of codings.reverse()) {
    try {
      if (coding === "gzip" || coding === "x-gzip") bytes = gunzipSync(bytes, capped);
      else if (coding === "br") bytes = brotliDecompressSync(bytes, capped);
      else if (coding === "deflate") {
        // Most servers send it with zlib's header, as the standard says; some send the raw stream.
        try {
          bytes = inflateSync(bytes, capped);
        } catch (error) {
          if (pastLimit(error)) throw error;
          bytes = inflateRawSync(bytes, capped);
        }
      } else return { failure: `the server compressed it as ${coding}, which the CLI doesn't read` };
    } catch (error) {
      if (pastLimit(error)) return { failure: `it decompresses to more than ${size(limit)}, the most a values file's image may be` };
      return { failure: `the server said it's compressed as ${coding}, and it doesn't decompress` };
    }
  }
  return new Uint8Array(bytes);
}

export type PublicFetch = { body: Uint8Array; type: string | null } | { failure: string } | { thrown: unknown };

/**
 * A values file's URL fetched from the public internet only: each redirect's URL checked as the first was, and each
 * connection made to the addresses checked. A failure says why; `thrown` is what the request threw (a timeout).
 */
export async function fetchPublic(src: string, signal: AbortSignal, limit = MAX_IMAGE_BYTES): Promise<PublicFetch> {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return { failure: "it isn't a URL the CLI can read" };
  }
  for (let hop = 0; ; hop++) {
    const host = await publicHost(url);
    if ("why" in host) return { failure: hop ? `it redirects to ${url.href.length > 160 ? `${url.href.slice(0, 157)}…` : url.href}: ${host.why}` : host.why };
    let response: IncomingMessage;
    try {
      response = await pinned(url, host.addresses, signal);
    } catch (error) {
      return { thrown: error };
    }
    const status = response.statusCode ?? 0;
    if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
      response.resume();
      const location = response.headers.location;
      if (!location) return { failure: `the server answered ${status} and said nowhere to go` };
      if (hop === MAX_REDIRECTS) return { failure: `it redirects more than ${MAX_REDIRECTS} times` };
      try {
        url = new URL(location, url);
      } catch {
        return { failure: `it redirects to ${JSON.stringify(location)}, which isn't a URL` };
      }
      continue;
    }
    if (status < 200 || status > 299) {
      response.resume();
      return { failure: `the server answered ${status}${response.statusMessage ? ` ${response.statusMessage}` : ""}` };
    }
    // Said to be larger: not read.
    if (Number(response.headers["content-length"]) > limit) {
      response.destroy();
      return { failure: tooLarge(limit) };
    }
    let body: Uint8Array | { failure: string };
    try {
      body = await bodyOf(response, limit);
    } catch (error) {
      return { thrown: error };
    }
    if ("failure" in body) return body;
    const plain = decoded(body, response.headers["content-encoding"], limit);
    return "failure" in plain ? plain : { body: plain, type: response.headers["content-type"] ?? null };
  }
}
