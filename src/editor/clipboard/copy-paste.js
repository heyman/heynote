import { EditorSelection } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

import { IMAGE_MIME_TYPES } from "../../common/constants.js"

import { createImageTag  } from "../image/image-parsing.js"
import { imageIsSelected, imageState } from "../image/image.js"
import { serializeToText, serializeToHeynote, serializeToHtml, unserializeFromHeynote } from "./serialize.js"


function copiedRange(state) {
    let content = [], ranges = []
    for (let range of state.selection.ranges) {
        if (!range.empty) {
            content.push(state.sliceDoc(range.from, range.to))
            ranges.push(range)
        }
    }
    if (ranges.length == 0) {
        // if all ranges are empty, we want to copy each whole (unique) line for each selection
        const copiedLines = []
        for (let range of state.selection.ranges) {
            if (range.empty) {
                const line = state.doc.lineAt(range.head)
                const lineContent = state.sliceDoc(line.from, line.to)
                if (!copiedLines.includes(line.from)) {
                    content.push(lineContent)
                    ranges.push(range)
                    copiedLines.push(line.from)
                }
            }
        }
    }
    return { text: content.join(state.lineBreak), ranges }
}


/**
 * Set up event handlers for the browser's copy & cut events, that will replace block separators with newlines
 */
export const heynoteCopyCut = (editor) => {
    let copy, cut
    copy = cut = async (event, view) => {
        event.preventDefault()
        await copyCut(editor.view, event.type == "cut", editor)
    }

    return EditorView.domEventHandlers({
        copy,
        cut,
    })
}

const toBlob = (text, type) => new Blob([text], {type:type})

const copyCut = async (view, cut, editor) => {
    let { text, ranges } = copiedRange(view.state)

    //text = text.replaceAll(BLOCK_DELIMITER_REGEX, "\n\n")
    const formats = {
        "text/plain": toBlob(serializeToText(text), "text/plain"),
        "text/html": toBlob(await serializeToHtml(text), "text/html"),
    }
    if (ClipboardItem.supports("web text/heynote")) {
        formats["web text/heynote"] = toBlob(serializeToHeynote(text), "web text/heynote")
    }
    await navigator.clipboard.write([
        new ClipboardItem(formats)
    ])

    if (cut && !view.state.readOnly) {
        view.dispatch({
            changes: ranges,
            scrollIntoView: true,
            userEvent: "delete.cut"
        })
    }

    // if we're in Emacs mode, we want to exit mark mode in case we're in it
    editor.selectionMarkMode = false

    // if Editor.deselectOnCopy is set (e.g. we're in Emacs mode), we want to remove the selection after we've copied the text
    if (editor.deselectOnCopy && !cut) {
        const newSelection = EditorSelection.create(
            view.state.selection.ranges.map(r => EditorSelection.cursor(r.head)),
            view.state.selection.mainIndex,
        )
        view.dispatch(view.state.update({
            selection: newSelection,
        }))
    }
    return true
}


function doPaste(view, input) {
    let { state } = view, changes, i = 1, text = state.toText(input)
    let byLine = text.lines == state.selection.ranges.length
    if (byLine) {
        changes = state.changeByRange(range => {
            let line = text.line(i++)
            return {
                changes: { from: range.from, to: range.to, insert: line.text },
                range: EditorSelection.cursor(range.from + line.length)
            }
        })
    } else {
        changes = state.replaceSelection(text)
    }
    view.dispatch(changes, {
        userEvent: "input.paste",
        scrollIntoView: true
    })
}

/**
 * @param editor Editor instance
 * @returns CodeMirror command that copies the current selection to the clipboard
 */
export function copyCommand(editor) {
    return (view) => {
        for (const image of view.state.field(imageState)) {
            if (imageIsSelected(image, view.state.selection.main)) {
                copyImage(image.file)
                return true
            }
        }
        return copyCut(view, false, editor)
    }
}

/**
 * @param editor Editor instance
 * @returns CodeMirror command that cuts the current selection to the clipboard
 */
export function cutCommand(editor) {
    return (view) => copyCut(view, true, editor)
}

/**
 * CodeMirror command that pastes the plain text clipboard content into the editor
 */
export async function pasteAsTextCommand(view) {
    return doPaste(view, await navigator.clipboard.readText())
}

/**
 * CodeMirror command that pastes the clipboard content into the editor
 */
/**
 * Insert an image blob into the editor at the current selection.
 * Returns true if the image was saved and inserted.
 */
