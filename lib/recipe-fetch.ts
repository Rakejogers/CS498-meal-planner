import "server-only";
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import { checkRecipeUrl, isPrivateAddress } from "@/lib/recipe-import";

const TIMEOUT_MS = 8_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 4;

export type FetchedPage =
  | { ok: true; html: string; url: string }
  | { ok: false; reason: "blocked" | "failed" | "not-html" };

function hostnameOf(url: URL) {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

async function publicAddress(hostname: string, signal: AbortSignal): Promise<LookupAddress | null> {
  signal.throwIfAborted();
  const family = isIP(hostname);
  if (family) return isPrivateAddress(hostname) ? null : { address: hostname, family };

  let onAbort!: () => void;
  const abort = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const addresses = await Promise.race([lookup(hostname, { all: true }), abort]);
    if (
      addresses.length === 0 ||
      addresses.some(({ address, family }) => isIP(address) !== family || isPrivateAddress(address))
    ) {
      return null;
    }
    return addresses.find(({ family }) => family === 4) ?? addresses[0];
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function requestPage(url: URL, destination: LookupAddress, signal: AbortSignal) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const secure = url.protocol === "https:";
    const hostname = hostnameOf(url);
    const request = secure ? httpsRequest : httpRequest;
    // Dial the validated literal, not the hostname. The original authority still
    // controls the Host header, SNI, and certificate verification.
    const req = request(
      {
        hostname: destination.address,
        family: destination.family,
        port: secure ? 443 : 80,
        path: url.pathname + url.search,
        agent: false,
        signal,
        headers: {
          host: url.host,
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "identity",
          "accept-language": "en-US,en;q=0.9",
          "user-agent": "Mozilla/5.0 (compatible; PlantryRecipeReader/1.0)",
        },
        ...(secure && {
          servername: isIP(hostname) ? "" : hostname,
          rejectUnauthorized: true,
          checkServerIdentity: (
            _name: string,
            certificate: Parameters<typeof checkServerIdentity>[1],
          ) => checkServerIdentity(hostname, certificate),
        }),
      },
      resolve,
    );
    req.once("error", reject);
    req.end();
  });
}

async function readCapped(response: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size).toString("utf8");
}

export async function fetchRecipePage(link: string): Promise<FetchedPage> {
  let url = checkRecipeUrl(link);
  const deadline = AbortSignal.timeout(TIMEOUT_MS);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!url) return { ok: false, reason: "blocked" };

    let response: IncomingMessage | undefined;
    try {
      const destination = await publicAddress(hostnameOf(url), deadline);
      if (!destination) return { ok: false, reason: "blocked" };

      response = await requestPage(url, destination, deadline);
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const { location } = response.headers;
        if (!location || hop === MAX_REDIRECTS) return { ok: false, reason: "failed" };
        url = checkRecipeUrl(new URL(location, url).toString());
        continue;
      }
      if (status < 200 || status >= 300) return { ok: false, reason: "failed" };

      const mime = response.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (mime !== "text/html" && mime !== "application/xhtml+xml") {
        return { ok: false, reason: "not-html" };
      }
      const encoding = response.headers["content-encoding"]?.toLowerCase();
      if (encoding && encoding !== "identity") return { ok: false, reason: "failed" };

      const html = await readCapped(response);
      return html === null
        ? { ok: false, reason: "failed" }
        : { ok: true, html, url: url.toString() };
    } catch {
      return { ok: false, reason: "failed" };
    } finally {
      response?.destroy();
    }
  }
  return { ok: false, reason: "failed" };
}
