export type Locale = 'en' | 'zh-CN'

export type DisplayMode = 'native' | 'enhanced'

export type SessionStatus =
  | 'dormant'
  | 'starting'
  | 'running'
  | 'needs-attention'
  | 'idle'
  | 'ended'
  | 'error'
  | 'unknown'

export interface SessionLayout {
  sidebarWidth: number
  rightPaneRatio: number
  rightPaneCollapsed: boolean
}

export interface HtmlTabDescriptor {
  id: string
  type: 'html'
  filePath: string
}

export interface FileTabDescriptor {
  id: string
  type: 'file'
  filePath: string
}

export interface GitHistoryTabDescriptor {
  id: string
  type: 'git-history'
  repoRoot: string
  selectedCommit?: string
  selectedFile?: string
}

export interface GitDiffTabDescriptor {
  id: string
  type: 'git-diff'
  repoRoot: string
  mode: 'working-tree' | 'commit'
  commitHash?: string
  parentHash?: string
  commitSubject?: string
  selectedFile?: string
}

export type TabDescriptor =
  | HtmlTabDescriptor
  | FileTabDescriptor
  | GitHistoryTabDescriptor
  | GitDiffTabDescriptor

export interface SessionRecord {
  id: string
  claudeSessionId: string | null
  title: string
  isCustomTitle: boolean
  cwd: string
  preferredMode: DisplayMode
  layout: SessionLayout
  tabs: TabDescriptor[]
  activeTabId: string | null
  createdAt: number
  lastActiveAt: number
}

export interface SessionRuntimeState {
  status: SessionStatus
  activeMode: DisplayMode
  modeFallbackReason?: string | null
  resumeFallbackNotice?: string | null
  errorMessage?: string | null
  exitCode?: number | null
  pid?: number | null
  pendingModeChange?: DisplayMode | null
  detectedExternalSessionSwitch?: {
    newClaudeSessionId: string
    matchingWorkspaceSessionId?: string | null
  } | null
}

export interface WorkspacePersistedState {
  version: 1
  locale: Locale
  fontSize: number
  recentDirectories: string[]
  activeSessionId: string | null
  sessionOrder: string[]
  sessions: Record<string, SessionRecord>
}

export interface ClaudeEnvironmentInfo {
  available: boolean
  binaryPath: string | null
  version: string | null
  supportsEnhancedMod: boolean
  enhancedBlockedReason?: string | null
  platform: NodeJS.Platform
}

export interface ClaudeHistoryEntry {
  sessionId: string
  cwd: string
  title: string
  firstMessage: string
  lastActivityAt: number
  filePath: string
  cwdExists: boolean
  likelyActiveElsewhere: boolean
}

export interface DirectoryEntry {
  name: string
  path: string
  relativePath: string
  isDirectory: boolean
  size?: number
}

export interface FileReadResult {
  exists: boolean
  path: string
  content?: string
  isBinary?: boolean
  isImage?: boolean
  imageDataUrl?: string
  mimeType?: string
  size?: number
  mtimeMs?: number
  error?: string
}

export interface GitCommitSummary {
  hash: string
  shortHash: string
  parentHash: string | null
  author: string
  date: string
  timestamp: number
  subject: string
}

export interface GitChangedFile {
  path: string
  oldPath?: string
  status: 'A' | 'M' | 'D' | 'R' | 'C' | 'U' | '?'
}

export interface GitWorkingTreeStatus {
  isRepo: boolean
  repoRoot: string | null
  branch: string | null
  staged: GitChangedFile[]
  unstaged: GitChangedFile[]
  untracked: GitChangedFile[]
  error?: string
}

export interface GitHistoryResult {
  isRepo: boolean
  repoRoot: string | null
  branch: string | null
  commits: GitCommitSummary[]
  error?: string
}

export interface GitDiffResult {
  isRepo: boolean
  repoRoot: string | null
  diff: string
  filePath?: string
  comparisonLabel?: string
  error?: string
}

export interface ReportWatchEvent {
  filePath: string
  eventType: 'changed' | 'missing' | 'error'
  mtimeMs?: number
  error?: string
}

export interface ReportBlockedNetworkEvent {
  tabId: string
  sessionId: string
  url: string
  host: string
}

export interface StartSessionOptions {
  sessionId: string
  cwd: string
  claudeSessionId: string | null
  mode: DisplayMode
  isResume: boolean
  autoFallbackOnResumeFailure?: boolean
  cols: number
  rows: number
  title?: string
}

export interface StartSessionResult {
  ok: boolean
  claudeSessionId: string | null
  activeMode: DisplayMode
  fallbackReason?: string | null
  resumedFallbackNotice?: string | null
  error?: string
}