async function insertImage(view, blob) {
    // get image dimensions
    const img = new Image()
    const url = URL.createObjectURL(blob)
    try {
        await new Promise((resolve, reject) => {
            img.onload = () => resolve()
            img.onerror = reject
            img.src = url
        })
    } finally {
        URL.revokeObjectURL(url)
    }
    const width = img.naturalWidth
    const height = img.naturalHeight
    if (!width || !height) {
        return false
    }
    const aspect = width / height

    const filename = await window.heynote.buffer.saveImage({
        data: new Uint8Array(await blob.arrayBuffer()),
        mime: blob.type,
    })
    if (!filename) {
        return false
    }

    const image = {
        id: crypto.randomUUID(),
        file: "heynote-file://image/" + encodeURIComponent(filename),
        width: width,
        height: height,
    }
    if ((height / window.devicePixelRatio) > 200) {
        image.displayHeight = 200
        image.displayWidth = 200 * aspect
    }

    const imageTag = createImageTag(image)

    // Use the current editor state here rather than the state captured before the awaits
    // above. Reading the clipboard can take a while (e.g. while the OS asks the user for
    // permission), and any editor state change in the meantime would make a transaction
    // based on the old state throw.
    const insertAt = view.state.selection.main
    view.dispatch(view.state.update({
        changes: {
            from: insertAt.from,
            to: insertAt.to,
            insert: imageTag,
        },
        selection: EditorSelection.cursor(insertAt.from + imageTag.length),
    }, {
        scrollIntoView: true,
        userEvent: "input",
    }))
    return true
}

/**
 * CodeMirror command that pastes the clipboard content into the editor
 */
export async function pasteCommand(/** @type {EditorView} */view) {
    const items = await navigator.clipboard.read()
    const canSaveImages = typeof window?.heynote?.buffer?.saveImage === "function"

    for (const item of items) {
        if (item.types.includes("web text/heynote")) {
            const blob = await item.getType("web text/heynote")
            doPaste(view, unserializeFromHeynote(await blob.text()))
            return

        //} else if (itemType == "text/html") {
        //    const blob = await item.getType("text/html")
        //    console.log("raw html:", await blob.text())

        } else {
            for (const itemType of item.types) {
                // handle images data
                if (IMAGE_MIME_TYPES.includes(itemType)) {
                    if (!canSaveImages) {
                        continue
                    }
                    const blob = await item.getType(itemType)
                    if (await insertImage(view, blob)) {
                        return
                    }
                }
            }
        }
    }

    // navigator.clipboard.read() returns an item with no types when the clipboard also
    // contains a file URL (e.g. an image file copied in Finder on macOS). Fall back to
    // Electron's native clipboard API in that case.
    if (canSaveImages && typeof window?.heynote?.clipboard?.readImage === "function") {
        try {
            const image = await window.heynote.clipboard.readImage()
            if (image?.data) {
                const blob = new Blob([image.data], { type: image.mime || "image/png" })
                if (await insertImage(view, blob)) {
                    return
                }
            }
        } catch (error) {
            console.error("Failed to read image from clipboard", error)
        }
    }

    return doPaste(view, await navigator.clipboard.readText())
}


export async function copyImage(url) {
    const res = await fetch(url, { mode: "cors" })
    if (!res.ok) {
        throw new Error(`Fetch failed: ${res.status}`)
    }
    const blob = await res.blob()

    if (!blob.type.startsWith("image/")) {
        throw new Error(`Not an image content type. Got: ${blob.type}`)
    }
    if (ClipboardItem.supports(blob.type)) {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
    } else {
        // convert image to PNG through a canvas
        const img = new Image()
        const blobUrl = URL.createObjectURL(blob)
        const pngBlob = await new Promise((resolve, reject) => {
            img.onload = () => {
                const canvas = document.createElement("canvas")
                canvas.width = img.naturalWidth
                canvas.height = img.naturalHeight
                const ctx = canvas.getContext("2d")
                ctx.drawImage(img, 0, 0)
                canvas.toBlob((result) => {
                    if (result) {
                        resolve(result)
                    } else {
                        reject(new Error("Failed to convert image to PNG"))
                    }
                }, "image/png")
            }
            img.onerror = () => reject(new Error("Failed to decode image"))
            img.src = blobUrl
        }).finally(() => {
            URL.revokeObjectURL(blobUrl)
        })
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })])
    }
}
