import { describe, expect, it } from 'vitest'
import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { promisify } from 'util'
import {
  getGitCommitFiles,
  getGitDiff,
  getGitHistory,
  getGitWorkingTreeStatus
} from '../../src/main/git-service'
import { extractLocalHtmlDependencies } from '../../src/main/file-watcher'

const execFileAsync = promisify(execFile)

describe('read-only Git service', () => {
  it('reads history, CJK paths, staged/unstaged/untracked status, and diffs without mutating repo', async () => {
    const repo = await fs.mkdtemp(join(tmpdir(), 'cw-git-'))
    const nonRepo = await fs.mkdtemp(join(tmpdir(), 'cw-nogit-'))

    try {
      await execFileAsync('git', ['init'], { cwd: repo })
      await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo })
      await execFileAsync('git', ['config', 'user.name', 'Tester'], { cwd: repo })

      await fs.writeFile(join(repo, 'strategy.py'), 'fee = 0.001\n', 'utf-8')
      await fs.writeFile(join(repo, '收益报告.txt'), 'v1\n', 'utf-8')
      await execFileAsync('git', ['add', '.'], { cwd: repo })
      await execFileAsync('git', ['commit', '-m', 'Initial quant baseline'], { cwd: repo })

      // Create staged, unstaged, and untracked changes
      await fs.writeFile(join(repo, 'strategy.py'), 'fee = 0.0005\n', 'utf-8')
      await execFileAsync('git', ['add', 'strategy.py'], { cwd: repo })
      await fs.writeFile(join(repo, '收益报告.txt'), 'v2\n', 'utf-8')
      await fs.writeFile(join(repo, 'notes.md'), '# New note\n', 'utf-8')

      const history = await getGitHistory(repo)
      expect(history.isRepo).toBe(true)
      expect(history.commits).toHaveLength(1)
      expect(history.commits[0].subject).toBe('Initial quant baseline')

      const commitFiles = await getGitCommitFiles(history.repoRoot!, history.commits[0].hash)
      expect(commitFiles.map((f) => f.path)).toContain('收益报告.txt')

      const status = await getGitWorkingTreeStatus(repo)
      expect(status.staged.map((f) => f.path)).toContain('strategy.py')
      expect(status.unstaged.map((f) => f.path)).toContain('收益报告.txt')
      expect(status.untracked.map((f) => f.path)).toContain('notes.md')

      const stagedDiff = await getGitDiff({
        cwd: repo,
        mode: 'working-tree',
        section: 'staged',
        filePath: 'strategy.py'
      })
      expect(stagedDiff.diff).toContain('-fee = 0.001')
      expect(stagedDiff.diff).toContain('+fee = 0.0005')

      const untrackedDiff = await getGitDiff({
        cwd: repo,
        mode: 'working-tree',
        section: 'untracked',
        filePath: 'notes.md'
      })
      expect(untrackedDiff.diff).toContain('+# New note')

      const nonRepoRes = await getGitWorkingTreeStatus(nonRepo)
      expect(nonRepoRes.isRepo).toBe(false)
    } finally {
      await fs.rm(repo, { recursive: true, force: true })
      await fs.rm(nonRepo, { recursive: true, force: true })
    }
  })
})

describe('HTML local asset dependency extraction', () => {
  it('collects existing relative scripts/styles/images and skips external URLs', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'cw-html-'))
    try {
      await fs.mkdir(join(dir, 'assets'), { recursive: true })
      await fs.writeFile(join(dir, 'assets', 'chart.js'), 'console.log(1)', 'utf-8')
      await fs.writeFile(join(dir, 'style.css'), 'body {}', 'utf-8')
      const htmlPath = join(dir, 'report.html')
      const html = `
        <link rel="stylesheet" href="style.css?v=1">
        <script src="./assets/chart.js"></script>
        <script src="https://cdn.example.com/lib.js"></script>
        <img src="data:image/png;base64,AAA" />
      `
      const deps = extractLocalHtmlDependencies(html, htmlPath)
      expect(deps).toHaveLength(2)
      expect(deps.some((d) => d.endsWith('chart.js'))).toBe(true)
      expect(deps.some((d) => d.endsWith('style.css'))).toBe(true)
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})
