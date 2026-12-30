import { test, expect } from "@playwright/test";
import { clearEmulators } from "./fixtures/auth";

test.beforeEach(async () => {
  await clearEmulators();
});

test("app boots — / redirects to /login when signed out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Sign in to Compass" })).toBeVisible();
});

test("login page shows Compass brand + form", async ({ page, viewport }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in to Compass" })).toBeVisible();
  await expect(page.getByPlaceholder(/you@example/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible();
  // The block beside it is `lg:grid` (≥1024px). Skip it on mobile.
  if (viewport && viewport.width >= 1024) {
    await expect(page.getByText(/know what to do next/i)).toBeVisible();
  }
});

test("not-authorized page renders", async ({ page }) => {
  await page.goto("/not-authorized");
  await expect(page.getByText(/not authorized/i)).toBeVisible();
});
