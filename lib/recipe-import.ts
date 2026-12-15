import { isIP } from "node:net";

// Reading recipes from web pages. Most recipe sites describe the recipe for
// search engines in a schema.org "Recipe" block of JSON-LD; when a page has
// one, that's the recipe, without ads or life stories. Pages without one fall
// back to their visible text. Also the checks a link has to pass before the
// server fetches it. Pure functions, so the parsing is unit-tested.

/** The recipe as a page describes it, before it's tidied into Plantry's shape. */
export type RecipePage = {
  title: string;
  description: string | null;
  ingredients: string[];
  steps: string[];
  servings: number | null;
  totalMinutes: number | null;
};

/** Most characters of a page sent on to be read, so a long page stays cheap. */
export const MAX_PAGE_TEXT = 15_000;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  deg: "°",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
};

/** Decodes the HTML entities recipe text tends to carry, like "&amp;" and "&#189;". */
export function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const point =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : +code.slice(1);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Text with any markup removed, entities decoded, and spaces collapsed. */
function cleanText(value: unknown) {
  if (typeof value !== "string") return "";
  return decodeEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Minutes in an ISO 8601 duration like "PT1H30M" or "P0DT45M". Null when it isn't one. */
export function parseDuration(value: unknown) {
  if (typeof value !== "string") return null;
  const match =
    /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      value.trim(),
    );
  if (!match || match.slice(1).every((part) => part === undefined)) return null;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  const total = Math.round(days * 1440 + hours * 60 + minutes + seconds / 60);
  return total > 0 ? total : null;
}

/** The first whole number in a yield like "4 servings", ["6", "6 bowls"], or 8. */
function parseServings(value: unknown): number | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const servings = parseServings(item);
      if (servings) return servings;
    }
    return null;
  }
  if (typeof value === "number")
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  if (typeof value !== "string") return null;
  const match = /\d+/.exec(value);
  return match && +match[0] > 0 ? +match[0] : null;
}

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value == null ? [] : [value];

const hasType = (node: Record<string, unknown>, type: string) =>
  asArray(node["@type"]).some((value) => typeof value === "string" && value === type);

/**
 * Steps from recipeInstructions, which sites write as one block of text, a
 * list of strings, HowToStep objects, or HowToSections that hold more steps.
 */
function parseSteps(value: unknown): string[] {
  if (typeof value === "string") {
    // One block of text: split on line breaks or numbered steps.
    return value
      .split(/\n+|(?:^|\s)\d+\.\s+/)
      .map(cleanText)
      .filter(Boolean);
  }
  return asArray(value).flatMap((item): string[] => {
    if (typeof item === "string") return [cleanText(item)].filter(Boolean);
    if (!item || typeof item !== "object") return [];
    const node = item as Record<string, unknown>;
    if (hasType(node, "HowToSection") || node.itemListElement) {
      return parseSteps(node.itemListElement);
    }
    return [cleanText(node.text ?? node.name)].filter(Boolean);
  });
}

/** Every object in a JSON-LD document: through arrays, @graph, and nested values. */
function* walk(node: unknown, depth = 0): Generator<Record<string, unknown>> {
  if (depth > 6 || !node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) yield* walk(item, depth + 1);
    return;
  }
  const object = node as Record<string, unknown>;
  yield object;
  if (object["@graph"]) yield* walk(object["@graph"], depth + 1);
  if (object.mainEntity) yield* walk(object.mainEntity, depth + 1);
}

function toRecipePage(node: Record<string, unknown>): RecipePage | null {
  const title = cleanText(node.name ?? node.headline);
  const ingredients = asArray(node.recipeIngredient ?? node.ingredients)
    .map(cleanText)
    .filter(Boolean);
  const steps = parseSteps(node.recipeInstructions);
  if (!title || ingredients.length === 0) return null;
  const prepAndCook = (parseDuration(node.prepTime) ?? 0) + (parseDuration(node.cookTime) ?? 0);
  return {
    title,
    description: cleanText(node.description) || null,
    ingredients,
    steps,
    servings: parseServings(node.recipeYield),
    totalMinutes: parseDuration(node.totalTime) ?? (prepAndCook || null),
  };
}

