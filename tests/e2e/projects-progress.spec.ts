import { test, expect, type Page } from "@playwright/test";

import { clearEmulators, seedUserDocument, signIn } from "./fixtures/auth";
import { daysAgo } from "./fixtures/home";
import { seedFinishedTodos, seedProjects } from "./fixtures/projects";

let uid: string;

test.beforeEach(async ({ page }) => {
  await clearEmulators();
  uid = await signIn(page);
});

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("todos due within a week are listed, and lead to their board", async ({ page }) => {
  await seedProjects(uid);
  const due = (id: string, title: string, days: number, fields = {}) =>
    seedUserDocument(uid, `todos/${id}`, {
      title,
      done: false,
      projectId: "video",
      projectColumnId: "script",
      dueDate: daysAgo(-days),
      ...fields,
    });
  await due("late", "Book the studio", -2);
  await due("last", "Send the invoice", 7);
  await due("far", "Plan the next one", 8);
  await due("ticked", "Pick the music", 1, { done: true });
  await seedUserDocument(uid, "todos/loose", { title: "Buy milk", done: false, dueDate: daysAgo(0) });
  await page.goto("/projects");

  const rows = card(page, "Due soon").getByRole("button");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Book the studio");
  await expect(rows.nth(0)).toContainText("2 days late");
  await expect(rows.nth(1)).toContainText("Portfolio site");
  await expect(rows.nth(1)).toContainText("Tomorrow");
  await expect(rows.nth(2)).toContainText("Send the invoice");

  // The tabs narrow these cards too.
  await page.getByRole("tab", { name: "Dev" }).click();
  await expect(card(page, "Due soon")).toHaveCount(0);
  await page.getByRole("tab", { name: "All" }).click();
  await rows.nth(0).click();
  await expect(page.getByRole("heading", { level: 1, name: "Product video" })).toBeVisible();
});

test("finished todos are listed and counted by day", async ({ page }) => {
  await seedProjects(uid);
  await page.goto("/projects");
  await expect(card(page, "Portfolio site")).toBeVisible();
  // "Design the home page" is done, but when is not known.
  await expect(card(page, "Finished lately")).toHaveCount(0);
  await expect(card(page, "Todos finished")).toHaveCount(0);

  await seedFinishedTodos(uid);
  const finished = card(page, "Finished lately");
  await expect(finished.getByRole("button")).toHaveCount(3);
  await expect(finished.getByRole("button").first()).toContainText("Collect references 1");
  await expect(finished).toContainText("and 4 more");
  const chart = card(page, "Todos finished");
  await expect(chart).toContainText("6 in the last 7 days");
  await expect(chart.getByRole("listitem")).toHaveCount(7);
  await expect(chart.getByRole("listitem").last()).toContainText("Today: 2 todos");

  await card(page, "Portfolio site").getByRole("checkbox", { name: "Write the case study" }).click();
  await expect(chart).toContainText("7 in the last 7 days");
  await expect(finished.getByRole("button").first()).toContainText("Write the case study");
});

test("the first project can start from a board", async ({ page }) => {
  await page.goto("/projects");
  await page.getByLabel("Project name").fill("My garden blog");
  await page.getByRole("button", { name: "Use the Blog post board" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("My garden blog");
  await expect(dialog).toContainText("Adds 4 todos: Outline, Draft, Edit, Publish.");
  await dialog.getByRole("button", { name: "Create project" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "My garden blog" })).toBeVisible();
  const titles = () =>
    page
      .getByRole("region", { name: "Backlog", exact: true })
      .getByRole("checkbox")
      .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
  await expect.poll(titles).toEqual(["Outline", "Draft", "Edit", "Publish"]);
  await page.getByRole("button", { name: "Back to all projects" }).click();
  await expect(card(page, "Next: Outline")).toContainText("My garden blog, 4 todos left");
  await expect(card(page, "My garden blog")).toContainText("Content");
});

test("a later project can start from a board too", async ({ page }) => {
  await seedProjects(uid);
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  const name = dialog.getByLabel("Name", { exact: true });
  await expect(dialog.getByRole("button", { name: "Empty board" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Video", exact: true }).click();
  await expect(name).toHaveValue("Video");
  await expect(dialog.getByRole("button", { name: "Content" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Website" }).click();
  await expect(name).toHaveValue("Website");
  // A name that was typed is kept.
  await name.fill("Shop");
  await dialog.getByRole("button", { name: "Empty board" }).click();
  await expect(name).toHaveValue("Shop");
  await expect(dialog).not.toContainText("Adds 4 todos");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});
