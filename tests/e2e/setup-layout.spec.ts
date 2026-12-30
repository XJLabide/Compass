import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, signInWithoutOnboarding } from "./fixtures/auth";

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Phone sizes only");
  await clearEmulators();
});

/** The phone rules from phone-layout.spec.ts, for screens outside the app. */
async function expectToFit(page: Page, within: string, label: string) {
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const broken = await page.evaluate((within) => {
      const all = [...document.querySelectorAll<HTMLElement>(`${within} *`)].filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 1 && box.height > 1;
      });
      const says = (element: HTMLElement) => element.textContent?.trim().slice(0, 40) || element.id;
      const size = (element: HTMLElement) => parseFloat(getComputedStyle(element).fontSize);
      return [
        ...all.filter((el) => el.getBoundingClientRect().right > innerWidth + 1).map((el) => `cut off: ${says(el)}`),
        ...all
          .filter((el) => el.matches("button, a[href], input, select"))
          .filter((el) => el.getBoundingClientRect().height < 43.5)
          .map((el) => `small: ${says(el)}`),
        ...all.filter((el) => el.matches("input, select") && size(el) < 16).map((el) => `zooms: ${says(el)}`),
        ...all
          .filter((el) => size(el) < 12 && [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()))
          .map((el) => `tiny: ${says(el)}`),
      ];
    }, within);
    expect(broken, `${label} at ${width}`).toEqual([]);
  }
}

test("sign-in and the pages around it fit a phone", async ({ page }) => {
  for (const path of ["/login", "/not-authorized", "/no-such-page"]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    await expectToFit(page, "main", path);
  }
  await page.goto("/login");
  await page.getByLabel("Email").fill("not an email");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
});

test("every setup step fits a phone, with its button in view", async ({ page }) => {
  test.slow();
  await signInWithoutOnboarding(page, `setup-layout-${Date.now()}@compass.test`);
  const wizard = page.getByRole("dialog");
  const next = wizard.getByRole("button", { name: "Next" });
  const check = async (step: number) => {
    await expect(wizard.getByText(`Step ${step} of 6`)).toBeVisible({ timeout: 15_000 });
    // The question is announced, and the page opens at its top.
    await expect(wizard.locator("[data-step-heading]")).toBeFocused();
    await expectToFit(page, "[role=dialog]", `step ${step}`);
    await expect(wizard.locator("form > div").last().getByRole("button").last()).toBeInViewport();
  };
  await check(1);
  await next.click();
  await check(2);
  await next.click();
  await wizard.getByRole("button", { name: /^Lose fat \+ build muscle/ }).click();
  await wizard.getByRole("group", { name: "Calorie approach" }).getByRole("button").first().click();
  await expectToFit(page, "[role=dialog]", "step 3");
  await next.click();
  await check(4);
  await wizard.getByLabel(/^Age/).fill("30");
  await wizard.getByRole("button", { name: "Female" }).click();
  await wizard.getByRole("button", { name: "ft + in" }).click();
  await wizard.getByLabel("Height, feet").fill("5");
  await wizard.getByLabel("Inches").fill("6");
  await wizard.getByLabel(/^Current weight/).fill("9");
  await expect(wizard.getByRole("alert")).toContainText("Enter a weight from");
  await expectToFit(page, "[role=dialog]", "step 4 filled in");
  await expect(next).toBeDisabled();
  await wizard.getByLabel(/^Current weight/).fill("150");
  await next.click();
  await check(5);
  await wizard.getByRole("button", { name: /^Active/ }).click();
  await next.click();
  await check(6);
});
