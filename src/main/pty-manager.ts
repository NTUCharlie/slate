import { randomUUID } from 'crypto'
import { existsSync } from 'fs'
import { join } from 'path'
import * as pty from 'node-pty'
import chokidar, { type FSWatcher } from 'chokidar'
import type {
  DisplayMode,
  SessionStatus,
  StartSessionOptions,
  StartSessionResult
} from '../shared/types'
import {
  detectClaudeEnvironment,
  detectEnhancedModPolicyRejection,
  getEnhancedModDir
} from './enhanced-mod'
import {
  encodeProjectDirName,
  getClaudeProjectsDir,
  inspectTranscriptStatus,
  validateResumeTarget
} from './claude-history'

interface ManagedPty {
  sessionId: string
  claudeSessionId: string
  cwd: string
  activeMode: DisplayMode
  process: pty.IPty
  status: SessionStatus
  transcriptWatcher?: FSWatcher
  projectDirWatcher?: FSWatcher
  hasCheckedFallback: boolean
  startedAt: number
}

export interface PtyManagerCallbacks {
  onData: (sessionId: string, data: string) => void
  onStatus: (
    sessionId: string,
    status: SessionStatus,
    extra?: {
      activeMode?: DisplayMode
      modeFallbackReason?: string | null
      resumeFallbackNotice?: string | null
      errorMessage?: string | null
      pid?: number | null
      detectedExternalSessionSwitch?: { newClaudeSessionId: string } | null
    }
  ) => void
  onExit: (sessionId: string, exitCode: number) => void
  onSessionLinked: (sessionId: string, claudeSessionId: string) => void
}

// Explicit permission / attention prompts in Claude Code TUI (not silence-based)
const ATTENTION_PATTERNS = [
  /Do you want to (proceed|allow|run|create|edit|make this edit)/i,
  /Allow once|Allow for this session|Yes, allow/i,
  /Press Enter to confirm|Waiting for your (approval|input|confirmation)/i,
  /\(y\/n\)|\[Y\/n\]|\[y\/N\]/
]

function stripAnsi(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/\x1B\[[0-9;?]*[ -/]*[@-~]|\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)/g, '')
}

export class PtySessionManager {
  private readonly sessions = new Map<string, ManagedPty>()
  private readonly callbacks: PtyManagerCallbacks

  constructor(callbacks: PtyManagerCallbacks) {
    this.callbacks = callbacks
  }

  hasRunningSession(sessionId: string): boolean {
    return this.sessions.has(sessionId)
  }

  getActiveClaudeSessionIds(): Set<string> {
    const ids = new Set<string>()
    for (const s of this.sessions.values()) {
      if (s.claudeSessionId) ids.add(s.claudeSessionId)
    }
    return ids
  }

