export interface HtmlLinkMatch {
  rawText: string
  candidatePath: string
  startIndex: number
  endIndex: number
}

const HTML_EXT_REGEX = /\.html?$/i

/**
 * Extract recognizable local .html / .htm paths from a logical terminal line
 * (after unwrapping soft-wrapped xterm rows). Ignores inline HTML tags and http(s) URLs.
 */
export function extractHtmlPathsFromLine(line: string): HtmlLinkMatch[] {
  const matches: HtmlLinkMatch[] = []
  if (!line || !/\.html?/i.test(line)) {
    return matches
  }

  // Order matters: file:// URIs, quoted paths (can contain spaces + CJK),
  // markdown links [text](path.html), then unquoted Windows/POSIX/relative paths
  // (also allowing spaces inside path segments when followed by .html/.htm).
  const patterns: RegExp[] = [
    // 1. file:// URLs (with optional angle brackets or quotes)
    /file:\/\/\/[^\s"'<>|*?]+?\.html?(?=$|[\s"'<>),;\]])/gi,
    // 2. Quoted paths: "...", '...', `...`
    /(["'`])([^"'`\r\n]+?\.html?)\1/gi,
    // 3. Markdown links: [label](target.html)
    /\[[^\]\r\n]+\]\(([^)\r\n]+?\.html?)\)/gi,
    // 4. Unquoted Windows absolute paths (supports spaces & CJK up to .html)
    /(?:^|[\s([{:=>])([A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*[^\\/:*?"<>|\r\n]+?\.html?)(?=$|[\s)\]},;:'"`])/gi,
    // 5. Unquoted POSIX absolute or relative paths (no leading http(s)://)
    /(?:^|[\s([{:=>])((?:\/|\.\.?\/|[A-Za-z0-9_\u4e00-\u9fff.-]+(?:\/|\\))(?:[^\s"'<>|*?:\r\n]| (?=[^\s"'<>|*?:\r\n]*\.html?))*?\.html?)(?=$|[\s)\]},;:'"`])/gi,
    // 6. Bare filename with .html/.htm (e.g. summary.html or 报告.html)
    /(?:^|[\s([{:=>])([A-Za-z0-9_\u4e00-\u9fff.-]+\.html?)(?=$|[\s)\]},;:'"`])/gi
  ]

  const claimed: Array<[number, number]> = []

  // Pre-claim external http(s):// URLs and inline HTML tags so no sub-match leaks through
  const ignorePatterns = [/https?:\/\/[^\s"'<>)\]]+/gi, /<[a-zA-Z][^>\r\n]*>/g]
  for (const ignoreRe of ignorePatterns) {
    let im: RegExpExecArray | null
    while ((im = ignoreRe.exec(line)) !== null) {
      claimed.push([im.index, im.index + im[0].length])
    }
  }

  const isOverlapping = (start: number, end: number): boolean =>
    claimed.some(([s, e]) => start < e && end > s)

  for (let pIdx = 0; pIdx < patterns.length; pIdx++) {
    const regex = patterns[pIdx]
    let m: RegExpExecArray | null
    while ((m = regex.exec(line)) !== null) {
      let rawText: string
      let candidatePath: string
      let startIndex: number

      if (pIdx === 0) {
        rawText = m[0]
        candidatePath = decodeFileUri(rawText)
        startIndex = m.index
      } else if (pIdx === 1) {
        // Quoted path: highlight inner path
        candidatePath = m[2].trim()
        rawText = m[2]
        startIndex = m.index + 1
      } else if (pIdx === 2) {
        // Markdown link: highlight full [label](path)
        rawText = m[0]
        candidatePath = m[1].trim()
        startIndex = m.index
      } else {
        // Patterns 3, 4, 5 have a leading delimiter in m[0] before capture group 1
        candidatePath = m[1].trim()
        rawText = m[1]
        startIndex = m.index + m[0].indexOf(m[1])
      }

      const endIndex = startIndex + rawText.length

      // Exclude web URLs and HTML tags
      if (/^https?:\/\//i.test(candidatePath)) continue
      if (/^<[a-z!/]/i.test(candidatePath)) continue
      if (!HTML_EXT_REGEX.test(candidatePath)) continue
      // Avoid matching `file://` inner fragment again
      const prefixBefore = line.slice(Math.max(0, startIndex - 8), startIndex)
      if (/https?:\/\/$/i.test(prefixBefore) || /file:\/\/\/?$/i.test(prefixBefore)) continue

      if (isOverlapping(startIndex, endIndex)) continue
      claimed.push([startIndex, endIndex])
      matches.push({ rawText, candidatePath, startIndex, endIndex })
    }
  }

  return matches.sort((a, b) => a.startIndex - b.startIndex)
}

export function decodeFileUri(uri: string): string {
  let stripped = uri.replace(/^file:\/\//i, '')
  // Windows file:///D:/path -> D:/path
  if (/^\/[A-Za-z]:/.test(stripped)) {
    stripped = stripped.slice(1)
  }
  try {
    return decodeURIComponent(stripped)
  } catch {
    return stripped
  }
}

export function getShortDirName(dirPath: string): string {
  if (!dirPath) return ''
  const normalized = dirPath.replace(/[\\/]+$/, '')
  const parts = normalized.split(/[\\/]/)
  return parts[parts.length - 1] || dirPath
}

export function getBaseName(filePath: string): string {
  if (!filePath) return ''
  const normalized = filePath.replace(/[\\/]+$/, '')
  const parts = normalized.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

export function getParentDirName(filePath: string): string {
  if (!filePath) return ''
  const normalized = filePath.replace(/[\\/]+$/, '')
  const parts = normalized.split(/[\\/]/)
  if (parts.length < 2) return ''
  return parts[parts.length - 2] || ''
}

export function normalizeComparePath(filePath: string): string {
  const unified = filePath.replace(/\\/g, '/').replace(/\/+/g, '/')
  return /^[A-Za-z]:\//.test(unified) ? unified.toLowerCase() : unified
}

const IMAGE_MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif'
}

export function getImageMimeType(filePath: string): string | null {
  const lower = filePath.toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot === -1) return null
  return IMAGE_MIME_MAP[lower.slice(dot)] ?? null
}

export function isImageFilePath(filePath: string): boolean {
  return getImageMimeType(filePath) !== null
}

/**
 * Compute display labels for tabs, disambiguating duplicate basenames (e.g. two summary.html)
 * by prefixing with their parent directory name (PRD §04).
 */
export function buildTabLabels(
  tabs: Array<{ id: string; type: string; filePath?: string; label?: string }>
): Record<string, string> {
  const fileTabs = tabs.filter((t) => (t.type === 'html' || t.type === 'file') && t.filePath)
  const baseCounts = new Map<string, number>()

  for (const t of fileTabs) {
    const base = getBaseName(t.filePath!)
    const key = `${t.type}:${base.toLowerCase()}`
    baseCounts.set(key, (baseCounts.get(key) || 0) + 1)
  }

  const result: Record<string, string> = {}
  for (const t of tabs) {
    if ((t.type === 'html' || t.type === 'file') && t.filePath) {
      const base = getBaseName(t.filePath)
      const key = `${t.type}:${base.toLowerCase()}`
      if ((baseCounts.get(key) || 0) > 1) {
        const parent = getParentDirName(t.filePath)
        result[t.id] = parent ? `${parent}/${base}` : base
      } else {
        result[t.id] = base
      }
    } else if (t.label) {
      result[t.id] = t.label
    }
  }
  return result
}
