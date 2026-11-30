import { expect, test } from "@playwright/test"
import { HeynotePage } from "./test-utils.js"

let heynotePage

const NOTE = "\n∞∞∞text\nhello world\nsecond line"
const CONTENT_START = "\n∞∞∞text\n".length

const modeIndicator = (page) => page.locator(".status-block.vim-mode")

async function vimInput(page, keys) {
    for (const key of keys) {
        await page.locator("body").press(key)
    }
}

test.beforeEach(async ({ page }) => {
    heynotePage = new HeynotePage(page)
    await heynotePage.goto()
    await heynotePage.setContent(NOTE)
    await heynotePage.setSettings({ ...(await heynotePage.getSettings()), showTabs: true, keymap: "vim" })
    await expect(page.locator(".cm-vimMode")).toBeAttached()
    await heynotePage.setCursorPosition(CONTENT_START)
})

test("status bar shows the current Vim mode and hides it for other keymaps", async ({ page }) => {
    for (const [key, mode] of [["i", "INSERT"], ["Escape", "NORMAL"], ["v", "VISUAL"], ["Escape", "NORMAL"], ["V", "V-LINE"], ["Escape", "NORMAL"]]) {
        await page.locator("body").press(key)
        await expect(modeIndicator(page)).toHaveText(mode)
    }

    await heynotePage.setSettings({ ...(await heynotePage.getSettings()), keymap: "default" })
    await expect(modeIndicator(page)).toBeHidden()
})

test("status bar keeps the Vim mode when a key binding changes", async ({ page }) => {
    for (const [key, mode] of [["i", "INSERT"], ["V", "V-LINE"]]) {
        await page.locator("body").press("Escape")
        await page.locator("body").press(key)
        await heynotePage.setSettings({ ...(await heynotePage.getSettings()), keyBindings: [{ key: `Ctrl-Shift-${key}`, command: "selectAll" }] })
        await page.waitForTimeout(100)
        await expect(modeIndicator(page)).toHaveText(mode)
    }
})

test("each tab keeps its own Vim mode", async ({ page }) => {
    await page.locator("body").press("i")
    await expect(modeIndicator(page)).toHaveText("INSERT")

    await page.locator(".add-tab").click()
    await page.locator(".note-selector .new-note").click()
    await page.locator('.new-buffer input[placeholder="Name"]').fill("Second")
    await page.locator('.new-buffer button[type="submit"]').click()
    await expect(modeIndicator(page)).toHaveText("NORMAL")

    await page.locator(".tab-item").first().click()
    await expect(modeIndicator(page)).toHaveText("INSERT")
})

test("keys in Normal mode run Vim commands instead of typing", async ({ page }) => {
    await vimInput(page, ["x", "w", "d", "w"])

    expect(await heynotePage.getBlockContent(0)).toBe("ello \nsecond line")
})

test("keys outside the allowlist do nothing in Normal mode", async ({ page }) => {
    // Backspace is Vim's h: it must move the cursor, not fall through to Heynote and delete the space
    await vimInput(page, ["J", "~", "S", "Shift+Semicolon", "g", "u", "w", "Backspace"])

    expect(await heynotePage.getBlockContent(0)).toBe("hello world\nsecond line")
    await expect(page.locator(".cm-vim-panel")).toBeHidden()
})

test("Heynote's Ctrl shortcuts work in Normal mode on Windows and Linux", async ({ page }) => {
    test.skip(heynotePage.isMac, "Heynote's shortcuts use Cmd on Mac")
    await page.locator("body").press("Control+a")
    await expect(modeIndicator(page)).toHaveText("VISUAL")
    await heynotePage.expectSelectionContent("hello world\nsecond line")
})
