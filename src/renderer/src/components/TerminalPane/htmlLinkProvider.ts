import type { IBufferRange, ILink, ILinkProvider, Terminal } from '@xterm/xterm'
import { extractHtmlPathsFromLine } from '../../../../shared/path-utils'

export interface LinkHoverInfo {
  candidatePath: string
  x: number
  y: number
}

interface CharCoord {
  x: number // 1-based column
  y: number // 1-based buffer row
  width: number
}

/**
 * Custom xterm.js ILinkProvider that:
 * 1. Stitches soft-wrapped rows into a single logical line (Checklist #13)
 * 2. Maps UTF-16 string indices accurately across CJK double-width cells (Checklist #03, #13)
 * 3. Fires click only when not drag-selecting text, and surfaces hover coordinates for tooltip
 */
export function createHtmlReportLinkProvider(
  terminal: Terminal,
  handlers: {
    onActivate: (candidatePath: string) => void
    onHover: (info: LinkHoverInfo | null) => void
  }
): ILinkProvider {
  return {
    provideLinks(bufferLineNumber: number, callback: (links: ILink[] | undefined) => void): void {
      const buffer = terminal.buffer.active
      const targetLine = buffer.getLine(bufferLineNumber - 1)
      if (!targetLine) {
        callback(undefined)
        return
      }

      // Walk backwards to find first row of logical line
      let startRow = bufferLineNumber - 1
      while (startRow > 0) {
        const line = buffer.getLine(startRow)
        if (!line || !line.isWrapped) break
        startRow--
      }

      // Walk forwards to find last row of logical line
      let endRow = bufferLineNumber - 1
      while (endRow + 1 < buffer.length) {
        const nextLine = buffer.getLine(endRow + 1)
        if (!nextLine || !nextLine.isWrapped) break
        endRow++
      }

      // Build logical string and charIndex -> (col, row) map respecting CJK double-width cells
      let logicalText = ''
      const coords: CharCoord[] = []
      const cell = buffer.getNullCell()

      for (let row = startRow; row <= endRow; row++) {
        const line = buffer.getLine(row)
        if (!line) continue
        // Trim trailing empty cells only on the final row of the logical line
        const isLast = row === endRow
        const translated = line.translateToString(isLast)
        const maxCols = line.length

        let col = 0
        let strIdx = 0
        while (col < maxCols && strIdx < translated.length) {
          line.getCell(col, cell)
          const width = cell.getWidth()
          if (width === 0) {
            col++
            continue
          }
          const ch = cell.getChars() || ' '
          logicalText += ch
          for (let k = 0; k < ch.length; k++) {
            coords.push({ x: col + 1, y: row + 1, width })
          }
          strIdx += ch.length
          col += Math.max(1, width)
        }
      }

      const matches = extractHtmlPathsFromLine(logicalText)
      if (matches.length === 0) {
        callback(undefined)
        return
      }

      const links: ILink[] = []
      for (const m of matches) {
        const startCoord = coords[m.startIndex]
        const endCoord = coords[Math.min(m.endIndex - 1, coords.length - 1)]
        if (!startCoord || !endCoord) continue

        // Only emit links that intersect the queried bufferLineNumber
        if (bufferLineNumber < startCoord.y || bufferLineNumber > endCoord.y) {
          continue
        }

        const range: IBufferRange = {
          start: { x: startCoord.x, y: startCoord.y },
          end: { x: endCoord.x + Math.max(0, endCoord.width - 1), y: endCoord.y }
        }

        links.push({
          range,
          text: m.rawText,
          decorations: {
            pointerCursor: true,
            underline: true
          },
          activate(event: MouseEvent) {
            // Dragging selects text without opening (PRD §03, Checklist #13)
            if (terminal.hasSelection()) return
            event.preventDefault()
            handlers.onHover(null)
            handlers.onActivate(m.candidatePath)
          },
          hover(event: MouseEvent) {
            handlers.onHover({
              candidatePath: m.candidatePath,
              x: event.clientX,
              y: event.clientY
            })
          },
          leave() {
            handlers.onHover(null)
          }
        })
      }

      callback(links.length > 0 ? links : undefined)
    }
  }
}
