import { create } from 'zustand'
import { arrayMove } from '@dnd-kit/sortable'
import type {
  ClaudeEnvironmentInfo,
  DisplayMode,
  Locale,
  SessionLayout,
  SessionRecord,
  SessionRuntimeState,
  SessionStatus,
  TabDescriptor,
  WorkspacePersistedState
} from '../../../shared/types'
import { getShortDirName, normalizeComparePath } from '../../../shared/path-utils'

export const DEFAULT_LAYOUT: SessionLayout = {
  sidebarWidth: 256,
  rightPaneRatio: 0.44,
  rightPaneCollapsed: true
}

function makeId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export interface WorkspaceStoreState {
  hydrated: boolean
  locale: Locale
  fontSize: number
  recentDirectories: string[]
  activeSessionId: string | null
  sessionOrder: string[]
  sessions: Record<string, SessionRecord>
  runtime: Record<string, SessionRuntimeState>
  envInfo: ClaudeEnvironmentInfo | null
  newSessionModalOpen: boolean
  newSessionModalTab: 'fresh' | 'resume'

  // Actions
  hydrate: () => Promise<void>
  setLocale: (locale: Locale) => void
  setFontSize: (fontSize: number) => void
  setNewSessionModal: (open: boolean, tab?: 'fresh' | 'resume') => void

  createFreshSession: (params: {
    cwd: string
    title?: string
    mode: DisplayMode
  }) => SessionRecord
  createOrFocusResumedSession: (params: {
    claudeSessionId: string
    cwd: string
    title: string
    mode: DisplayMode
  }) => { session: SessionRecord; alreadyOpen: boolean }

  selectSession: (sessionId: string) => void
  renameSession: (sessionId: string, title: string) => void
  setPreferredMode: (sessionId: string, mode: DisplayMode) => void
  closeSession: (sessionId: string) => Promise<void>
  bindClaudeSessionId: (sessionId: string, claudeSessionId: string) => void
  dismissExternalSwitch: (sessionId: string) => void

  // Runtime updates
  updateRuntime: (sessionId: string, patch: Partial<SessionRuntimeState>) => void

  // Layout updates (per session)
  updateLayout: (sessionId: string, patch: Partial<SessionLayout>) => void
  toggleRightPane: (sessionId: string, collapsed?: boolean) => void

  // Right pane tabs (strictly scoped to target sessionId!)
  openHtmlTab: (sessionId: string, filePath: string) => string
  openFileTab: (sessionId: string, filePath: string) => string
  openGitHistoryTab: (sessionId: string, repoRoot: string) => string
  openGitDiffTab: (
    sessionId: string,
    params: {
      repoRoot: string
      mode: 'working-tree' | 'commit'
      commitHash?: string
      parentHash?: string
      commitSubject?: string
      selectedFile?: string
    }
  ) => string
  selectTab: (sessionId: string, tabId: string) => void
  closeTab: (sessionId: string, tabId: string) => void
  reorderTabs: (sessionId: string, oldIndex: number, newIndex: number) => void
  updateTab: (sessionId: string, tabId: string, patch: Partial<TabDescriptor>) => void
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function schedulePersist(getState: () => WorkspaceStoreState): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const s = getState()
    if (!s.hydrated) return
    const payload: WorkspacePersistedState = {
      version: 1,
      locale: s.locale,
      fontSize: s.fontSize,
      recentDirectories: s.recentDirectories,
      activeSessionId: s.activeSessionId,
      sessionOrder: s.sessionOrder,
      sessions: s.sessions
    }
    void window.claudeWorkspace.saveState(payload)
  }, 150)
}

