"use client";

import { useMemo, useSyncExternalStore } from "react";

// Grocery-list choices kept in this browser so they survive a reload in the
// store: what's in the basket, what was put back from the pantry, the products
// picked for the Kroger cart, and how the user is shopping. Per-plan values
// clear out older plans' entries; a new plan starts empty.

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parse(raw: string | null): unknown {
  try {
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * A JSON value in localStorage. `read` turns whatever is stored (possibly
 * nothing, or junk) into a value. With `planPrefix`, saving removes the same
 * prefix's entries for other plans.
 */
function useStored<T>(key: string, read: (value: unknown) => T, planPrefix?: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  // Callers pass module-level functions, so `read` never changes.
  const value = useMemo(() => read(parse(raw)), [raw, read]);

  const save = (next: unknown) => {
    try {
      if (planPrefix) {
        for (const stored of Object.keys(localStorage)) {
          if (stored.startsWith(planPrefix) && stored !== key) localStorage.removeItem(stored);
        }
      }
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Storage can be unavailable (private browsing); the choice just won't persist.
    }
    listeners.forEach((listener) => listener());
  };

  return [value, save] as const;
}

const readNames = (value: unknown) =>
  new Set(Array.isArray(value) ? value.filter((name) => typeof name === "string") : []);

/** A set of item names for one plan. */
export function useStoredSet(prefix: string, planId: string) {
  const [set, save] = useStored(prefix + planId, readNames, prefix);
  return [set, (next: ReadonlySet<string>) => save([...next])] as const;
}

const readPicks = (value: unknown) =>
  new Map(
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        )
      : [],
  );

/** Item name to the UPC the user picked, for one plan. */
export function useStoredPicks(prefix: string, planId: string) {
  const [picks, save] = useStored(prefix + planId, readPicks, prefix);
  return [picks, (next: ReadonlyMap<string, string>) => save(Object.fromEntries(next))] as const;
}

export type ShopMode = "kroger" | "store";

const readMode = (value: unknown): ShopMode | null =>
  value === "kroger" || value === "store" ? value : null;

/** How the user last chose to shop, across plans. Null until they choose. */
export function useShopMode() {
  const [mode, save] = useStored("plantry:shop-mode", readMode);
  return [mode, (next: ShopMode) => save(next)] as const;
}
