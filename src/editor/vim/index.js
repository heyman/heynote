import { Prec } from "@codemirror/state"
import { EditorView, ViewPlugin, runScopeHandlers } from "@codemirror/view"
import { vim, getCM, Vim } from "@replit/codemirror-vim"

import { useHeynoteStore } from "../../stores/heynote-store.js"


const UNMAPPED_KEYS = [
    "H", "M", "L", "gj", "gk", "g<Up>", "g<Down>", "ge", "gE", "(", ")", "+", "-", "_", "|",
    "<C-n>", "<C-p>", "<C-f>", "<C-b>", "<C-e>", "<C-y>", "<C-i>", "<C-o>", "<C-w>",
    "`<register>", "'<register>", "]`", "[`", "]'", "['", "]p", "[p", "]<character>", "[<character>",
    "/", "?", "n", "N", "gn", "gN", "*", "#", "g*", "g#", ":",
    "m<register>", "\"<register>", "@<register>", "q<register>",
    "s", "S", "X", "Y", "J", "gJ", "R", "U", "~", "g~", "gu", "gU", "gq", "gw", "g?", "=", ">", "<",
    "<C-a>", "<C-x>", "<C-v>", "<C-q>", "gv", "gi", "gI", "<Ins>",
    "zz", "z.", "zt", "z<CR>", "zb", "z-",
]
const UNMAPPED_VISUAL_KEYS = ["u"]
const UNMAPPED_INSERT_KEYS = ["<C-w>", "<C-u>", "<C-t>", "<C-d>", "<C-r><register>", "<C-o>", "<Ins>"]

// Vim.unmap would break codemirror-vim's own key-to-key mappings, such as PageDown to <C-f>. After an operator,
// codemirror-vim skips actions and runs its built-in key, so the keys that Heynote's shortcuts share are motions.
function unmapKeys(keys, context) {
    for (const key of keys) {
        const type = key.startsWith("<C-") ? "motion" : "action"
        Vim.mapCommand(key, type, "heynoteUnmapped", {}, { context })
    }
}

Vim.defineAction("heynoteUnmapped", () => {})
Vim.defineMotion("heynoteUnmapped", () => {})
unmapKeys(UNMAPPED_KEYS)
unmapKeys(UNMAPPED_VISUAL_KEYS, "visual")
unmapKeys(UNMAPPED_INSERT_KEYS, "insert")

const heynoteShortcutsOnUnmappedKeys = Prec.highest(EditorView.domEventHandlers({
    keydown(event, view) {
        if (window.heynote.platform.isMac || !event.ctrlKey) return false
        const cm = getCM(view)
        const vim = cm.state.vim
        const key = Vim.vimKeyFromEvent(event, vim)
        const unmappedKeys = vim.insertMode ? UNMAPPED_INSERT_KEYS : UNMAPPED_KEYS
        if (!unmappedKeys.includes(key)) return false
        // Without this, codemirror-vim keeps a pending operator or count for the next key
        Vim.handleKey(cm, key, "user")
        runScopeHandlers(view, event, "editor")
        return true
    },
}))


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
    return [heynoteShortcutsOnUnmappedKeys, vim(), vimModeReporter(editor)]
}
