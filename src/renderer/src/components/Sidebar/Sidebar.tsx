import React, { useState } from 'react'
import {
  AlertCircle,
  Check,
  Edit2,
  Folder,
  Plus,
  X
} from 'lucide-react'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { getShortDirName } from '../../../../shared/path-utils'
import type { SessionStatus } from '../../../../shared/types'

const STATUS_DOT_STYLES: Record<SessionStatus, string> = {
  dormant: 'bg-[#667085]',
  starting: 'bg-sky-400 animate-pulse',
  running: 'bg-[#639bff] animate-pulse',
  'needs-attention': 'bg-amber-400 animate-pulse',
  idle: 'bg-emerald-400',
  ended: 'bg-[#667085]',
  error: 'bg-red-400',
  unknown: 'bg-slate-400'
}

const STATUS_TEXT_STYLES: Record<SessionStatus, string> = {
  dormant: 'text-[#667085]',
  starting: 'text-sky-300',
  running: 'text-[#93c5fd]',
  'needs-attention': 'text-amber-300 font-medium',
  idle: 'text-emerald-300',
  ended: 'text-[#667085]',
  error: 'text-red-300',
  unknown: 'text-[#98a2b3]'
}

function isLiveStatus(status?: SessionStatus): boolean {
  return (
    status === 'starting' ||
    status === 'running' ||
    status === 'needs-attention' ||
    status === 'idle' ||
    status === 'unknown'
  )
}

interface SidebarProps {
  width: number
}

export const Sidebar: React.FC<SidebarProps> = ({ width }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const sessionOrder = useWorkspaceStore((s) => s.sessionOrder)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const runtime = useWorkspaceStore((s) => s.runtime)
  const activeSessionId = useWorkspaceStore((s) => s.activeSessionId)
  const selectSession = useWorkspaceStore((s) => s.selectSession)
  const renameSession = useWorkspaceStore((s) => s.renameSession)
  const closeSession = useWorkspaceStore((s) => s.closeSession)
  const setNewSessionModal = useWorkspaceStore((s) => s.setNewSessionModal)
  const envInfo = useWorkspaceStore((s) => s.envInfo)

  const t = TRANSLATIONS[locale]
  const isMac = envInfo?.platform === 'darwin'

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null)

  const startRename = (id: string, currentTitle: string): void => {
    setEditingId(id)
    setEditValue(currentTitle)
  }

  const commitRename = (): void => {
    if (editingId && editValue.trim()) {
      renameSession(editingId, editValue)
    }
    setEditingId(null)
    setEditValue('')
  }

  const requestClose = (id: string): void => {
    const rt = runtime[id]
    if (isLiveStatus(rt?.status)) {
      setConfirmCloseId(id)
    } else {
      void closeSession(id)
    }
  }

  return (
    <aside
      style={{ width }}
      className="shrink-0 h-full bg-[#161920] border-r border-[#252a36] flex flex-col select-none relative"
      data-testid="left-sidebar"
    >
      {/* Top bar with pinned + New Session button */}
      <div
        className={`shrink-0 px-3 border-b border-[#252a36] flex items-center gap-2 app-drag-region ${
          isMac ? 'h-11 pl-[76px]' : 'h-11'
        }`}
      >
        <button
          onClick={() => setNewSessionModal(true, 'fresh')}
          className="app-no-drag w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#639bff] hover:bg-[#528cf5] text-[#0c111d] font-medium text-xs transition-colors cursor-pointer shadow-sm"
          data-testid="new-session-btn"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>{t.newSession}</span>
        </button>
      </div>

      {/* Section label */}
      <div className="px-3.5 pt-3 pb-1.5 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#667085]">
        <span>{t.sessions}</span>
        <span className="font-mono text-[10px]">{sessionOrder.length}</span>
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {sessionOrder.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[#667085]">{t.noSessions}</div>
        ) : (
          sessionOrder.map((id) => {
            const session = sessions[id]
            if (!session) return null
            const rt = runtime[id]
            const status: SessionStatus = rt?.status || 'dormant'
            const isSelected = id === activeSessionId
            const isEditing = editingId === id

            return (
              <div
                key={id}
                onClick={() => {
                  if (!isEditing) selectSession(id)
                }}
                onDoubleClick={() => startRename(id, session.title)}
                className={`group relative rounded-lg px-2.5 py-2 cursor-pointer transition-colors border ${
                  isSelected
                    ? 'bg-[#273248]/90 border-[#639bff]/40 text-[#e6e9ef]'
                    : 'bg-transparent border-transparent hover:bg-[#1d212b] text-[#cbd5e1]'
                }`}
                data-testid={`session-row-${id}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1 flex-1 min-w-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename()
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        onBlur={commitRename}
                        className="w-full bg-[#111318] border border-[#639bff] rounded px-1.5 py-0.5 text-xs text-[#e6e9ef] outline-none"
                      />
                      <button
                        onClick={commitRename}
                        className="p-0.5 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span
                        className="text-[13px] font-medium truncate flex-1 leading-snug"
                        title={session.title}
                      >
                        {session.title}
                      </span>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            startRename(id, session.title)
                          }}
                          className="p-1 rounded hover:bg-[#32394a] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
                          title={t.rename}
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            requestClose(id)
                          }}
                          className="p-1 rounded hover:bg-red-500/20 text-[#98a2b3] hover:text-red-300 cursor-pointer"
                          title={t.closeSession}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className="inline-flex items-center gap-1 text-[#98a2b3] font-mono truncate max-w-[130px]"
                    title={session.cwd}
                  >
                    <Folder className="w-3 h-3 text-[#667085] shrink-0" />
                    <span className="truncate">{getShortDirName(session.cwd)}</span>
                  </span>

                  <span className={`inline-flex items-center gap-1.5 shrink-0 ${STATUS_TEXT_STYLES[status]}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_STYLES[status]}`} />
                    <span>{t.status[status]}</span>
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Close running session confirmation dialog (PRD §03) */}
      {confirmCloseId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#161920] border border-[#32394a] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#e6e9ef]">{t.closeRunningTitle}</h3>
                <p className="text-xs text-[#98a2b3] mt-1.5 leading-relaxed">
                  {t.closeRunningBody}
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmCloseId(null)}
                className="px-3 py-1.5 rounded-md bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer"
              >
                {t.keepRunning}
              </button>
              <button
                onClick={() => {
                  const idToClose = confirmCloseId
                  setConfirmCloseId(null)
                  void closeSession(idToClose)
                }}
                className="px-3 py-1.5 rounded-md bg-red-500/85 hover:bg-red-500 text-xs text-white font-medium cursor-pointer"
              >
                {t.confirmClose}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}
