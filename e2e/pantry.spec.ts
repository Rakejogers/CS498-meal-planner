import { expect, test } from "./fixtures";

test("cooking with the last of a pantry item leaves it out", async ({ page, user }) => {
  void user;
  // A reused `npm run dev` server plans with the real model, which takes longer.
  test.slow();

  await page.goto("/pantry");
  await page.getByLabel("Ingredient").fill("Rice");
  await page.getByLabel("Amount").fill("1");
  await page.getByLabel("Unit").selectOption("cup");
  await page.getByRole("button", { name: "Add to pantry" }).click();
  const rice = page.getByRole("list", { name: "Pantry items" }).getByRole("listitem");
  await expect(rice.getByRole("heading", { name: "Rice" })).toBeVisible();

  // The test planner's dinners each use a cup of rice.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Plan my week" }).click();
  const dinner = page
    .getByRole("list", { name: "Dinners this week" })
    .getByRole("listitem")
    .first();
  await dinner.getByRole("button", { name: "I made this" }).click({ timeout: 60_000 });
  await expect(dinner.getByText("Made", { exact: true })).toBeVisible();

  // The last of an item leaves it out, and the pantry still opens.
  await page.goto("/pantry");
  await expect(rice.getByRole("button", { name: "Out", pressed: true })).toBeVisible();
});
