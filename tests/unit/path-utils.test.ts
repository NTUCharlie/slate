import { describe, expect, it } from 'vitest'
import {
  buildTabLabels,
  extractHtmlPathsFromLine,
  getShortDirName,
  normalizeComparePath
} from '../../src/shared/path-utils'

describe('extractHtmlPathsFromLine', () => {
  it('extracts relative report paths', () => {
    const res = extractHtmlPathsFromLine('Generated report at reports/summary.html successfully.')
    expect(res).toHaveLength(1)
    expect(res[0].candidatePath).toBe('reports/summary.html')
  })

  it('extracts paths with Chinese characters and spaces (quoted and unquoted)', () => {
    const quoted = extractHtmlPathsFromLine('Saved: "reports/收益 曲线 报告.html" (interactive)')
    expect(quoted).toHaveLength(1)
    expect(quoted[0].candidatePath).toBe('reports/收益 曲线 报告.html')

    const winAbs = extractHtmlPathsFromLine('Report ready -> D:\\Quant\\中文 目录\\equity curve.html')
    expect(winAbs).toHaveLength(1)
    expect(winAbs[0].candidatePath).toBe('D:\\Quant\\中文 目录\\equity curve.html')
  })

  it('extracts file:// URIs and markdown links', () => {
    const fileUri = extractHtmlPathsFromLine('Open file:///Users/demo/reports/backtest.html now')
    expect(fileUri).toHaveLength(1)
    expect(fileUri[0].candidatePath).toBe('/Users/demo/reports/backtest.html')

    const md = extractHtmlPathsFromLine('See [Equity Curve](out/equity.htm) for details')
    expect(md).toHaveLength(1)
    expect(md[0].candidatePath).toBe('out/equity.htm')
  })

  it('ignores external http/https URLs and inline HTML tags', () => {
    expect(extractHtmlPathsFromLine('Visit https://example.com/docs/index.html')).toHaveLength(0)
    expect(extractHtmlPathsFromLine('<div class="report.html">Hello</div>')).toHaveLength(0)
  })
})

describe('buildTabLabels', () => {
  it('disambiguates duplicate summary.html filenames by parent directory (PRD §04)', () => {
    const labels = buildTabLabels([
      { id: 't1', type: 'html', filePath: '/quant/run1/summary.html' },
      { id: 't2', type: 'html', filePath: '/quant/run2/summary.html' },
      { id: 't3', type: 'html', filePath: '/quant/run1/equity.html' },
      { id: 't4', type: 'file', filePath: '/quant/run1/summary.html' }
    ])
    expect(labels.t1).toBe('run1/summary.html')
    expect(labels.t2).toBe('run2/summary.html')
    expect(labels.t3).toBe('equity.html')
    // File source tab is distinct from HTML preview tab
    expect(labels.t4).toBe('summary.html')
  })
})

describe('path helpers', () => {
  it('handles Windows and POSIX paths cleanly', () => {
    expect(getShortDirName('D:\\Quant\\Backtest\\')).toBe('Backtest')
    expect(getShortDirName('/Users/alice/projects/quant')).toBe('quant')
    expect(normalizeComparePath('D:\\Quant\\A.html')).toBe('d:/quant/a.html')
  })
})
