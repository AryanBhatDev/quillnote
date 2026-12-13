import { expect, test } from "@playwright/test";

const commands = {
  npm: "npm install -g quillnote",
  pnpm: "pnpm add -g quillnote",
  bun: "bun add -g quillnote",
} as const;

test("the install box defaults to npm and the tabs switch the command", async ({ page }) => {
  await page.goto("/");

  const tabs = page.getByRole("tablist", { name: "Package manager" });
  const panel = page.getByRole("tabpanel");

  await expect(tabs.getByRole("tab", { name: "npm", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(panel).toHaveText(commands.npm);

  for (const pm of ["pnpm", "bun", "npm"] as const) {
    await tabs.getByRole("tab", { name: pm, exact: true }).click();
    await expect(tabs.getByRole("tab", { name: pm, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(panel).toHaveText(commands[pm]);
  }
});
