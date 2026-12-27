import { expect, test } from "@playwright/test";
import { register, visit } from "./helpers";

test("friends: request, accept, presence and direct messages", async ({ browser }) => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  const ua = await register(a, "fa");
  const ub = await register(b, "fb");

  await visit(a, "/friends");
  await a.getByLabel("Search players").fill(ub.username);
  await a.getByRole("button", { name: "Add" }).first().click();
  await expect(a.getByText(/Friend request sent/)).toBeVisible();

  await visit(b, "/friends");
  await b.getByRole("button", { name: new RegExp(`Accept ${ua.username.replace(/_/g, " ")}`, "i") }).click();
  await expect(b.getByText(/are now friends/)).toBeVisible();
  await expect(b.getByRole("link", { name: new RegExp(ua.username.replace(/_/g, " "), "i") }).first()).toBeVisible();

  await visit(a, `/messages/${ub.username}`);
  await a.getByLabel("Message", { exact: true }).fill("Hey! Want to try Thwaite?");
  await a.getByRole("button", { name: "Send message" }).click();
  await expect(a.getByLabel("Message", { exact: true })).toHaveValue(""); // cleared once the server saved it
  await expect(a.getByRole("region", { name: "Conversation" }).getByText("Hey! Want to try Thwaite?")).toBeVisible();

  await visit(b, `/messages/${ua.username}`);
  const convo = b.getByRole("region", { name: "Conversation" });
  await expect(convo.getByText("Hey! Want to try Thwaite?")).toBeVisible();
  await expect(convo.getByText("Online", { exact: true })).toBeVisible();
});
