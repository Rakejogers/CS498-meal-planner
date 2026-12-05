import { expect, test } from "./fixtures";

test("cooking with the last of a pantry item leaves it out", async ({ page, user }) => {
  void user;
  // A reused `npm run dev` server plans with the real model, which takes longer.
  test.slow();

  await page.goto("/pantry");
  await page.getByRole("button", { name: "Add by hand" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Ingredient").fill("Rice");
  await dialog.getByLabel("Amount").fill("1");
  await dialog.getByLabel("Unit").selectOption("cup");
  await dialog.getByRole("button", { name: "Add to pantry" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit rice" })).toBeVisible();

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
  await page.getByText("Out of stock (1)").click();
  await expect(
    page.getByRole("list", { name: "Out of stock" }).getByRole("button", { name: "Edit rice" }),
  ).toBeVisible();
});
