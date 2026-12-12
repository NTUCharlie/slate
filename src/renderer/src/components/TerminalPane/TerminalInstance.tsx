import React, { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import type { SessionRecord, SessionRuntimeState } from '../../../../shared/types'
import { createHtmlReportLinkProvider, type LinkHoverInfo } from './htmlLinkProvider'
import { TRANSLATIONS } from '../../i18n/translations'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { AlertCircle, ExternalLink, FolderOpen, RotateCw, X } from 'lucide-react'

interface TerminalInstanceProps {
  session: SessionRecord
  runtime: SessionRuntimeState | undefined
  isActive: boolean
  sessionIndex: number
  zoomOffset: number
  onRegisterStarter: (
    sessionId: string,
    starter: (opts: { isResume: boolean }) => Promise<void>
  ) => void
}

function computeDynamicFontSize(paneWidth: number, zoomOffset: number): number {
  const effective = Math.min(window.innerWidth * 0.68, paneWidth > 0 ? paneWidth : window.innerWidth * 0.68)
  let base = 13
  if (effective < 480) base = 12
  else if (effective < 680) base = 13
  else if (effective < 960) base = 14
  else if (effective < 1280) base = 15
  else base = 16
  return Math.max(10, Math.min(22, base + zoomOffset))
}

interface MissingReportPrompt {
  candidatePath: string
  resolvedPath: string
}

export const TerminalInstance: React.FC<TerminalInstanceProps> = ({
  session,
  runtime,
  isActive,
  sessionIndex,
  zoomOffset,
  onRegisterStarter
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const startedOnceRef = useRef(false)

  const locale = useWorkspaceStore((s) => s.locale)
  const openHtmlTab = useWorkspaceStore((s) => s.openHtmlTab)
  const updateRuntime = useWorkspaceStore((s) => s.updateRuntime)
  const t = TRANSLATIONS[locale]

  const [hoverInfo, setHoverInfo] = useState<LinkHoverInfo | null>(null)
  const [missingReport, setMissingReport] = useState<MissingReportPrompt | null>(null)

  const sessionRef = useRef(session)
  sessionRef.current = session
  const isActiveRef = useRef(isActive)
  isActiveRef.current = isActive
  const zoomOffsetRef = useRef(zoomOffset)
  zoomOffsetRef.current = zoomOffset

  const handleLinkClick = async (candidatePath: string): Promise<void> => {
    const currentSession = sessionRef.current
    const res = await window.claudeWorkspace.resolveReportPath({
      candidatePath,
      cwd: currentSession.cwd
    })
    if (res.found) {
      setMissingReport(null)
      // Always target the emitting session, even if the user switched away during resolution!
      openHtmlTab(currentSession.id, res.resolvedPath)
    } else {
      setMissingReport({ candidatePath, resolvedPath: res.resolvedPath })
    }
  }

  // Mount xterm.js once per session so scrollback, drafts, and selection stay intact across switches
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      cursorStyle: 'block',
      fontSize: computeDynamicFontSize(el.offsetWidth, zoomOffsetRef.current),
      lineHeight: 1.42,
      fontFamily:
        '"JetBrains Mono", "Cascadia Mono", "Sarasa Mono SC", "SF Mono", Menlo, Consolas, "PingFang SC", "Microsoft YaHei", monospace',
      scrollback: 10000,
      macOptionIsMeta: true,
      theme: {
        background: '#111318',
        foreground: '#e6e9ef',
        cursor: '#7aa7ff',
        cursorAccent: '#111318',
        selectionBackground: 'rgba(99, 155, 255, 0.30)',
        black: '#1d212b',
        red: '#f87171',
        green: '#4ade80',
        yellow: '#fbbf24',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#22d3ee',
        white: '#e6e9ef',
        brightBlack: '#667085',
        brightRed: '#fca5a5',
        brightGreen: '#86efac',
        brightYellow: '#fde047',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#67e8f9',
        brightWhite: '#ffffff'
      }
    })

    const fitAddon = new FitAddon()
    const unicode11 = new Unicode11Addon()
    term.loadAddon(fitAddon)
    term.loadAddon(unicode11)
    term.unicode.activeVersion = '11'

    term.open(el)
    fitAddon.fit()

    const linkDisposable = term.registerLinkProvider(
      createHtmlReportLinkProvider(term, {
        onActivate: (candidatePath) => void handleLinkClick(candidatePath),
        onHover: (info) => setHoverInfo(info)
      })
    )

    // Route keyboard input strictly to this session's PTY
    const dataDisposable = term.onData((data) => {
      if (!isActiveRef.current) return
      window.claudeWorkspace.writePty(sessionRef.current.id, data)
    })

    // Subscribe to PTY output for this session
    const unsubPtyData = window.claudeWorkspace.onPtyData((payload) => {
      if (payload.sessionId === sessionRef.current.id) {
        term.write(payload.data)
      }
    })

    termRef.current = term
    fitRef.current = fitAddon

    const resizeObserver = new ResizeObserver(() => {
      if (!isActiveRef.current) return
      if (!el.offsetWidth || !el.offsetHeight) return
      try {
        const nextSize = computeDynamicFontSize(el.offsetWidth, zoomOffsetRef.current)
        if (term.options.fontSize !== nextSize) {
          term.options.fontSize = nextSize
        }
        fitAddon.fit()
        window.claudeWorkspace.resizePty(sessionRef.current.id, term.cols, term.rows)
      } catch {
        // Ignore transient resize errors
      }
    })
    resizeObserver.observe(el)

    // Expose start/resume launcher for this session
    onRegisterStarter(session.id, async ({ isResume }) => {
      const s = sessionRef.current
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        try {
          fitAddon.fit()
        } catch {
          // ignore
        }
      }
      const res = await window.claudeWorkspace.startPty({
        sessionId: s.id,
        cwd: s.cwd,
        claudeSessionId: s.claudeSessionId,
        mode: s.preferredMode,
        isResume,
        cols: term.cols || 100,
        rows: term.rows || 30,
        title: s.title
      })
      if (!res.ok) {
        updateRuntime(s.id, {
          status: 'error',
          errorMessage: res.error || 'Failed to launch Claude Code'
        })
      } else {
        updateRuntime(s.id, {
          activeMode: res.activeMode,
          modeFallbackReason: res.fallbackReason ?? null,
          pendingModeChange: null,
          errorMessage: null
        })
        if (isActiveRef.current) {
          term.focus()
        }
      }
    })

    // Auto-start freshly created sessions and auto-resume saved sessions on app startup (staggering background sessions)
    let staggerTimer: ReturnType<typeof setTimeout> | null = null
    if (!startedOnceRef.current && runtime?.status === 'starting') {
      startedOnceRef.current = true
      const isResume = Boolean(session.claudeSessionId)
      const delayMs = isActiveRef.current ? 0 : Math.min(1200, (sessionIndex + 1) * 160)

      const launchNow = (): void => {
        void window.claudeWorkspace
          .startPty({
            sessionId: session.id,
            cwd: session.cwd,
            claudeSessionId: session.claudeSessionId,
            mode: session.preferredMode,
            isResume,
            autoFallbackOnResumeFailure: true,
            cols: term.cols || 100,
            rows: term.rows || 30,
            title: session.title
          })
          .then((res) => {
            if (!res.ok) {
              updateRuntime(session.id, {
                status: 'error',
                errorMessage: res.error || 'Failed to launch Claude Code'
              })
            } else {
              updateRuntime(session.id, {
                activeMode: res.activeMode,
                modeFallbackReason: res.fallbackReason ?? null,
                resumeFallbackNotice: res.resumedFallbackNotice ?? null,
                pendingModeChange: null
              })
              if (isActiveRef.current) {
                term.focus()
              }
            }
          })
      }

      if (delayMs > 0) {
        staggerTimer = setTimeout(launchNow, delayMs)
      } else {
        launchNow()
      }
    }

    return () => {
      if (staggerTimer) clearTimeout(staggerTimer)
      resizeObserver.disconnect()
      linkDisposable.dispose()
      dataDisposable.dispose()
      unsubPtyData()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id])

  // Sync dynamic font size on zoom offset or activation changes
  useEffect(() => {
    const term = termRef.current
    const fit = fitRef.current
    const el = containerRef.current
    if (!term || !fit || !el) return
    const nextSize = computeDynamicFontSize(el.offsetWidth, zoomOffset)
    if (term.options.fontSize !== nextSize) {
      term.options.fontSize = nextSize
    }
    if (isActive) {
      requestAnimationFrame(() => {
        try {
          fit.fit()
          window.claudeWorkspace.resizePty(session.id, term.cols, term.rows)
        } catch {
          // ignore
        }
      })
    }
  }, [zoomOffset, isActive, session.id])

  // Re-fit & focus immediately upon switching into this session
  useEffect(() => {
    if (!isActive) {
      setHoverInfo(null)
      return
    }
    const term = termRef.current
    const fit = fitRef.current
    const el = containerRef.current
    if (!term || !fit || !el) return
    requestAnimationFrame(() => {
      try {
        const nextSize = computeDynamicFontSize(el.offsetWidth, zoomOffsetRef.current)
        if (term.options.fontSize !== nextSize) {
          term.options.fontSize = nextSize
        }
        fit.fit()
        window.claudeWorkspace.resizePty(session.id, term.cols, term.rows)
        term.focus()
      } catch {
        // ignore
      }
    })
  }, [isActive, session.id])

  const handleChooseReplacementReport = async (): Promise<void> => {
    const picked = await window.claudeWorkspace.pickFile({
      defaultPath: session.cwd,
      filters: [{ name: 'HTML Reports', extensions: ['html', 'htm'] }]
    })
    if (picked) {
      setMissingReport(null)
      openHtmlTab(session.id, picked)
    }
  }

  return (
    <div
      className={`relative h-full w-full flex flex-col ${isActive ? 'flex' : 'hidden'}`}
      data-testid={`terminal-session-${session.id}`}
    >
      {/* Terminal container */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 w-full overflow-hidden bg-[#111318] select-text"
      />

      {/* Hover tooltip for clickable HTML report paths (PRD §03) */}
      {isActive && hoverInfo && (
        <div
          className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-md bg-[#1d212b] border border-[#3a4358] shadow-xl text-xs max-w-md"
          style={{
            left: Math.min(hoverInfo.x + 12, window.innerWidth - 340),
            top: Math.max(8, hoverInfo.y - 44)
          }}
        >
          <div className="flex items-center gap-1.5 text-[#7aa7ff] font-medium">
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>{t.openInRightPane}</span>
          </div>
          <div className="text-[#98a2b3] font-mono text-[11px] truncate mt-0.5">
            {hoverInfo.candidatePath}
          </div>
        </div>
      )}

      {/* Inline missing/ambiguous report path recovery bar (PRD §04) */}
      {isActive && missingReport && (
        <div className="absolute bottom-3 left-3 right-3 z-30 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#1d212b] border border-amber-500/40 shadow-2xl text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium text-[#e6e9ef]">{t.reportPathNotFound}</div>
              <div className="text-[#98a2b3] font-mono text-[11px] truncate" title={missingReport.resolvedPath}>
                {missingReport.resolvedPath || missingReport.candidatePath}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => void handleLinkClick(missingReport.candidatePath)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#252b38] hover:bg-[#32394a] text-[#e6e9ef] transition-colors cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              {t.retry}
            </button>
            <button
              onClick={() => void handleChooseReplacementReport()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#639bff]/20 hover:bg-[#639bff]/30 text-[#93c5fd] transition-colors cursor-pointer"
            >
              <FolderOpen className="w-3 h-3" />
              {t.chooseReportFile}
            </button>
            <button
              onClick={() => setMissingReport(null)}
              className="p-1 rounded hover:bg-[#252b38] text-[#98a2b3] cursor-pointer"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
