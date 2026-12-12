import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { promises as fs, existsSync } from 'fs'
import { isAbsolute, join, relative, resolve } from 'path'
import { IPC_CHANNELS } from '../shared/ipc'
import { getImageMimeType } from '../shared/path-utils'
import type {
  DirectoryEntry,
  FileReadResult,
  StartSessionOptions,
  WorkspacePersistedState
} from '../shared/types'
import { listClaudeHistory, validateResumeTarget } from './claude-history'
import { detectClaudeEnvironment } from './enhanced-mod'
import { FileWatchService } from './file-watcher'
import {
  getGitCommitFiles,
  getGitDiff,
  getGitHistory,
  getGitRepoInfo,
  getGitWorkingTreeStatus,
  type GitDiffRequest
} from './git-service'
import { PtySessionManager } from './pty-manager'
import { REPORT_PARTITION, ReportSandboxManager } from './report-protocol'
import { WorkspaceStore } from './workspace-store'

// Must run before app.whenReady()
ReportSandboxManager.registerSchemePrivileges()

let mainWindow: BrowserWindow | null = null
let store: WorkspaceStore
let ptyManager: PtySessionManager
let reportSandbox: ReportSandboxManager
let fileWatchService: FileWatchService

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 820,
    minHeight: 540,
    backgroundColor: '#111318',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.STATE_LOAD, async () => {
    return store.load()
  })

  ipcMain.handle(IPC_CHANNELS.STATE_SAVE, async (_evt, state: WorkspacePersistedState) => {
    await store.save(state)
  })

  ipcMain.handle(IPC_CHANNELS.ENV_INFO, async () => {
    return detectClaudeEnvironment()
  })

  ipcMain.handle(IPC_CHANNELS.DIALOG_PICK_DIR, async (_evt, defaultPath?: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      defaultPath: defaultPath && existsSync(defaultPath) ? defaultPath : undefined,
      properties: ['openDirectory', 'createDirectory']
    })
    return res.canceled ? null : res.filePaths[0] ?? null
  })

  ipcMain.handle(
    IPC_CHANNELS.DIALOG_PICK_FILE,
    async (
      _evt,
      options?: {
        defaultPath?: string
        filters?: Array<{ name: string; extensions: string[] }>
      }
    ) => {
      const res = await dialog.showOpenDialog(mainWindow!, {
        defaultPath:
          options?.defaultPath && existsSync(options.defaultPath)
            ? options.defaultPath
            : undefined,
        filters: options?.filters,
        properties: ['openFile']
      })
      return res.canceled ? null : res.filePaths[0] ?? null
    }
  )

  // PTY handlers
  ipcMain.handle(IPC_CHANNELS.PTY_START, async (_evt, opts: StartSessionOptions) => {
    return ptyManager.start(opts)
  })

  ipcMain.on(IPC_CHANNELS.PTY_WRITE, (_evt, payload: { sessionId: string; data: string }) => {
    ptyManager.write(payload.sessionId, payload.data)
  })

  ipcMain.on(
    IPC_CHANNELS.PTY_RESIZE,
    (_evt, payload: { sessionId: string; cols: number; rows: number }) => {
      ptyManager.resize(payload.sessionId, payload.cols, payload.rows)
    }
  )

  ipcMain.handle(IPC_CHANNELS.PTY_KILL, (_evt, sessionId: string) => {
    ptyManager.kill(sessionId)
  })

  // Claude local history
  ipcMain.handle(IPC_CHANNELS.HISTORY_LIST, async () => {
    return listClaudeHistory(ptyManager.getActiveClaudeSessionIds())
  })

  ipcMain.handle(
    IPC_CHANNELS.HISTORY_VALIDATE,
    async (_evt, payload: { sessionId: string; cwd: string; filePath?: string }) => {
      return validateResumeTarget(payload.sessionId, payload.cwd, payload.filePath)
    }
  )

  // Report link resolution & sandbox registration
  ipcMain.handle(
    IPC_CHANNELS.FILE_RESOLVE_REPORT,
    async (_evt, payload: { candidatePath: string; cwd: string }) => {
      const raw = payload.candidatePath.trim()
      if (!raw) {
        return { found: false, resolvedPath: '', reason: 'Empty path' }
      }
      const target = isAbsolute(raw) ? resolve(raw) : resolve(payload.cwd, raw)
      if (existsSync(target)) {
        try {
          const stat = await fs.stat(target)
          if (stat.isFile()) {
            return { found: true, resolvedPath: target }
          }
        } catch {
          // fall through
        }
      }
      return {
        found: false,
        resolvedPath: target,
        reason: `File not found in working directory: ${target}`
      }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.REPORT_REGISTER_TAB,
    (_evt, payload: { tabId: string; sessionId: string; filePath: string }) => {
      return reportSandbox.registerTab(payload.tabId, payload.sessionId, payload.filePath)
    }
  )

  ipcMain.on(IPC_CHANNELS.REPORT_UNREGISTER_TAB, (_evt, tabId: string) => {
    reportSandbox.unregisterTab(tabId)
  })

  // File read & directory browse (read-only)
  ipcMain.handle(IPC_CHANNELS.FILE_READ, async (_evt, filePath: string): Promise<FileReadResult> => {
    const absPath = resolve(filePath)
    if (!existsSync(absPath)) {
      return { exists: false, path: absPath, error: 'File does not exist on disk.' }
    }
    try {
      const stat = await fs.stat(absPath)
      if (!stat.isFile()) {
        return { exists: false, path: absPath, error: 'Target is not a regular file.' }
      }
      const imageMime = getImageMimeType(absPath)
      if (imageMime) {
        const maxImageSize = 25 * 1024 * 1024
        if (stat.size > maxImageSize) {
          return {
            exists: true,
            path: absPath,
            isImage: true,
            size: stat.size,
            mtimeMs: stat.mtimeMs,
            error: `Image is too large to preview (${(stat.size / (1024 * 1024)).toFixed(1)} MB).`
          }
        }
        const buf = await fs.readFile(absPath)
        return {
          exists: true,
          path: absPath,
          isImage: true,
          isBinary: false,
          mimeType: imageMime,
          imageDataUrl: `data:${imageMime};base64,${buf.toString('base64')}`,
          size: stat.size,
          mtimeMs: stat.mtimeMs
        }
      }

      const maxSize = 5 * 1024 * 1024
      if (stat.size > maxSize) {
        return {
          exists: true,
          path: absPath,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          error: `File is too large to preview (${(stat.size / (1024 * 1024)).toFixed(1)} MB).`
        }
      }
      const buf = await fs.readFile(absPath)
      // Simple binary detection (null bytes in first 8KB)
      const probeLen = Math.min(buf.length, 8192)
      let isBinary = false
      for (let i = 0; i < probeLen; i++) {
        if (buf[i] === 0) {
          isBinary = true
          break
        }
      }
      if (isBinary) {
        return {
          exists: true,
          path: absPath,
          isBinary: true,
          size: stat.size,
          mtimeMs: stat.mtimeMs
        }
      }
      return {
        exists: true,
        path: absPath,
        content: buf.toString('utf-8'),
        isBinary: false,
        size: stat.size,
        mtimeMs: stat.mtimeMs
      }
    } catch (err) {
      return { exists: false, path: absPath, error: (err as Error).message }
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.FILE_LIST_DIR,
    async (_evt, payload: { rootDir: string; subDir?: string }): Promise<DirectoryEntry[]> => {
      const base = resolve(payload.rootDir)
      const target = payload.subDir ? resolve(payload.subDir) : base
      if (!existsSync(target)) return []
      try {
        const dirents = await fs.readdir(target, { withFileTypes: true })
        const entries: DirectoryEntry[] = []
        for (const d of dirents) {
          if (d.name === '.git' || d.name === 'node_modules') continue
          const full = join(target, d.name)
          entries.push({
            name: d.name,
            path: full,
            relativePath: relative(base, full),
            isDirectory: d.isDirectory()
          })
        }
        return entries.sort((a, b) => {
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
          return a.name.localeCompare(b.name)
        })
      } catch {
        return []
      }
    }
  )

  // File & report watchers
  ipcMain.handle(IPC_CHANNELS.FILE_WATCH_REPORT, async (_evt, filePath: string) => {
    await fileWatchService.watchReport(filePath)
  })
  ipcMain.on(IPC_CHANNELS.FILE_UNWATCH_REPORT, (_evt, filePath: string) => {
    fileWatchService.unwatchReport(filePath)
  })
  ipcMain.on(IPC_CHANNELS.FILE_WATCH_TEXT, (_evt, filePath: string) => {
    fileWatchService.watchTextFile(filePath)
  })
  ipcMain.on(IPC_CHANNELS.FILE_UNWATCH_TEXT, (_evt, filePath: string) => {
    fileWatchService.unwatchTextFile(filePath)
  })

  // Git (strictly read-only)
  ipcMain.handle(IPC_CHANNELS.GIT_REPO_INFO, async (_evt, cwd: string) => {
    return getGitRepoInfo(cwd)
  })
  ipcMain.handle(
    IPC_CHANNELS.GIT_HISTORY,
    async (_evt, payload: { cwd: string; limit?: number }) => {
      return getGitHistory(payload.cwd, payload.limit)
    }
  )
  ipcMain.handle(
    IPC_CHANNELS.GIT_COMMIT_FILES,
    async (_evt, payload: { repoRoot: string; commitHash: string }) => {
      return getGitCommitFiles(payload.repoRoot, payload.commitHash)
    }
  )
  ipcMain.handle(IPC_CHANNELS.GIT_STATUS, async (_evt, cwd: string) => {
    return getGitWorkingTreeStatus(cwd)
  })
  ipcMain.handle(IPC_CHANNELS.GIT_DIFF, async (_evt, req: GitDiffRequest) => {
    return getGitDiff(req)
  })
}

// Harden all <webview> guests used for HTML report previews (PRD §06)
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    // Strip any preload scripts and enforce full sandbox isolation
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true

    if (params.partition !== REPORT_PARTITION) {
      event.preventDefault()
    }
  })

  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (navEvent, url) => {
      // Allow only cw-report:// local navigation inside report sandbox
      if (!url.startsWith('cw-report://') && !url.startsWith('about:')) {
        navEvent.preventDefault()
      }
    })
  }
})

app.whenReady().then(() => {
  store = new WorkspaceStore()
  reportSandbox = new ReportSandboxManager(() => mainWindow)
  reportSandbox.initialize()

  fileWatchService = new FileWatchService(
    (evt) => sendToRenderer(IPC_CHANNELS.FILE_REPORT_EVENT, evt),
    (filePath) => sendToRenderer(IPC_CHANNELS.FILE_TEXT_CHANGED, { filePath })
  )

  ptyManager = new PtySessionManager({
    onData: (sessionId, data) => sendToRenderer(IPC_CHANNELS.PTY_DATA, { sessionId, data }),
    onStatus: (sessionId, status, extra) =>
      sendToRenderer(IPC_CHANNELS.PTY_STATUS, { sessionId, status, ...extra }),
    onExit: (sessionId, exitCode) => sendToRenderer(IPC_CHANNELS.PTY_EXIT, { sessionId, exitCode }),
    onSessionLinked: (sessionId, claudeSessionId) =>
      sendToRenderer(IPC_CHANNELS.PTY_SESSION_LINKED, { sessionId, claudeSessionId })
  })

  registerIpcHandlers()
  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
})

app.on('before-quit', () => {
  ptyManager?.killAll()
  fileWatchService?.closeAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
