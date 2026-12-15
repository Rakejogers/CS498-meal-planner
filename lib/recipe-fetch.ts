import "server-only";
import { lookup } from "node:dns/promises";
import { checkRecipeUrl, isPrivateAddress } from "@/lib/recipe-import";

// Fetches a recipe page a user linked to. The server makes the request, so a
// link must never reach the server's own network: every hop of a redirect is
// checked, along with every address its hostname resolves to. The page has to
// be HTML and small enough to read. (fetch resolves the name again, so a host
// that changes its answer between the two lookups could slip through; pinning
// the address would take a custom dispatcher. The response only ever goes to
// the model, never back to the browser as-is.)

const TIMEOUT_MS = 8_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 4;

export type FetchedPage =
  | { ok: true; html: string; url: string }
  | { ok: false; reason: "blocked" | "failed" | "not-html" };

async function resolvesPublicly(hostname: string) {
  try {
    const addresses = await lookup(hostname.replace(/^\[|\]$/g, ""), { all: true, verbatim: true });
    return addresses.length > 0 && addresses.every(({ address }) => !isPrivateAddress(address));
  } catch {
    return false;
  }
}

/** Reads at most MAX_BYTES of the body; null when it's larger. */
async function readCapped(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export async function fetchRecipePage(link: string): Promise<FetchedPage> {
  let url = checkRecipeUrl(link);
  const deadline = AbortSignal.timeout(TIMEOUT_MS);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!url || !(await resolvesPublicly(url.hostname))) return { ok: false, reason: "blocked" };

    let response: Response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: deadline,
        headers: {
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
          "user-agent": "Mozilla/5.0 (compatible; PlantryRecipeReader/1.0)",
        },
      });
    } catch {
      return { ok: false, reason: "failed" };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) return { ok: false, reason: "failed" };
      url = checkRecipeUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false, reason: "failed" };
    }
    if (!/html/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      return { ok: false, reason: "not-html" };
    }
    try {
      const html = await readCapped(response);
      return html === null
        ? { ok: false, reason: "failed" }
        : { ok: true, html, url: url.toString() };
    } catch {
      return { ok: false, reason: "failed" };
    }
  }
  return { ok: false, reason: "failed" };
}
