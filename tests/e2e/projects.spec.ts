import { test, expect, type Page } from "@playwright/test";
import { clearActiveDay, clearEmulators, signIn } from "./fixtures/auth";
import { seedProjects } from "./fixtures/projects";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

async function choose(page: Page, name: string, action: string) {
  await page.getByRole("button", { name: `More for ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

/** Phones show one column at a time. */
async function showColumn(page: Page, name: string, isMobile: boolean) {
  if (isMobile) await page.getByRole("tab", { name: new RegExp(`^${name} \\d+$`) }).click();
  return page.getByRole("region", { name, exact: true });
}

test("the first project only needs a name", async ({ page }) => {
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "What are you working on?" })).toBeVisible();
  await page.getByLabel("Project name").fill("Garden");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Garden" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Backlog", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Open Garden board" })).toBeVisible();
});

test("a project keeps every detail it was given", async ({ page }) => {
  await page.goto("/projects");
  await page.getByLabel("Project name").fill("Launch");
  await page.getByRole("button", { name: "Add details first" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Launch");
  await dialog.getByRole("button", { name: "Content" }).click();
  await dialog.getByLabel("Topic").fill("Devlog");
  await dialog.getByRole("button", { name: "YouTube" }).click();
  await dialog.getByRole("button", { name: "Remove Backlog" }).click();
  await dialog.getByRole("button", { name: "Move Done earlier" }).click();
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("region", { name: "About" })).toContainText("Topic: Devlog");
  await page.getByRole("button", { name: "Back to all projects" }).click();
  const card = page.getByRole("region", { name: "Launch" });
  await expect(card).toContainText("Content");
  await expect(card).toContainText("YouTube");
});

test.describe("with projects", () => {
  test.beforeEach(async ({ page }) => {
    await seedProjects(uid);
    await page.goto("/projects");
  });

  test("the list shows what is next, and can be searched and filtered", async ({ page }) => {
    await expect(page.getByRole("region", { name: "Next: Write the case study" })).toContainText(
      "Portfolio site, 2 todos left",
    );
    await expect(page.getByRole("region", { name: "Portfolio site" })).toContainText("1 of 3 done");
    await expect(page.getByText("2 projects, 1 of 4 todos done (25%)")).toBeVisible();
    await page.getByRole("tab", { name: "Content" }).click();
    await expect(page.getByRole("region", { name: "Portfolio site" })).toHaveCount(0);
    await page.getByRole("tab", { name: "All" }).click();
    await page.getByLabel("Search projects").fill("tailwind");
    await expect(page.getByRole("region", { name: "Product video" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Portfolio site" })).toBeVisible();
    await page.getByLabel("Search projects").fill("nothing like it");
    await expect(page.getByText("No project matches that.")).toBeVisible();
  });

  test("a todo can be ticked from the list", async ({ page }) => {
    const card = page.getByRole("region", { name: "Portfolio site", exact: true });
    await card.getByRole("checkbox", { name: "Write the case study" }).click();
    await expect(card).toContainText("2 of 3 done");
  });

  test("ticking waits until a day is started", async ({ page }) => {
    await clearActiveDay(uid);
    await page.getByRole("button", { name: "Open Portfolio site board" }).click();
    await expect(page.getByRole("link", { name: "Start your day to tick todos" })).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Write the case study" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  test("todos are added, edited, moved and deleted on the board", async ({ page, isMobile }) => {
    await page.getByRole("button", { name: "Open Portfolio site board" }).click();
    await page.getByRole("button", { name: "Add todo", exact: true }).click();
    let dialog = page.getByRole("dialog", { name: "Add todo" });
    await dialog.getByLabel("Title").fill("Buy a domain");
    await dialog.getByLabel("Priority").selectOption("low");
    await dialog.getByLabel("Repeat").selectOption("weekly");
    await dialog.getByLabel("Note").fill("Check the price");
    await dialog.getByRole("button", { name: "Add todo" }).click();
    const backlog = await showColumn(page, "Backlog", isMobile);
    await expect(backlog).toContainText("Check the price");
    await expect(backlog).toContainText(/low priority/i);
    await expect(backlog).toContainText("Repeats weekly");

    await choose(page, "Buy a domain", "Edit");
    dialog = page.getByRole("dialog", { name: "Edit todo" });
    await dialog.getByLabel("Title").fill("Renew the domain");
    await dialog.getByLabel("Note").fill("");
    await dialog.getByRole("button", { name: "Save todo" }).click();
    await expect(backlog.getByRole("checkbox", { name: "Renew the domain" })).toBeVisible();
    await expect(backlog).not.toContainText("Check the price");

    await choose(page, "Renew the domain", "Move to Done");
    const done = page.getByRole("region", { name: "Done", exact: true });
    await expect(done.getByRole("checkbox", { name: "Renew the domain" })).toBeChecked();

    // It repeats, so finishing it left the next one where it was.
    await showColumn(page, "Backlog", isMobile);
    await expect(backlog.getByRole("checkbox", { name: "Renew the domain" })).not.toBeChecked();
    await backlog.getByRole("button", { name: "More for Renew the domain" }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(backlog.getByRole("checkbox", { name: "Renew the domain" })).toHaveCount(0);
  });

  test("todos are dragged by their handle", async ({ page, isMobile }) => {
    await page.getByRole("button", { name: "Open Portfolio site board" }).click();
    const backlog = await showColumn(page, "Backlog", isMobile);
    const titles = () => backlog.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
    await expect.poll(titles).toEqual(["Write the case study", "Add contact form to Portfolio site"]);
    const from = (await page.getByRole("button", { name: "Drag Write the case study" }).boundingBox())!;
    const to = (await page.getByRole("button", { name: /^Drag Add contact form/ }).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height - 4, { steps: 5 });
    await page.mouse.up();
    await expect.poll(titles).toEqual(["Add contact form to Portfolio site", "Write the case study"]);
  });

  test("columns are added, renamed, moved and deleted", async ({ page, isMobile }) => {
    await page.getByRole("button", { name: "Open Product video board" }).click();
    await choose(page, "Product video", "Add column");
    await page.getByRole("dialog").getByLabel("Name").fill("Review");
    await page.getByRole("dialog").getByRole("button", { name: "Add column" }).click();
    await showColumn(page, "Review", isMobile);
    await choose(page, "Review column", "Rename");
    await page.getByRole("dialog").getByLabel("Name").fill("Feedback");
    await page.getByRole("dialog").getByRole("button", { name: "Save name" }).click();
    const names = () =>
      isMobile
        ? page.getByRole("tab").allTextContents()
        : page.getByRole("button", { name: /^More for .* column$/ }).evaluateAll((buttons) =>
            buttons.map((button) => button.getAttribute("aria-label")),
          );
    await showColumn(page, "Feedback", isMobile);
    await choose(page, "Feedback column", "Move left");
    await expect
      .poll(names)
      .toEqual(
        isMobile
          ? ["Script 1", "Feedback 0", "Publish 0"]
          : ["More for Script column", "More for Feedback column", "More for Publish column"],
      );
    await choose(page, "Feedback column", "Delete column");
    await expect(page.getByRole("region", { name: "Feedback", exact: true })).toHaveCount(0);
    await showColumn(page, "Script", isMobile);
    await page.getByRole("button", { name: "More for Script column" }).click();
    await expect(page.getByRole("menuitem", { name: "Delete once empty" })).toBeDisabled();
  });

  test("a project is renamed, archived and deleted, and its todos stay", async ({ page }) => {
    await page.getByRole("button", { name: "Open Product video board" }).click();
    await choose(page, "Product video", "Edit project");
    await page.getByRole("dialog").getByLabel("Name").fill("Launch video");
    await page.getByRole("dialog").getByRole("button", { name: "Save project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Launch video" })).toBeVisible();
    await choose(page, "Launch video", "Archive");
    await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
    await expect(page.getByRole("button", { name: "Open Launch video board" })).toHaveCount(0);

    await page.getByRole("button", { name: "Open Portfolio site board" }).click();
    await choose(page, "Portfolio site", "Delete");
    await page.getByRole("dialog").getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByRole("heading", { name: "What are you working on?" })).toBeVisible();
    await page.goto("/todos");
    await expect(page.getByRole("checkbox", { name: "Write the case study" })).toBeVisible();
  });
});
