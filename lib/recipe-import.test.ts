import { describe, expect, it } from "vitest";
import {
  checkRecipeUrl,
  findRecipeData,
  isPrivateAddress,
  pageText,
  parseDuration,
} from "./recipe-import";

const page = (...blocks: unknown[]) =>
  `<html><head>${blocks
    .map((block) => `<script type="application/ld+json">${JSON.stringify(block)}</script>`)
    .join("")}</head><body>Ads and a long story</body></html>`;

describe("findRecipeData", () => {
  it("finds the recipe inside a @graph, with sectioned steps, entities, and a text yield", () => {
    const html = page({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "Weeknight chili | My Blog" },
        {
          "@type": ["Recipe", "NewsArticle"],
          name: "Weeknight Chili &amp; Cornbread",
          recipeYield: ["6", "6 bowls"],
          prepTime: "PT15M",
          cookTime: "PT45M",
          recipeIngredient: ["1 &frac12; lb ground beef", "<b>2</b> cans beans"],
          recipeInstructions: [
            {
              "@type": "HowToSection",
              name: "Chili",
              itemListElement: [
                { "@type": "HowToStep", text: "Brown the beef." },
                { "@type": "HowToStep", text: "Add the beans." },
              ],
            },
            "Bake the cornbread.",
          ],
        },
      ],
    });

    expect(findRecipeData(html)).toEqual({
      title: "Weeknight Chili & Cornbread",
      description: null,
      ingredients: ["1 ½ lb ground beef", "2 cans beans"],
      steps: ["Brown the beef.", "Add the beans.", "Bake the cornbread."],
      servings: 6,
      totalMinutes: 60,
    });
  });

  it("splits steps written as one block, and skips broken JSON and recipes with no ingredients", () => {
    const html =
      `<script type="application/ld+json">{ not json</script>` +
      page(
        { "@type": "Recipe", name: "Empty" },
        {
          "@type": "Recipe",
          name: "Soup",
          recipeYield: 4,
          totalTime: "PT1H",
          recipeIngredient: ["1 l stock"],
          recipeInstructions: "1. Heat the stock. 2. Season it.\nServe hot.",
        },
      );

    expect(findRecipeData(html)).toMatchObject({
      title: "Soup",
      servings: 4,
      totalMinutes: 60,
      steps: ["Heat the stock.", "Season it.", "Serve hot."],
    });
  });

  it("is null for a page without recipe data", () => {
    expect(findRecipeData("<html><body>Just a story</body></html>")).toBeNull();
  });
});

describe("parseDuration", () => {
  it("reads ISO 8601 durations in minutes", () => {
    expect(parseDuration("PT1H30M")).toBe(90);
    expect(parseDuration("P0DT45M")).toBe(45);
    expect(parseDuration("PT90S")).toBe(2);
    expect(parseDuration("P")).toBeNull();
    expect(parseDuration("45 minutes")).toBeNull();
  });
});

describe("pageText", () => {
  it("keeps the title, the caption-like description, and visible text, but no scripts", () => {
    const text = pageText(
      `<head><title>Chili</title><meta property="og:description" content="Best chili &amp; rice">` +
        `<style>p{}</style></head><body><script>track()</script><ul><li>1 lb beef</li>` +
        `<li>1 can beans</li></ul><p>Brown   the beef</p></body>`,
    );

    expect(text).toBe("Chili\n\nBest chili & rice\n\n1 lb beef\n1 can beans\nBrown the beef");
  });
});

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "192.0.2.1",
    "198.51.100.1",
    "203.0.113.1",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "fd00::1",
    "2001:db8::1",
    "3fff::1",
    "64:ff9b::808:808",
    "fe80::1",
    "2002:7f00:1::",
    "not an ip",
  ])("blocks %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700::6810:84e5", "2001:4860:4860::8888"])(
    "allows %s",
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );
});

describe("checkRecipeUrl", () => {
  it.each([
    "https://www.seriouseats.com/chili",
    "http://example.com/recipe?id=4",
    "https://8.8.8.8/recipe",
  ])("allows %s", (url) => {
    expect(checkRecipeUrl(url)).not.toBeNull();
  });

  it.each([
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://localhost:3000/api",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data",
    "https://example.com:8443/recipe",
    "https://user:pass@example.com/",
    "http://router/",
    "http://printer.local/",
    "not a url",
  ])("blocks %s", (url) => {
    expect(checkRecipeUrl(url)).toBeNull();
  });
});
