import { test, expect, type Page } from "@playwright/test";
import {
  clearEmulators,
  readFirestoreFields,
  seedUserDocument,
  signIn,
} from "./fixtures/auth";

type Reply = string | { tool: string; args: object } | "error";
interface SentMessage {
  role: string;
  content: string;
}

/** Answers for the assistant, in order. Returns what the app sent each time. */
async function mockAssistant(page: Page, replies: Reply[]): Promise<SentMessage[][]> {
  const sent: SentMessage[][] = [];
  await page.route("**/api/nori", async (route) => {
    const reply = replies[sent.length] ?? "No more answers.";
    sent.push((route.request().postDataJSON() as { messages: SentMessage[] }).messages);
    if (reply === "error") {
      await route.fulfill({ status: 502, json: { error: "OpenRouter 401: secret details" } });
      return;
    }
    const delta =
      typeof reply === "string"
        ? { content: reply }
        : {
            tool_calls: [
              {
                index: 0,
                id: `call-${sent.length}`,
                function: { name: reply.tool, arguments: JSON.stringify(reply.args) },
              },
            ],
          };
    await route.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`,
    });
  });
  return sent;
}

async function ask(page: Page, text: string) {
  await page.getByLabel("Message Nori").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

/** The list is beside the chat on wide screens and in a sheet on phones. */
async function openChats(page: Page, isMobile: boolean) {
  if (!isMobile) return page.getByRole("region", { name: "Chats" });
  await page.getByRole("button", { name: "Chats" }).click();
  return page.getByRole("dialog", { name: "Chats" });
}

test.describe("Nori", () => {
  let uid: string;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    uid = await signIn(page);
  });

  test("chats can be started, switched, and deleted", async ({ page, isMobile }) => {
    await mockAssistant(page, ["You have a quiet day.", "Try rice and eggs."]);
    await page.goto("/nori");
    const log = page.getByRole("log");
    await expect(
      page.getByRole("heading", { name: "What do you want to know?" }),
    ).toBeVisible();
    await ask(page, "How is my day?");
    await expect(log).toContainText("You have a quiet day.");

    await page.getByRole("button", { name: "New chat" }).click();
    await expect(log).not.toContainText("You have a quiet day.");
    await ask(page, "What should I cook?");
    await expect(log).toContainText("Try rice and eggs.");

    let chats = await openChats(page, isMobile);
    await chats.getByRole("button", { name: /^How is my day\?/ }).click();
    await expect(log).toContainText("You have a quiet day.");
    await expect(log).not.toContainText("Try rice and eggs.");
    // Still open after leaving the page.
    await page.reload();
    await expect(log).toContainText("You have a quiet day.");

    chats = await openChats(page, isMobile);
    await chats.getByRole("button", { name: "Delete chat: How is my day?" }).click();
    await page
      .getByRole("dialog", { name: "Delete this chat?" })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(log).toContainText("Try rice and eggs.");
    await expect(page.getByText("How is my day?")).toHaveCount(0);
  });

  test("a lookup is followed by an answer", async ({ page }) => {
    await seedUserDocument(uid, "todos/invoice", { title: "Send invoice", done: false });
    const sent = await mockAssistant(page, [
      { tool: "list_todos", args: {} },
      "You have one todo: **Send invoice**.",
    ]);
    await page.goto("/nori");
    await ask(page, "What is on my list?");

    await expect(page.getByRole("log")).toContainText("You have one todo: Send invoice.");
    expect(sent).toHaveLength(2);
    expect(sent[1].at(-1)).toMatchObject({ role: "tool" });
    expect(sent[1].at(-1)?.content).toContain("Send invoice");
  });

  test("a change is made only after it is confirmed", async ({ page }) => {
    await mockAssistant(page, [
      { tool: "add_todo", args: { title: "Book dentist" } },
      "Left it out.",
      { tool: "add_todo", args: { title: "Call the bank" } },
      "It is on your list.",
    ]);
    const readTitles = async () => {
      const response = await page.request.get(
        `http://127.0.0.1:8281/v1/projects/demo-compass-e2e/databases/p-tracker/documents/users/${uid}/todos`,
        { headers: { Authorization: "Bearer owner" } },
      );
      const { documents = [] } = (await response.json()) as {
        documents?: { fields: { title: { stringValue: string } } }[];
      };
      return documents.map(({ fields }) => fields.title.stringValue);
    };
    await page.goto("/nori");
    const log = page.getByRole("log");

    await ask(page, "Add a todo: book dentist");
    const card = log.getByRole("region", { name: "Add todo?" });
    await expect(card).toContainText("Book dentist");
    expect(await readTitles()).toEqual([]);
    await card.getByRole("button", { name: "Skip" }).click();
    await expect(log).toContainText("Skipped: Add todo");
    await expect(log).toContainText("Left it out.");
    expect(await readTitles()).toEqual([]);

    await ask(page, "Add a todo: call the bank");
    await card.getByRole("button", { name: "Confirm" }).click();
    await expect(log).toContainText("Done: Add todo");
    await expect(log).toContainText("It is on your list.");
    expect(await readTitles()).toEqual(["Call the bank"]);
  });

  test("a failed answer can be asked for again", async ({ page }) => {
    const sent = await mockAssistant(page, ["error", "Here now."]);
    await page.goto("/nori");
    await ask(page, "Hello");
    const alert = page.getByRole("log").getByRole("alert");
    await expect(alert).toContainText("Nori couldn't answer.");
    await expect(alert).not.toContainText("secret details");
    // It waits to be asked.
    await page.waitForTimeout(500);
    expect(sent).toHaveLength(1);

    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("log")).toContainText("Here now.");
    // The question was not sent or saved twice.
    expect(sent[1].filter(({ role }) => role === "user")).toHaveLength(1);
    await expect
      .poll(async () => {
        const thread = await readFirestoreFields(page, `users/${uid}/noriThreads/default`);
        return thread?.title?.stringValue;
      })
      .toBe("Hello");
  });

  test("the message box stays above the tab bar and the keyboard", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Phones only");
    await page.setViewportSize({ width: 390, height: 844 });
    const longAnswer = Array.from({ length: 40 }, (_, line) => `Line ${line}`).join("\n\n");
    await mockAssistant(page, [longAnswer]);
    await page.goto("/nori");
    await ask(page, "Tell me everything");
    // The newest text is in view, right above the box.
    await expect(page.getByText("Line 39")).toBeInViewport();
    const box = page.getByLabel("Message Nori");
    const tabs = page.getByRole("navigation", { name: "Primary" });
    const bottomOf = async (target: typeof box) => {
      const { y, height } = (await target.boundingBox())!;
      return y + height;
    };
    expect(await bottomOf(box)).toBeLessThanOrEqual((await tabs.boundingBox())!.y);

    // An iPhone keyboard shrinks only the visible area, which tests can't open.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { value: window.innerHeight - 336 });
      viewport.dispatchEvent(new Event("resize"));
    });
    await expect.poll(() => bottomOf(box)).toBeLessThanOrEqual(844 - 336);
    expect((await box.boundingBox())!.y).toBeGreaterThan(300);
    await expect
      .poll(() => bottomOf(page.getByText("Line 39")))
      .toBeLessThanOrEqual((await box.boundingBox())!.y);
  });
});
