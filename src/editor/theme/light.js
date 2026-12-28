import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const selection = "#77baff8c"
const selectionBlur = "#b2c2ca85"

const lightTheme = EditorView.theme({
    "&": {
        backgroundColor: "#fff",
    },
    '.cm-panels .cm-button': {
        background: "#959b98",//"#48b57e",
        color: "#fff",
    },
    '.cm-panels .cm-button:focus': {
        background: "#8b928e"
    },
    '.cm-panels .cm-button:hover': {
        background: "#8b928e"
    },
    '.cm-panels .cm-textfield:focus': {
        border: "1px solid #48b57e",
        outline: "1px solid #48b57e",
    },
    ".cm-panel.cm-search [name=close]" : {
        color: "rgba(0,0,0, 0.8)",
    },

    ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "#000",
    },
    ".cm-gutters": {
        backgroundColor: "rgba(0,0,0, 0.04)",
        color: "rgba(0,0,0, 0.25)",
        border: "none",
        borderRight: "1px solid rgba(0,0,0, 0.05)",
    },
    ".cm-activeLineGutter": {
        backgroundColor: "transparent",
        color: "rgba(0,0,0, 0.6)"
    },
    ".cm-activeLine": {
        backgroundColor: "rgba(0,0,0, 0.04)",
    },
    '.cm-foldPlaceholder': {
        backgroundColor: 'transparent',
        border: 'none',
        color: 'rgba(0,0,0, 0.5)'
    },
    ".cm-selectionBackground": {
        background: selectionBlur,
    },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
        background: selection,
    },
    '.cm-activeLine.heynote-empty-block-selected': {
        "background-color": selection,
    },

    ".heynote-blocks-layer .block-even": {
        background: "#ffffff",
        borderTop: "1px solid #dfdfdf",
    },
    ".heynote-blocks-layer .block-odd": {
        background: "#f4f8f4",
        borderTop: "1px solid #dfdfdf",
    },

    ".cm-taskmarker-toggle input[type=checkbox]": {
        accentColor: "#1f8deb",
    },

    "&.cm-focused .cm-vimCursorLayer .cm-fat-cursor": {
        backgroundColor: "#266e49",
    },
    "&.cm-focused .cm-vimCursorLayer .cm-fat-cursor:not([style*='transparent'])": {
        color: "#ffffff !important",
    },
    "&:not(.cm-focused) .cm-vimCursorLayer .cm-fat-cursor": {
        outline: "1px solid #266e49",
    },
})

const highlightStyle = HighlightStyle.define([
    ...defaultHighlightStyle.specs,

    // override heading style, in order to remove the ugly underline
    { tag: tags.heading, fontWeight: 'bold'},

    //{ tag: [tags.function(tags.variableName)], color: "#00f" },
    { tag: [tags.function(tags.variableName)], color: "#906c00" },
    { tag: [tags.number], color: "#1a557e" },
])

const heynoteLight = [
    lightTheme,
    syntaxHighlighting(highlightStyle),
];

export { heynoteLight };
