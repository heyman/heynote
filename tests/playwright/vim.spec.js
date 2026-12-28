import { expect, test } from "@playwright/test"
import { HeynotePage } from "./test-utils.js"

let heynotePage

const NOTE = "\n∞∞∞text\nhello world\nsecond line"
const CONTENT_START = "\n∞∞∞text\n".length

const BLOCKS = "\n∞∞∞text\nhello world\nsecond line\n∞∞∞python\nprint(1)\nprint(2)"

const modeIndicator = (page) => page.locator(".status-block.vim-mode")

async function setNote(content, cursor) {
    await heynotePage.setContent(content)
    await heynotePage.setCursorPosition(cursor)
}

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

test("Visual r across a block boundary keeps both blocks", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("line"))
    await vimInput(page, ["v", "j", "r", "x"])

    expect(await heynotePage.getBlockContent(0)).toBe("hello world\nsecond xxxx")
    expect(await heynotePage.getBlockContent(1)).toBe("xxxxxxxx\nprint(2)")
})

test("dd on a block's last line keeps both blocks, and u puts the cursor back on the line", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("second line"))
    await vimInput(page, ["d", "d"])
    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nhello world\n∞∞∞python\nprint(1)\nprint(2)")

    await vimInput(page, ["u"])
    expect(await heynotePage.getContent()).toBe(BLOCKS)
    expect(await heynotePage.getCursorPosition()).toBe(21)
})

test("dd on a block's only line removes that block", async ({ page }) => {
    await setNote("\n∞∞∞text\nfirst\n∞∞∞python\nmiddle\n∞∞∞text\nlast\nend", 25)
    await vimInput(page, ["d", "d"])
    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nfirst\n∞∞∞text\nlast\nend")

    await vimInput(page, ["k", "d", "d"])
    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nlast\nend")
})

test("d2j from a block's first line into a third block removes the whole blocks and keeps the third block's delimiter", async ({ page }) => {
    await setNote("\n∞∞∞text\na\n∞∞∞python\nb\n∞∞∞markdown\nc\nd", 9)
    await vimInput(page, ["d", "2", "j"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞markdown\nd")
})

test("d2j from mid-block into a third block keeps the first and third blocks' delimiters", async ({ page }) => {
    await setNote("\n∞∞∞text\nx\ny\n∞∞∞python\nb\n∞∞∞markdown\nc\nd", 11)
    await vimInput(page, ["d", "2", "j"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nx\n∞∞∞markdown\nd")
})

test("dd on an empty last block removes that block, not the blank line above it", async ({ page }) => {
    const doc = "\n∞∞∞text\nfoo\n\n∞∞∞python\n"
    await setNote(doc, doc.length)
    await vimInput(page, ["d", "d"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nfoo\n")
})

test("cj onto a block's empty first line merges the blocks", async ({ page }) => {
    await setNote("\n∞∞∞text\na\nb\n∞∞∞python\n\nc", 11)
    await vimInput(page, ["c", "j"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\na\n\nc")
})

test(". after typing in an empty block repeats only the typed text", async ({ page }) => {
    await setNote("\n∞∞∞text\n", 9)
    await vimInput(page, ["i", "a", "b", "Escape", "."])

    expect(await heynotePage.getBlocks()).toHaveLength(1)
    expect(await heynotePage.getBlockContent(0)).toBe("aabb")
})

test(". after a new block is added in Insert mode repeats only the text typed in it", async ({ page }) => {
    await vimInput(page, ["i", "z", heynotePage.agnosticKey("Mod+Enter"), "a", "b", "Escape", "."])

    expect(await heynotePage.getBlocks()).toHaveLength(2)
    expect(await heynotePage.getBlockContent(1)).toBe("aabb")
})

test("Heynote's Ctrl shortcuts work in Normal mode on Windows and Linux", async ({ page }) => {
    test.skip(heynotePage.isMac, "Heynote's shortcuts use Cmd on Mac")
    await page.locator("body").press("Control+a")
    await expect(modeIndicator(page)).toHaveText("VISUAL")
    await heynotePage.expectSelectionContent("hello world\nsecond line")
})

test("ggdG leaves one empty block", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("second line"))
    await vimInput(page, ["g", "g", "d", "G"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\n")
})

test("vjd across blocks merges them and keeps the upper language", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("line"))
    await vimInput(page, ["v", "j", "d"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nhello world\nsecond \nprint(2)")
})

test("O on a block's first line opens the line inside that block", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("print(1)"))
    await vimInput(page, ["O", "n", "e", "w", "Escape"])

    expect(await heynotePage.getBlockContent(1)).toBe("new\nprint(1)\nprint(2)")
})

test("yj across blocks then p recreates the python block", async ({ page }) => {
    await setNote(BLOCKS, BLOCKS.indexOf("second line"))
    await vimInput(page, ["y", "j", "p"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nhello world\nsecond line\nsecond line\n∞∞∞python\nprint(1)\n∞∞∞python\nprint(1)\nprint(2)")
})

test("a yank inside one block pastes plain lines after a cross-block yank of text it contains", async ({ page }) => {
    await setNote("\n∞∞∞text\nhello\n∞∞∞python\nworld\n∞∞∞text\nsay hello\nworld peace\nend", 9)
    await vimInput(page, ["y", "j", "j", "j", "y", "j", "G", "p"])

    expect(await heynotePage.getContent()).toBe("\n∞∞∞text\nhello\n∞∞∞python\nworld\n∞∞∞text\nsay hello\nworld peace\nend\nsay hello\nworld peace")
})

test("Visual p of a cross-block linewise register leaves the cursor on the last pasted line", async ({ page }) => {
    await setNote("\n∞∞∞text\nhello world\na\n∞∞∞python\nb\n∞∞∞text\nc\nd", 21)
    await vimInput(page, ["y", "2", "j", "g", "g", "v", "e", "p"])

    // Without blocks, codemirror-vim puts "\na\nb\nc\n" over "hello" and the cursor at the start of the pasted "c"
    const doc = await heynotePage.getContent()
    expect(doc).toBe("\n∞∞∞text\n\na\n∞∞∞python\nb\n∞∞∞text\nc\n world\na\n∞∞∞python\nb\n∞∞∞text\nc\nd")
    expect(await heynotePage.getCursorPosition()).toBe(doc.indexOf("c\n world"))
})
