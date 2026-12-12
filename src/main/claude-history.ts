import { promises as fs, existsSync } from 'fs'
import { homedir } from 'os'
import { join, basename } from 'path'
import type { ClaudeHistoryEntry } from '../shared/types'

export function getClaudeProjectsDir(): string {
  if (process.env.CLAUDE_WORKSPACE_PROJECTS_DIR) {
    return process.env.CLAUDE_WORKSPACE_PROJECTS_DIR
  }
  return join(homedir(), '.claude', 'projects')
}

export function encodeProjectDirName(cwd: string): string {
  // Claude Code converts non-alphanumeric characters to '-'
  return cwd.replace(/[^a-zA-Z0-9]/g, '-')
}

interface ParsedTranscriptSummary {
  sessionId: string
  cwd: string | null
  title: string | null
  firstMessage: string
  lastEventType: string | null
  lastStopReason: string | null
}

function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const block of content) {
      if (typeof block === 'string') {
        parts.push(block)
      } else if (block && typeof block === 'object') {
        const obj = block as Record<string, unknown>
        if (obj.type === 'text' && typeof obj.text === 'string') {
          parts.push(obj.text)
        }
      }
    }
    return parts.join(' ').trim()
  }
  return ''
}

export function parseTranscriptLines(
  lines: string[],
  fallbackSessionId: string
): ParsedTranscriptSummary {
  let sessionId = fallbackSessionId
  let cwd: string | null = null
  let title: string | null = null
  let firstMessage = ''
  let lastEventType: string | null = null
  let lastStopReason: string | null = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    try {
      const obj = JSON.parse(line) as Record<string, unknown>
      if (typeof obj.sessionId === 'string' && obj.sessionId) {
        sessionId = obj.sessionId
      }
      if (!cwd && typeof obj.cwd === 'string' && obj.cwd) {
        cwd = obj.cwd
      }
      if (obj.type === 'custom-title' && typeof obj.customTitle === 'string' && obj.customTitle) {
        title = obj.customTitle
      }
      if (obj.type === 'summary' && typeof obj.summary === 'string' && obj.summary && !title) {
        title = obj.summary
      }
      if (typeof obj.type === 'string') {
        lastEventType = obj.type
      }

      const msg = obj.message as Record<string, unknown> | undefined
      if (obj.type === 'user' && !firstMessage && msg && !obj.isMeta) {
        const text = extractTextContent(msg.content)
        if (text && !text.startsWith('<command-name>') && !text.startsWith('<local-command')) {
          firstMessage = text.replace(/\s+/g, ' ').slice(0, 140)
        }
      }

      if (obj.type === 'assistant' && msg) {
        if (typeof msg.stop_reason === 'string') {
          lastStopReason = msg.stop_reason
        }
      }
    } catch {
      // Ignore malformed/partial JSONL lines during active writes
    }
  }

  return {
    sessionId,
    cwd,
    title,
    firstMessage,
    lastEventType,
    lastStopReason
  }
}

/**
 * Read beginning and tail of a JSONL file efficiently so large histories stay snappy.
 */
async function readHeadAndTailLines(filePath: string, maxBytes = 32768): Promise<string[]> {
  const stat = await fs.stat(filePath)
  if (stat.size <= maxBytes * 2) {
    const full = await fs.readFile(filePath, 'utf-8')
    return full.split(/\r?\n/)
  }

  const fh = await fs.open(filePath, 'r')
  try {
    const headBuf = Buffer.alloc(maxBytes)
    const { bytesRead: headRead } = await fh.read(headBuf, 0, maxBytes, 0)
    const tailBuf = Buffer.alloc(maxBytes)
    const tailStart = Math.max(0, stat.size - maxBytes)
    const { bytesRead: tailRead } = await fh.read(tailBuf, 0, maxBytes, tailStart)

    const headLines = headBuf.subarray(0, headRead).toString('utf-8').split(/\r?\n/)
    // Drop possibly truncated last line of head & first line of tail
    if (headLines.length > 1) headLines.pop()
    const tailLines = tailBuf.subarray(0, tailRead).toString('utf-8').split(/\r?\n/)
    if (tailLines.length > 1) tailLines.shift()

    return [...headLines, ...tailLines]
  } finally {
    await fh.close()
  }
}

