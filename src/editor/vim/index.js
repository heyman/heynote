import { ViewPlugin } from "@codemirror/view"
import { vim, getCM } from "@replit/codemirror-vim"

import { useHeynoteStore } from "../../stores/heynote-store.js"


function vimModeReporter(editor) {
    return ViewPlugin.define((view) => {
        const cm = getCM(view)
        const path = editor.path
        const store = useHeynoteStore()
        const onModeChange = ({ mode, subMode }) => store.setVimMode(path, mode, subMode)

        cm.on("vim-mode-change", onModeChange)
        const { insertMode, visualMode, visualLine } = cm.state.vim
        const mode = insertMode ? "insert" : visualMode ? "visual" : "normal"
        store.setVimMode(path, mode, visualLine ? "linewise" : "")

        return {
            destroy() {
                cm.off("vim-mode-change", onModeChange)
                store.setVimMode(path, null)
            },
        }
    })
}

export function vimExtensions(editor) {
    return [vim(), vimModeReporter(editor)]
}
