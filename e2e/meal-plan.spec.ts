import { expect, test } from "./fixtures";

test("users can plan their week, keep it, and swap in different dinners", async ({
  page,
  user,
}) => {
  // A reused `npm run dev` server plans with the real model, which takes longer.
  test.slow();
  const generated = { timeout: 60_000 };
  await expect(page.getByRole("heading", { name: `Hi ${user.name}.` })).toBeVisible();

  await page.getByRole("button", { name: "Plan my week" }).click();

  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");
  await expect(dinners).toHaveCount(4, generated);
  // New accounts cook for two.
  await expect(dinners.first()).toContainText("Serves 2");
  await expect(dinners.first()).toContainText(/\d+ min/);
  const firstDinner = await dinners.first().getByRole("heading").innerText();

  // The plan is saved, not just on screen.
  await page.reload();
  await expect(dinners).toHaveCount(4);

  // Asking for more swaps in different dinners rather than adding to the plan.
  await page.getByRole("button", { name: "Plan more dinners" }).click();
  await expect(dinners.first().getByRole("heading")).not.toHaveText(firstDinner, generated);
  await expect(dinners).toHaveCount(4);
});

test("swapping a dinner changes only that one, and made dinners can be rated", async ({
  page,
  user,
}) => {
  void user;
  test.slow();

  await page.getByRole("button", { name: "Plan my week" }).click();
  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");
  const [made, swapped] = [dinners.nth(0), dinners.nth(1)];
  await made.getByRole("button", { name: "I made this" }).click({ timeout: 60_000 });
  await expect(made.getByText("Made", { exact: true })).toBeVisible();
  // A made dinner can't be swapped, but can be rated, and the rating is saved.
  await expect(made.getByRole("button", { name: /^Swap/ })).toHaveCount(0);
  // The button shows pressed right away, so wait for the save itself before reloading.
  const saved = page.waitForResponse((response) => response.request().method() === "POST");
  await made.getByRole("button", { name: "Make it again" }).click();
  await saved;
  await page.reload();
  await expect(made.getByRole("button", { name: "Make it again" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const title = await swapped.getByRole("heading").innerText();
  const link = await swapped.getByRole("link", { name: title }).getAttribute("href");
  await swapped.getByRole("button", { name: `Swap ${title}` }).click();
  await swapped.getByRole("button", { name: "Takes too long" }).click();
  await expect(swapped.getByRole("heading")).not.toHaveText(title, { timeout: 60_000 });

  // The rest of the week is untouched, and the swapped dinner keeps its link.
  await expect(dinners).toHaveCount(4);
  await expect(made.getByText("Made", { exact: true })).toBeVisible();
  await expect(swapped.getByRole("link")).toHaveAttribute("href", link!);
});

test("users can plan next week ahead, but no further, and switch between weeks", async ({
  page,
  user,
}) => {
  void user;
  test.slow();
  const generated = { timeout: 60_000 };
  const weeks = page.getByRole("navigation", { name: "Weeks" });
  const dinners = page.getByRole("list", { name: "Dinners" }).getByRole("listitem");

  await expect(weeks).toContainText("This week");
  await page.getByRole("button", { name: "Plan my week" }).click();
  await expect(dinners).toHaveCount(4, generated);
  const thisWeeksDinner = await dinners.first().getByRole("heading").innerText();

  await weeks.getByRole("link", { name: "Next week", exact: true }).click();
  await expect(weeks).toContainText("Next week");
  // Next week is as far ahead as planning goes.
  await expect(weeks.getByRole("link", { name: "Next week", exact: true })).toHaveCount(0);
  await expect(dinners).toHaveCount(0);
  await page.getByRole("button", { name: "Plan next week" }).click();
  await expect(dinners).toHaveCount(4, generated);
  await expect(dinners.first().getByRole("heading")).not.toHaveText(thisWeeksDinner);

  // Each week keeps its own dinners, and its grocery list follows.
  await page.getByRole("link", { name: "Grocery list" }).click();
  await expect(
    page.getByRole("navigation", { name: "Grocery list week" }).getByRole("link", {
      name: "Next week",
    }),
  ).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await weeks.getByRole("link", { name: "Back to this week" }).click();
  await expect(weeks).toContainText("This week");
  await expect(dinners.first().getByRole("heading")).toHaveText(thisWeeksDinner);
});
