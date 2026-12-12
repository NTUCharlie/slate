import { app } from 'electron'
import { existsSync, promises as fs } from 'fs'
import { homedir } from 'os'
import { dirname, join } from 'path'
import type { WorkspacePersistedState } from '../shared/types'

const SLATE_DIR_NAME = '.slate'
const STATE_FILE_NAME = 'sessions.json'
const LEGACY_STATE_FILE_NAME = 'workspace-state.json'

export function getSlateConfigDir(): string {
  if (process.env.SLATE_CONFIG_DIR) {
    return process.env.SLATE_CONFIG_DIR
  }
  return join(homedir(), SLATE_DIR_NAME)
}

export function getSlateStatePath(): string {
  return join(getSlateConfigDir(), STATE_FILE_NAME)
}

export function createDefaultState(): WorkspacePersistedState {
  return {
    version: 1,
    locale: 'en',
    fontSize: 13,
    recentDirectories: [],
    activeSessionId: null,
    sessionOrder: [],
    sessions: {}
  }
}

export class WorkspaceStore {
  private readonly filePath: string
  private readonly legacyPath: string | null
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(customPath?: string, legacyPath?: string | null) {
    this.filePath = customPath ?? getSlateStatePath()
    if (legacyPath !== undefined) {
      this.legacyPath = legacyPath
    } else if (!customPath && app) {
      try {
        this.legacyPath = join(app.getPath('userData'), LEGACY_STATE_FILE_NAME)
      } catch {
        this.legacyPath = null
      }
    } else {
      this.legacyPath = null
    }
  }

  getPath(): string {
    return this.filePath
  }

  private async readAndNormalize(pathToRead: string): Promise<WorkspacePersistedState | null> {
    try {
      const raw = await fs.readFile(pathToRead, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<WorkspacePersistedState>
      if (!parsed || typeof parsed !== 'object') {
        return null
      }
      const sessions = parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {}
      const sessionOrder = Array.isArray(parsed.sessionOrder)
        ? parsed.sessionOrder.filter((id) => Boolean(sessions[id]))
        : Object.keys(sessions)

      return {
        version: 1,
        locale: parsed.locale === 'zh-CN' ? 'zh-CN' : 'en',
        fontSize:
          typeof parsed.fontSize === 'number' && parsed.fontSize >= 10 && parsed.fontSize <= 24
            ? parsed.fontSize
            : 13,
        recentDirectories: Array.isArray(parsed.recentDirectories)
          ? parsed.recentDirectories.filter((d): d is string => typeof d === 'string').slice(0, 20)
          : [],
        activeSessionId:
          parsed.activeSessionId && sessions[parsed.activeSessionId]
            ? parsed.activeSessionId
            : sessionOrder[0] ?? null,
        sessionOrder,
        sessions
      }
    } catch {
      return null
    }
  }

  async load(): Promise<WorkspacePersistedState> {
    // Primary location: ~/.slate/sessions.json (C:\Users\<user>\.slate\sessions.json on Windows)
    if (existsSync(this.filePath)) {
      const loaded = await this.readAndNormalize(this.filePath)
      if (loaded) return loaded
    }

    // One-time migration from legacy Electron userData/workspace-state.json
    if (this.legacyPath && existsSync(this.legacyPath)) {
      const migrated = await this.readAndNormalize(this.legacyPath)
      if (migrated) {
        await this.save(migrated)
        return migrated
      }
    }

    return createDefaultState()
  }

  async save(state: WorkspacePersistedState): Promise<void> {
    const serialized = JSON.stringify(state, null, 2)
    this.writeQueue = this.writeQueue.then(async () => {
      const dir = dirname(this.filePath)
      await fs.mkdir(dir, { recursive: true })
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
      await fs.writeFile(tmpPath, serialized, 'utf-8')
      await fs.rename(tmpPath, this.filePath)
    })
    return this.writeQueue
  }
}
