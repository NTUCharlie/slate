import React, { useEffect, useRef, useState } from 'react'
import { FileCode2, GitCommitHorizontal, GitCompare, Globe, Plus } from 'lucide-react'
import type { SessionRecord } from '../../../../shared/types'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { FilePickerModal } from '../viewers/FilePickerModal'

interface AddTabMenuProps {
  session: SessionRecord
  compact?: boolean
}

export const AddTabMenu: React.FC<AddTabMenuProps> = ({ session, compact }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const openHtmlTab = useWorkspaceStore((s) => s.openHtmlTab)
  const openFileTab = useWorkspaceStore((s) => s.openFileTab)
  const openGitHistoryTab = useWorkspaceStore((s) => s.openGitHistoryTab)
  const openGitDiffTab = useWorkspaceStore((s) => s.openGitDiffTab)
  const t = TRANSLATIONS[locale]

  const [menuOpen, setMenuOpen] = useState(false)
  const [filePickerOpen, setFilePickerOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  const handleOpenHtml = async (): Promise<void> => {
    setMenuOpen(false)
    const targetSessionId = session.id
    const picked = await window.claudeWorkspace.pickFile({
      defaultPath: session.cwd,
      filters: [{ name: 'HTML Reports', extensions: ['html', 'htm'] }]
    })
    if (picked) {
      openHtmlTab(targetSessionId, picked)
    }
  }

  const handleOpenFile = (): void => {
    setMenuOpen(false)
    setFilePickerOpen(true)
  }

  const handleOpenGitHistory = async (): Promise<void> => {
    setMenuOpen(false)
    const targetSessionId = session.id
    const info = await window.claudeWorkspace.getGitRepoInfo(session.cwd)
    openGitHistoryTab(targetSessionId, info.repoRoot || session.cwd)
  }

  const handleOpenGitDiff = async (): Promise<void> => {
    setMenuOpen(false)
    const targetSessionId = session.id
    const info = await window.claudeWorkspace.getGitRepoInfo(session.cwd)
    openGitDiffTab(targetSessionId, {
      repoRoot: info.repoRoot || session.cwd,
      mode: 'working-tree'
    })
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        className={`inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
          compact
            ? 'px-2 py-1 bg-[#252b38] hover:bg-[#32394a] text-[#e6e9ef] text-xs gap-1'
            : 'w-7 h-7 hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef]'
        }`}
        title={t.addTab}
        data-testid="add-tab-btn"
      >
        <Plus className="w-3.5 h-3.5" />
        {compact && <span className="text-[11px]">{t.addTab}</span>}
      </button>

      {menuOpen && (
        <div className="absolute right-0 mt-1.5 w-48 rounded-lg bg-[#1d212b] border border-[#32394a] shadow-2xl py-1 z-50 text-xs">
          <button
            type="button"
            onClick={() => void handleOpenHtml()}
            className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[#e6e9ef] hover:bg-[#273248] transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>{t.tabTypes.html}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenFile}
            className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[#e6e9ef] hover:bg-[#273248] transition-colors cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.tabTypes.file}</span>
          </button>
          <div className="my-1 border-t border-[#252a36]" />
          <button
            type="button"
            onClick={() => void handleOpenGitHistory()}
            className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[#e6e9ef] hover:bg-[#273248] transition-colors cursor-pointer"
          >
            <GitCommitHorizontal className="w-3.5 h-3.5 text-purple-400" />
            <span>{t.tabTypes['git-history']}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleOpenGitDiff()}
            className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[#e6e9ef] hover:bg-[#273248] transition-colors cursor-pointer"
          >
            <GitCompare className="w-3.5 h-3.5 text-amber-400" />
            <span>{t.tabTypes['git-diff']}</span>
          </button>
        </div>
      )}

      {filePickerOpen && (
        <FilePickerModal
          rootDir={session.cwd}
          onClose={() => setFilePickerOpen(false)}
          onSelect={(filePath) => {
            setFilePickerOpen(false)
            openFileTab(session.id, filePath)
          }}
        />
      )}
    </div>
  )
}
