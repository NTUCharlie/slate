import React, { useEffect, useState } from 'react'
import { AlertCircle, GitBranch, GitCommitHorizontal, Lock, RefreshCw } from 'lucide-react'
import type {
  GitChangedFile,
  GitDiffTabDescriptor,
  GitWorkingTreeStatus,
  SessionRecord
} from '../../../../shared/types'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { DiffViewer } from './DiffViewer'

interface GitDiffTabProps {
  session: SessionRecord
  tab: GitDiffTabDescriptor
  isVisible: boolean
}

type DiffSection = 'staged' | 'unstaged' | 'untracked'

export const GitDiffTab: React.FC<GitDiffTabProps> = ({ session, tab, isVisible }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const updateTab = useWorkspaceStore((s) => s.updateTab)
  const t = TRANSLATIONS[locale]

  const [status, setStatus] = useState<GitWorkingTreeStatus | null>(null)
  const [commitFiles, setCommitFiles] = useState<GitChangedFile[]>([])
  const [selectedSection, setSelectedSection] = useState<DiffSection>('unstaged')
  const [diffText, setDiffText] = useState('')
  const [comparisonLabel, setComparisonLabel] = useState('')
  const [loading, setLoading] = useState(true)

  const loadList = async (): Promise<void> => {
    setLoading(true)
    if (tab.mode === 'commit' && tab.commitHash) {
      const info = await window.claudeWorkspace.getGitRepoInfo(session.cwd)
      if (!info.isRepo || !info.repoRoot) {
        setStatus({
          isRepo: false,
          repoRoot: null,
          branch: null,
          staged: [],
          unstaged: [],
          untracked: []
        })
        setLoading(false)
        return
      }
      setStatus({
        isRepo: true,
        repoRoot: info.repoRoot,
        branch: info.branch,
        staged: [],
        unstaged: [],
        untracked: []
      })
      const files = await window.claudeWorkspace.getGitCommitFiles({
        repoRoot: info.repoRoot,
        commitHash: tab.commitHash
      })
      setCommitFiles(files)
      setLoading(false)
      return
    }

    const res = await window.claudeWorkspace.getGitStatus(session.cwd)
    setStatus(res)
    setLoading(false)
  }

  useEffect(() => {
    void loadList()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.cwd, tab.mode, tab.commitHash])

  // Refresh working tree diff automatically when switching back into this visible tab
  useEffect(() => {
    if (isVisible && tab.mode === 'working-tree') {
      void loadList()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible])

  useEffect(() => {
    if (!status?.isRepo) return
    let active = true

    void window.claudeWorkspace
      .getGitDiff({
        cwd: session.cwd,
        mode: tab.mode,
        section: tab.mode === 'working-tree' ? selectedSection : undefined,
        commitHash: tab.commitHash,
        parentHash: tab.parentHash ?? null,
        filePath: tab.selectedFile
      })
      .then((res) => {
        if (!active) return
        setDiffText(res.diff)
        setComparisonLabel(res.comparisonLabel || '')
      })

    return () => {
      active = false
    }
  }, [
    status?.isRepo,
    session.cwd,
    tab.mode,
    tab.commitHash,
    tab.parentHash,
    tab.selectedFile,
    selectedSection
  ])

  const selectWorkingFile = (section: DiffSection, filePath: string): void => {
    setSelectedSection(section)
    updateTab(session.id, tab.id, { selectedFile: filePath })
  }

  const totalWorkingChanges =
    (status?.staged.length || 0) + (status?.unstaged.length || 0) + (status?.untracked.length || 0)

  return (
    <div
      className={`h-full w-full flex flex-col bg-[#111318] ${isVisible ? 'flex' : 'hidden'}`}
      data-testid={`git-diff-tab-${tab.id}`}
    >
      {/* Header */}
      <div className="h-8 shrink-0 px-3 bg-[#14171e] border-b border-[#252a36] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#252b38] text-[#98a2b3] shrink-0">
            <Lock className="w-2.5 h-2.5" />
            {t.readOnlyBadge}
          </span>
          {tab.mode === 'commit' && tab.commitHash ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-purple-300 truncate">
              <GitCommitHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>
                {comparisonLabel ||
                  `${tab.commitHash.slice(0, 7)}${tab.parentHash ? ` vs ${tab.parentHash.slice(0, 7)}` : ''}`}
              </span>
              {tab.commitSubject && (
                <span className="font-sans text-[#98a2b3] truncate">— {tab.commitSubject}</span>
              )}
            </span>
          ) : (
            <>
              {status?.branch && (
                <span className="inline-flex items-center gap-1 font-mono text-amber-300 shrink-0">
                  <GitBranch className="w-3 h-3" />
                  {status.branch}
                </span>
              )}
              <span className="text-[#667085] truncate">{comparisonLabel || t.gitSharedNotice}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadList()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.refresh}</span>
        </button>
      </div>

      {/* Non-git fallback */}
      {!loading && status && !status.isRepo ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="w-7 h-7 text-[#667085] mb-2.5" />
          <div className="text-xs text-[#98a2b3] max-w-sm">{t.gitNotRepo}</div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* File list panel */}
          <div className="max-h-[38%] min-h-[96px] overflow-y-auto border-b border-[#252a36] bg-[#13161c] p-2.5 space-y-3">
            {tab.mode === 'commit' ? (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[#98a2b3] px-1">
                  {t.gitChangedFiles} ({commitFiles.length})
                </div>
                {commitFiles.map((f) => {
                  const active = tab.selectedFile === f.path
                  return (
                    <button
                      type="button"
                      key={`${f.status}:${f.path}`}
                      onClick={() => updateTab(session.id, tab.id, { selectedFile: f.path })}
                      className={`w-full px-2 py-1 rounded text-left text-xs font-mono flex items-center gap-2 cursor-pointer ${
                        active ? 'bg-[#273248] text-[#e6e9ef]' : 'hover:bg-[#1d212b] text-[#98a2b3]'
                      }`}
                    >
                      <span className="w-4 text-center text-amber-400">{f.status}</span>
                      <span className="truncate">{f.path}</span>
                    </button>
                  )
                })}
              </div>
            ) : totalWorkingChanges === 0 ? (
              <div className="py-5 text-center text-xs text-[#667085]">{t.gitCleanTree}</div>
            ) : (
              <>
                {status && status.staged.length > 0 && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-medium text-emerald-400 px-1">
                      {t.gitStaged} ({status.staged.length})
                    </div>
                    {status.staged.map((f) => {
                      const active = selectedSection === 'staged' && tab.selectedFile === f.path
                      return (
                        <button
                          type="button"
                          key={`staged:${f.path}`}
                          onClick={() => selectWorkingFile('staged', f.path)}
                          className={`w-full px-2 py-1 rounded text-left text-xs font-mono flex items-center gap-2 cursor-pointer ${
                            active ? 'bg-[#273248] text-[#e6e9ef]' : 'hover:bg-[#1d212b] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="w-4 text-center text-emerald-400">{f.status}</span>
                          <span className="truncate">{f.path}</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {status && status.unstaged.length > 0 && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-medium text-amber-400 px-1">
                      {t.gitUnstaged} ({status.unstaged.length})
                    </div>
                    {status.unstaged.map((f) => {
                      const active = selectedSection === 'unstaged' && tab.selectedFile === f.path
                      return (
                        <button
                          type="button"
                          key={`unstaged:${f.path}`}
                          onClick={() => selectWorkingFile('unstaged', f.path)}
                          className={`w-full px-2 py-1 rounded text-left text-xs font-mono flex items-center gap-2 cursor-pointer ${
                            active ? 'bg-[#273248] text-[#e6e9ef]' : 'hover:bg-[#1d212b] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="w-4 text-center text-amber-400">{f.status}</span>
                          <span className="truncate">{f.path}</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {status && status.untracked.length > 0 && (
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-medium text-sky-400 px-1">
                      {t.gitUntracked} ({status.untracked.length})
                    </div>
                    {status.untracked.map((f) => {
                      const active = selectedSection === 'untracked' && tab.selectedFile === f.path
                      return (
                        <button
                          type="button"
                          key={`untracked:${f.path}`}
                          onClick={() => selectWorkingFile('untracked', f.path)}
                          className={`w-full px-2 py-1 rounded text-left text-xs font-mono flex items-center gap-2 cursor-pointer ${
                            active ? 'bg-[#273248] text-[#e6e9ef]' : 'hover:bg-[#1d212b] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="w-4 text-center text-sky-400">?</span>
                          <span className="truncate">{f.path}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Diff content */}
          <div className="flex-1 min-h-0 overflow-hidden">
            <DiffViewer diff={diffText} emptyMessage={t.gitNoDiff} />
          </div>
        </div>
      )}
    </div>
  )
}
