import React, { useEffect, useState } from 'react'
import { ChevronRight, FileCode2, Folder, FolderOpen, ArrowLeft, Image as ImageIcon, X } from 'lucide-react'
import type { DirectoryEntry } from '../../../../shared/types'
import { isImageFilePath } from '../../../../shared/path-utils'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'

interface FilePickerModalProps {
  rootDir: string
  onClose: () => void
  onSelect: (filePath: string) => void
}

export const FilePickerModal: React.FC<FilePickerModalProps> = ({
  rootDir,
  onClose,
  onSelect
}) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const t = TRANSLATIONS[locale]

  const [currentDir, setCurrentDir] = useState(rootDir)
  const [historyStack, setHistoryStack] = useState<string[]>([])
  const [entries, setEntries] = useState<DirectoryEntry[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    void window.claudeWorkspace
      .listDir({ rootDir, subDir: currentDir })
      .then((list) => {
        if (!active) return
        setEntries(list)
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [rootDir, currentDir])

  const filtered = filter.trim()
    ? entries.filter((e) => e.name.toLowerCase().includes(filter.trim().toLowerCase()))
    : entries

  const enterDir = (dirPath: string): void => {
    setHistoryStack((s) => [...s, currentDir])
    setCurrentDir(dirPath)
    setFilter('')
  }

  const goBack = (): void => {
    setHistoryStack((s) => {
      if (s.length === 0) return s
      const prev = s[s.length - 1]
      setCurrentDir(prev)
      return s.slice(0, -1)
    })
  }

  const handleBrowseSystem = async (): Promise<void> => {
    const picked = await window.claudeWorkspace.pickFile({ defaultPath: currentDir })
    if (picked) {
      onSelect(picked)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#161920] border border-[#32394a] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#252a36] flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#e6e9ef]">{t.selectFileInDir}</div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#252b38] text-[#98a2b3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-[#252a36] flex items-center gap-2">
          {historyStack.length > 0 && (
            <button
              type="button"
              onClick={goBack}
              className="p-1.5 rounded bg-[#252b38] hover:bg-[#32394a] text-[#e6e9ef] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <input
            autoFocus
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={currentDir}
            className="flex-1 bg-[#111318] border border-[#32394a] focus:border-[#639bff] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#e6e9ef] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleBrowseSystem()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#252b38] hover:bg-[#32394a] text-xs text-[#e6e9ef] cursor-pointer shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {t.browseAllFiles}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5 min-h-[220px]">
          {loading ? (
            <div className="py-10 text-center text-xs text-[#667085]">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#667085]">Empty</div>
          ) : (
            filtered.map((entry) => (
              <button
                type="button"
                key={entry.path}
                onClick={() => {
                  if (entry.isDirectory) {
                    enterDir(entry.path)
                  } else {
                    onSelect(entry.path)
                  }
                }}
                className="w-full px-3 py-1.5 rounded-md hover:bg-[#252b38] flex items-center justify-between gap-2 text-left text-xs text-[#e6e9ef] cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {entry.isDirectory ? (
                    <Folder className="w-3.5 h-3.5 text-[#639bff] shrink-0" />
                  ) : isImageFilePath(entry.name) ? (
                    <ImageIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5 text-[#98a2b3] shrink-0" />
                  )}
                  <span className="font-mono truncate">{entry.name}</span>
                </span>
                {entry.isDirectory && <ChevronRight className="w-3.5 h-3.5 text-[#667085] shrink-0" />}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
