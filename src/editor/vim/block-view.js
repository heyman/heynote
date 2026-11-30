import { ChangeSet, Transaction } from "@codemirror/state"

import { heynoteEvent, transactionsHasAnnotation, DELETE_BLOCK, UPDATE_CREATED } from "../annotation.js"
import { blockState, delimiterRegexWithoutNewline } from "../block/block.js"


const layouts = new WeakMap()

function layoutOf(state) {
    let layout = layouts.get(state.doc)
    if (!layout) {
        const hiddenRanges = [], hiddenLines = []
        for (const { delimiter } of state.field(blockState)) {
            const from = delimiter.from === 0 ? 0 : delimiter.from + 1
            hiddenRanges.push({ from, to: delimiter.to })
            const last = state.doc.lineAt(delimiter.to).number - 1
            for (let n = state.doc.lineAt(from).number; n <= last; n++) hiddenLines.push(n)
        }
        layout = { hiddenRanges, hiddenLines }
        layouts.set(state.doc, layout)
    }
    return layout
}

function toDocLine(layout, vimLine) {
    let line = vimLine
    for (const hidden of layout.hiddenLines) {
        if (hidden > line) break
        line++
    }
    return line
}

function toVimLine(layout, docLine) {
    let line = docLine
    for (const hidden of layout.hiddenLines) {
        if (hidden >= docLine) break
        line--
    }
    return line
}

function visibleText(state, from, to) {
    let text = "", pos = from
    for (const range of layoutOf(state).hiddenRanges) {
        if (range.to <= pos) continue
        if (range.from >= to) break
        if (range.from > pos) text += state.sliceDoc(pos, range.from)
        pos = range.to
    }
    if (pos < to) text += state.sliceDoc(pos, to)
    return text
}

function withoutLeadingDelimiter(lines) {
    return delimiterRegexWithoutNewline.test(lines[1]) ? lines.slice(2) : lines
}

export function repeatOnlyTypedText(cm) {
    const onChange = cm.onChange
    cm.onChange = (update) => {
        onChange(update)
        if (transactionsHasAnnotation(update.transactions, UPDATE_CREATED)) {
            for (let change = cm.curOp.change; change; change = change.next) {
                change.text = withoutLeadingDelimiter(change.text)
            }
        } else if (update.transactions.some(tr => tr.annotation(heynoteEvent))) {
            cm.curOp.change = undefined
        }
    }
}

function deletesWholeLines(state, { from, to, insert }) {
    const isLineStart = (pos) => state.doc.lineAt(pos).from === pos
    // codemirror-vim selects the lines an operator covers, but cj deletes less than that and dd on the last line
    // deletes the line break before it. Next to an empty line, both also run from line start to line start.
    const isSelection = state.selection.ranges.some(range => range.from === from && range.to === to)
    return insert === "" && isLineStart(from) && isLineStart(to) && isSelection
}

function deleteLinesKeepingDelimiter(state, { from, to }, delimiter) {
    const block = state.field(blockState).find(block => block.content.from === from)
    const start = block ? block.delimiter.from + 1 : from
    return [{ from: start, to: delimiter.from }, { from: delimiter.to, to }]
}

function replacesLineByLine(state, { from, to, insert }) {
    const doc = docView(state)
    const lines = insert.split("\n")
    return lines.length === doc.lineAt(to).number - doc.lineAt(from).number + 1
}

function replaceEachLine(state, { from, to, insert }) {
    const doc = docView(state)
    const first = doc.lineAt(from).number
    return insert.split("\n").map((insert, i) => {
        const line = doc.line(first + i)
        return { from: Math.max(line.from, from), to: Math.min(line.to, to), insert }
    })
}

function keepDelimiters(state, change) {
    const isReplayedInsert = change instanceof ChangeSet
    if (isReplayedInsert) return change
    const lastDelimiter = layoutOf(state).hiddenRanges.findLast(range => change.from < range.from && range.to <= change.to)
    if (!lastDelimiter) return change
    if (deletesWholeLines(state, change)) return deleteLinesKeepingDelimiter(state, change, lastDelimiter)
    if (replacesLineByLine(state, change)) return replaceEachLine(state, change)
    return change
}

function mapSpec(state, spec) {
    const isUndoRedoOrNewline = spec instanceof Transaction
    if (isUndoRedoOrNewline || !spec.changes) return spec
    const changes = [spec.changes].flat().flatMap(change => keepDelimiters(state, change))
    const [firstBlock] = state.field(blockState)
    const deletesFirstDelimiter = changes.some(change => change.from < firstBlock.content.from)
    return { ...spec, changes, annotations: deletesFirstDelimiter ? heynoteEvent.of(DELETE_BLOCK) : undefined }
}

function forward(target, key) {
    const value = Reflect.get(target, key)
    return typeof value === "function" ? value.bind(target) : value
}

function docView(state) {
    const doc = state.doc, layout = layoutOf(state)
    const vimLineOf = (line, number) => ({ from: line.from, to: line.to, number, text: line.text, length: line.length })
    return new Proxy(doc, {
        get(target, key) {
            if (key === "lines") return doc.lines - layout.hiddenLines.length
            if (key === "line") return (n) => vimLineOf(doc.line(toDocLine(layout, n)), n)
            if (key === "lineAt") return (pos) => {
                const hiddenRange = layout.hiddenRanges.find(range => range.from <= pos && pos < range.to)
                const line = doc.lineAt(hiddenRange ? hiddenRange.to : pos)
                const vimLine = vimLineOf(line, toVimLine(layout, line.number))
                // codemirror-vim computes the column as pos - line.from, which must not be negative
                if (hiddenRange) vimLine.from = pos
                return vimLine
            }
            return forward(target, key)
        },
    })
}

function stateView(state) {
    return new Proxy(state, {
        get(target, key) {
            if (key === "doc") return docView(state)
            if (key === "sliceDoc") return (from, to) => visibleText(state, from, to)
            return forward(target, key)
        },
    })
}

/**
 * Wraps an EditorView so codemirror-vim never sees a block delimiter. The first one isn't there, and each later one
 * reads as the line break that ends the block above it. Positions are still buffer positions.
 */
export function blockHidingView(view) {
    return new Proxy(view, {
        get(target, key) {
            if (key === "state") return stateView(target.state)
            if (key === "dispatch") return (...specs) => target.dispatch(...specs.map(spec => mapSpec(target.state, spec)))
            return forward(target, key)
        },
    })
}
