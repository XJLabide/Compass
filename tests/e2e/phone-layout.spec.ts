import { test, expect, type Page } from "@playwright/test";
import { clearEmulators, signIn } from "./fixtures/auth";

/**
 * The phone rules every restyled page must meet. See
 * docs/COMPASS_DESIGN_ROLLOUT_PLAN.md.
 *
 * `known` lists what a page still breaks. Restyling a page empties its list:
 * the test fails both for a new problem and for one that is listed but gone.
 */
type Rule = "sideways" | "cut off" | "small controls" | "zooming fields" | "tiny text";

const PAGES: { path: string; known: Rule[] }[] = [
  { path: "/today", known: ["zooming fields"] },
  { path: "/", known: ["small controls", "tiny text"] },
  { path: "/nutrition", known: ["small controls", "zooming fields"] },
  { path: "/nutrition/history", known: ["small controls", "zooming fields"] },
  { path: "/fitness", known: ["small controls", "tiny text", "zooming fields"] },
  { path: "/fitness/running", known: ["tiny text"] },
  { path: "/fitness/sports", known: ["tiny text"] },
  { path: "/workout", known: ["small controls", "tiny text"] },
  { path: "/calendar", known: ["cut off", "small controls"] },
  { path: "/projects", known: ["cut off", "small controls", "zooming fields"] },
  { path: "/goals", known: ["small controls"] },
  { path: "/todos", known: ["small controls", "zooming fields"] },
  { path: "/todos?tab=routines", known: ["small controls", "tiny text", "zooming fields"] },
  { path: "/money", known: ["small controls", "tiny text", "zooming fields"] },
  { path: "/money/transactions", known: ["small controls", "zooming fields"] },
  { path: "/nori", known: ["small controls", "tiny text", "zooming fields"] },
  { path: "/settings", known: ["cut off", "small controls", "tiny text", "zooming fields"] },
  { path: "/check-in", known: ["zooming fields"] },
];

async function brokenRules(page: Page): Promise<Rule[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const isShown = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== "hidden";
    };
    const scrollsSideways = (element: Element | null) => {
      for (let node = element; node && node !== document.body; node = node.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
      }
      return false;
    };
    const fontSize = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
    const shown = [...document.querySelectorAll("main *, nav[aria-label='Primary'] *")].filter(isShown);
    const controls = shown.filter((element) =>
      element.matches(
        "button, a[href], select, textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio])",
      ),
    );

    const rules: [string, boolean][] = [
      ["sideways", document.documentElement.scrollWidth > width],
      [
        "cut off",
        shown.some(
          (element) => element.getBoundingClientRect().right > width + 1 && !scrollsSideways(element),
        ),
      ],
      ["small controls", controls.some((element) => element.getBoundingClientRect().height < 43.5)],
      [
        "zooming fields",
        controls.some((element) => element.matches("input, select, textarea") && fontSize(element) < 16),
      ],
      [
        "tiny text",
        shown.some(
          (element) =>
            fontSize(element) < 12 &&
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            ),
        ),
      ],
    ];
    return rules.filter(([, broken]) => broken).map(([rule]) => rule);
  }) as Promise<Rule[]>;
}

test.describe("phone layout", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-chromium", "Phone sizes only");
    await clearEmulators();
    await signIn(page);
  });

  for (const { path, known } of PAGES) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("main .animate-pulse")).toHaveCount(0);

      const found = new Set<Rule>();
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 740 });
        for (const rule of await brokenRules(page)) found.add(rule);
      }
      expect([...found].sort()).toEqual([...known].sort());
    });
  }
});
