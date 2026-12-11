import { Prec } from "@codemirror/state"
import { EditorView, ViewPlugin, runScopeHandlers } from "@codemirror/view"
import { vim, getCM, Vim } from "@replit/codemirror-vim"

import { useHeynoteStore } from "../../stores/heynote-store.js"
import { getActiveNoteBlock } from "../block/block.js"
import { blockHidingView, keepBlocksInRegisters, repeatOnlyTypedText } from "./block-view.js"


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

Vim.defineAction("openLineAboveInBlock", function (cm, actionArgs, vim) {
    const { line } = cm.getCursor()
    const onFirstLineOfBlock = getActiveNoteBlock(cm.cm6.state).content.from === cm.indexFromPos({ line, ch: 0 })
    // codemirror-vim opens the line at the end of the line above, which here would be in another block
    if (!onFirstLineOfBlock) return this.newLineAndEnterInsertMode(cm, actionArgs, vim)
    vim.insertMode = true
    cm.replaceRange("\n", { line, ch: 0 })
    cm.setCursor(line, 0)
    this.enterInsertMode(cm, { repeat: actionArgs.repeat }, vim)
})
Vim.mapCommand("O", "action", "openLineAboveInBlock", { after: false }, { context: "normal", isEdit: true, interlaceInsertRepeat: true })

keepBlocksInRegisters(Vim.getRegisterController())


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

const hideBlocks = ViewPlugin.define((view) => {
    const cm = getCM(view)
    cm.cm6 = blockHidingView(view)
    repeatOnlyTypedText(cm)
    return {}
})

export function vimExtensions(editor) {
    return [heynoteShortcutsOnUnmappedKeys, vim(), hideBlocks, vimModeReporter(editor)]
}
