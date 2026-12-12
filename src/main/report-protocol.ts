import { protocol, session, type BrowserWindow } from 'electron'
import { promises as fs, existsSync } from 'fs'
import { dirname, extname, normalize, resolve } from 'path'
import { IPC_CHANNELS } from '../shared/ipc'

export const REPORT_PROTOCOL_SCHEME = 'cw-report'
export const REPORT_PARTITION = 'cw-report-sandbox'

interface RegisteredTab {
  tabId: string
  sessionId: string
  htmlPath: string
  baseDir: string
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
}

export class ReportSandboxManager {
  private readonly tabs = new Map<string, RegisteredTab>()
  private readonly webContentsToTab = new Map<number, string>()
  private getMainWindow: () => BrowserWindow | null

  constructor(getMainWindow: () => BrowserWindow | null) {
    this.getMainWindow = getMainWindow
  }

  registerTab(tabId: string, sessionId: string, htmlPath: string): string {
    const absPath = resolve(htmlPath)
    this.tabs.set(tabId, {
      tabId,
      sessionId,
      htmlPath: absPath,
      baseDir: dirname(absPath)
    })
    const fileName = absPath.split(/[\\/]/).pop() || 'index.html'
    return `${REPORT_PROTOCOL_SCHEME}://${encodeURIComponent(tabId)}/${encodeURIComponent(fileName)}`
  }

  unregisterTab(tabId: string): void {
    this.tabs.delete(tabId)
  }

  bindWebContents(webContentsId: number, tabId: string): void {
    this.webContentsToTab.set(webContentsId, tabId)
  }

  /**
   * Must be called before app.whenReady()
   */
  static registerSchemePrivileges(): void {
    protocol.registerSchemesAsPrivileged([
      {
        scheme: REPORT_PROTOCOL_SCHEME,
        privileges: {
          standard: true,
          secure: true,
          supportFetchAPI: true,
          corsEnabled: true
        }
      }
    ])
  }

  /**
   * Call after app.whenReady(). Sets up isolated partition protocol handler and blocks external HTTP(S).
   */
  initialize(): void {
    const reportSession = session.fromPartition(REPORT_PARTITION, { cache: false })

    // Serve local report files & relative local assets over cw-report://<tabId>/<relPath>
    reportSession.protocol.handle(REPORT_PROTOCOL_SCHEME, async (request) => {
      try {
        const url = new URL(request.url)
        const tabId = decodeURIComponent(url.hostname)
        const reg = this.tabs.get(tabId)
        if (!reg) {
          return new Response('Report tab not registered', { status: 404 })
        }

        const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
        const targetPath = normalize(resolve(reg.baseDir, relPath))

        if (!existsSync(targetPath)) {
          return new Response(`File not found: ${relPath}`, { status: 404 })
        }

        const data = await fs.readFile(targetPath)
        const ext = extname(targetPath).toLowerCase()
        const contentType = MIME_TYPES[ext] || 'application/octet-stream'

        return new Response(data, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'no-store'
          }
        })
      } catch (err) {
        return new Response(`Failed to load report resource: ${(err as Error).message}`, {
          status: 500
        })
      }
    })

    // Restrict external network access by default (PRD §06)
    reportSession.webRequest.onBeforeRequest((details, callback) => {
      const url = details.url
      if (
        url.startsWith(`${REPORT_PROTOCOL_SCHEME}://`) ||
        url.startsWith('data:') ||
        url.startsWith('blob:') ||
        url.startsWith('about:')
      ) {
        callback({ cancel: false })
        return
      }

      // Block external HTTP(S) / WS requests and notify renderer
      let host = url
      try {
        host = new URL(url).host || url
      } catch {
        // keep raw url
      }

      // Identify which tab made the request via referrer or webContentsId
      let tabId = details.webContentsId ? this.webContentsToTab.get(details.webContentsId) : undefined
      if (!tabId && details.referrer) {
        try {
          const refUrl = new URL(details.referrer)
          if (refUrl.protocol === `${REPORT_PROTOCOL_SCHEME}:`) {
            tabId = decodeURIComponent(refUrl.hostname)
          }
        } catch {
          // ignore
        }
      }

      const reg = tabId ? this.tabs.get(tabId) : undefined
      if (reg) {
        const win = this.getMainWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.REPORT_NETWORK_BLOCKED, {
            tabId: reg.tabId,
            sessionId: reg.sessionId,
            url,
            host
          })
        }
      }

      callback({ cancel: true })
    })
  }
}