export async function listClaudeHistory(
  openWorkspaceClaudeIds: Set<string>
): Promise<ClaudeHistoryEntry[]> {
  const projectsRoot = getClaudeProjectsDir()
  if (!existsSync(projectsRoot)) {
    return []
  }

  const entries: ClaudeHistoryEntry[] = []
  let projectDirs: string[] = []
  try {
    const dirents = await fs.readdir(projectsRoot, { withFileTypes: true })
    projectDirs = dirents.filter((d) => d.isDirectory()).map((d) => join(projectsRoot, d.name))
  } catch {
    return []
  }

  const now = Date.now()

  await Promise.all(
    projectDirs.map(async (projectDir) => {
      try {
        const files = await fs.readdir(projectDir, { withFileTypes: true })
        const jsonlFiles = files.filter(
          (f) => f.isFile() && f.name.endsWith('.jsonl') && !f.name.startsWith('agent-')
        )

        await Promise.all(
          jsonlFiles.map(async (file) => {
            const fullPath = join(projectDir, file.name)
            const fallbackId = basename(file.name, '.jsonl')
            try {
              const stat = await fs.stat(fullPath)
              if (stat.size === 0) return

              const lines = await readHeadAndTailLines(fullPath)
              const parsed = parseTranscriptLines(lines, fallbackId)

              if (!parsed.cwd && !parsed.firstMessage && !parsed.title) {
                return
              }

              const cwd = parsed.cwd || ''
              const cwdExists = Boolean(cwd && existsSync(cwd))
              // Heuristic: if modified within last 6 seconds and not open in our workspace,
              // another client (VS Code or external CLI) is likely actively writing to it.
              const isOpenHere = openWorkspaceClaudeIds.has(parsed.sessionId)
              const likelyActiveElsewhere = !isOpenHere && now - stat.mtimeMs < 6000

              entries.push({
                sessionId: parsed.sessionId,
                cwd,
                title: parsed.title || parsed.firstMessage || parsed.sessionId.slice(0, 8),
                firstMessage: parsed.firstMessage,
                lastActivityAt: stat.mtimeMs,
                filePath: fullPath,
                cwdExists,
                likelyActiveElsewhere
              })
            } catch {
              // Skip unreadable files
            }
          })
        )
      } catch {
        // Skip unreadable project dir
      }
    })
  )

  return entries.sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}

export async function validateResumeTarget(
  sessionId: string,
  cwd: string,
  filePath?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!cwd || !existsSync(cwd)) {
    return {
      ok: false,
      error: `Original working directory is unavailable: ${cwd || '(empty)'}`
    }
  }

  if (filePath && !existsSync(filePath)) {
    return {
      ok: false,
      error: `Conversation history file was removed or is no longer accessible: ${filePath}`
    }
  }

  // Verify transcript still exists under projects dir if no filePath supplied
  if (!filePath) {
    const projectsRoot = getClaudeProjectsDir()
    const expected = join(projectsRoot, encodeProjectDirName(cwd), `${sessionId}.jsonl`)
    if (!existsSync(expected)) {
      return {
        ok: false,
        error: `Conversation history for session ${sessionId} was not found.`
      }
    }
  }

  return { ok: true }
}

/**
 * Inspect the tail of a specific session JSONL file to infer accurate Claude turn status.
 * Returns null if unable to determine reliably (so caller keeps/shows Unknown rather than guessing).
 */
export async function inspectTranscriptStatus(
  cwd: string,
  claudeSessionId: string
): Promise<'running' | 'idle' | null> {
  const filePath = join(
    getClaudeProjectsDir(),
    encodeProjectDirName(cwd),
    `${claudeSessionId}.jsonl`
  )
  if (!existsSync(filePath)) return null

  try {
    const stat = await fs.stat(filePath)
    const readSize = Math.min(stat.size, 16384)
    if (readSize === 0) return null
    const fh = await fs.open(filePath, 'r')
    try {
      const buf = Buffer.alloc(readSize)
      await fh.read(buf, 0, readSize, stat.size - readSize)
      const lines = buf.toString('utf-8').split(/\r?\n/).filter(Boolean)
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const obj = JSON.parse(lines[i]) as Record<string, unknown>
          if (obj.type === 'assistant') {
            const msg = obj.message as Record<string, unknown> | undefined
            const stopReason = msg?.stop_reason
            if (stopReason === 'end_turn' || stopReason === 'stop_sequence') {
              return 'idle'
            }
            if (stopReason === 'tool_use') {
              return 'running'
            }
          }
          if (obj.type === 'user' && !obj.isMeta) {
            return 'running'
          }
        } catch {
          // skip partial line
        }
      }
    } finally {
      await fh.close()
    }
  } catch {
    return null
  }
  return null
}
