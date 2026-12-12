import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import type {
  GitChangedFile,
  GitCommitSummary,
  GitDiffResult,
  GitHistoryResult,
  GitWorkingTreeStatus
} from '../shared/types'

const execFileAsync = promisify(execFile)

/**
 * Strictly read-only Git wrapper. Never mutates working tree, index, branches, or worktrees.
 * Always passes -c core.quotepath=false so CJK filenames render cleanly.
 */
async function runGitReadOnly(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    'git',
    ['-c', 'core.quotepath=false', ...args],
    {
      cwd,
      maxBuffer: 15 * 1024 * 1024,
      timeout: 15000,
      windowsHide: true
    }
  )
  return stdout
}

export async function getGitRepoInfo(
  cwd: string
): Promise<{ isRepo: boolean; repoRoot: string | null; branch: string | null }> {
  try {
    const repoRoot = (await runGitReadOnly(cwd, ['rev-parse', '--show-toplevel'])).trim()
    let branch: string | null = null
    try {
      branch = (await runGitReadOnly(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
    } catch {
      branch = 'HEAD'
    }
    return { isRepo: true, repoRoot, branch }
  } catch {
    return { isRepo: false, repoRoot: null, branch: null }
  }
}

export async function getGitHistory(cwd: string, limit = 100): Promise<GitHistoryResult> {
  const info = await getGitRepoInfo(cwd)
  if (!info.isRepo || !info.repoRoot) {
    return { isRepo: false, repoRoot: null, branch: null, commits: [] }
  }

  try {
    const sep = '\x1f'
    const recSep = '\x1e'
    const format = ['%H', '%h', '%P', '%an', '%aI', '%at', '%s'].join(sep) + recSep
    const raw = await runGitReadOnly(info.repoRoot, [
      'log',
      `-n`,
      String(limit),
      `--format=${format}`
    ])

    const commits: GitCommitSummary[] = []
    for (const record of raw.split(recSep)) {
      const trimmed = record.trim()
      if (!trimmed) continue
      const [hash, shortHash, parents, author, date, timestampStr, ...subjectRest] = trimmed.split(sep)
      const parentHash = parents ? parents.split(' ')[0] || null : null
      commits.push({
        hash,
        shortHash,
        parentHash,
        author,
        date,
        timestamp: Number(timestampStr) * 1000,
        subject: subjectRest.join(sep)
      })
    }

    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      branch: info.branch,
      commits
    }
  } catch (err) {
    // Repo with zero commits yet
    const msg = (err as Error).message || ''
    if (/does not have any commits yet/i.test(msg)) {
      return { isRepo: true, repoRoot: info.repoRoot, branch: info.branch, commits: [] }
    }
    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      branch: info.branch,
      commits: [],
      error: msg
    }
  }
}

export async function getGitCommitFiles(
  repoRoot: string,
  commitHash: string
): Promise<GitChangedFile[]> {
  const raw = await runGitReadOnly(repoRoot, [
    'diff-tree',
    '--no-commit-id',
    '--name-status',
    '-r',
    '--root',
    commitHash
  ])

  const files: GitChangedFile[] = []
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    const parts = line.split('\t')
    const rawStatus = parts[0] || 'M'
    const statusChar = rawStatus[0] as GitChangedFile['status']
    if (statusChar === 'R' || statusChar === 'C') {
      files.push({ status: statusChar, oldPath: parts[1], path: parts[2] || parts[1] })
    } else {
      files.push({ status: statusChar, path: parts[1] })
    }
  }
  return files
}

