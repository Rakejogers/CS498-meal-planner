import { expect, test } from "./fixtures";

test("the week is as many dinners as the user asked for, and the grocery list covers them", async ({
  page,
  user,
}) => {
  void user;
  // A reused `npm run dev` server plans with the real model, which takes longer.
  test.slow();
  const generated = { timeout: 60_000 };

  await page.goto("/groceries");
  await expect(page.getByRole("heading", { name: "Plan your week first." })).toBeVisible();

  await page.goto("/settings/household");
  await page.getByRole("radio", { name: "2 dinners" }).check();
  await page.getByRole("button", { name: "Save household" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByRole("link", { name: "Your week" }).click();
  await page.getByRole("button", { name: "Plan my week" }).click();
  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");
  await expect(dinners).toHaveCount(2, generated);
  const titles = await dinners.getByRole("heading").allInnerTexts();

  await page.getByRole("link", { name: "Grocery list" }).click();
  await expect(page).toHaveURL(/\/groceries\?week=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  const key = page.getByRole("list", { name: "This week's dinners" });
  for (const title of titles) await expect(key).toContainText(title);
});

test("the grocery list leaves off what the pantry covers and buys only what it's short", async ({
  page,
  user,
}) => {
  void user;
  test.slow();

  // Plenty of rice, and one of the four cans of beans the week needs.
  await page.goto("/pantry");
  for (const [name, amount, unit] of [
    ["Rice", "10", "cup"],
    ["Black beans", "1", "can"],
  ]) {
    await page.getByRole("button", { name: "Add by hand" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Ingredient").fill(name);
    await dialog.getByLabel("Amount").fill(amount);
    await dialog.getByLabel("Unit").selectOption(unit);
    await dialog.getByRole("button", { name: "Add to pantry" }).click();
    await expect(dialog).toBeHidden();
  }

  // The test planner's four dinners each use a cup of rice, a can of beans, and cilantro.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(page.getByRole("list", { name: "Dinners" }).getByRole("listitem")).toHaveCount(4, {
    timeout: 60_000,
  });

  await page.goto("/groceries");
  const kitchen = page.getByRole("region", { name: /Already in your kitchen/ });
  // It's folded away until asked for.
  await kitchen.getByRole("heading", { name: /Already in your kitchen/ }).click();
  await expect(kitchen.getByText("Rice")).toBeVisible();
  const pantryAisle = page.getByRole("list", { name: "Pantry" });
  await expect(pantryAisle.getByText("Rice")).toHaveCount(0);
  // Three more cans, not four.
  const beans = pantryAisle.getByRole("listitem").filter({ hasText: "Black beans" });
  await expect(beans).toContainText("3 cans");
  await expect(beans).toContainText("You have 1");

  // Rice can still go back on the list.
  await kitchen.getByRole("button", { name: "Buy anyway: rice" }).click();
  await expect(pantryAisle.getByRole("listitem").filter({ hasText: "Rice" })).toContainText(
    "4 cups",
  );
  await expect(page.getByRole("region", { name: /Already in your kitchen/ })).toHaveCount(0);
});