function addRecentDir(existing: string[], dir: string): string[] {
  const norm = normalizeComparePath(dir)
  const filtered = existing.filter((d) => normalizeComparePath(d) !== norm)
  return [dir, ...filtered].slice(0, 15)
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  hydrated: false,
  locale: 'en',
  fontSize: 13,
  recentDirectories: [],
  activeSessionId: null,
  sessionOrder: [],
  sessions: {},
  runtime: {},
  envInfo: null,
  newSessionModalOpen: false,
  newSessionModalTab: 'fresh',

  hydrate: async () => {
    const [persisted, envInfo] = await Promise.all([
      window.claudeWorkspace.loadState(),
      window.claudeWorkspace.getEnvInfo()
    ])

    const runtime: Record<string, SessionRuntimeState> = {}
    for (const id of persisted.sessionOrder) {
      const rec = persisted.sessions[id]
      if (!rec) continue
      // V1.3: automatically resume all saved sessions on startup (falling back to fresh if resume fails)
      runtime[id] = {
        status: 'starting',
        activeMode: rec.preferredMode,
        modeFallbackReason: null,
        resumeFallbackNotice: null,
        errorMessage: null
      }
    }

    set({
      hydrated: true,
      locale: persisted.locale,
      fontSize: persisted.fontSize,
      recentDirectories: persisted.recentDirectories,
      activeSessionId: persisted.activeSessionId,
      sessionOrder: persisted.sessionOrder,
      sessions: persisted.sessions,
      runtime,
      envInfo
    })
  },

  setLocale: (locale) => {
    set({ locale })
    schedulePersist(get)
  },

  setFontSize: (fontSize) => {
    const clamped = Math.max(11, Math.min(22, fontSize))
    set({ fontSize: clamped })
    schedulePersist(get)
  },

  setNewSessionModal: (open, tab) => {
    set((s) => ({
      newSessionModalOpen: open,
      newSessionModalTab: tab ?? s.newSessionModalTab
    }))
  },

  createFreshSession: ({ cwd, title, mode }) => {
    const id = makeId()
    const trimmedTitle = title?.trim() || ''
    const displayTitle = trimmedTitle || `${getShortDirName(cwd) || 'Session'}`
    const now = Date.now()
    const record: SessionRecord = {
      id,
      claudeSessionId: null,
      title: displayTitle,
      isCustomTitle: Boolean(trimmedTitle),
      cwd,
      preferredMode: mode,
      layout: { ...DEFAULT_LAYOUT, rightPaneCollapsed: true },
      tabs: [],
      activeTabId: null,
      createdAt: now,
      lastActiveAt: now
    }

    set((s) => ({
      sessions: { ...s.sessions, [id]: record },
      sessionOrder: [id, ...s.sessionOrder],
      activeSessionId: id,
      recentDirectories: addRecentDir(s.recentDirectories, cwd),
      runtime: {
        ...s.runtime,
        [id]: {
          status: 'starting',
          activeMode: mode,
          modeFallbackReason: null,
          errorMessage: null
        }
      },
      newSessionModalOpen: false
    }))
    schedulePersist(get)
    return record
  },

  createOrFocusResumedSession: ({ claudeSessionId, cwd, title, mode }) => {
    const state = get()
    // Check if this claudeSessionId is already in our workspace (PRD §02, Checklist #08)
    const existing = Object.values(state.sessions).find(
      (s) => s.claudeSessionId === claudeSessionId
    )
    if (existing) {
      set((s) => ({
        activeSessionId: existing.id,
        newSessionModalOpen: false,
        sessions: {
          ...s.sessions,
          [existing.id]: {
            ...existing,
            preferredMode: mode,
            lastActiveAt: Date.now()
          }
        }
      }))
      schedulePersist(get)
      return { session: existing, alreadyOpen: true }
    }

    const id = makeId()
    const now = Date.now()
    const record: SessionRecord = {
      id,
      claudeSessionId,
      title: title.trim() || getShortDirName(cwd) || claudeSessionId.slice(0, 8),
      isCustomTitle: false,
      cwd,
      preferredMode: mode,
      layout: { ...DEFAULT_LAYOUT, rightPaneCollapsed: true },
      tabs: [],
      activeTabId: null,
      createdAt: now,
      lastActiveAt: now
    }

    set((s) => ({
      sessions: { ...s.sessions, [id]: record },
      sessionOrder: [id, ...s.sessionOrder],
      activeSessionId: id,
      recentDirectories: addRecentDir(s.recentDirectories, cwd),
      runtime: {
        ...s.runtime,
        [id]: {
          status: 'starting',
          activeMode: mode,
          modeFallbackReason: null,
          errorMessage: null
        }
      },
      newSessionModalOpen: false
    }))
    schedulePersist(get)
    return { session: record, alreadyOpen: false }
  },

  selectSession: (sessionId) => {
    const s = get()
    if (!s.sessions[sessionId]) return
    set({
      activeSessionId: sessionId,
      sessions: {
        ...s.sessions,
        [sessionId]: { ...s.sessions[sessionId], lastActiveAt: Date.now() }
      }
    })
    schedulePersist(get)
  },

  renameSession: (sessionId, title) => {
    const trimmed = title.trim()
    if (!trimmed) return
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: { ...rec, title: trimmed, isCustomTitle: true }
        }
      }
    })
    schedulePersist(get)
  },

  setPreferredMode: (sessionId, mode) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      const rt = s.runtime[sessionId]
      const isLive =
        rt &&
        (rt.status === 'running' ||
          rt.status === 'idle' ||
          rt.status === 'needs-attention' ||
          rt.status === 'unknown' ||
          rt.status === 'starting')

      return {
        sessions: {
          ...s.sessions,
          [sessionId]: { ...rec, preferredMode: mode }
        },
        runtime: {
          ...s.runtime,
          [sessionId]: {
            ...(rt || { status: 'dormant', activeMode: mode }),
            pendingModeChange: isLive && rt.activeMode !== mode ? mode : null
          }
        }
      }
    })
    schedulePersist(get)
  },

  closeSession: async (sessionId) => {
    await window.claudeWorkspace.killPty(sessionId)
    set((s) => {
      const nextSessions = { ...s.sessions }
      const closing = nextSessions[sessionId]
      if (closing) {
        for (const tab of closing.tabs) {
          if (tab.type === 'html') {
            window.claudeWorkspace.unregisterReportTab(tab.id)
          }
        }
      }
      delete nextSessions[sessionId]
      const nextOrder = s.sessionOrder.filter((id) => id !== sessionId)
      const nextRuntime = { ...s.runtime }
      delete nextRuntime[sessionId]
      const nextActive =
        s.activeSessionId === sessionId ? nextOrder[0] ?? null : s.activeSessionId

      return {
        sessions: nextSessions,
        sessionOrder: nextOrder,
        runtime: nextRuntime,
        activeSessionId: nextActive
      }
    })
    schedulePersist(get)
  },

  bindClaudeSessionId: (sessionId, claudeSessionId) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      const rt = s.runtime[sessionId]
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: { ...rec, claudeSessionId }
        },
        runtime: rt
          ? {
              ...s.runtime,
              [sessionId]: { ...rt, detectedExternalSessionSwitch: null }
            }
          : s.runtime
      }
    })
    schedulePersist(get)
  },

  dismissExternalSwitch: (sessionId) => {
    set((s) => {
      const rt = s.runtime[sessionId]
      if (!rt) return s
      return {
        runtime: {
          ...s.runtime,
          [sessionId]: { ...rt, detectedExternalSessionSwitch: null }
        }
      }
    })
  },

  updateRuntime: (sessionId, patch) => {
    set((s) => {
      const prev = s.runtime[sessionId] || {
        status: 'unknown' as SessionStatus,
        activeMode: s.sessions[sessionId]?.preferredMode || 'native'
      }
      return {
        runtime: {
          ...s.runtime,
          [sessionId]: { ...prev, ...patch }
        }
      }
    })
  },

  updateLayout: (sessionId, patch) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: {
            ...rec,
            layout: { ...rec.layout, ...patch }
          }
        }
      }
    })
    schedulePersist(get)
  },

  toggleRightPane: (sessionId, collapsed) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      const nextCollapsed = collapsed ?? !rec.layout.rightPaneCollapsed
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: {
            ...rec,
            layout: { ...rec.layout, rightPaneCollapsed: nextCollapsed }
          }
        }
      }
    })
    schedulePersist(get)
  },

  openHtmlTab: (sessionId, filePath) => {
    const s = get()
    const rec = s.sessions[sessionId]
    if (!rec) return ''

    const norm = normalizeComparePath(filePath)
    const existing = rec.tabs.find(
      (t) => t.type === 'html' && normalizeComparePath(t.filePath) === norm
    )

    if (existing) {
      set((curr) => {
        const curRec = curr.sessions[sessionId]
        if (!curRec) return curr
        return {
          sessions: {
            ...curr.sessions,
            [sessionId]: {
              ...curRec,
              activeTabId: existing.id,
              layout: { ...curRec.layout, rightPaneCollapsed: false }
            }
          }
        }
      })
      schedulePersist(get)
      return existing.id
    }

    const tabId = makeId()
    const tab: TabDescriptor = { id: tabId, type: 'html', filePath }
    set((curr) => {
      const curRec = curr.sessions[sessionId]
      if (!curRec) return curr
      return {
        sessions: {
          ...curr.sessions,
          [sessionId]: {
            ...curRec,
            tabs: [...curRec.tabs, tab],
            activeTabId: tabId,
            layout: { ...curRec.layout, rightPaneCollapsed: false }
          }
        }
      }
    })
    schedulePersist(get)
    return tabId
  },

  openFileTab: (sessionId, filePath) => {
    const s = get()
    const rec = s.sessions[sessionId]
    if (!rec) return ''

    const norm = normalizeComparePath(filePath)
    const existing = rec.tabs.find(
      (t) => t.type === 'file' && normalizeComparePath(t.filePath) === norm
    )
    if (existing) {
      set((curr) => {
        const curRec = curr.sessions[sessionId]
        if (!curRec) return curr
        return {
          sessions: {
            ...curr.sessions,
            [sessionId]: {
              ...curRec,
              activeTabId: existing.id,
              layout: { ...curRec.layout, rightPaneCollapsed: false }
            }
          }
        }
      })
      schedulePersist(get)
      return existing.id
    }

    const tabId = makeId()
    const tab: TabDescriptor = { id: tabId, type: 'file', filePath }
    set((curr) => {
      const curRec = curr.sessions[sessionId]
      if (!curRec) return curr
      return {
        sessions: {
          ...curr.sessions,
          [sessionId]: {
            ...curRec,
            tabs: [...curRec.tabs, tab],
            activeTabId: tabId,
            layout: { ...curRec.layout, rightPaneCollapsed: false }
          }
        }
      }
    })
    schedulePersist(get)
    return tabId
  },

  openGitHistoryTab: (sessionId, repoRoot) => {
    const tabId = makeId()
    const tab: TabDescriptor = { id: tabId, type: 'git-history', repoRoot }
    set((curr) => {
      const curRec = curr.sessions[sessionId]
      if (!curRec) return curr
      return {
        sessions: {
          ...curr.sessions,
          [sessionId]: {
            ...curRec,
            tabs: [...curRec.tabs, tab],
            activeTabId: tabId,
            layout: { ...curRec.layout, rightPaneCollapsed: false }
          }
        }
      }
    })
    schedulePersist(get)
    return tabId
  },

  openGitDiffTab: (sessionId, params) => {
    const tabId = makeId()
    const tab: TabDescriptor = {
      id: tabId,
      type: 'git-diff',
      repoRoot: params.repoRoot,
      mode: params.mode,
      commitHash: params.commitHash,
      parentHash: params.parentHash,
      commitSubject: params.commitSubject,
      selectedFile: params.selectedFile
    }
    set((curr) => {
      const curRec = curr.sessions[sessionId]
      if (!curRec) return curr
      return {
        sessions: {
          ...curr.sessions,
          [sessionId]: {
            ...curRec,
            tabs: [...curRec.tabs, tab],
            activeTabId: tabId,
            layout: { ...curRec.layout, rightPaneCollapsed: false }
          }
        }
      }
    })
    schedulePersist(get)
    return tabId
  },

  selectTab: (sessionId, tabId) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: {
            ...rec,
            activeTabId: tabId,
            layout: { ...rec.layout, rightPaneCollapsed: false }
          }
        }
      }
    })
    schedulePersist(get)
  },

  closeTab: (sessionId, tabId) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      const target = rec.tabs.find((t) => t.id === tabId)
      if (target?.type === 'html') {
        window.claudeWorkspace.unregisterReportTab(tabId)
      }

      const idx = rec.tabs.findIndex((t) => t.id === tabId)
      const nextTabs = rec.tabs.filter((t) => t.id !== tabId)
      let nextActive = rec.activeTabId
      if (rec.activeTabId === tabId) {
        if (nextTabs.length === 0) {
          nextActive = null
        } else {
          const fallbackIdx = Math.min(idx, nextTabs.length - 1)
          nextActive = nextTabs[fallbackIdx].id
        }
      }

      // Closing the last tab automatically collapses the right pane (PRD §05)
      const nextCollapsed = nextTabs.length === 0 ? true : rec.layout.rightPaneCollapsed

      return {
        sessions: {
          ...s.sessions,
          [sessionId]: {
            ...rec,
            tabs: nextTabs,
            activeTabId: nextActive,
            layout: { ...rec.layout, rightPaneCollapsed: nextCollapsed }
          }
        }
      }
    })
    schedulePersist(get)
  },

  reorderTabs: (sessionId, oldIndex, newIndex) => {
    if (oldIndex === newIndex) return
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: {
            ...rec,
            tabs: arrayMove(rec.tabs, oldIndex, newIndex)
          }
        }
      }
    })
    schedulePersist(get)
  },

  updateTab: (sessionId, tabId, patch) => {
    set((s) => {
      const rec = s.sessions[sessionId]
      if (!rec) return s
      const nextTabs = rec.tabs.map((t) =>
        t.id === tabId ? ({ ...t, ...patch } as TabDescriptor) : t
      )
      return {
        sessions: {
          ...s.sessions,
          [sessionId]: { ...rec, tabs: nextTabs }
        }
      }
    })
    schedulePersist(get)
  }
}))
