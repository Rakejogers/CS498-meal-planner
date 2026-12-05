import { createAccount, expect, newUser, test } from "./fixtures";

test("new users set their household, dinners per week, and food preferences during onboarding and can change them in settings", async ({
  page,
}) => {
  const user = newUser();
  await createAccount(page, user);

  // The rest of the app waits until setup is finished or skipped.
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/onboarding");

  // Everyone starts at two; this household is four.
  await page.getByRole("button", { name: "One more person" }).click();
  await page.getByRole("button", { name: "One more person" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Four dinners a week unless they say otherwise.
  await expect(page.getByRole("radio", { name: "4 dinners" })).toBeChecked();
  await page.getByRole("radio", { name: "3 dinners" }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // One question per step after that.
  await page.getByRole("button", { name: "Vegetarian" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  // Diets are split over two steps that share one answer; both must be saved.
  await page.getByRole("button", { name: "Halal" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Foods you can't eat").fill("Peanuts");
  await page.getByLabel("Foods you can't eat").press("Enter");
  await page.getByRole("button", { name: "Continue" }).click();
  // Nothing to skip: steps can be left empty.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Foods you love").fill("pasta");
  await page.getByLabel("Foods you love").press("Enter");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Thai" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Surprise me").click();
  await page.getByText("Up to 30 min").click();
  await page.getByRole("button", { name: "Continue" }).click();
  // The kitchen step is optional too.
  await page.getByRole("button", { name: "Start planning" }).click();

  // Finishing plans the first week from these answers: three dinners for four.
  await expect(page).toHaveURL("/dashboard", { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: `Hi ${user.name}.` })).toBeVisible();
  const dinners = page.getByRole("list", { name: "Dinners this week" }).getByRole("listitem");
  await expect(dinners).toHaveCount(3);
  await expect(dinners.first()).toContainText("Serves 4");

  // Onboarding only happens once.
  await page.goto("/onboarding");
  await expect(page).toHaveURL("/dashboard");

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL("/settings/preferences");
  await expect(page.getByRole("button", { name: "Vegetarian" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Halal" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Remove peanuts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thai" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: /Surprise me/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Up to 30 min" })).toBeChecked();

  // Changing your mind: a loved food that turns out to be off the table moves lists.
  await page.getByLabel("Foods you can't eat").fill("pasta");
  await page.getByLabel("Foods you can't eat").press("Enter");
  await page.getByLabel("Foods you'd rather skip").fill("olives");
  await page.getByLabel("Foods you'd rather skip").press("Enter");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");

  await page.reload();
  await expect(page.getByRole("button", { name: "Remove olives" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove pasta" })).toHaveCount(1);

  await page.getByRole("link", { name: "Household" }).click();
  await expect(page.getByRole("status")).toContainText("4");
  await expect(page.getByRole("radio", { name: "3 dinners" })).toBeChecked();
  await page.getByRole("button", { name: "One fewer person" }).click();
  await page.getByRole("radio", { name: "5 dinners" }).check();
  await page.getByRole("button", { name: "Save household" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("status")).toContainText("3");
  await expect(page.getByRole("radio", { name: "5 dinners" })).toBeChecked();
});
