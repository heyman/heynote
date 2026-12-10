import { defineStore } from 'pinia'
import {
    LIBRARY_SEARCH_CANCEL,
    LIBRARY_SEARCH_DONE,
    LIBRARY_SEARCH_ERROR,
    LIBRARY_SEARCH_MATCH,
    LIBRARY_SEARCH_START,
} from "@/src/common/constants"
import { isLibrarySearchQueryLongEnough } from "@/src/common/library-search-query.js"

const defaultLibrarySearchSettings = {
    caseSensitive: false,
    wholeWord: false,
    regexp: false,
}

export const useSearchStore = defineStore("search", {
    state: () => {
        const librarySearchSettings = {
            ...defaultLibrarySearchSettings,
            ...(window.heynote.settings.librarySearchSettings || {}),
        }
        return {
            results: [],
            resultBufferIndex: {},
            query: "",
            caseSensitive: librarySearchSettings.caseSensitive === true,
            wholeWord: librarySearchSettings.wholeWord === true,
            regexp: librarySearchSettings.regexp === true,
            searching: false,
            refreshedResults: null,
            refreshPending: false,
            error: null,
            searchId: 0,
            listenersInitialized: false,
            pendingMatches: [],
            flushScheduled: false,
            selectedResultRow: null,
        }
    },

    actions: {
        initializeSearchListeners() {
            if (this.listenersInitialized) {
                return
            }
            this.listenersInitialized = true
            window.heynote.mainProcess.on(LIBRARY_SEARCH_MATCH, (event, match) => {
                if (!this.searching || match.searchId !== this.searchId) {
                    return
                }
                this.queueMatch(match)
            })
            window.heynote.mainProcess.on(LIBRARY_SEARCH_DONE, (event, payload) => {
                this.finishSearch(payload.searchId, { cancelled: payload.cancelled })
            })
            window.heynote.mainProcess.on(LIBRARY_SEARCH_ERROR, (event, payload) => {
                this.finishSearch(payload.searchId, { error: payload.message || "Search failed" })
            })
        },

        // Queue streamed ripgrep matches and flush them at most once per frame so
        // large result sets do not trigger a Vue update for every single match.
        queueMatch(match) {
            this.pendingMatches.push(match)
            if (this.flushScheduled) {
                return
            }
            this.flushScheduled = true
            window.requestAnimationFrame(() => {
                this.flushScheduled = false
                this.flushPendingMatches()
            })
        },

        // Move queued matches into the active search's result tree, ignoring stale
        // matches from searches that have since been cancelled or replaced.
        flushPendingMatches() {
            if (this.pendingMatches.length === 0) {
                return
            }
            const matches = this.pendingMatches
            this.pendingMatches = []
            for (const match of matches) {
                if (match.searchId !== this.searchId) {
                    continue
                }
                this.addMatch(match)
            }
        },

        // Insert one match into the grouped result structure used by the tree UI.
        // Each buffer gets one top-level result item containing all its row matches.
        addMatch(match) {
            const results = this.refreshedResults ?? this.results
            let resultIndex = this.resultBufferIndex[match.buffer]
            if (resultIndex === undefined) {
                resultIndex = results.length
                this.resultBufferIndex[match.buffer] = resultIndex
                results.push({
                    buffer: match.buffer,
                    matches: [],
                })
            }
            results[resultIndex].matches.push({
                line: match.line,
                displayLine: match.displayLine,
                lineNumber: match.lineNumber,
                submatches: match.submatches || [],
                displaySubmatches: match.displaySubmatches || [],
            })
        },

        selectResultRow(row) {
            this.selectedResultRow = row
        },

        selectMatch(match) {
            this.selectResultRow({
                type: "match",
                buffer: match.buffer,
                lineNumber: match.lineNumber,
                line: match.line,
            })
        },

        selectBuffer(buffer) {
            this.selectResultRow({
                type: "buffer",
                buffer,
            })
        },

        search(query) {
            this.query = query
            this.results = []
            this.selectedResultRow = null
            this.error = null
            this.refreshPending = false
            this.startSearch()
        },

        refresh() {
            if (!isLibrarySearchQueryLongEnough(this.query)) {
                return
            }
            if (this.searching) {
                this.refreshPending = true
                return
            }
            this.startSearch(true)
        },

        async startSearch(refreshing = false) {
            this.initializeSearchListeners()
            const searchId = ++this.searchId
            const query = this.query
            this.resultBufferIndex = {}
            this.pendingMatches = []
            this.refreshedResults = refreshing ? [] : null

            if (!isLibrarySearchQueryLongEnough(query)) {
                this.searching = false
                Promise.resolve(window.heynote.mainProcess.invoke(LIBRARY_SEARCH_CANCEL)).catch(() => {})
                return
            }

            this.searching = true
            try {
                await window.heynote.mainProcess.invoke(LIBRARY_SEARCH_START, {
                    searchId,
                    query,
                    caseSensitive: this.caseSensitive,
                    wholeWord: this.wholeWord,
                    regexp: this.regexp,
                })
            } catch (error) {
                this.finishSearch(searchId, { error: error.message || "Search failed" })
            }
        },

        finishSearch(searchId, { cancelled = false, error = null } = {}) {
            if (!this.searching || searchId !== this.searchId) {
                return
            }
            this.flushPendingMatches()
            if (this.refreshedResults !== null && !error && !cancelled) {
                this.results = this.refreshedResults
                this.restoreResultSelection()
            }
            this.refreshedResults = null
            this.searching = false
            this.error = error

            const refreshAgain = this.refreshPending && !cancelled
            this.refreshPending = false
            if (refreshAgain) {
                this.refresh()
            }
        },

        restoreResultSelection() {
            const selected = this.selectedResultRow
            if (!selected) {
                return
            }
            const result = this.results[this.resultBufferIndex[selected.buffer]]
            if (!result) {
                this.selectedResultRow = null
                return
            }
            if (selected.type === "buffer") {
                return
            }

            const matchingLines = result.matches.filter(match => match.line === selected.line)
            const match = matchingLines.find(match => match.lineNumber === selected.lineNumber) ??
                (matchingLines.length === 1 ? matchingLines[0] : null)
            this.selectedResultRow = match ? {
                ...selected,
                lineNumber: match.lineNumber,
            } : null
        },

        cancelActiveSearch() {
            this.searchId++
            this.searching = false
            this.pendingMatches = []
            this.refreshedResults = null
            this.refreshPending = false
            this.selectedResultRow = null
            Promise.resolve(window.heynote.mainProcess.invoke(LIBRARY_SEARCH_CANCEL)).catch(() => {})
        },
    },
})
