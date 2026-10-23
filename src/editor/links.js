import { Decoration, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view"
import { MatchDecorator, WidgetType } from "@codemirror/view"


const modChar = window.heynote.platform.isMac ? "⌘" : "Ctrl"
const eventKeyModAttribute = window.heynote.platform.isMac ? "metaKey" : "ctrlKey"

const linkMatcher = new MatchDecorator({
    regexp: /https?:\/\/[^\s\)]+/gi,
    decoration: match => {
        return Decoration.mark({
            class: "heynote-link",
            attributes: {
                title: `${modChar} + Click to open link`,
                "data-url": match[0],
            },
        })
    },
})

export const links = ViewPlugin.fromClass(class {
    links

    constructor(view) {
        this.links = linkMatcher.createDeco(view)
    }
    update(update) {
        this.links = linkMatcher.updateDeco(update, this.links)
    }
}, {
    decorations: instance => instance.links,
    eventHandlers: {
        click: (e, view) => {
            const link = e.target.closest(".heynote-link")
            if (link && e[eventKeyModAttribute]) {
                let linkEl = document.createElement("a")
                // Search and syntax highlighting can split a link into multiple DOM nodes.
                linkEl.href = link.dataset.url
                linkEl.target = "_blank"
                linkEl.click()
                linkEl.remove()
            }
        }
    },
})
