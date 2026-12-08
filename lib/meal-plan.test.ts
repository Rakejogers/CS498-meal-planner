import { describe, expect, it } from "vitest";
import {
  currentWeekStart,
  isPlannableWeek,
  localDate,
  parseWeekStart,
  removeUnsafeMeals,
  upcomingWeekStart,
  weekNeighbors,
  type Meal,
} from "./meal-plan";

const meal = (title: string, ...ingredients: string[]): Meal => ({
  title,
  summary: "",
  totalMinutes: 30,
  servings: 2,
  ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: "each", aisle: "other" })),
  steps: ["Cook it."],
});

const titles = (meals: Meal[]) => meals.map((m) => m.title);

describe("removeUnsafeMeals", () => {
  it("removes meals that use a can't-eat food under another name or form", () => {
    const { safe, removed } = removeUnsafeMeals(
      [
        meal("Satay noodles", "Peanut butter", "rice noodles"),
        meal("Garlic scampi", "shrimp", "linguine"),
        meal("Bean chili", "black beans", "tomatoes"),
      ],
      { cannotEat: ["peanuts", "shellfish"], dietaryRestrictions: [] },
    );

    expect(titles(safe)).toEqual(["Bean chili"]);
    expect(removed.map((r) => r.food)).toEqual(["peanuts", "shrimp"]);
  });

  it("applies allergy restrictions without blocking foods that only share letters", () => {
    const { safe } = removeUnsafeMeals(
      [
        meal("Eggplant parm", "eggplant"),
        meal("Fried rice", "rice", "eggs"),
        meal("Pesto", "pine nuts"),
      ],
      { cannotEat: [], dietaryRestrictions: ["egg-free", "nut-free"] },
    );

    expect(titles(safe)).toEqual(["Eggplant parm"]);
  });
});

describe("localDate", () => {
  it("uses the date in the time zone, which can differ from the server's UTC date", () => {
    expect(localDate(new Date("2026-11-03T02:00:00Z"), "America/New_York")).toBe("2026-11-02");
  });
});

describe("currentWeekStart", () => {
  it("counts Sunday as the end of the week, not the start", () => {
    expect(currentWeekStart("2026-10-26")).toBe("2026-10-26"); // Monday
    expect(currentWeekStart("2026-10-27")).toBe("2026-10-26"); // Tuesday
    expect(currentWeekStart("2026-11-01")).toBe("2026-10-26"); // Sunday
  });
});

describe("upcomingWeekStart", () => {
  it("plans for this Monday on a Monday and the next Monday otherwise", () => {
    expect(upcomingWeekStart("2026-10-26")).toBe("2026-10-26"); // Monday
    expect(upcomingWeekStart("2026-10-25")).toBe("2026-10-26"); // Sunday
    expect(upcomingWeekStart("2026-10-27")).toBe("2026-11-02"); // Tuesday
  });

  it("rolls over the end of the year", () => {
    expect(upcomingWeekStart("2026-12-31")).toBe("2027-01-04");
  });
});

describe("parseWeekStart", () => {
  it("snaps any real date to its Monday and rejects anything else", () => {
    expect(parseWeekStart("2026-12-07")).toBe("2026-12-07");
    expect(parseWeekStart("2026-12-10")).toBe("2026-12-07");
    expect(parseWeekStart("2026-02-31")).toBeNull();
    expect(parseWeekStart("next week")).toBeNull();
    expect(parseWeekStart(["2026-12-07"])).toBeNull();
    expect(parseWeekStart(undefined)).toBeNull();
  });
});

describe("isPlannableWeek", () => {
  // Tuesday, December 8, 2026.
  const today = "2026-12-08";

  it("allows this week and next, but not past weeks or two weeks out", () => {
    expect(isPlannableWeek("2026-11-30", today)).toBe(false);
    expect(isPlannableWeek("2026-12-07", today)).toBe(true);
    expect(isPlannableWeek("2026-12-14", today)).toBe(true);
    expect(isPlannableWeek("2026-12-21", today)).toBe(false);
  });
});

describe("weekNeighbors", () => {
  const today = "2026-12-08"; // This week starts December 7.

  it("goes back only through planned weeks and forward no further than next week", () => {
    const planned = ["2026-11-09", "2026-11-30"];
    expect(weekNeighbors("2026-12-14", today, planned)).toEqual({
      previous: "2026-12-07",
      next: null,
    });
    // This week is a stop even with nothing planned, and empty past weeks are skipped.
    expect(weekNeighbors("2026-12-07", today, planned)).toEqual({
      previous: "2026-11-30",
      next: "2026-12-14",
    });
    expect(weekNeighbors("2026-11-30", today, planned)).toEqual({
      previous: "2026-11-09",
      next: "2026-12-07",
    });
    expect(weekNeighbors("2026-11-09", today, planned)).toEqual({
      previous: null,
      next: "2026-11-30",
    });
  });

  it("finds its way back from an unplanned past week opened by link", () => {
    expect(weekNeighbors("2026-11-16", today, ["2026-11-09"])).toEqual({
      previous: "2026-11-09",
      next: "2026-12-07",
    });
  });
});
