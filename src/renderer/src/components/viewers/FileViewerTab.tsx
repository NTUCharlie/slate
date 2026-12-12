import React, { useEffect, useRef, useState } from 'react'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, lineNumbers, highlightActiveLineGutter } from '@codemirror/view'
import { oneDark } from '@codemirror/theme-one-dark'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import {
  AlertTriangle,
  Lock,
  Maximize2,
  RefreshCw,
  RotateCw,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { FileReadResult, FileTabDescriptor } from '../../../../shared/types'
import { normalizeComparePath } from '../../../../shared/path-utils'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'

function getLanguageExtension(filePath: string): Extension[] {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return [javascript({ typescript: true, jsx: lower.endsWith('.tsx') })]
  }
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return [javascript({ jsx: lower.endsWith('.jsx') })]
  }
  if (lower.endsWith('.py')) return [python()]
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.xml') || lower.endsWith('.svg')) {
    return [html()]
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return [css()]
  if (lower.endsWith('.json') || lower.endsWith('.jsonl')) return [json()]
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return [markdown()]
  return []
}

function formatFileSize(bytes?: number): string {
  if (typeof bytes !== 'number') return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

interface FileViewerTabProps {
  sessionId: string
  tab: FileTabDescriptor
  isVisible: boolean
}

export const FileViewerTab: React.FC<FileViewerTabProps> = ({ tab, isVisible }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const t = TRANSLATIONS[locale]

  const editorHostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const [result, setResult] = useState<FileReadResult | null>(null)
  const [loading, setLoading] = useState(true)

  // Image preview state
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit')
  const [zoomPercent, setZoomPercent] = useState(100)
  const [rotation, setRotation] = useState(0)
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null)

  const loadContent = async (): Promise<void> => {
    setLoading(true)
    const res = await window.claudeWorkspace.readFile(tab.filePath)
    setResult(res)
    setLoading(false)
  }

  useEffect(() => {
    setZoomMode('fit')
    setZoomPercent(100)
    setRotation(0)
    setImgDims(null)
    void loadContent()
    window.claudeWorkspace.watchTextFile(tab.filePath)

    const normSelf = normalizeComparePath(tab.filePath)
    const unsub = window.claudeWorkspace.onTextFileChanged(({ filePath }) => {
      if (normalizeComparePath(filePath) === normSelf) {
        void loadContent()
      }
    })

    return () => {
      unsub()
      window.claudeWorkspace.unwatchTextFile(tab.filePath)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.filePath])

  // Render strictly read-only CodeMirror instance for non-image text files
  useEffect(() => {
    const host = editorHostRef.current
    if (
      !host ||
      !result?.exists ||
      result.isBinary ||
      result.isImage ||
      typeof result.content !== 'string'
    ) {
      return
    }

    const prevScrollTop = viewRef.current?.scrollDOM.scrollTop ?? 0

    if (viewRef.current) {
      viewRef.current.destroy()
      viewRef.current = null
    }

    const state = EditorState.create({
      doc: result.content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        oneDark,
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        ...getLanguageExtension(tab.filePath)
      ]
    })

    const view = new EditorView({ state, parent: host })
    view.scrollDOM.scrollTop = prevScrollTop
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [result?.content, result?.exists, result?.isBinary, result?.isImage, tab.filePath])

  const adjustZoom = (delta: number): void => {
    setZoomMode('custom')
    setZoomPercent((prev) => Math.max(10, Math.min(500, prev + delta)))
  }

  const handleImageWheel = (e: React.WheelEvent): void => {
    if (!(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    adjustZoom(e.deltaY < 0 ? 15 : -15)
  }

  return (
    <div
      className={`h-full w-full flex flex-col bg-[#111318] ${isVisible ? 'flex' : 'hidden'}`}
      data-testid={`file-tab-${tab.id}`}
    >
      {/* Read-only header */}
      <div className="h-8 shrink-0 px-3 bg-[#14171e] border-b border-[#252a36] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#252b38] text-[#98a2b3] shrink-0">
            <Lock className="w-2.5 h-2.5" />
            {t.readOnlyBadge}
          </span>
          <span className="font-mono text-[#98a2b3] truncate" title={tab.filePath}>
            {tab.filePath}
          </span>
          {result?.isImage && imgDims && (
            <span className="text-[#667085] font-mono shrink-0">
              {imgDims.w}×{imgDims.h}
              {result.size ? ` · ${formatFileSize(result.size)}` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {result?.isImage && result.imageDataUrl && (
            <div className="flex items-center gap-0.5 mr-1 pr-1.5 border-r border-[#252a36]">
              <button
                type="button"
                onClick={() => adjustZoom(-25)}
                className="p-1 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomMode('custom')
                  setZoomPercent(100)
                }}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                  zoomMode === 'custom'
                    ? 'bg-[#273248] text-[#e6e9ef]'
                    : 'text-[#98a2b3] hover:bg-[#252b38]'
                }`}
                title="Actual size (100%)"
              >
                {zoomMode === 'fit' ? 'Fit' : `${zoomPercent}%`}
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(25)}
                className="p-1 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomMode('fit')
                  setZoomPercent(100)
                  setRotation(0)
                }}
                className={`p-1 rounded hover:bg-[#252b38] cursor-pointer ${
                  zoomMode === 'fit' ? 'text-[#639bff]' : 'text-[#98a2b3] hover:text-[#e6e9ef]'
                }`}
                title="Fit to view"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-1 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer"
                title="Rotate 90°"
              >
                <RotateCw className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadContent()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refresh}</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 relative overflow-hidden select-text">
        {!result || loading ? (
          <div className="p-6 text-xs text-[#667085]">Loading...</div>
        ) : !result.exists || result.error ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="w-7 h-7 text-amber-400 mb-2.5" />
            <div className="text-sm font-medium text-[#e6e9ef]">{t.fileMissing}</div>
            <div className="text-xs text-[#98a2b3] font-mono mt-1 max-w-md break-all">
              {result.error || tab.filePath}
            </div>
          </div>
        ) : result.isImage && result.imageDataUrl ? (
          <div
            onWheel={handleImageWheel}
            className="h-full w-full overflow-auto flex items-center justify-center p-6 select-none"
            style={{
              backgroundColor: '#12151c',
              backgroundImage:
                'linear-gradient(45deg, #191d27 25%, transparent 25%), linear-gradient(-45deg, #191d27 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #191d27 75%), linear-gradient(-45deg, transparent 75%, #191d27 75%)',
              backgroundSize: '18px 18px',
              backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px'
            }}
          >
            <img
              src={result.imageDataUrl}
              alt={tab.filePath}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget
                setImgDims({ w: img.naturalWidth, h: img.naturalHeight })
              }}
              className="rounded shadow-2xl transition-transform duration-150"
              style={
                zoomMode === 'fit'
                  ? {
                      maxWidth: '100%',
                      maxHeight: '100%',
                      objectFit: 'contain',
                      transform: rotation ? `rotate(${rotation}deg)` : undefined
                    }
                  : {
                      width: imgDims ? `${Math.round((imgDims.w * zoomPercent) / 100)}px` : `${zoomPercent}%`,
                      maxWidth: 'none',
                      transform: rotation ? `rotate(${rotation}deg)` : undefined
                    }
              }
            />
          </div>
        ) : result.isBinary ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[#98a2b3]">
            {t.binaryFileNotice}
          </div>
        ) : (
          <div ref={editorHostRef} className="h-full w-full" />
        )}
      </div>
    </div>
  )
}
