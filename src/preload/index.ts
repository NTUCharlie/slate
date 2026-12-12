import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  ClaudeEnvironmentInfo,
  ClaudeHistoryEntry,
  DirectoryEntry,
  DisplayMode,
  FileReadResult,
  GitChangedFile,
  GitDiffResult,
  GitHistoryResult,
  GitWorkingTreeStatus,
  ReportBlockedNetworkEvent,
  ReportWatchEvent,
  SessionStatus,
  StartSessionOptions,
  StartSessionResult,
  WorkspacePersistedState
} from '../shared/types'

export interface ClaudeWorkspaceApi {
  loadState: () => Promise<WorkspacePersistedState>
  saveState: (state: WorkspacePersistedState) => Promise<void>
  getEnvInfo: () => Promise<ClaudeEnvironmentInfo>

  pickDirectory: (defaultPath?: string) => Promise<string | null>
  pickFile: (options?: {
    defaultPath?: string
    filters?: Array<{ name: string; extensions: string[] }>
  }) => Promise<string | null>

  startPty: (opts: StartSessionOptions) => Promise<StartSessionResult>
  writePty: (sessionId: string, data: string) => void
  resizePty: (sessionId: string, cols: number, rows: number) => void
  killPty: (sessionId: string) => Promise<void>

  onPtyData: (cb: (payload: { sessionId: string; data: string }) => void) => () => void
  onPtyStatus: (
    cb: (payload: {
      sessionId: string
      status: SessionStatus
      activeMode?: DisplayMode
      modeFallbackReason?: string | null
      resumeFallbackNotice?: string | null
      errorMessage?: string | null
      pid?: number | null
      detectedExternalSessionSwitch?: { newClaudeSessionId: string } | null
    }) => void
  ) => () => void
  onPtyExit: (cb: (payload: { sessionId: string; exitCode: number }) => void) => () => void
  onPtySessionLinked: (
    cb: (payload: { sessionId: string; claudeSessionId: string }) => void
  ) => () => void

  listHistory: () => Promise<ClaudeHistoryEntry[]>
  validateResume: (payload: {
    sessionId: string
    cwd: string
    filePath?: string
  }) => Promise<{ ok: boolean; error?: string }>

  resolveReportPath: (payload: {
    candidatePath: string
    cwd: string
  }) => Promise<{ found: boolean; resolvedPath: string; reason?: string }>
  registerReportTab: (payload: {
    tabId: string
    sessionId: string
    filePath: string
  }) => Promise<string>
  unregisterReportTab: (tabId: string) => void
  watchReport: (filePath: string) => Promise<void>
  unwatchReport: (filePath: string) => void
  onReportEvent: (cb: (evt: ReportWatchEvent) => void) => () => void
  onReportNetworkBlocked: (cb: (evt: ReportBlockedNetworkEvent) => void) => () => void

  readFile: (filePath: string) => Promise<FileReadResult>
  listDir: (payload: { rootDir: string; subDir?: string }) => Promise<DirectoryEntry[]>
  watchTextFile: (filePath: string) => void
  unwatchTextFile: (filePath: string) => void
  onTextFileChanged: (cb: (payload: { filePath: string }) => void) => () => void

  getGitRepoInfo: (
    cwd: string
  ) => Promise<{ isRepo: boolean; repoRoot: string | null; branch: string | null }>
  getGitHistory: (payload: { cwd: string; limit?: number }) => Promise<GitHistoryResult>
  getGitCommitFiles: (payload: {
    repoRoot: string
    commitHash: string
  }) => Promise<GitChangedFile[]>
  getGitStatus: (cwd: string) => Promise<GitWorkingTreeStatus>
  getGitDiff: (payload: {
    cwd: string
    mode: 'working-tree' | 'commit'
    section?: 'staged' | 'unstaged' | 'untracked'
    commitHash?: string
    parentHash?: string | null
    filePath?: string
  }) => Promise<GitDiffResult>
}

