import { test, expect } from "@playwright/test"
import { HeynotePage } from "./test-utils.js"

for (const part of ["prefix", "highlight"]) {
    test(`opens the full URL when clicking its ${part} during search`, async ({ page, context }) => {
        const heynotePage = new HeynotePage(page)
        const url = "https://github.com/heyman/heynote"
        await heynotePage.goto()
        await heynotePage.setContent(`\n∞∞∞text\n${url}`)
        await page.locator("body").press(heynotePage.agnosticKey("Mod+f"))
        await page.locator(".search-panel input[main-field]").fill("note")
        await expect(page.locator(".cm-searchMatch")).toHaveText("note")

        await context.route("https://github.com/**", route => route.fulfill({ body: "link target captured" }))
        const popupPromise = page.waitForEvent("popup")
        const target = part === "prefix"
            ? page.locator(".heynote-link").filter({ hasText: "https://github.com" }).first()
            : page.locator(".cm-searchMatch")
        await target.click({ modifiers: [heynotePage.isMac ? "Meta" : "Control"] })
        const popup = await popupPromise
        await expect(popup).toHaveURL(url)
        await popup.close()
    })
}
