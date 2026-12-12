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
import { AlertTriangle, Lock, RefreshCw } from 'lucide-react'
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

  const loadContent = async (): Promise<void> => {
    setLoading(true)
    const res = await window.claudeWorkspace.readFile(tab.filePath)
    setResult(res)
    setLoading(false)
  }

  useEffect(() => {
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

  // Render strictly read-only CodeMirror instance (preserving scroll when content updates)
  useEffect(() => {
    const host = editorHostRef.current
    if (!host || !result?.exists || result.isBinary || typeof result.content !== 'string') {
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
  }, [result?.content, result?.exists, result?.isBinary, tab.filePath])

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
        </div>

        <button
          type="button"
          onClick={() => void loadContent()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.refresh}</span>
        </button>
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
