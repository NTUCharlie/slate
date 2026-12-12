import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Clock,
  Folder,
  FolderOpen,
  History,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  X
} from 'lucide-react'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import type { ClaudeHistoryEntry, DisplayMode } from '../../../../shared/types'
import { getShortDirName } from '../../../../shared/path-utils'

function formatRelativeTime(timestamp: number, locale: 'en' | 'zh-CN'): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 60) return locale === 'zh-CN' ? '刚刚' : 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return locale === 'zh-CN' ? `${diffMin} 分钟前` : `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return locale === 'zh-CN' ? `${diffHr} 小时前` : `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 30) return locale === 'zh-CN' ? `${diffDay} 天前` : `${diffDay}d ago`
  return new Date(timestamp).toLocaleDateString(locale === 'zh-CN' ? 'zh-CN' : 'en-US')
}

export const NewSessionModal: React.FC = () => {
  const open = useWorkspaceStore((s) => s.newSessionModalOpen)
  const tab = useWorkspaceStore((s) => s.newSessionModalTab)
  const setModal = useWorkspaceStore((s) => s.setNewSessionModal)
  const locale = useWorkspaceStore((s) => s.locale)
  const recentDirectories = useWorkspaceStore((s) => s.recentDirectories)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const envInfo = useWorkspaceStore((s) => s.envInfo)
  const createFreshSession = useWorkspaceStore((s) => s.createFreshSession)
  const createOrFocusResumedSession = useWorkspaceStore((s) => s.createOrFocusResumedSession)
  const selectSession = useWorkspaceStore((s) => s.selectSession)

  const t = TRANSLATIONS[locale]

  // Fresh session form state
  const [cwd, setCwd] = useState('')
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<DisplayMode>('native')

  // Resume tab state
  const [history, setHistory] = useState<ClaudeHistoryEntry[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [dirFilter, setDirFilter] = useState('__ALL__')
  const [selectedEntry, setSelectedEntry] = useState<ClaudeHistoryEntry | null>(null)
  const [resumeError, setResumeError] = useState<string | null>(null)
  const [resuming, setResuming] = useState(false)

  // Map claudeSessionId -> workspace session id for duplicate detection
  const openClaudeIds = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of Object.values(sessions)) {
      if (s.claudeSessionId) {
        map.set(s.claudeSessionId, s.id)
      }
    }
    return map
  }, [sessions])

  useEffect(() => {
    if (!open) return
    // Reuse last directory by default while letting user change it every time (PRD §02)
    setCwd((prev) => prev || recentDirectories[0] || '')
    setTitle('')
    setResumeError(null)
    setSelectedEntry(null)
    if (tab === 'resume') {
      void loadHistory()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setModal(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, setModal])

  const loadHistory = async (): Promise<void> => {
    setLoadingHistory(true)
    setResumeError(null)
    try {
      const items = await window.claudeWorkspace.listHistory()
      setHistory(items)
    } catch (err) {
      setResumeError((err as Error).message)
    } finally {
      setLoadingHistory(false)
    }
  }

  const uniqueDirs = useMemo(() => {
    const dirs = new Set<string>()
    for (const h of history) {
      if (h.cwd) dirs.add(h.cwd)
    }
    return Array.from(dirs).sort()
  }, [history])

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return history.filter((item) => {
      if (dirFilter !== '__ALL__' && item.cwd !== dirFilter) return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.firstMessage.toLowerCase().includes(q) ||
        item.cwd.toLowerCase().includes(q) ||
        item.sessionId.toLowerCase().includes(q)
      )
    })
  }, [history, dirFilter, searchQuery])

  if (!open) return null

  const handleBrowseDir = async (): Promise<void> => {
    const picked = await window.claudeWorkspace.pickDirectory(cwd || recentDirectories[0])
    if (picked) {
      setCwd(picked)
    }
  }

  const handleStartFresh = (e: React.FormEvent): void => {
    e.preventDefault()
    const targetDir = cwd.trim()
    if (!targetDir) return
    createFreshSession({ cwd: targetDir, title, mode })
  }

  const handleResume = async (): Promise<void> => {
    if (!selectedEntry) return

    // If already open in Claude Workspace, focus existing entry instead of duplicating (Checklist #08)
    const existingWsId = openClaudeIds.get(selectedEntry.sessionId)
    if (existingWsId) {
      selectSession(existingWsId)
      setModal(false)
      return
    }

    setResuming(true)
    setResumeError(null)
    try {
      const validation = await window.claudeWorkspace.validateResume({
        sessionId: selectedEntry.sessionId,
        cwd: selectedEntry.cwd,
        filePath: selectedEntry.filePath
      })
      if (!validation.ok) {
        setResumeError(validation.error || 'Resume validation failed.')
        return
      }

      createOrFocusResumedSession({
        claudeSessionId: selectedEntry.sessionId,
        cwd: selectedEntry.cwd,
        title: selectedEntry.title,
        mode
      })
    } catch (err) {
      setResumeError((err as Error).message)
    } finally {
      setResuming(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setModal(false)}
    >
      <div
        className="w-full max-w-2xl rounded-xl bg-[#161920] border border-[#32394a] shadow-2xl overflow-hidden flex flex-col max-h-[84vh]"
        onClick={(e) => e.stopPropagation()}
        data-testid="new-session-modal"
      >
        {/* Modal header & mode tabs */}
        <div className="px-5 pt-4 pb-3 border-b border-[#252a36] flex items-center justify-between">
          <div className="flex items-center gap-1 bg-[#111318] p-1 rounded-lg border border-[#252a36]">
            <button
              type="button"
              onClick={() => setModal(true, 'fresh')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                tab === 'fresh'
                  ? 'bg-[#273248] text-[#e6e9ef]'
                  : 'text-[#98a2b3] hover:text-[#e6e9ef]'
              }`}
              data-testid="modal-tab-fresh"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.startFresh}
            </button>
            <button
              type="button"
              onClick={() => setModal(true, 'resume')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                tab === 'resume'
                  ? 'bg-[#273248] text-[#e6e9ef]'
                  : 'text-[#98a2b3] hover:text-[#e6e9ef]'
              }`}
              data-testid="modal-tab-resume"
            >
              <History className="w-3.5 h-3.5" />
              {t.resumeHistory}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setModal(false)}
            className="p-1.5 rounded-md hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {tab === 'fresh' ? (
          <form onSubmit={handleStartFresh} className="p-5 space-y-5 overflow-y-auto">
            {/* Directory picker */}
            <div>
              <label className="block text-xs font-medium text-[#cbd5e1] mb-1.5">
                {t.workingDirectory}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                  placeholder="/path/to/project or D:\Quant"
                  className="flex-1 bg-[#111318] border border-[#32394a] focus:border-[#639bff] rounded-lg px-3 py-2 text-xs font-mono text-[#e6e9ef] outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => void handleBrowseDir()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] transition-colors cursor-pointer shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  {t.chooseDirectory}
                </button>
              </div>

              {recentDirectories.length > 0 && (
                <div className="mt-2.5">
                  <div className="text-[11px] text-[#667085] mb-1.5">{t.recentDirectories}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentDirectories.slice(0, 6).map((dir) => (
                      <button
                        type="button"
                        key={dir}
                        onClick={() => setCwd(dir)}
                        title={dir}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                          cwd === dir
                            ? 'bg-[#273248] border-[#639bff]/50 text-[#e6e9ef]'
                            : 'bg-[#111318] border-[#252a36] text-[#98a2b3] hover:border-[#3a4358]'
                        }`}
                      >
                        <Folder className="w-3 h-3 text-[#667085]" />
                        {getShortDirName(dir)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Session name */}
            <div>
              <label className="block text-xs font-medium text-[#cbd5e1] mb-1.5">
                {t.sessionNameOptional}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.sessionNamePlaceholder}
                className="w-full bg-[#111318] border border-[#32394a] focus:border-[#639bff] rounded-lg px-3 py-2 text-xs text-[#e6e9ef] outline-none"
              />
            </div>

            {/* Display mode */}
            <div>
              <label className="block text-xs font-medium text-[#cbd5e1] mb-1.5">
                {t.displayMode}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('native')}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    mode === 'native'
                      ? 'bg-[#273248]/70 border-[#639bff]/60'
                      : 'bg-[#111318] border-[#252a36] hover:border-[#32394a]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e6e9ef]">
                    <Terminal className="w-3.5 h-3.5 text-[#639bff]" />
                    {t.nativeMode}
                  </div>
                  <p className="text-[11px] text-[#98a2b3] mt-1 leading-relaxed">
                    {t.nativeModeDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('enhanced')}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    mode === 'enhanced'
                      ? 'bg-[#273248]/70 border-[#639bff]/60'
                      : 'bg-[#111318] border-[#252a36] hover:border-[#32394a]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#e6e9ef]">
                      <Sparkles className="w-3.5 h-3.5 text-[#93c5fd]" />
                      {t.enhancedMode}
                    </span>
                    {envInfo && !envInfo.supportsEnhancedMod && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                        {t.enhancedUnavailable}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#98a2b3] mt-1 leading-relaxed">
                    {t.enhancedModeDesc}
                  </p>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#252a36] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(false)}
                className="px-3.5 py-2 rounded-lg bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={!cwd.trim()}
                className="px-4 py-2 rounded-lg bg-[#639bff] hover:bg-[#528cf5] disabled:opacity-40 text-xs font-medium text-[#0c111d] cursor-pointer"
              >
                {t.createAndStart}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Error screen (PRD §02: explicit Retry or Back to List, never silent fallback) */}
            {resumeError ? (
              <div className="p-6 flex flex-col items-center text-center">
                <AlertTriangle className="w-8 h-8 text-amber-400 mb-3" />
                <h3 className="text-sm font-semibold text-[#e6e9ef] mb-1.5">
                  {t.resumeErrorTitle}
                </h3>
                <p className="text-xs text-[#98a2b3] font-mono bg-[#111318] border border-[#252a36] rounded-lg px-3.5 py-2.5 max-w-lg break-all mb-5">
                  {resumeError}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setResumeError(null)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer"
                  >
                    {t.backToList}
                  </button>
                  {selectedEntry && (
                    <button
                      type="button"
                      onClick={() => void handleResume()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#639bff] hover:bg-[#528cf5] text-xs font-medium text-[#0c111d] cursor-pointer"
                    >
                      {t.retry}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Filter bar */}
                <div className="px-5 py-3 border-b border-[#252a36] flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#667085] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.filterByDirectory}
                      className="w-full bg-[#111318] border border-[#32394a] focus:border-[#639bff] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#e6e9ef] outline-none"
                    />
                  </div>
                  <select
                    value={dirFilter}
                    onChange={(e) => setDirFilter(e.target.value)}
                    className="bg-[#111318] border border-[#32394a] rounded-lg px-2.5 py-1.5 text-xs text-[#e6e9ef] max-w-[200px] outline-none"
                  >
                    <option value="__ALL__">{t.allDirectories}</option>
                    {uniqueDirs.map((d) => (
                      <option key={d} value={d}>
                        {getShortDirName(d)} — {d}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadHistory()}
                    className="p-1.5 rounded-lg bg-[#252b38] hover:bg-[#32394a] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
                    title={t.refresh}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* History list */}
                <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5 min-h-[240px]">
                  {loadingHistory ? (
                    <div className="py-12 text-center text-xs text-[#98a2b3]">
                      {t.loadingHistory}
                    </div>
                  ) : filteredHistory.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#667085]">
                      {t.noHistoryFound}
                    </div>
                  ) : (
                    filteredHistory.map((item) => {
                      const isSelected = selectedEntry?.sessionId === item.sessionId
                      const isOpenHere = openClaudeIds.has(item.sessionId)
                      return (
                        <div
                          key={item.sessionId}
                          onClick={() => setSelectedEntry(item)}
                          className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#273248]/90 border-[#639bff]/60'
                              : 'bg-[#111318] border-[#252a36] hover:border-[#32394a]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-medium text-[#e6e9ef] line-clamp-1">
                              {item.title}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isOpenHere && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#639bff]/20 text-[#93c5fd]">
                                  {t.activeInWorkspace}
                                </span>
                              )}
                              {!item.cwdExists && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                                  {t.directoryMissing}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#667085]">
                                <Clock className="w-3 h-3" />
                                {formatRelativeTime(item.lastActivityAt, locale)}
                              </span>
                            </div>
                          </div>

                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#98a2b3] font-mono">
                            <span className="truncate" title={item.cwd}>
                              {item.cwd || '(unknown cwd)'}
                            </span>
                            <span className="text-[#667085] shrink-0" title={item.sessionId}>
                              {item.sessionId.slice(0, 8)}
                            </span>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                {/* Selected details & footer */}
                <div className="px-5 py-3.5 border-t border-[#252a36] bg-[#13161c] space-y-2.5">
                  {selectedEntry && (
                    <div className="text-[11px] space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[#98a2b3]">
                        <span className="font-mono truncate">
                          <strong className="text-[#cbd5e1] font-sans">
                            {t.workingDirectory}:
                          </strong>{' '}
                          {selectedEntry.cwd}
                        </span>
                        <span className="font-mono text-[#667085] shrink-0">
                          {t.sessionIdLabel}: {selectedEntry.sessionId}
                        </span>
                      </div>
                      {selectedEntry.likelyActiveElsewhere && (
                        <div className="flex items-center gap-1.5 text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded px-2.5 py-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.activeElsewhereWarning}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[#98a2b3]">{t.displayMode}:</span>
                      <button
                        type="button"
                        onClick={() => setMode('native')}
                        className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                          mode === 'native'
                            ? 'bg-[#273248] text-[#e6e9ef]'
                            : 'text-[#98a2b3] hover:text-[#e6e9ef]'
                        }`}
                      >
                        Native
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('enhanced')}
                        className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                          mode === 'enhanced'
                            ? 'bg-[#273248] text-[#93c5fd]'
                            : 'text-[#98a2b3] hover:text-[#e6e9ef]'
                        }`}
                      >
                        Enhanced
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setModal(false)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer"
                      >
                        {t.cancel}
                      </button>
                      <button
                        type="button"
                        disabled={!selectedEntry || resuming}
                        onClick={() => void handleResume()}
                        className="px-4 py-1.5 rounded-lg bg-[#639bff] hover:bg-[#528cf5] disabled:opacity-40 text-xs font-medium text-[#0c111d] cursor-pointer"
                      >
                        {t.resumeSelected}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
