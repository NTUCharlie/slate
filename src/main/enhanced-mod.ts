import { app } from 'electron'
import { execFile } from 'child_process'
import { existsSync, accessSync, constants } from 'fs'
import { homedir } from 'os'
import { join, resolve } from 'path'
import { promisify } from 'util'
import type { ClaudeEnvironmentInfo } from '../shared/types'

const execFileAsync = promisify(execFile)

const MIN_MOD_VERSION: [number, number, number] = [2, 1, 287]

export function parseSemver(versionText: string): [number, number, number] | null {
  const m = versionText.match(/(\d+)\.(\d+)\.(\d+)/)
  if (!m) return null
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

export function isVersionAtLeast(
  current: [number, number, number],
  minimum: [number, number, number]
): boolean {
  for (let i = 0; i < 3; i++) {
    if (current[i] > minimum[i]) return true
    if (current[i] < minimum[i]) return false
  }
  return true
}

export function getEnhancedModDir(): string {
  if (app && app.isPackaged) {
    return join(process.resourcesPath, 'claude-ui-mod')
  }
  return resolve(__dirname, '../../resources/claude-ui-mod')
}

export function resolveClaudeBinary(): string | null {
  if (process.env.CLAUDE_WORKSPACE_CLI_BIN && existsSync(process.env.CLAUDE_WORKSPACE_CLI_BIN)) {
    return process.env.CLAUDE_WORKSPACE_CLI_BIN
  }

  const home = homedir()
  const isWin = process.platform === 'win32'

  const candidates: string[] = []
  if (isWin) {
    const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming')
    const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
    candidates.push(
      join(home, '.local', 'bin', 'claude.exe'),
      join(localAppData, 'Programs', 'claude', 'claude.exe'),
      join(appData, 'npm', 'claude.cmd'),
      join(home, '.claude', 'local', 'claude.exe')
    )
  } else {
    candidates.push(
      join(home, '.local', 'bin', 'claude'),
      '/opt/homebrew/bin/claude',
      '/usr/local/bin/claude',
      join(home, '.claude', 'local', 'claude')
    )
  }

  // Also scan PATH entries
  const pathSep = isWin ? ';' : ':'
  const pathEntries = (process.env.PATH || '').split(pathSep).filter(Boolean)
  for (const dir of pathEntries) {
    candidates.push(join(dir, isWin ? 'claude.exe' : 'claude'))
    if (isWin) {
      candidates.push(join(dir, 'claude.cmd'))
    }
  }

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        accessSync(candidate, isWin ? constants.F_OK : constants.X_OK)
        return candidate
      }
    } catch {
      // continue searching
    }
  }
  return null
}

/**
 * Inspect Claude Code binary, version, and whether Enhanced UI mod is allowed.
 * Honors CLAUDE_WORKSPACE_DISABLE_ENHANCED / managed settings policy hints.
 */
export async function detectClaudeEnvironment(): Promise<ClaudeEnvironmentInfo> {
  const binaryPath = resolveClaudeBinary()
  const platform = process.platform

  if (!binaryPath) {
    return {
      available: false,
      binaryPath: null,
      version: null,
      supportsEnhancedMod: false,
      enhancedBlockedReason: 'Claude Code CLI was not found on PATH or standard install directories.',
      platform
    }
  }

  let version: string | null = null
  let supportsEnhancedMod = false
  let enhancedBlockedReason: string | null = null

  try {
    const { stdout } = await execFileAsync(binaryPath, ['--version'], {
      timeout: 6000,
      windowsHide: true
    })
    const trimmed = stdout.trim()
    const parsed = parseSemver(trimmed)
    version = parsed ? parsed.join('.') : trimmed

    if (process.env.CLAUDE_WORKSPACE_DISALLOW_ENHANCED === '1') {
      supportsEnhancedMod = false
      enhancedBlockedReason =
        'Enhanced UI mod is disabled by environment/organizational policy.'
    } else if (!parsed) {
      supportsEnhancedMod = false
      enhancedBlockedReason = `Unable to verify Claude Code version (${trimmed}).`
    } else if (!isVersionAtLeast(parsed, MIN_MOD_VERSION)) {
      supportsEnhancedMod = false
      enhancedBlockedReason = `Claude Code ${version} does not support UI mods (requires >= ${MIN_MOD_VERSION.join('.')}).`
    } else if (!existsSync(getEnhancedModDir())) {
      supportsEnhancedMod = false
      enhancedBlockedReason = 'Bundled Enhanced UI mod directory is missing.'
    } else {
      supportsEnhancedMod = true
    }
  } catch (err) {
    enhancedBlockedReason = `Failed to query Claude Code version: ${(err as Error).message}`
  }

  return {
    available: true,
    binaryPath,
    version,
    supportsEnhancedMod,
    enhancedBlockedReason,
    platform
  }
}

export function detectEnhancedModPolicyRejection(outputChunk: string): string | null {
  const lowered = outputChunk.toLowerCase()
  const patterns: Array<{ regex: RegExp; reason: string }> = [
    {
      regex: /plugin.*(disabled|blocked|not allowed|disallowed|policy|managed)/i,
      reason: 'Organizational policy or Claude settings disallowed loading the Enhanced UI mod.'
    },
    {
      regex: /unknown option.*--plugin-dir|unrecognized option.*--plugin-dir/i,
      reason: 'Installed Claude Code version does not support --plugin-dir.'
    },
    {
      regex: /ui\.render.*(error|failed|unsupported)/i,
      reason: 'Enhanced UI mod rendering hook encountered an error.'
    }
  ]

  for (const p of patterns) {
    if (p.regex.test(lowered)) {
      return p.reason
    }
  }
  return null
}
