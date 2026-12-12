import { describe, expect, it } from 'vitest'
import { existsSync, promises as fs } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { getImageMimeType, isImageFilePath } from '../../src/shared/path-utils'
import { WorkspaceStore, createDefaultState, getSlateStatePath } from '../../src/main/workspace-store'

describe('v1.3 image file detection', () => {
  it('recognizes common image extensions case-insensitively', () => {
    expect(isImageFilePath('/charts/equity.png')).toBe(true)
    expect(isImageFilePath('D:\\Quant\\plot.JPG')).toBe(true)
    expect(isImageFilePath('diagram.svg')).toBe(true)
    expect(getImageMimeType('photo.webp')).toBe('image/webp')
    expect(getImageMimeType('anim.gif')).toBe('image/gif')
    expect(getImageMimeType('modern.avif')).toBe('image/avif')
  })

  it('does not treat code or HTML files as images', () => {
    expect(isImageFilePath('report.html')).toBe(false)
    expect(isImageFilePath('strategy.py')).toBe(false)
    expect(isImageFilePath('Makefile')).toBe(false)
  })
})

describe('v1.3 ~/.slate/sessions.json persistence and migration', () => {
  it('saves and reloads sessions with claudeSessionId under ~/.slate/sessions.json', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'slate-cfg-'))
    const prevEnv = process.env.SLATE_CONFIG_DIR
    process.env.SLATE_CONFIG_DIR = dir
    try {
      expect(getSlateStatePath()).toBe(join(dir, 'sessions.json'))

      const store = new WorkspaceStore(getSlateStatePath(), null)
      const state = createDefaultState()
      state.sessionOrder = ['s1']
      state.activeSessionId = 's1'
      state.sessions.s1 = {
        id: 's1',
        claudeSessionId: '11111111-2222-3333-4444-555555555555',
        title: 'Basket comparison',
        isCustomTitle: true,
        cwd: 'D:\\Quant',
        preferredMode: 'native',
        layout: { sidebarWidth: 260, rightPaneRatio: 0.45, rightPaneCollapsed: false },
        tabs: [{ id: 't1', type: 'file', filePath: 'D:\\Quant\\equity.png' }],
        activeTabId: 't1',
        createdAt: 1000,
        lastActiveAt: 2000
      }

      await store.save(state)
      expect(existsSync(join(dir, 'sessions.json'))).toBe(true)

      const reloaded = await store.load()
      expect(reloaded.sessionOrder).toEqual(['s1'])
      expect(reloaded.sessions.s1.claudeSessionId).toBe('11111111-2222-3333-4444-555555555555')
      expect(reloaded.sessions.s1.tabs).toHaveLength(1)
    } finally {
      if (prevEnv === undefined) delete process.env.SLATE_CONFIG_DIR
      else process.env.SLATE_CONFIG_DIR = prevEnv
      await fs.rm(dir, { recursive: true, force: true })
    }
  })

  it('migrates legacy workspace-state.json into ~/.slate/sessions.json automatically', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'slate-mig-'))
    try {
      const legacyPath = join(dir, 'legacy-workspace-state.json')
      const targetPath = join(dir, '.slate', 'sessions.json')

      const legacy = createDefaultState()
      legacy.sessionOrder = ['old-1']
      legacy.activeSessionId = 'old-1'
      legacy.sessions['old-1'] = {
        id: 'old-1',
        claudeSessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        title: 'Legacy task',
        isCustomTitle: true,
        cwd: '/tmp/project',
        preferredMode: 'native',
        layout: { sidebarWidth: 240, rightPaneRatio: 0.4, rightPaneCollapsed: true },
        tabs: [],
        activeTabId: null,
        createdAt: 100,
        lastActiveAt: 200
      }
      await fs.writeFile(legacyPath, JSON.stringify(legacy), 'utf-8')

      const store = new WorkspaceStore(targetPath, legacyPath)
      const loaded = await store.load()
      expect(loaded.sessions['old-1']?.claudeSessionId).toBe(
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
      )
      expect(existsSync(targetPath)).toBe(true)
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})
