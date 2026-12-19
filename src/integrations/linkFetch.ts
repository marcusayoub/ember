import dns from "node:dns";
import net from "node:net";
import { Agent, request } from "undici";

export const FETCH_TIMEOUT_MS = 10_000;
export const FETCH_MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv4");
}
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv6");
}

/** True for loopback, private, link local, carrier grade NAT, multicast, documentation and reserved addresses. */
export function isPrivateAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return blocked.check(ip, "ipv4");
  if (family === 6) {
    const lower = ip.toLowerCase();
    // IPv4 mapped or compatible addresses are checked as IPv4.
    const mapped = /^(?:0*:)*(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(lower.replace(/^::/, ""));
    if (mapped?.[1]) return blocked.check(mapped[1], "ipv4");
    const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1]!, 16);
      const lo = parseInt(hexMapped[2]!, 16);
      return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, "ipv4");
    }
    return blocked.check(lower, "ipv6");
  }
  return true;
}

export type FetchFailure = "blocked" | "bad_url" | "timeout" | "too_large" | "http" | "network";

export class LinkFetchError extends Error {
  constructor(public reason: FetchFailure) {
    super(`link fetch ${reason}`);
  }
}

type Lookup = (host: string) => Promise<Array<{ address: string; family: number }>>;
const systemLookup: Lookup = (host) => dns.promises.lookup(host, { all: true, verbatim: true });

/** Resolves a host once and refuses it if any address is private. */
async function vetHost(host: string, lookup: Lookup): Promise<{ address: string; family: number }> {
  const bare = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bare)) {
    if (isPrivateAddress(bare)) throw new LinkFetchError("blocked");
    return { address: bare, family: net.isIP(bare) };
  }
  const addrs = await lookup(bare).catch(() => {
    throw new LinkFetchError("network");
  });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) throw new LinkFetchError("blocked");
  return addrs[0]!;
}

export interface FetchedBody {
  finalUrl: string;
  contentType: string;
  body: Buffer;
}

/**
 * Fetches a public web address. The connection is pinned to the address that was checked,
 * so a second DNS answer cannot point it somewhere private. Each redirect is checked again.
 */
export async function safeFetch(rawUrl: string, opts: { lookup?: Lookup; timeoutMs?: number; maxBytes?: number } = {}): Promise<FetchedBody> {
  const lookup = opts.lookup ?? systemLookup;
  const maxBytes = opts.maxBytes ?? FETCH_MAX_BYTES;
  const deadline = AbortSignal.timeout(opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new LinkFetchError("bad_url");
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new LinkFetchError("bad_url");
    if (url.username || url.password) throw new LinkFetchError("bad_url");
    if (url.port && !["80", "443", "8080", "8443"].includes(url.port)) throw new LinkFetchError("blocked");
    const pinned = await vetHost(url.hostname, lookup);
    const agent = new Agent({
      connect: {
        lookup: (_host, _o, cb) => cb(null, [{ address: pinned.address, family: pinned.family }]),
      },
    });
    try {
      const res = await request(url, {
        method: "GET",
        dispatcher: agent,
        signal: deadline,
        headers: { "user-agent": "Mozilla/5.0 (compatible; PersonalLibrary/1.0)", accept: "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.8,*/*;q=0.5" },
      });
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        await res.body.dump();
        url = new URL(String(res.headers.location), url);
        continue;
      }
      if (res.statusCode >= 400) {
        await res.body.dump();
        throw new LinkFetchError("http");
      }
      const declared = Number(res.headers["content-length"] ?? 0);
      if (declared > maxBytes) {
        await res.body.dump();
        throw new LinkFetchError("too_large");
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > maxBytes) {
          res.body.destroy();
          throw new LinkFetchError("too_large");
        }
        chunks.push(chunk as Buffer);
      }
      return { finalUrl: url.toString(), contentType: String(res.headers["content-type"] ?? ""), body: Buffer.concat(chunks) };
    } catch (e) {
      if (e instanceof LinkFetchError) throw e;
      if (deadline.aborted || (e as Error).name === "AbortError") throw new LinkFetchError("timeout");
      throw new LinkFetchError("network");
    } finally {
      void agent.close();
    }
  }
  throw new LinkFetchError("http");
}

export interface ReadablePage {
  title: string;
  text: string;
  siteName: string | null;
}

/** Extracts the readable article text from HTML with Readability. */
export async function readableFromHtml(html: string, url: string): Promise<ReadablePage> {
  const { parseHTML } = await import("linkedom");
  const { Readability } = await import("@mozilla/readability");
  const { document } = parseHTML(html);
  const titleTag = document.querySelector("title")?.textContent?.trim() ?? "";
  const siteMeta = document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ?? null;
  let article: { title?: string | null; textContent?: string | null; siteName?: string | null } | null = null;
  try {
    article = new Readability(document as unknown as Document).parse();
  } catch {
    article = null;
  }
  const text = (article?.textContent ?? document.body?.textContent ?? "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return { title: (article?.title || titleTag || new URL(url).hostname).trim().slice(0, 300), text: text.slice(0, 200_000), siteName: article?.siteName ?? siteMeta };
}