export async function getGitWorkingTreeStatus(cwd: string): Promise<GitWorkingTreeStatus> {
  const info = await getGitRepoInfo(cwd)
  if (!info.isRepo || !info.repoRoot) {
    return {
      isRepo: false,
      repoRoot: null,
      branch: null,
      staged: [],
      unstaged: [],
      untracked: []
    }
  }

  try {
    const raw = await runGitReadOnly(info.repoRoot, ['status', '--porcelain=v1', '-uall'])
    const staged: GitChangedFile[] = []
    const unstaged: GitChangedFile[] = []
    const untracked: GitChangedFile[] = []

    for (const line of raw.split(/\r?\n/)) {
      if (line.length < 4) continue
      const x = line[0]
      const y = line[1]
      const rest = line.slice(3)

      if (x === '?' && y === '?') {
        untracked.push({ status: '?', path: rest })
        continue
      }

      let path = rest
      let oldPath: string | undefined
      if (rest.includes(' -> ')) {
        const [from, to] = rest.split(' -> ')
        oldPath = from
        path = to
      }

      if (x !== ' ' && x !== '?') {
        staged.push({ status: x as GitChangedFile['status'], path, oldPath })
      }
      if (y !== ' ' && y !== '?') {
        unstaged.push({ status: y as GitChangedFile['status'], path, oldPath })
      }
    }

    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      branch: info.branch,
      staged,
      unstaged,
      untracked
    }
  } catch (err) {
    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      branch: info.branch,
      staged: [],
      unstaged: [],
      untracked: [],
      error: (err as Error).message
    }
  }
}

export interface GitDiffRequest {
  cwd: string
  mode: 'working-tree' | 'commit'
  section?: 'staged' | 'unstaged' | 'untracked'
  commitHash?: string
  parentHash?: string | null
  filePath?: string
}

export async function getGitDiff(req: GitDiffRequest): Promise<GitDiffResult> {
  const info = await getGitRepoInfo(req.cwd)
  if (!info.isRepo || !info.repoRoot) {
    return { isRepo: false, repoRoot: null, diff: '' }
  }

  try {
    if (req.mode === 'commit' && req.commitHash) {
      const comparisonLabel = req.parentHash
        ? `${req.commitHash.slice(0, 7)} vs ${req.parentHash.slice(0, 7)}`
        : `${req.commitHash.slice(0, 7)} (root commit)`
      const args = ['show', '--format=', '--patch', req.commitHash]
      if (req.filePath) {
        args.push('--', req.filePath)
      }
      const diff = await runGitReadOnly(info.repoRoot, args)
      return {
        isRepo: true,
        repoRoot: info.repoRoot,
        diff,
        filePath: req.filePath,
        comparisonLabel
      }
    }

    // Working tree diff
    if (req.section === 'untracked' && req.filePath) {
      const absPath = join(info.repoRoot, req.filePath)
      try {
        const content = await fs.readFile(absPath, 'utf-8')
        const lines = content.split(/\r?\n/)
        const synthetic = [
          `diff --git a/${req.filePath} b/${req.filePath}`,
          'new file mode 100644',
          '--- /dev/null',
          `+++ b/${req.filePath}`,
          `@@ -0,0 +1,${lines.length} @@`,
          ...lines.map((l) => `+${l}`)
        ].join('\n')
        return {
          isRepo: true,
          repoRoot: info.repoRoot,
          diff: synthetic,
          filePath: req.filePath,
          comparisonLabel: 'Untracked file'
        }
      } catch (err) {
        return {
          isRepo: true,
          repoRoot: info.repoRoot,
          diff: '',
          filePath: req.filePath,
          error: `Unable to read untracked file: ${(err as Error).message}`
        }
      }
    }

    const args = ['diff']
    if (req.section === 'staged') {
      args.push('--cached')
    }
    if (req.filePath) {
      args.push('--', req.filePath)
    }

    const diff = await runGitReadOnly(info.repoRoot, args)
    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      diff,
      filePath: req.filePath,
      comparisonLabel: req.section === 'staged' ? 'Index vs HEAD (Staged)' : 'Working Tree vs Index'
    }
  } catch (err) {
    return {
      isRepo: true,
      repoRoot: info.repoRoot,
      diff: '',
      filePath: req.filePath,
      error: (err as Error).message
    }
  }
}
