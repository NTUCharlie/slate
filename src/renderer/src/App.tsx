import React, { useEffect, useRef, useState } from 'react'
import { useWorkspaceStore, DEFAULT_LAYOUT } from './store/workspaceStore'
import { Sidebar } from './components/Sidebar/Sidebar'
import { CenterPane } from './components/TerminalPane/CenterPane'
import { RightPane } from './components/RightPane/RightPane'
import { NewSessionModal } from './components/NewSessionModal/NewSessionModal'

const MIN_SIDEBAR = 190
const MAX_SIDEBAR = 420
const MIN_CENTER = 340
const MIN_RIGHT = 280

export const App: React.FC = () => {
  const hydrated = useWorkspaceStore((s) => s.hydrated)
  const hydrate = useWorkspaceStore((s) => s.hydrate)
  const activeSessionId = useWorkspaceStore((s) => s.activeSessionId)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const updateLayout = useWorkspaceStore((s) => s.updateLayout)
  const updateRuntime = useWorkspaceStore((s) => s.updateRuntime)
  const bindClaudeSessionId = useWorkspaceStore((s) => s.bindClaudeSessionId)

  const [windowWidth, setWindowWidth] = useState(window.innerWidth)
  const [dragSidebarWidth, setDragSidebarWidth] = useState<number | null>(null)
  const [dragRightWidth, setDragRightWidth] = useState<number | null>(null)
  const draggingRef = useRef<'sidebar' | 'right' | null>(null)

  // Hydrate persisted workspace state & subscribe to main-process PTY lifecycle events
  useEffect(() => {
    void hydrate()

    const unsubStatus = window.claudeWorkspace.onPtyStatus((payload) => {
      updateRuntime(payload.sessionId, {
        status: payload.status,
        ...(payload.activeMode ? { activeMode: payload.activeMode } : {}),
        ...(payload.modeFallbackReason !== undefined
          ? { modeFallbackReason: payload.modeFallbackReason }
          : {}),
        ...(payload.resumeFallbackNotice !== undefined
          ? { resumeFallbackNotice: payload.resumeFallbackNotice }
          : {}),
        ...(payload.errorMessage !== undefined ? { errorMessage: payload.errorMessage } : {}),
        ...(payload.pid !== undefined ? { pid: payload.pid } : {}),
        ...(payload.detectedExternalSessionSwitch !== undefined
          ? { detectedExternalSessionSwitch: payload.detectedExternalSessionSwitch }
          : {})
      })
    })

    const unsubExit = window.claudeWorkspace.onPtyExit((payload) => {
      updateRuntime(payload.sessionId, { exitCode: payload.exitCode })
    })

    const unsubLinked = window.claudeWorkspace.onPtySessionLinked((payload) => {
      bindClaudeSessionId(payload.sessionId, payload.claudeSessionId)
    })

    const onResize = (): void => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', onResize)

    return () => {
      unsubStatus()
      unsubExit()
      unsubLinked()
      window.removeEventListener('resize', onResize)
    }
  }, [hydrate, updateRuntime, bindClaudeSessionId])

  const activeSession = activeSessionId ? sessions[activeSessionId] : null
  const savedLayout = activeSession?.layout ?? DEFAULT_LAYOUT

  // Compute clamped visual widths for narrow windows WITHOUT overwriting saved proportions (PRD §05)
  const rawSidebarWidth = dragSidebarWidth ?? savedLayout.sidebarWidth
  const effectiveSidebarWidth = Math.max(
    MIN_SIDEBAR,
    Math.min(MAX_SIDEBAR, rawSidebarWidth, Math.floor(windowWidth * 0.35))
  )

  const remainingForCenterAndRight = Math.max(MIN_CENTER, windowWidth - effectiveSidebarWidth)
  const isRightOpen = Boolean(activeSession && !savedLayout.rightPaneCollapsed)

  let effectiveRightWidth = 0
  if (isRightOpen) {
    const desiredRight =
      dragRightWidth ?? Math.round(remainingForCenterAndRight * savedLayout.rightPaneRatio)
    const maxAllowedRight = Math.max(0, remainingForCenterAndRight - MIN_CENTER)
    effectiveRightWidth =
      maxAllowedRight < MIN_RIGHT
        ? Math.max(200, maxAllowedRight)
        : Math.max(MIN_RIGHT, Math.min(maxAllowedRight, desiredRight))
  }

  const startSidebarDrag = (e: React.MouseEvent): void => {
    if (!activeSession) return
    e.preventDefault()
    draggingRef.current = 'sidebar'
    document.body.style.cursor = 'col-resize'
    let latestWidth = effectiveSidebarWidth

    const onMove = (moveEvt: MouseEvent): void => {
      const clamped = Math.max(MIN_SIDEBAR, Math.min(MAX_SIDEBAR, moveEvt.clientX))
      latestWidth = clamped
      setDragSidebarWidth(clamped)
    }
    const onUp = (): void => {
      draggingRef.current = null
      document.body.style.cursor = ''
      setDragSidebarWidth(null)
      updateLayout(activeSession.id, { sidebarWidth: latestWidth })
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const startRightDrag = (e: React.MouseEvent): void => {
    if (!activeSession) return
    e.preventDefault()
    draggingRef.current = 'right'
    document.body.style.cursor = 'col-resize'
    let latestRight = effectiveRightWidth

    const onMove = (moveEvt: MouseEvent): void => {
      const fromRight = window.innerWidth - moveEvt.clientX
      const maxAllowed = Math.max(MIN_RIGHT, window.innerWidth - effectiveSidebarWidth - MIN_CENTER)
      const clamped = Math.max(MIN_RIGHT, Math.min(maxAllowed, fromRight))
      latestRight = clamped
      setDragRightWidth(clamped)
    }
    const onUp = (): void => {
      draggingRef.current = null
      document.body.style.cursor = ''
      setDragRightWidth(null)
      const total = Math.max(1, window.innerWidth - effectiveSidebarWidth)
      const ratio = Math.max(0.2, Math.min(0.75, latestRight / total))
      updateLayout(activeSession.id, { rightPaneRatio: ratio })
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!hydrated) {
    return (
      <div className="h-screen w-screen bg-[#111318] flex items-center justify-center text-xs text-[#98a2b3]">
        Loading Slate...
      </div>
    )
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#111318] text-[#e6e9ef]">
      {/* Left Pane: Sessions */}
      <Sidebar width={effectiveSidebarWidth} />

      {/* Left Divider */}
      <div
        onMouseDown={startSidebarDrag}
        className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[#639bff]/50 active:bg-[#639bff] transition-colors z-30 -ml-0.5"
        title="Resize sidebar"
      />

      {/* Center Pane: Claude Code */}
      <CenterPane />

      {/* Right Divider (only when right pane is expanded) */}
      {isRightOpen && (
        <div
          onMouseDown={startRightDrag}
          className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[#639bff]/50 active:bg-[#639bff] transition-colors z-30 -mr-0.5"
          title="Resize right pane"
        />
      )}

      {/* Right Pane: Tabs */}
      <RightPane width={effectiveRightWidth} />

      {/* Unified + New Session / Resume Modal */}
      <NewSessionModal />
    </div>
  )
}
