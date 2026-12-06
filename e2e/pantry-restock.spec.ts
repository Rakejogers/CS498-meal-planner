import { createAccount, expect, newUser, test } from "./fixtures";

// A 1×1 PNG, enough for the browser to shrink and the test reader to "see".
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("new users stock their kitchen as the last step of setup", async ({ page }) => {
  test.slow();
  await createAccount(page, newUser());

  // Straight through the questions to the kitchen step.
  while (
    !(await page.getByRole("heading", { name: "What's already in your kitchen?" }).isVisible())
  ) {
    await page.getByRole("button", { name: "Continue" }).click();
  }

  await page.getByRole("button", { name: /Tap staples/ }).click();
  await page.getByRole("button", { name: "Eggs", exact: true }).click();

  await page.getByRole("button", { name: /Describe it/ }).click();
  await page.getByLabel("What do you have?").fill("chicken thighs, spinach");
  await page.getByRole("button", { name: "Find the foods" }).click();

  // The test reader sees eggs, milk, and spinach in any photo.
  await page.getByLabel("Photos of your kitchen").setInputFiles({
    name: "fridge.png",
    mimeType: "image/png",
    buffer: PHOTO,
  });
  const draft = page.getByRole("list", { name: "4 foods to add" });
  await expect(draft).toBeVisible();
  await draft.getByRole("button", { name: "Remove chicken thighs" }).click();
  await expect(page.getByRole("list", { name: "3 foods to add" })).toBeVisible();

  await page.getByRole("button", { name: "Start planning" }).click();
  await expect(page).toHaveURL("/dashboard", { timeout: 60_000 });

  await page.goto("/pantry");
  for (const food of ["eggs", "milk", "spinach"]) {
    await expect(page.getByRole("button", { name: `Edit ${food}` })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Edit chicken thighs" })).toHaveCount(0);
  // The photo saw the milk was nearly gone.
  await expect(page.getByRole("button", { name: "Edit milk" })).toContainText("Running low");
});

test("groceries from a store trip go into the pantry once the user says they're home", async ({
  page,
  user,
}) => {
  void user;
  test.slow();

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(
    page.getByRole("list", { name: "Dinners this week" }).getByRole("listitem").first(),
  ).toBeVisible({ timeout: 60_000 });

  await page.goto("/groceries");
  await page.getByRole("button", { name: "I bought these" }).click();
  const arrival = page.getByRole("region", { name: "Put your groceries away" });
  await expect(arrival).toBeVisible();

  // Until it's answered, the dashboard asks about it too.
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /Groceries home\?/ })).toBeVisible();
  await page.getByRole("link", { name: /Groceries home\?/ }).click();

  // The cilantro didn't make it home.
  await arrival.getByRole("checkbox", { name: /Cilantro/ }).uncheck();
  await arrival.getByRole("button", { name: "Add 2 to pantry" }).click();
  await expect(arrival).toBeHidden();

  for (const food of ["rice", "black beans"]) {
    await expect(page.getByRole("button", { name: `Edit ${food}` })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Edit cilantro" })).toHaveCount(0);

  // Once it's put away, nothing asks again.
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /Groceries home\?/ })).toHaveCount(0);
  await page.goto("/groceries");
  await expect(page.getByText(/You put this week's groceries away/)).toBeVisible();
});
