import React, { useEffect, useState } from 'react'
import {
  AlertCircle,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Lock,
  RefreshCw
} from 'lucide-react'
import type {
  GitChangedFile,
  GitCommitSummary,
  GitHistoryResult,
  GitHistoryTabDescriptor,
  SessionRecord
} from '../../../../shared/types'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { DiffViewer } from './DiffViewer'

interface GitHistoryTabProps {
  session: SessionRecord
  tab: GitHistoryTabDescriptor
  isVisible: boolean
}

export const GitHistoryTab: React.FC<GitHistoryTabProps> = ({ session, tab, isVisible }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const updateTab = useWorkspaceStore((s) => s.updateTab)
  const openGitDiffTab = useWorkspaceStore((s) => s.openGitDiffTab)
  const t = TRANSLATIONS[locale]

  const [history, setHistory] = useState<GitHistoryResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [commitFiles, setCommitFiles] = useState<GitChangedFile[]>([])
  const [diffText, setDiffText] = useState('')
  const [diffLabel, setDiffLabel] = useState('')
  const [loadingDiff, setLoadingDiff] = useState(false)

  const selectedCommitObj: GitCommitSummary | undefined = history?.commits.find(
    (c) => c.hash === tab.selectedCommit
  )

  const loadHistory = async (): Promise<void> => {
    setLoading(true)
    const res = await window.claudeWorkspace.getGitHistory({ cwd: session.cwd, limit: 120 })
    setHistory(res)
    setLoading(false)
  }

  useEffect(() => {
    void loadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.cwd])

  // Load changed files when selected commit changes (preserving selection across session switches!)
  useEffect(() => {
    if (!history?.isRepo || !history.repoRoot || !tab.selectedCommit) {
      setCommitFiles([])
      return
    }
    let active = true
    void window.claudeWorkspace
      .getGitCommitFiles({ repoRoot: history.repoRoot, commitHash: tab.selectedCommit })
      .then((files) => {
        if (!active) return
        setCommitFiles(files)
      })
    return () => {
      active = false
    }
  }, [history?.isRepo, history?.repoRoot, tab.selectedCommit])

  // Load diff for selected commit & file
  useEffect(() => {
    if (!history?.isRepo || !tab.selectedCommit) {
      setDiffText('')
      setDiffLabel('')
      return
    }
    let active = true
    setLoadingDiff(true)
    void window.claudeWorkspace
      .getGitDiff({
        cwd: session.cwd,
        mode: 'commit',
        commitHash: tab.selectedCommit,
        parentHash: selectedCommitObj?.parentHash ?? null,
        filePath: tab.selectedFile
      })
      .then((res) => {
        if (!active) return
        setDiffText(res.diff)
        setDiffLabel(res.comparisonLabel || '')
        setLoadingDiff(false)
      })
    return () => {
      active = false
    }
  }, [history?.isRepo, session.cwd, tab.selectedCommit, tab.selectedFile, selectedCommitObj?.parentHash])

  const handleSelectCommit = (commit: GitCommitSummary): void => {
    updateTab(session.id, tab.id, {
      selectedCommit: commit.hash,
      selectedFile: undefined
    })
  }

  const handleSelectFile = (filePath: string): void => {
    updateTab(session.id, tab.id, { selectedFile: filePath })
  }

  const handleOpenInDiffTab = (): void => {
    if (!selectedCommitObj || !history?.repoRoot) return
    openGitDiffTab(session.id, {
      repoRoot: history.repoRoot,
      mode: 'commit',
      commitHash: selectedCommitObj.hash,
      parentHash: selectedCommitObj.parentHash ?? undefined,
      commitSubject: selectedCommitObj.subject,
      selectedFile: tab.selectedFile
    })
  }

  return (
    <div
      className={`h-full w-full flex flex-col bg-[#111318] ${isVisible ? 'flex' : 'hidden'}`}
      data-testid={`git-history-tab-${tab.id}`}
    >
      {/* Header */}
      <div className="h-8 shrink-0 px-3 bg-[#14171e] border-b border-[#252a36] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#252b38] text-[#98a2b3] shrink-0">
            <Lock className="w-2.5 h-2.5" />
            {t.readOnlyBadge}
          </span>
          {history?.branch && (
            <span className="inline-flex items-center gap-1 font-mono text-purple-300 shrink-0">
              <GitBranch className="w-3 h-3" />
              {history.branch}
            </span>
          )}
          <span className="text-[#667085] truncate">{t.gitSharedNotice}</span>
        </div>

        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.refresh}</span>
        </button>
      </div>

      {/* Non-git fallback */}
      {!loading && history && !history.isRepo ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="w-7 h-7 text-[#667085] mb-2.5" />
          <div className="text-xs text-[#98a2b3] max-w-sm">{t.gitNotRepo}</div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Top half: commit list */}
          <div className="h-[42%] min-h-[140px] border-b border-[#252a36] overflow-y-auto divide-y divide-[#1d212b]">
            {loading ? (
              <div className="p-4 text-xs text-[#667085]">Loading...</div>
            ) : history && history.commits.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#667085]">{t.gitNoCommits}</div>
            ) : (
              history?.commits.map((commit) => {
                const isSelected = commit.hash === tab.selectedCommit
                return (
                  <button
                    type="button"
                    key={commit.hash}
                    onClick={() => handleSelectCommit(commit)}
                    className={`w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#273248]/90' : 'hover:bg-[#181c24]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#e6e9ef] truncate">
                        {commit.subject}
                      </span>
                      <span className="font-mono text-[11px] text-purple-300 shrink-0">
                        {commit.shortHash}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#667085]">
                      <span className="truncate">{commit.author}</span>
                      <span className="shrink-0">
                        {new Date(commit.timestamp).toLocaleString()}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {/* Bottom half: changed files + diff */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {!selectedCommitObj ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#667085]">
                {t.gitSelectCommitHint}
              </div>
            ) : (
              <>
                <div className="px-3 py-1.5 bg-[#161920] border-b border-[#252a36] flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <GitCommitHorizontal className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span className="font-mono text-[#e6e9ef] shrink-0">
                      {diffLabel || selectedCommitObj.shortHash}
                    </span>
                    <span className="text-[#98a2b3] truncate">{selectedCommitObj.subject}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenInDiffTab}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#252b38] hover:bg-[#32394a] text-[#93c5fd] shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{t.gitOpenInDiffTab}</span>
                  </button>
                </div>

                {/* Changed files strip */}
                <div className="max-h-28 overflow-y-auto border-b border-[#252a36] bg-[#13161c] px-2 py-1.5 flex flex-wrap gap-1">
                  {commitFiles.map((f) => {
                    const active = tab.selectedFile === f.path
                    return (
                      <button
                        type="button"
                        key={`${f.status}:${f.path}`}
                        onClick={() => handleSelectFile(f.path)}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer border ${
                          active
                            ? 'bg-[#273248] border-[#639bff]/50 text-[#e6e9ef]'
                            : 'bg-[#161920] border-[#252a36] text-[#98a2b3] hover:text-[#e6e9ef]'
                        }`}
                      >
                        <span
                          className={
                            f.status === 'A'
                              ? 'text-emerald-400'
                              : f.status === 'D'
                                ? 'text-red-400'
                                : 'text-amber-400'
                          }
                        >
                          {f.status}
                        </span>
                        <span className="truncate max-w-[260px]">{f.path}</span>
                      </button>
                    )
                  })}
                </div>

                {/* Diff output */}
                <div className="flex-1 min-h-0 overflow-hidden">
                  {loadingDiff ? (
                    <div className="p-4 text-xs text-[#667085]">Loading diff...</div>
                  ) : (
                    <DiffViewer diff={diffText} emptyMessage={t.gitNoDiff} />
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