const api: ClaudeWorkspaceApi = {
  loadState: () => ipcRenderer.invoke(IPC_CHANNELS.STATE_LOAD),
  saveState: (state) => ipcRenderer.invoke(IPC_CHANNELS.STATE_SAVE, state),
  getEnvInfo: () => ipcRenderer.invoke(IPC_CHANNELS.ENV_INFO),

  pickDirectory: (defaultPath) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_DIR, defaultPath),
  pickFile: (options) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FILE, options),

  startPty: (opts) => ipcRenderer.invoke(IPC_CHANNELS.PTY_START, opts),
  writePty: (sessionId, data) => ipcRenderer.send(IPC_CHANNELS.PTY_WRITE, { sessionId, data }),
  resizePty: (sessionId, cols, rows) =>
    ipcRenderer.send(IPC_CHANNELS.PTY_RESIZE, { sessionId, cols, rows }),
  killPty: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.PTY_KILL, sessionId),

  onPtyData: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: { sessionId: string; data: string }) =>
      cb(payload)
    ipcRenderer.on(IPC_CHANNELS.PTY_DATA, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.PTY_DATA, listener)
  },
  onPtyStatus: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: Parameters<typeof cb>[0]) =>
      cb(payload)
    ipcRenderer.on(IPC_CHANNELS.PTY_STATUS, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.PTY_STATUS, listener)
  },
  onPtyExit: (cb) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: { sessionId: string; exitCode: number }
    ) => cb(payload)
    ipcRenderer.on(IPC_CHANNELS.PTY_EXIT, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.PTY_EXIT, listener)
  },
  onPtySessionLinked: (cb) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: { sessionId: string; claudeSessionId: string }
    ) => cb(payload)
    ipcRenderer.on(IPC_CHANNELS.PTY_SESSION_LINKED, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.PTY_SESSION_LINKED, listener)
  },

  listHistory: () => ipcRenderer.invoke(IPC_CHANNELS.HISTORY_LIST),
  validateResume: (payload) => ipcRenderer.invoke(IPC_CHANNELS.HISTORY_VALIDATE, payload),

  resolveReportPath: (payload) => ipcRenderer.invoke(IPC_CHANNELS.FILE_RESOLVE_REPORT, payload),
  registerReportTab: (payload) => ipcRenderer.invoke(IPC_CHANNELS.REPORT_REGISTER_TAB, payload),
  unregisterReportTab: (tabId) => ipcRenderer.send(IPC_CHANNELS.REPORT_UNREGISTER_TAB, tabId),
  watchReport: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.FILE_WATCH_REPORT, filePath),
  unwatchReport: (filePath) => ipcRenderer.send(IPC_CHANNELS.FILE_UNWATCH_REPORT, filePath),
  onReportEvent: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, evt: ReportWatchEvent) => cb(evt)
    ipcRenderer.on(IPC_CHANNELS.FILE_REPORT_EVENT, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.FILE_REPORT_EVENT, listener)
  },
  onReportNetworkBlocked: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, evt: ReportBlockedNetworkEvent) => cb(evt)
    ipcRenderer.on(IPC_CHANNELS.REPORT_NETWORK_BLOCKED, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.REPORT_NETWORK_BLOCKED, listener)
  },

  readFile: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.FILE_READ, filePath),
  listDir: (payload) => ipcRenderer.invoke(IPC_CHANNELS.FILE_LIST_DIR, payload),
  watchTextFile: (filePath) => ipcRenderer.send(IPC_CHANNELS.FILE_WATCH_TEXT, filePath),
  unwatchTextFile: (filePath) => ipcRenderer.send(IPC_CHANNELS.FILE_UNWATCH_TEXT, filePath),
  onTextFileChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: { filePath: string }) => cb(payload)
    ipcRenderer.on(IPC_CHANNELS.FILE_TEXT_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.FILE_TEXT_CHANGED, listener)
  },

  getGitRepoInfo: (cwd) => ipcRenderer.invoke(IPC_CHANNELS.GIT_REPO_INFO, cwd),
  getGitHistory: (payload) => ipcRenderer.invoke(IPC_CHANNELS.GIT_HISTORY, payload),
  getGitCommitFiles: (payload) => ipcRenderer.invoke(IPC_CHANNELS.GIT_COMMIT_FILES, payload),
  getGitStatus: (cwd) => ipcRenderer.invoke(IPC_CHANNELS.GIT_STATUS, cwd),
  getGitDiff: (payload) => ipcRenderer.invoke(IPC_CHANNELS.GIT_DIFF, payload)
}

contextBridge.exposeInMainWorld('claudeWorkspace', api)
