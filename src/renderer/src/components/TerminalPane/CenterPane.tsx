import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Columns2,
  Folder,
  Info,
  Play,
  Plus,
  RotateCw,
  Terminal as TerminalIcon,
  X
} from 'lucide-react'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { TerminalInstance } from './TerminalInstance'
import { AddTabMenu } from '../RightPane/AddTabMenu'

export const CenterPane: React.FC = () => {
  const locale = useWorkspaceStore((s) => s.locale)
  const sessionOrder = useWorkspaceStore((s) => s.sessionOrder)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const runtime = useWorkspaceStore((s) => s.runtime)
  const activeSessionId = useWorkspaceStore((s) => s.activeSessionId)
  const toggleRightPane = useWorkspaceStore((s) => s.toggleRightPane)
  const updateRuntime = useWorkspaceStore((s) => s.updateRuntime)
  const bindClaudeSessionId = useWorkspaceStore((s) => s.bindClaudeSessionId)
  const dismissExternalSwitch = useWorkspaceStore((s) => s.dismissExternalSwitch)
  const setNewSessionModal = useWorkspaceStore((s) => s.setNewSessionModal)

  const [zoomOffset, setZoomOffset] = useState(0)

  // Allow Cmd/Ctrl +/-/0 keyboard zoom relative to dynamic window-based font size
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.key === '=' || e.key === '+') {
        e.preventDefault()
        setZoomOffset((z) => Math.min(6, z + 1))
      } else if (e.key === '-') {
        e.preventDefault()
        setZoomOffset((z) => Math.max(-3, z - 1))
      } else if (e.key === '0') {
        e.preventDefault()
        setZoomOffset(0)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const t = TRANSLATIONS[locale]
  const startersRef = useRef<Record<string, (opts: { isResume: boolean }) => Promise<void>>>({})

  const registerStarter = useCallback(
    (sessionId: string, starter: (opts: { isResume: boolean }) => Promise<void>) => {
      startersRef.current[sessionId] = starter
    },
    []
  )

  const activeSession = activeSessionId ? sessions[activeSessionId] : null
  const activeRuntime = activeSessionId ? runtime[activeSessionId] : undefined

  const triggerLaunch = async (isResume: boolean): Promise<void> => {
    if (!activeSession) return
    const starter = startersRef.current[activeSession.id]
    if (starter) {
      await starter({ isResume })
    }
  }

  return (
    <div className="flex-1 min-w-[300px] h-full flex flex-col bg-[#111318] relative overflow-hidden">
      {/* Header bar */}
      <div className="h-11 shrink-0 px-3.5 border-b border-[#252a36] bg-[#161920] flex items-center justify-between gap-2 app-drag-region">
        {activeSession ? (
          <div className="flex items-center gap-2.5 min-w-0 app-no-drag">
            <TerminalIcon className="w-4 h-4 text-[#639bff] shrink-0" />
            <span className="font-medium text-sm text-[#e6e9ef] truncate max-w-[220px]">
              {activeSession.title}
            </span>
            <span className="text-[#3a4358]">·</span>
            <span
              className="inline-flex items-center gap-1 text-xs text-[#98a2b3] font-mono truncate max-w-[260px]"
              title={activeSession.cwd}
            >
              <Folder className="w-3.5 h-3.5 text-[#667085] shrink-0" />
              {activeSession.cwd}
            </span>
          </div>
        ) : (
          <div className="text-sm font-medium text-[#98a2b3] app-no-drag">{t.appName}</div>
        )}

        {/* Right side controls: Collapsed Right Pane trigger (PRD §01) */}
        <div className="flex items-center gap-1.5 shrink-0 app-no-drag">
          {activeSession && activeSession.layout.rightPaneCollapsed && (
            <div className="flex items-center gap-1">
              <AddTabMenu session={activeSession} compact />
              {activeSession.tabs.length > 0 && (
                <button
                  onClick={() => toggleRightPane(activeSession.id, false)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] transition-colors cursor-pointer"
                  title={t.expandRightPane}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span className="text-[11px] font-mono">{activeSession.tabs.length}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mode fallback / pending mode change / external switch notices */}
      {activeSession && activeRuntime?.modeFallbackReason && (
        <div className="px-3.5 py-1.5 bg-amber-500/10 border-b border-amber-500/25 flex items-center gap-2 text-xs text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">
            <strong>{activeRuntime.activeMode === 'native' ? 'Native' : 'Enhanced'}:</strong>{' '}
            {activeRuntime.modeFallbackReason}
          </span>
        </div>
      )}

      {activeSession && activeRuntime?.resumeFallbackNotice && (
        <div className="px-3.5 py-1.5 bg-sky-500/10 border-b border-sky-500/25 flex items-center justify-between gap-2 text-xs text-sky-200">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{activeRuntime.resumeFallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => updateRuntime(activeSession.id, { resumeFallbackNotice: null })}
            className="p-0.5 rounded hover:bg-sky-500/20 text-sky-300 cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeSession && activeRuntime?.pendingModeChange && (
        <div className="px-3.5 py-1.5 bg-[#639bff]/10 border-b border-[#639bff]/25 flex items-center justify-between gap-2 text-xs text-[#93c5fd]">
          <span>
            {t.modeAppliesNext} ({activeRuntime.activeMode} → {activeRuntime.pendingModeChange})
          </span>
        </div>
      )}

      {activeSession && activeRuntime?.detectedExternalSessionSwitch && (
        <div className="px-3.5 py-2 bg-indigo-500/10 border-b border-indigo-400/25 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <div className="font-medium text-indigo-200">{t.switchDetectedTitle}</div>
            <div className="text-[#98a2b3] text-[11px] truncate">{t.switchDetectedDesc}</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() =>
                bindClaudeSessionId(
                  activeSession.id,
                  activeRuntime.detectedExternalSessionSwitch!.newClaudeSessionId
                )
              }
              className="px-2.5 py-1 rounded bg-indigo-500/30 hover:bg-indigo-500/45 text-indigo-100 cursor-pointer"
            >
              {t.reassociateHere}
            </button>
            <button
              onClick={() => dismissExternalSwitch(activeSession.id)}
              className="px-2 py-1 rounded hover:bg-[#252b38] text-[#98a2b3] cursor-pointer"
            >
              {t.dismiss}
            </button>
          </div>
        </div>
      )}

      {/* Main terminal viewport pool */}
      <div className="flex-1 min-h-0 relative">
        {sessionOrder.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#1d212b] border border-[#252a36] flex items-center justify-center mb-4">
              <TerminalIcon className="w-6 h-6 text-[#639bff]" />
            </div>
            <h2 className="text-base font-semibold text-[#e6e9ef] mb-1.5">{t.noSessions}</h2>
            <p className="text-sm text-[#98a2b3] max-w-md mb-5">{t.noSessionsHint}</p>
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setNewSessionModal(true, 'fresh')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#639bff] hover:bg-[#528cf5] text-[#0c111d] font-medium text-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t.startFresh}
              </button>
              <button
                onClick={() => setNewSessionModal(true, 'resume')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1d212b] hover:bg-[#252b38] border border-[#32394a] text-[#e6e9ef] text-sm transition-colors cursor-pointer"
              >
                {t.resumeHistory}
              </button>
            </div>
          </div>
        ) : (
          <>
            {sessionOrder.map((id, index) => {
              const s = sessions[id]
              if (!s) return null
              return (
                <TerminalInstance
                  key={id}
                  session={s}
                  runtime={runtime[id]}
                  isActive={id === activeSessionId}
                  sessionIndex={index}
                  zoomOffset={zoomOffset}
                  onRegisterStarter={registerStarter}
                />
              )
            })}

            {/* Dormant (after app restart) / Exited / Error overlay bar */}
            {activeSession && activeRuntime?.status === 'dormant' && (
              <div className="absolute inset-0 bg-[#111318]/92 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center z-20">
                <div className="max-w-md w-full rounded-xl bg-[#161920] border border-[#252a36] p-6 shadow-2xl">
                  <h3 className="text-sm font-semibold text-[#e6e9ef] mb-1.5">
                    {t.dormantBannerTitle}
                  </h3>
                  <p className="text-xs text-[#98a2b3] mb-4 leading-relaxed">
                    {t.dormantBannerDesc}
                  </p>
                  <div className="text-[11px] font-mono text-[#667085] bg-[#111318] rounded-md px-3 py-2 mb-5 truncate border border-[#252a36]">
                    {activeSession.cwd}
                  </div>
                  <div className="flex items-center justify-center gap-2.5">
                    {activeSession.claudeSessionId ? (
                      <button
                        onClick={() => void triggerLaunch(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#639bff] hover:bg-[#528cf5] text-[#0c111d] font-medium text-xs transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {t.resumeConversationBtn}
                      </button>
                    ) : null}
                    <button
                      onClick={() => void triggerLaunch(false)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        activeSession.claudeSessionId
                          ? 'bg-[#252b38] hover:bg-[#32394a] text-[#e6e9ef]'
                          : 'bg-[#639bff] hover:bg-[#528cf5] text-[#0c111d]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      {t.startSessionBtn}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeSession &&
              (activeRuntime?.status === 'ended' || activeRuntime?.status === 'error') && (
                <div className="absolute bottom-3 left-3 right-3 z-20 rounded-lg bg-[#161920] border border-[#32394a] px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-semibold ${
                        activeRuntime.status === 'error' ? 'text-red-400' : 'text-[#e6e9ef]'
                      }`}
                    >
                      {activeRuntime.status === 'error'
                        ? t.sessionErrorTitle
                        : t.sessionExitedTitle}
                    </div>
                    {activeRuntime.errorMessage && (
                      <div className="text-[11px] text-[#98a2b3] mt-0.5 truncate">
                        {activeRuntime.errorMessage}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {activeSession.claudeSessionId && (
                      <button
                        onClick={() => void triggerLaunch(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#639bff] hover:bg-[#528cf5] text-[#0c111d] font-medium text-xs cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        {t.resumeConversationBtn}
                      </button>
                    )}
                    <button
                      onClick={() => void triggerLaunch(false)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#252b38] hover:bg-[#32394a] text-[#e6e9ef] text-xs cursor-pointer"
                    >
                      {t.restartInDir}
                    </button>
                  </div>
                </div>
              )}
          </>
        )}
      </div>
    </div>
  )
}