/** The schema.org Recipe a page describes in JSON-LD, or null when it has none. */
export function findRecipeData(html: string): RecipePage | null {
  const scripts = html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const [, json] of scripts) {
    let data: unknown;
    try {
      data = JSON.parse(json.trim());
    } catch {
      continue;
    }
    for (const node of walk(data)) {
      if (!hasType(node, "Recipe")) continue;
      const recipe = toRecipePage(node);
      if (recipe) return recipe;
    }
  }
  return null;
}

/** The content of a `<meta>` tag by name or property, like "og:description". */
function metaContent(html: string, key: string) {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const named = new RegExp(`(?:name|property)\\s*=\\s*["']${key}["']`, "i").test(tag);
    if (!named) continue;
    const content = /content\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag);
    if (content) return cleanText(content[2]);
  }
  return "";
}

/**
 * What a reader sees on a page without recipe data: its title, its social
 * description (where video sites keep the caption), and its visible text, cut
 * to MAX_PAGE_TEXT characters.
 */
export function pageText(html: string) {
  const title = cleanText(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]);
  const description = metaContent(html, "og:description") || metaContent(html, "description");
  const body = decodeEntities(
    html
      .replace(/<(head|script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      // Keep the lines of lists and paragraphs apart.
      .replace(/<\/?(p|li|br|h\d|div|tr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  return [title, description, body].filter(Boolean).join("\n\n").slice(0, MAX_PAGE_TEXT);
}

/** The recipe data as plain text, to be tidied into a recipe. */
export function describeRecipePage(page: RecipePage) {
  return [
    `Title: ${page.title}`,
    page.description ? `Description: ${page.description}` : "",
    page.servings ? `Serves: ${page.servings}` : "",
    page.totalMinutes ? `Total time: ${page.totalMinutes} minutes` : "",
    `Ingredients:\n${page.ingredients.map((line) => `- ${line}`).join("\n")}`,
    page.steps.length
      ? `Steps:\n${page.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_PAGE_TEXT);
}

// ---------------------------------------------------------------------------
// Which links the server will fetch
// ---------------------------------------------------------------------------

/** Hostnames that name the server itself or a private network, whatever they resolve to. */
const PRIVATE_HOST = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/i;

function ipv4Parts(address: string) {
  const parts = address.split(".").map(Number);
  return parts.length === 4 &&
    parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    ? parts
    : null;
}

function isPrivateIpv4([a, b]: number[]) {
  return (
    a === 0 || // "this network"
    a === 10 ||
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, including cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved
  );
}

/**
 * Whether an IP address is somewhere the server must never be sent: loopback,
 * private networks, link-local (cloud metadata lives there), and other
 * non-public ranges. Anything that isn't an IP address counts as private.
 */
export function isPrivateAddress(address: string) {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4(ipv4Parts(address)!);
  if (version !== 6) return true;

  const ip = address.toLowerCase();
  // IPv4 written inside IPv6, like ::ffff:127.0.0.1.
  const embedded = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (embedded) return isPrivateAddress(embedded[1]);
  // ::ffff:7f00:1, the same address in hex.
  const mapped = /^(?:0*:)*:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mapped) {
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return isPrivateIpv4([high >> 8, high & 255, low >> 8, low & 255]);
  }
  if (ip === "::" || ip === "::1") return true;
  const [first, second] = ip.split(":").map((group) => parseInt(group || "0", 16));
  return (
    (first & 0xfe00) === 0xfc00 || // unique local
    (first & 0xffc0) === 0xfe80 || // link-local
    (first & 0xff00) === 0xff00 || // multicast
    (first === 0x2001 && (second === 0 || second === 0xdb8)) || // Teredo, documentation
    first === 0x2002 || // 6to4, which can wrap a private IPv4 address
    first === 0 // anything else starting with zeros
  );
}

/**
 * The link as a URL the server may fetch, or null: http or https on the
 * default port, no username or password, and not a private host or IP
 * address. The addresses a public hostname resolves to are checked again when
 * it's fetched (lib/recipe-fetch.ts).
 */
export function checkRecipeUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || PRIVATE_HOST.test(host)) return null;
  if (isIP(host)) return isPrivateAddress(host) ? null : url;
  // A bare name like "router" only resolves inside a network.
  if (!host.includes(".")) return null;
  // Numeric forms browsers read as IPv4, like 2130706433 or 0x7f.0.0.1.
  if (/^[\d.]+$|^0x/i.test(host)) return null;
  return url;
}
