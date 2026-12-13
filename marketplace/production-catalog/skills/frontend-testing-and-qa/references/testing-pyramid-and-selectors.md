# Testing pyramid and selectors

| Level | Tool | Example evidence |
| --- | --- | --- |
| Unit | Vitest | Date validation rejects an end before the start |
| Component | Vitest, Testing Library, MSW | A rejected invite keeps the email and exposes a retry |
| Browser | Playwright | A signed-in user finishes a real invite flow with controlled data |
| Accessibility | axe-core plus manual review | Dialog error state scans clean; keyboard focus stays meaningful |
| Visual | Playwright screenshots | A fixed checkout fixture preserves hierarchy on a narrow viewport |

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";

it("retains the address when the invite service is unavailable", async () => {
  server.use(http.post("/api/invites", () => HttpResponse.json({}, { status: 503 })));
  const user = userEvent.setup();
  render(<InviteForm />);
  await user.type(screen.getByRole("textbox", { name: "Work email" }), "lee@example.test");
  await user.click(screen.getByRole("button", { name: "Send invite" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  expect(screen.getByRole("textbox", { name: "Work email" })).toHaveValue("lee@example.test");
});
```

Configure the test server with `onUnhandledRequest: "error"`, reset handlers after each test, and close it after the suite. Wait for loading only when the test controls when the response resolves.

```ts
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("invite dialog shows errors and passes automated accessibility rules", async ({ page }) => {
  await page.goto("/settings/members");
  await page.getByRole("button", { name: "Invite member" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite member" });
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(dialog.getByText("Enter a work email")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Work email" })).toBeFocused();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(result.violations).toEqual([]);
});
```

- [ ] Use browser state, not `waitForTimeout`, for assertions. Keep the action and observable result in the same test.
- [ ] Check focus order, focus not obscured, error announcements, target size, and zoom manually. Review axe incomplete results.
- [ ] For a visual snapshot, stabilize content and external assets, keep the mask outside the behavior under test, and review baseline updates separately from retries.

Further reading: [Testing Library queries](https://testing-library.com/docs/queries/about/), [MSW repository](https://github.com/mswjs/msw), [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing), [axe-core repository](https://github.com/dequelabs/axe-core).