  async start(opts: StartSessionOptions): Promise<StartSessionResult> {
    // Never launch a second instance of the same workspace session
    if (this.sessions.has(opts.sessionId)) {
      const existing = this.sessions.get(opts.sessionId)!
      return {
        ok: true,
        claudeSessionId: existing.claudeSessionId,
        activeMode: existing.activeMode
      }
    }

    if (!opts.cwd || !existsSync(opts.cwd)) {
      const msg = `Working directory does not exist: ${opts.cwd}`
      this.callbacks.onStatus(opts.sessionId, 'error', { errorMessage: msg })
      return { ok: false, claudeSessionId: opts.claudeSessionId, activeMode: 'native', error: msg }
    }

    const envInfo = await detectClaudeEnvironment()
    if (!envInfo.available || !envInfo.binaryPath) {
      const msg =
        envInfo.enhancedBlockedReason ||
        'Claude Code CLI not found. Please install Claude Code and ensure it is available on PATH.'
      this.callbacks.onStatus(opts.sessionId, 'error', { errorMessage: msg })
      return { ok: false, claudeSessionId: opts.claudeSessionId, activeMode: 'native', error: msg }
    }

    let activeMode: DisplayMode = opts.mode
    let fallbackReason: string | null = null

    if (opts.mode === 'enhanced' && !envInfo.supportsEnhancedMod) {
      activeMode = 'native'
      fallbackReason =
        envInfo.enhancedBlockedReason ||
        'Enhanced mode is unavailable in this environment; using Native mode.'
    }

    // Determine resume vs fresh start, with optional auto-fallback if history is unavailable
    let effectiveIsResume = Boolean(opts.isResume && opts.claudeSessionId)
    let claudeSessionId = opts.claudeSessionId || randomUUID()
    let resumedFallbackNotice: string | null = null

    if (effectiveIsResume && opts.autoFallbackOnResumeFailure) {
      const check = await validateResumeTarget(claudeSessionId, opts.cwd)
      if (!check.ok) {
        effectiveIsResume = false
        claudeSessionId = randomUUID()
        resumedFallbackNotice =
          'Previous conversation history was unavailable — automatically started a fresh Claude Code session.'
      }
    }

    const args: string[] = []

    if (effectiveIsResume) {
      args.push('--resume', claudeSessionId)
    } else {
      args.push('--session-id', claudeSessionId)
    }

    if (activeMode === 'enhanced') {
      args.push('--plugin-dir', getEnhancedModDir())
    }

    // Build clean child env inheriting user's Claude config without modifying it
    const childEnv: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === 'string') childEnv[k] = v
    }
    childEnv.TERM = 'xterm-256color'
    childEnv.COLORTERM = 'truecolor'
    if (activeMode === 'enhanced') {
      childEnv.CLAUDE_WORKSPACE_ENHANCED_UI = '1'
    } else {
      delete childEnv.CLAUDE_WORKSPACE_ENHANCED_UI
    }

    // Ensure common binary directories are present on PATH for subprocesses launched by Claude
    if (process.platform !== 'win32') {
      const extraPaths = ['/opt/homebrew/bin', '/usr/local/bin', `${process.env.HOME || ''}/.local/bin`]
      const currentPath = childEnv.PATH || ''
      const missing = extraPaths.filter((p) => p && !currentPath.includes(p))
      if (missing.length > 0) {
        childEnv.PATH = [...missing, currentPath].filter(Boolean).join(':')
      }
    }

    this.callbacks.onStatus(opts.sessionId, 'starting', {
      activeMode,
      modeFallbackReason: fallbackReason,
      resumeFallbackNotice: resumedFallbackNotice,
      errorMessage: null
    })

    let proc: pty.IPty
    try {
      const isWinCmd = process.platform === 'win32' && envInfo.binaryPath.toLowerCase().endsWith('.cmd')
      const spawnBin = isWinCmd ? process.env.COMSPEC || 'cmd.exe' : envInfo.binaryPath
      const spawnArgs = isWinCmd ? ['/c', envInfo.binaryPath, ...args] : args

      proc = pty.spawn(spawnBin, spawnArgs, {
        name: 'xterm-256color',
        cols: Math.max(20, opts.cols || 100),
        rows: Math.max(8, opts.rows || 30),
        cwd: opts.cwd,
        env: childEnv,
        useConpty: process.platform === 'win32'
      })
    } catch (err) {
      const msg = `Failed to start Claude Code: ${(err as Error).message}`
      this.callbacks.onStatus(opts.sessionId, 'error', { errorMessage: msg })
      return { ok: false, claudeSessionId, activeMode, error: msg }
    }

    const managed: ManagedPty = {
      sessionId: opts.sessionId,
      claudeSessionId,
      cwd: opts.cwd,
      activeMode,
      process: proc,
      status: 'unknown',
      hasCheckedFallback: false,
      startedAt: Date.now()
    }

    this.sessions.set(opts.sessionId, managed)
    this.callbacks.onSessionLinked(opts.sessionId, claudeSessionId)
    // Until transcript or explicit prompt confirms state, report 'unknown' (PRD §03)
    this.callbacks.onStatus(opts.sessionId, 'unknown', {
      activeMode,
      modeFallbackReason: fallbackReason,
      resumeFallbackNotice: resumedFallbackNotice,
      pid: proc.pid
    })

    this.attachTranscriptWatchers(managed)

    let recentBuffer = ''
    proc.onData((data) => {
      this.callbacks.onData(opts.sessionId, data)

      const plain = stripAnsi(data)
      recentBuffer = (recentBuffer + plain).slice(-1200)

      // Detect Enhanced UI mod rejection / policy block
      if (managed.activeMode === 'enhanced' && !managed.hasCheckedFallback) {
        const rejection = detectEnhancedModPolicyRejection(recentBuffer)
        if (rejection) {
          managed.hasCheckedFallback = true
          managed.activeMode = 'native'
          this.callbacks.onStatus(opts.sessionId, managed.status, {
            activeMode: 'native',
            modeFallbackReason: rejection
          })
        }
      }

      // Detect explicit permission / follow-up attention prompt
      if (ATTENTION_PATTERNS.some((re) => re.test(plain))) {
        if (managed.status !== 'needs-attention') {
          managed.status = 'needs-attention'
          this.callbacks.onStatus(opts.sessionId, 'needs-attention')
        }
      } else if (data.includes('\x07')) {
        // Terminal BEL often signals attention required
        if (managed.status === 'running') {
          managed.status = 'needs-attention'
          this.callbacks.onStatus(opts.sessionId, 'needs-attention')
        }
      }
    })

    proc.onExit(({ exitCode }) => {
      this.cleanupWatchers(managed)
      this.sessions.delete(opts.sessionId)

      // If an auto-resume attempt failed quickly on startup, automatically fall back to a fresh Claude session
      const elapsedMs = Date.now() - managed.startedAt
      const resumeFailedOutput =
        /no conversation found|session .* not found|failed to resume|could not resume/i.test(
          recentBuffer
        )
      if (
        effectiveIsResume &&
        opts.autoFallbackOnResumeFailure &&
        (exitCode !== 0 || resumeFailedOutput) &&
        elapsedMs < 10_000
      ) {
        const freshId = randomUUID()
        this.callbacks.onData(
          opts.sessionId,
          '\r\n\x1b[33m[Slate] Previous session could not be resumed — starting a fresh Claude Code session...\x1b[0m\r\n'
        )
        void this.start({
          ...opts,
          claudeSessionId: freshId,
          isResume: false,
          autoFallbackOnResumeFailure: false
        }).then((freshRes) => {
          if (freshRes.ok) {
            this.callbacks.onStatus(opts.sessionId, 'unknown', {
              resumeFallbackNotice:
                'Previous conversation could not be resumed — automatically started a fresh Claude Code session.'
            })
          }
        })
        return
      }

      const finalStatus: SessionStatus = exitCode === 0 ? 'ended' : 'error'
      this.callbacks.onStatus(opts.sessionId, finalStatus, {
        pid: null,
        errorMessage:
          exitCode !== 0 ? `Claude Code exited unexpectedly (code ${exitCode}).` : null
      })
      this.callbacks.onExit(opts.sessionId, exitCode)
    })

    return {
      ok: true,
      claudeSessionId,
      activeMode,
      fallbackReason,
      resumedFallbackNotice
    }
  }

  private attachTranscriptWatchers(managed: ManagedPty): void {
    const projectDir = join(getClaudeProjectsDir(), encodeProjectDirName(managed.cwd))
    const transcriptFile = join(projectDir, `${managed.claudeSessionId}.jsonl`)

    const syncTranscriptStatus = async (): Promise<void> => {
      const inferred = await inspectTranscriptStatus(managed.cwd, managed.claudeSessionId)
      if (!inferred) return
      // Don't clobber explicit needs-attention while waiting for user approval
      if (managed.status === 'needs-attention' && inferred === 'running') return
      if (managed.status !== inferred) {
        managed.status = inferred
        this.callbacks.onStatus(managed.sessionId, inferred)
      }
    }

    try {
      managed.transcriptWatcher = chokidar.watch(transcriptFile, {
        ignoreInitial: false,
        awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 }
      })
      managed.transcriptWatcher.on('add', () => void syncTranscriptStatus())
      managed.transcriptWatcher.on('change', () => void syncTranscriptStatus())
    } catch {
      // Non-fatal: status remains unknown if transcript path isn't watchable yet
    }

    // Watch project dir for in-terminal /resume or /clear switching to a different session JSONL
    try {
      if (existsSync(projectDir)) {
        managed.projectDirWatcher = chokidar.watch(projectDir, {
          depth: 0,
          ignoreInitial: true
        })
        const onOtherFileActivity = (changedPath: string): void => {
          if (!changedPath.endsWith('.jsonl')) return
          const fileName = changedPath.split(/[\\/]/).pop() || ''
          if (fileName.startsWith('agent-')) return
          const otherId = fileName.replace(/\.jsonl$/, '')
          if (otherId && otherId !== managed.claudeSessionId) {
            // Only notify if no other managed session in our workspace owns that ID
            const ownedBySibling = Array.from(this.sessions.values()).some(
              (s) => s.sessionId !== managed.sessionId && s.claudeSessionId === otherId
            )
            if (!ownedBySibling) {
              this.callbacks.onStatus(managed.sessionId, managed.status, {
                detectedExternalSessionSwitch: { newClaudeSessionId: otherId }
              })
            }
          }
        }
        managed.projectDirWatcher.on('add', onOtherFileActivity)
      }
    } catch {
      // Non-fatal
    }
  }

  private cleanupWatchers(managed: ManagedPty): void {
    void managed.transcriptWatcher?.close()
    void managed.projectDirWatcher?.close()
    managed.transcriptWatcher = undefined
    managed.projectDirWatcher = undefined
  }

  write(sessionId: string, data: string): void {
    const managed = this.sessions.get(sessionId)
    if (!managed) return
    managed.process.write(data)
    // If user sent input (e.g. Enter / y / n) while needs-attention, transition back to running/unknown
    if (managed.status === 'needs-attention' && /[\r\n]/.test(data)) {
      managed.status = 'running'
      this.callbacks.onStatus(sessionId, 'running')
    }
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const managed = this.sessions.get(sessionId)
    if (!managed) return
    try {
      managed.process.resize(Math.max(10, Math.floor(cols)), Math.max(4, Math.floor(rows)))
    } catch {
      // Ignore transient resize errors during teardown
    }
  }

  kill(sessionId: string): void {
    const managed = this.sessions.get(sessionId)
    if (!managed) return
    this.cleanupWatchers(managed)
    try {
      managed.process.kill()
    } catch {
      // Already exited
    }
    this.sessions.delete(sessionId)
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id)
    }
  }
}
