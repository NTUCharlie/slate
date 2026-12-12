import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { WorkspacePersistedState } from '../shared/types'

const STATE_FILE_NAME = 'workspace-state.json'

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
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(customPath?: string) {
    this.filePath = customPath ?? join(app.getPath('userData'), STATE_FILE_NAME)
  }

  async load(): Promise<WorkspacePersistedState> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<WorkspacePersistedState>
      if (!parsed || typeof parsed !== 'object') {
        return createDefaultState()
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
      return createDefaultState()
    }
  }

  async save(state: WorkspacePersistedState): Promise<void> {
    const serialized = JSON.stringify(state, null, 2)
    this.writeQueue = this.writeQueue.then(async () => {
      const dir = join(this.filePath, '..')
      await fs.mkdir(dir, { recursive: true })
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
      await fs.writeFile(tmpPath, serialized, 'utf-8')
      await fs.rename(tmpPath, this.filePath)
    })
    return this.writeQueue
  }
}
