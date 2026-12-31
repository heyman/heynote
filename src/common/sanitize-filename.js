import slugify from '@sindresorhus/slugify';
import { pinyin } from "pinyin-pro"


const illegalRe = /[\/\?<>\\:\*\|"]/g;
const controlRe = /[\x00-\x1f\x80-\x9f]/g;
const reservedRe = /^\.+$/;
const windowsReservedRe = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const windowsTrailingRe = /[\. ]+$/;

const fallbackSlug = "untitled"

export function sanitizeFilename(input, replacement) {
    return input.trim()
        .replace(illegalRe, replacement)
        .replace(controlRe, replacement)
        .replace(reservedRe, replacement)
        .replace(windowsReservedRe, replacement)
        .replace(windowsTrailingRe, replacement)
}

/**
 * @param {string} input Buffer name
 * @param {string} suffix Added to the name to make the slug unique, e.g. "-1"
 */
export function filenameSlug(input, suffix = "") {
    if (!input) {
        return ""
    }
    const toSlug = (str) => slugify(pinyin(str, {toneType: "none", nonZh: "consecutive"}))
    if (input.trim() !== "" && toSlug(input) === "") {
        // none of the characters could be converted to ASCII (e.g. Korean or emojis)
        return fallbackSlug + suffix
    }
    return toSlug(input + suffix)
}
