import { test, expect } from "@playwright/test"
import { HeynotePage } from "./test-utils.js"

test.use({ viewport: { width: 730, height: 540 } })

test.beforeEach(async ({ page, browserName, baseURL }) => {
    test.skip(browserName !== "chromium", "The parse budget simulation uses Chromium stack traces")
    await page.route(url => url.origin !== new URL(baseURL).origin, route => route.abort())
})

async function typeWhileSampling(page, typed) {
    await page.evaluate(() => {
        const read = window.readHighlightingScroll
        const nativeNow = Date.now
        let parseTime = nativeNow()
        // Use a deterministic clock for synchronous parsing so the mixed parser
        // runs out of time before it finishes the nested syntax trees.
        Date.now = () => {
            const stack = new Error().stack
            return stack.includes("ParseContext.work") && stack.includes("LanguageState.apply")
                ? (parseTime += 4) : nativeNow()
        }
        const frames = []
        let frame
        const sample = () => {
            frames.push(read())
            frame = requestAnimationFrame(sample)
        }
        sample()
        window.stopHighlightingScroll = () => {
            Date.now = nativeNow
            cancelAnimationFrame(frame)
            return frames
        }
    })
    let frames
    try {
        await page.keyboard.type(typed.slice(0, 6))
        await page.keyboard.type(typed.slice(6), { delay: 180 })
    } finally {
        frames = await page.evaluate(() => window.stopHighlightingScroll())
    }
    return frames
}

test("keeps highlighting and the viewport stable while typing", async ({ page }) => {
    const heynotePage = new HeynotePage(page)
    await heynotePage.goto()

    const editLine = "edit here"
    const headings = Array.from({ length: 700 }, (_, i) =>
        i === 695 ? editLine : `# ${"mmmmmmmmmm ".repeat(5)}mmmm ${i}`)
    const code = Array.from({ length: 700 }, (_, i) => `const value${i} = "fake"; // sample code`)
    const note = `\n∞∞∞markdown\n${headings.join("\n")}\n∞∞∞javascript\n${code.join("\n")}`
    const cursor = note.indexOf(editLine) + editLine.length

    await page.evaluate(() => window._heynote_editor.setFont("Arial", 14))
    await heynotePage.setContent(note)
    await heynotePage.setCursorPosition(cursor)
    const firstCodeLine = page.locator(".cm-line").filter({ hasText: code[0] })
    await expect(firstCodeLine).toBeAttached()
    await firstCodeLine.evaluate(async line => {
        await document.fonts.ready
        const { view } = window._heynote_editor
        view.focus()
        const bounds = view.scrollDOM.getBoundingClientRect()
        view.scrollDOM.scrollTop += line.getBoundingClientRect().top - bounds.top - bounds.height * 0.7
    })

    await page.evaluate(() => {
        const { view } = window._heynote_editor
        const read = () => {
            const bounds = view.scrollDOM.getBoundingClientRect()
            const caret = view.coordsAtPos(view.state.selection.main.head)
            const visibleMarks = [...view.contentDOM.querySelectorAll(".cm-line span[class]")].filter(span => {
                const rect = span.getBoundingClientRect()
                return rect.bottom > bounds.top && rect.top < bounds.bottom
            })
            return {
                scrollTop: view.scrollDOM.scrollTop,
                cursorY: caret ? Math.round(caret.top - bounds.top) : null,
                viewportHeight: bounds.height,
                visibleHeading: visibleMarks.some(span => span.textContent.endsWith("mmmm 694")),
                visibleKeyword: visibleMarks.some(span => span.textContent === "const"),
            }
        }
        window.readHighlightingScroll = read
    })
    const readScroll = () => page.evaluate(() => window.readHighlightingScroll())
    await expect.poll(readScroll).toMatchObject({ visibleHeading: true, visibleKeyword: true })

    const typed = "abcdefghij"
    const frames = await typeWhileSampling(page, typed)

    const tops = frames.map(frame => frame.scrollTop)
    expect.soft(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
    expect(frames[0].cursorY).toBeGreaterThanOrEqual(0)
    expect.soft(frames.every(frame => frame.cursorY === frames[0].cursorY)).toBe(true)
    expect.soft(frames.every(frame => frame.visibleHeading && frame.visibleKeyword)).toBe(true)
    expect(await heynotePage.getCursorPosition()).toBe(cursor + typed.length)
    expect(await heynotePage.getContent()).toContain(editLine + typed)

    for (let i = 0; i < 25; i++) {
        await page.keyboard.press("ArrowDown")
    }
    await expect.poll(async () => (await readScroll()).scrollTop).toBeGreaterThan(frames[0].scrollTop)
    const { cursorY, viewportHeight } = await readScroll()
    expect(cursorY).toBeGreaterThanOrEqual(0)
    expect(cursorY).toBeLessThan(viewportHeight)
})

test("keeps JavaScript highlighted while the mixed parser is incomplete", async ({ page }) => {
    const heynotePage = new HeynotePage(page)
    await heynotePage.goto()
    const code = Array.from({ length: 700 }, (_, i) => `const value${i} = "fake"; // sample code`)
    const headings = Array.from({ length: 700 }, (_, i) => `# ${"A heading with a regular wrap ".repeat(4)}${i}`)
    const note = `\n∞∞∞javascript\n${code.join("\n")}\n∞∞∞markdown\n${headings.join("\n")}`
    const editedIdentifier = "value14"

    await heynotePage.setContent(note)
    await heynotePage.setCursorPosition(note.indexOf(editedIdentifier) + editedIdentifier.length)
    const precedingLine = page.locator(".cm-line").filter({ hasText: code[13] })
    await expect(precedingLine).toBeInViewport()
    await precedingLine.evaluate(line => {
        window._heynote_editor.view.focus()
        window.readHighlightingScroll = () => [...line.querySelectorAll("span[class]")]
            .some(span => span.textContent === "const")
    })
    await expect.poll(() => page.evaluate(() => window.readHighlightingScroll())).toBe(true)

    const frames = await typeWhileSampling(page, "abcdefghij")
    expect(frames).not.toContain(false)
})
