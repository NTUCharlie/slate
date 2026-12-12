import { promises as fs, existsSync } from 'fs'
import { dirname, isAbsolute, resolve } from 'path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { ReportWatchEvent } from '../shared/types'

/**
 * Parse local relative stylesheet, script, and image asset paths from an HTML document
 * so updates to referenced local assets trigger automatic report refresh (PRD §04).
 */
export function extractLocalHtmlDependencies(htmlContent: string, htmlFilePath: string): string[] {
  const baseDir = dirname(resolve(htmlFilePath))
  const deps = new Set<string>()
  const attrRegex = /(?:src|href)\s*=\s*["']([^"']+)["']/gi

  let match: RegExpExecArray | null
  while ((match = attrRegex.exec(htmlContent)) !== null) {
    const raw = match[1].trim()
    if (
      !raw ||
      raw.startsWith('#') ||
      raw.startsWith('data:') ||
      raw.startsWith('blob:') ||
      raw.startsWith('javascript:') ||
      /^https?:\/\//i.test(raw) ||
      raw.startsWith('//')
    ) {
      continue
    }
    const clean = raw.split(/[?#]/)[0]
    if (!clean) continue
    const candidate = isAbsolute(clean) ? clean : resolve(baseDir, clean)
    if (existsSync(candidate)) {
      deps.add(candidate)
    }
  }
  return Array.from(deps)
}

interface ReportWatchEntry {
  refCount: number
  watcher: FSWatcher
  watchedDeps: Set<string>
}

export class FileWatchService {
  private readonly reportWatchers = new Map<string, ReportWatchEntry>()
  private readonly textWatchers = new Map<string, { refCount: number; watcher: FSWatcher }>()
  private readonly onReportEvent: (evt: ReportWatchEvent) => void
  private readonly onTextChanged: (filePath: string) => void

  constructor(
    onReportEvent: (evt: ReportWatchEvent) => void,
    onTextChanged: (filePath: string) => void
  ) {
    this.onReportEvent = onReportEvent
    this.onTextChanged = onTextChanged
  }

  async watchReport(filePath: string): Promise<void> {
    const absPath = resolve(filePath)
    const existing = this.reportWatchers.get(absPath)
    if (existing) {
      existing.refCount++
      return
    }

    const watchedDeps = new Set<string>()
    try {
      if (existsSync(absPath)) {
        const content = await fs.readFile(absPath, 'utf-8')
        for (const dep of extractLocalHtmlDependencies(content, absPath)) {
          watchedDeps.add(dep)
        }
      }
    } catch {
      // Ignore parse failure on initial read
    }

    const watcher = chokidar.watch([absPath, ...Array.from(watchedDeps)], {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 220,
        pollInterval: 60
      }
    })

    const entry: ReportWatchEntry = { refCount: 1, watcher, watchedDeps }
    this.reportWatchers.set(absPath, entry)

    const refreshDependencies = async (): Promise<void> => {
      try {
        const content = await fs.readFile(absPath, 'utf-8')
        const nextDeps = new Set(extractLocalHtmlDependencies(content, absPath))
        for (const dep of nextDeps) {
          if (!entry.watchedDeps.has(dep)) {
            entry.watcher.add(dep)
            entry.watchedDeps.add(dep)
          }
        }
      } catch {
        // Ignore
      }
    }

    watcher.on('change', async (changedPath) => {
      if (resolve(changedPath) === absPath) {
        await refreshDependencies()
      }
      try {
        const stat = await fs.stat(absPath)
        this.onReportEvent({
          filePath: absPath,
          eventType: 'changed',
          mtimeMs: stat.mtimeMs
        })
      } catch (err) {
        this.onReportEvent({
          filePath: absPath,
          eventType: 'error',
          error: (err as Error).message
        })
      }
    })

    watcher.on('add', async (addedPath) => {
      if (resolve(addedPath) === absPath) {
        await refreshDependencies()
        try {
          const stat = await fs.stat(absPath)
          this.onReportEvent({
            filePath: absPath,
            eventType: 'changed',
            mtimeMs: stat.mtimeMs
          })
        } catch {
          // ignore
        }
      }
    })

    watcher.on('unlink', (unlinkedPath) => {
      if (resolve(unlinkedPath) === absPath) {
        this.onReportEvent({
          filePath: absPath,
          eventType: 'missing',
          error: 'Report file was moved or deleted.'
        })
      }
    })
  }

  unwatchReport(filePath: string): void {
    const absPath = resolve(filePath)
    const entry = this.reportWatchers.get(absPath)
    if (!entry) return
    entry.refCount--
    if (entry.refCount <= 0) {
      void entry.watcher.close()
      this.reportWatchers.delete(absPath)
    }
  }

  watchTextFile(filePath: string): void {
    const absPath = resolve(filePath)
    const existing = this.textWatchers.get(absPath)
    if (existing) {
      existing.refCount++
      return
    }
    const watcher = chokidar.watch(absPath, {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 }
    })
    watcher.on('change', () => this.onTextChanged(absPath))
    watcher.on('unlink', () => this.onTextChanged(absPath))
    watcher.on('add', () => this.onTextChanged(absPath))
    this.textWatchers.set(absPath, { refCount: 1, watcher })
  }

  unwatchTextFile(filePath: string): void {
    const absPath = resolve(filePath)
    const entry = this.textWatchers.get(absPath)
    if (!entry) return
    entry.refCount--
    if (entry.refCount <= 0) {
      void entry.watcher.close()
      this.textWatchers.delete(absPath)
    }
  }

  closeAll(): void {
    for (const entry of this.reportWatchers.values()) {
      void entry.watcher.close()
    }
    this.reportWatchers.clear()
    for (const entry of this.textWatchers.values()) {
      void entry.watcher.close()
    }
    this.textWatchers.clear()
  }
}
