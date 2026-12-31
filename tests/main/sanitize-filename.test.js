import { describe, expect, it } from "vitest"

import { filenameSlug } from "../../src/common/sanitize-filename.js"

describe("filenameSlug", () => {
    it.each([
        ["New Empty Buffer", "new-empty-buffer"],
        ["我very喜欢你", "wo-very-xi-huan-ni"],
        ["가a나b다c", "a-b-c"],
        ["가나다 1", "1"],
        ["Привет", "privet"],
    ])("creates an ASCII slug for %s", (name, slug) => {
        expect(filenameSlug(name)).toBe(slug)
    })

    it.each([
        ["Korean", "가나다"],
        ["Japanese", "ひらがな"],
        ["Thai", "สวัสดี"],
        ["emoji", "😀"],
        ["punctuation", "!!!"],
    ])("falls back to a placeholder for a name with only %s characters", (_, name) => {
        expect(filenameSlug(name)).toBe("untitled")
    })

    it("adds the suffix to the slug", () => {
        expect(filenameSlug("My Buffer", "-0")).toBe("my-buffer-0")
        expect(filenameSlug("John's", "-0")).toBe("john-s-0")
        expect(filenameSlug("가나다", "-0")).toBe("untitled-0")
        expect(filenameSlug("가나다", "-12")).toBe("untitled-12")
    })

    it("returns an empty slug for blank names", () => {
        expect(filenameSlug("")).toBe("")
        expect(filenameSlug("   ")).toBe("")
        expect(filenameSlug(undefined)).toBe("")
    })
})
