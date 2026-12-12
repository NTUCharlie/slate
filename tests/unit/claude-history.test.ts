import { describe, expect, it } from 'vitest'
import { promises as fs } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  encodeProjectDirName,
  inspectTranscriptStatus,
  listClaudeHistory,
  parseTranscriptLines,
  validateResumeTarget
} from '../../src/main/claude-history'

describe('claude-history JSONL parsing and resume validation', () => {
  it('extracts cwd, custom title, first user message, and stop reason', () => {
    const lines = [
      JSON.stringify({
        type: 'user',
        sessionId: 'abc-123',
        cwd: '/Users/demo/quant',
        message: { role: 'user', content: 'Compare 10 to 50 basket backtests' }
      }),
      JSON.stringify({
        type: 'custom-title',
        sessionId: 'abc-123',
        customTitle: 'Basket size comparison'
      }),
      JSON.stringify({
        type: 'assistant',
        sessionId: 'abc-123',
        message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] }
      })
    ]
    const parsed = parseTranscriptLines(lines, 'fallback')
    expect(parsed.sessionId).toBe('abc-123')
    expect(parsed.cwd).toBe('/Users/demo/quant')
    expect(parsed.title).toBe('Basket size comparison')
    expect(parsed.firstMessage).toBe('Compare 10 to 50 basket backtests')
    expect(parsed.lastStopReason).toBe('end_turn')
  })

  it('lists local conversations, validates missing directories, and inspects live turn status', async () => {
    const sandbox = await fs.mkdtemp(join(tmpdir(), 'cw-hist-'))
    const workDir = join(sandbox, 'quant-project')
    const projectsDir = join(sandbox, 'projects')
    await fs.mkdir(workDir, { recursive: true })
    const encoded = encodeProjectDirName(workDir)
    const projFolder = join(projectsDir, encoded)
    await fs.mkdir(projFolder, { recursive: true })

    const olderId = '11111111-1111-1111-1111-111111111111'
    const newerId = '22222222-2222-2222-2222-222222222222'
    const olderFile = join(projFolder, `${olderId}.jsonl`)
    const newerFile = join(projFolder, `${newerId}.jsonl`)

    await fs.writeFile(
      olderFile,
      [
        JSON.stringify({ type: 'user', sessionId: olderId, cwd: workDir, message: { content: 'Older task' } }),
        JSON.stringify({ type: 'assistant', sessionId: olderId, message: { stop_reason: 'end_turn', content: 'Done' } })
      ].join('\n'),
      'utf-8'
    )
    // Make olderFile mtime clearly earlier
    const past = new Date(Date.now() - 120_000)
    await fs.utimes(olderFile, past, past)

    await fs.writeFile(
      newerFile,
      JSON.stringify({ type: 'user', sessionId: newerId, cwd: workDir, message: { content: 'Newer task' } }) + '\n',
      'utf-8'
    )

    const prevEnv = process.env.CLAUDE_WORKSPACE_PROJECTS_DIR
    process.env.CLAUDE_WORKSPACE_PROJECTS_DIR = projectsDir
    try {
      const items = await listClaudeHistory(new Set())
      expect(items).toHaveLength(2)
      expect(items[0].sessionId).toBe(newerId)
      expect(items[1].sessionId).toBe(olderId)
      expect(items[1].cwd).toBe(workDir)
      expect(items[1].cwdExists).toBe(true)

      expect(await inspectTranscriptStatus(workDir, olderId)).toBe('idle')
      expect(await inspectTranscriptStatus(workDir, newerId)).toBe('running')

      const validOk = await validateResumeTarget(olderId, workDir, olderFile)
      expect(validOk.ok).toBe(true)

      const missingDir = await validateResumeTarget(olderId, join(sandbox, 'deleted-dir'), olderFile)
      expect(missingDir.ok).toBe(false)
      expect(missingDir.error).toContain('unavailable')

      const missingHistory = await validateResumeTarget(olderId, workDir, join(projFolder, 'gone.jsonl'))
      expect(missingHistory.ok).toBe(false)
    } finally {
      if (prevEnv === undefined) delete process.env.CLAUDE_WORKSPACE_PROJECTS_DIR
      else process.env.CLAUDE_WORKSPACE_PROJECTS_DIR = prevEnv
      await fs.rm(sandbox, { recursive: true, force: true })
    }
  })
})
