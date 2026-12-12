import React, { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
  X
} from 'lucide-react'
import type { HtmlTabDescriptor } from '../../../../shared/types'
import { normalizeComparePath } from '../../../../shared/path-utils'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'

interface HtmlPreviewTabProps {
  sessionId: string
  tab: HtmlTabDescriptor
  isVisible: boolean
}

// Type helper for Electron's <webview> DOM element
interface ElectronWebviewElement extends HTMLElement {
  src: string
  reload: () => void
  reloadIgnoringCache: () => void
}

export const HtmlPreviewTab: React.FC<HtmlPreviewTabProps> = ({ sessionId, tab, isVisible }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const updateTab = useWorkspaceStore((s) => s.updateTab)
  const t = TRANSLATIONS[locale]

  const webviewRef = useRef<ElectronWebviewElement | null>(null)
  const dirtyRef = useRef(false)
  const isVisibleRef = useRef(isVisible)
  isVisibleRef.current = isVisible

  const [reportUrl, setReportUrl] = useState<string>('')
  const [missing, setMissing] = useState(false)
  const [staleError, setStaleError] = useState<string | null>(null)
  const [blockedHosts, setBlockedHosts] = useState<string[]>([])
  const [dismissedBlocked, setDismissedBlocked] = useState(false)
  const [loading, setLoading] = useState(true)

  // Register tab with isolated cw-report:// protocol & start file watcher
  useEffect(() => {
    let active = true
    setLoading(true)
    setMissing(false)
    setStaleError(null)
    setBlockedHosts([])
    setDismissedBlocked(false)

    void window.claudeWorkspace
      .registerReportTab({
        tabId: tab.id,
        sessionId,
        filePath: tab.filePath
      })
      .then((url) => {
        if (!active) return
        setReportUrl(url)
      })

    void window.claudeWorkspace.watchReport(tab.filePath)

    return () => {
      active = false
      window.claudeWorkspace.unwatchReport(tab.filePath)
    }
  }, [sessionId, tab.id, tab.filePath])

  // Watch for disk changes / deletions (PRD §04: auto-refresh when visible, lazy reload when inactive)
  useEffect(() => {
    const normSelf = normalizeComparePath(tab.filePath)
    const unsub = window.claudeWorkspace.onReportEvent((evt) => {
      if (normalizeComparePath(evt.filePath) !== normSelf) return

      if (evt.eventType === 'missing') {
        setMissing(true)
        return
      }

      if (evt.eventType === 'error') {
        setStaleError(evt.error || t.reportOutOfDate)
        return
      }

      if (evt.eventType === 'changed') {
        setMissing(false)
        setStaleError(null)
        if (isVisibleRef.current) {
          dirtyRef.current = false
          try {
            webviewRef.current?.reloadIgnoringCache()
          } catch {
            setStaleError(t.reportOutOfDate)
          }
        } else {
          // Background session or inactive tab: defer reload until visible (Checklist #04)
          dirtyRef.current = true
        }
      }
    })
    return unsub
  }, [tab.filePath, t.reportOutOfDate])

  // Trigger deferred reload when becoming visible after a background file change
  useEffect(() => {
    if (isVisible && dirtyRef.current && !missing) {
      dirtyRef.current = false
      try {
        webviewRef.current?.reloadIgnoringCache()
      } catch {
        setStaleError(t.reportOutOfDate)
      }
    }
  }, [isVisible, missing, t.reportOutOfDate])

  // Listen for blocked external network notices (PRD §06)
  useEffect(() => {
    const unsub = window.claudeWorkspace.onReportNetworkBlocked((evt) => {
      if (evt.sessionId === sessionId && evt.tabId === tab.id) {
        setBlockedHosts((prev) => (prev.includes(evt.host) ? prev : [...prev, evt.host]))
      }
    })
    return unsub
  }, [sessionId, tab.id])

  // Attach webview lifecycle listeners
  useEffect(() => {
    const wv = webviewRef.current
    if (!wv) return

    const onFinishLoad = (): void => {
      setLoading(false)
      setStaleError(null)
    }
    const onFailLoad = (e: Event): void => {
      const detail = e as Event & { errorCode?: number; errorDescription?: string }
      // Ignore ERR_ABORTED (-3) caused by rapid reloads
      if (detail.errorCode === -3) return
      setLoading(false)
      setStaleError(detail.errorDescription || t.reportOutOfDate)
    }

    wv.addEventListener('did-finish-load', onFinishLoad)
    wv.addEventListener('did-fail-load', onFailLoad)
    return () => {
      wv.removeEventListener('did-finish-load', onFinishLoad)
      wv.removeEventListener('did-fail-load', onFailLoad)
    }
  }, [reportUrl, t.reportOutOfDate])

  const handleManualReload = async (): Promise<void> => {
    const res = await window.claudeWorkspace.readFile(tab.filePath)
    if (!res.exists) {
      setMissing(true)
      return
    }
    setMissing(false)
    setStaleError(null)
    setBlockedHosts([])
    setDismissedBlocked(false)
    webviewRef.current?.reloadIgnoringCache()
  }

  const handleLocateReplacement = async (): Promise<void> => {
    const picked = await window.claudeWorkspace.pickFile({
      filters: [{ name: 'HTML Reports', extensions: ['html', 'htm'] }]
    })
    if (picked) {
      updateTab(sessionId, tab.id, { filePath: picked })
    }
  }

  return (
    <div
      className={`h-full w-full flex flex-col bg-[#111318] ${isVisible ? 'flex' : 'hidden'}`}
      data-testid={`html-tab-${tab.id}`}
    >
      {/* Compact toolbar */}
      <div className="h-8 shrink-0 px-3 bg-[#14171e] border-b border-[#252a36] flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-[#98a2b3] truncate" title={tab.filePath}>
          {tab.filePath}
        </span>
        <button
          type="button"
          onClick={() => void handleManualReload()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer shrink-0"
          title={t.reloadReport}
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.reloadReport}</span>
        </button>
      </div>

      {/* Blocked external network notice */}
      {blockedHosts.length > 0 && !dismissedBlocked && (
        <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-2 text-[11px] text-amber-200">
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">
              <strong>{t.reportExternalBlocked}:</strong> {t.reportExternalBlockedHint}{' '}
              <span className="font-mono">{blockedHosts.slice(0, 3).join(', ')}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedBlocked(true)}
            className="p-0.5 hover:bg-amber-500/20 rounded cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Out-of-date banner (keeps last successful frame visible!) */}
      {staleError && !missing && (
        <div className="px-3 py-1.5 bg-red-500/10 border-b border-red-500/30 flex items-center justify-between gap-2 text-[11px] text-red-200">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="truncate">{t.reportOutOfDate}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleManualReload()}
            className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/35 text-red-100 cursor-pointer shrink-0"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Missing file recovery panel (isolated to this tab only) */}
      {missing ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-amber-400 mb-3" />
          <div className="text-sm font-semibold text-[#e6e9ef] mb-1">{t.reportMissing}</div>
          <div className="text-xs font-mono text-[#98a2b3] bg-[#161920] border border-[#252a36] rounded-md px-3 py-2 max-w-md break-all mb-4">
            {tab.filePath}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleManualReload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t.retry}
            </button>
            <button
              type="button"
              onClick={() => void handleLocateReplacement()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#639bff] hover:bg-[#528cf5] text-xs font-medium text-[#0c111d] cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t.locateFile}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 relative bg-white">
          {reportUrl && (
            // Electron isolated webview (no nodeIntegration, sandboxed, cw-report-sandbox partition)
            <webview
              ref={webviewRef as React.RefObject<HTMLElement>}
              src={reportUrl}
              partition="cw-report-sandbox"
              className="w-full h-full border-0"
              style={{ display: 'inline-flex', width: '100%', height: '100%' }}
            />
          )}
        </div>
      )}
    </div>
  )
}
