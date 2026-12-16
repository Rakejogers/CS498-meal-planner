import { expect, test } from "./fixtures";

const generated = { timeout: 60_000 };

test("saved and imported recipes come back in the weeks they're asked for, through replanning", async ({
  page,
  user,
}) => {
  void user;
  test.slow();
  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");
  const weeks = page.getByRole("navigation", { name: "Weeks" });
  const saved = page.getByRole("list", { name: "Saved recipes" }).getByRole("listitem");

  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(dinners).toHaveCount(4, generated);

  // Saving a dinner by hand, and loving one they made, both keep the recipe.
  const first = await dinners.nth(0).getByRole("heading").innerText();
  const second = await dinners.nth(1).getByRole("heading").innerText();
  await dinners.nth(0).getByRole("link", { name: first }).click();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("link", { name: "In your recipes" })).toBeVisible();
  await page.getByRole("link", { name: "Your week" }).first().click();
  await dinners.nth(1).getByRole("button", { name: "I made this" }).click();
  // The button shows pressed right away, so wait for the save itself.
  const loved = page.waitForResponse((response) => response.request().method() === "POST");
  await dinners.nth(1).getByRole("button", { name: "Make it again" }).click();
  await loved;

  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Recipes" })
    .click();
  await expect(saved.getByRole("heading", { name: first })).toBeVisible();
  await expect(saved.getByRole("heading", { name: second })).toBeVisible();

  // Link imports are paused, but the other cookbook options are still available.
  await expect(page.getByRole("button", { name: /Paste a link/ })).toHaveCount(0);
  await expect(page.getByText(/Link imports are temporarily unavailable/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Snap a photo/ })).toBeEnabled();

  // Bring in a recipe from pasted text, check it, and save it.
  await page.getByRole("button", { name: /Paste the recipe/ }).click();
  await page
    .getByLabel("The recipe")
    .fill("Grandma's chili\n\n2 cans kidney beans\n1 lb ground beef\n\nBrown the beef, add beans.");
  await page.getByRole("button", { name: "Read the recipe" }).click();
  await expect(page.getByRole("textbox", { name: /Check it over/ })).toHaveValue("Grandma's chili");
  await page.getByRole("button", { name: "Save to my recipes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Grandma's chili" })).toBeVisible();

  // Next week isn't planned yet, so the recipe waits for its plan.
  await page.getByRole("button", { name: "Add to next week" }).click();
  await expect(page.getByText("Saved for next week")).toBeVisible();

  await page.getByRole("link", { name: "Your week" }).first().click();
  await weeks.getByRole("link", { name: "Next week", exact: true }).click();
  await expect(page.getByText(/you asked for Grandma's chili/)).toBeVisible();
  await page.getByRole("button", { name: "Plan next week" }).click();
  await expect(dinners).toHaveCount(4, generated);
  const chili = dinners.filter({ has: page.getByRole("heading", { name: "Grandma's chili" }) });
  await expect(chili).toHaveCount(1);
  await expect(chili.getByText("From your recipes")).toBeVisible();

  // Planning the week again keeps the recipe they asked for.
  const before = await dinners.first().getByRole("heading").innerText();
  await page.getByRole("button", { name: "Plan more dinners" }).click();
  await expect(dinners.first().getByRole("heading")).not.toHaveText(before, generated);
  await expect(
    dinners.filter({ has: page.getByRole("heading", { name: "Grandma's chili" }) }),
  ).toHaveCount(1);
});

test("a dinner can be swapped for one of their saved recipes", async ({ page, user }) => {
  void user;
  test.slow();
  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");

  await page.goto("/recipes");
  await page.getByRole("button", { name: /Paste the recipe/ }).click();
  await page
    .getByLabel("The recipe")
    .fill("Black bean tacos\n\n2 cans black beans\n8 tortillas\n\nWarm and fill.");
  await page.getByRole("button", { name: "Read the recipe" }).click();
  await page.getByRole("button", { name: "Save to my recipes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Black bean tacos" })).toBeVisible();
  // Otherwise "Mostly new" would plan it in on its own.
  const rotate = page.getByRole("switch", { name: "Bring it back on its own" });
  await rotate.click();
  await expect(page.getByText("It's planned only when you add it to a week.")).toBeVisible();
  await page.reload();
  await expect(rotate).toHaveAttribute("aria-checked", "false");

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(dinners).toHaveCount(4, generated);
  await expect(
    dinners.filter({ has: page.getByRole("heading", { name: "Black bean tacos" }) }),
  ).toHaveCount(0);
  const swapped = dinners.nth(1);
  const title = await swapped.getByRole("heading").innerText();
  const link = await swapped.getByRole("link", { name: title }).getAttribute("href");

  await swapped.getByRole("button", { name: `Swap ${title}` }).click();
  await page.getByRole("button", { name: /Black bean tacos/ }).click();
  await expect(swapped.getByRole("heading")).toHaveText("Black bean tacos", generated);
  const tacos = swapped;
  // Swapped in place: same dinner, same link, now scaled to the household of two.
  await expect(tacos.getByRole("link")).toHaveAttribute("href", link!);
  await expect(tacos).toContainText("Serves 2");
  await expect(tacos.getByText("From your recipes")).toBeVisible();
});
