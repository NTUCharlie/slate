import React, { useMemo } from 'react'

interface ParsedDiffLine {
  type: 'header' | 'hunk' | 'add' | 'del' | 'context'
  oldLine: number | null
  newLine: number | null
  text: string
}

function parseUnifiedDiff(diffText: string): ParsedDiffLine[] {
  if (!diffText) return []
  const lines = diffText.split(/\r?\n/)
  const parsed: ParsedDiffLine[] = []
  let oldNum = 0
  let newNum = 0

  for (const line of lines) {
    if (
      line.startsWith('diff --git ') ||
      line.startsWith('index ') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      line.startsWith('new file mode') ||
      line.startsWith('deleted file mode') ||
      line.startsWith('rename ')
    ) {
      parsed.push({ type: 'header', oldLine: null, newLine: null, text: line })
      continue
    }

    if (line.startsWith('@@')) {
      const m = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
      if (m) {
        oldNum = Number(m[1])
        newNum = Number(m[2])
      }
      parsed.push({ type: 'hunk', oldLine: null, newLine: null, text: line })
      continue
    }

    if (line.startsWith('+')) {
      parsed.push({ type: 'add', oldLine: null, newLine: newNum++, text: line })
    } else if (line.startsWith('-')) {
      parsed.push({ type: 'del', oldLine: oldNum++, newLine: null, text: line })
    } else {
      parsed.push({
        type: 'context',
        oldLine: oldNum > 0 ? oldNum++ : null,
        newLine: newNum > 0 ? newNum++ : null,
        text: line
      })
    }
  }

  return parsed
}

interface DiffViewerProps {
  diff: string
  emptyMessage: string
}

export const DiffViewer: React.FC<DiffViewerProps> = ({ diff, emptyMessage }) => {
  const rows = useMemo(() => parseUnifiedDiff(diff), [diff])

  if (!diff.trim() || rows.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-[#667085]">{emptyMessage}</div>
    )
  }

  return (
    <div className="h-full w-full overflow-auto font-mono text-[12px] leading-5 select-text bg-[#111318]">
      <table className="w-full border-collapse">
        <tbody>
          {rows.map((row, idx) => {
            const bgClass =
              row.type === 'add'
                ? 'bg-emerald-500/12 text-emerald-200'
                : row.type === 'del'
                  ? 'bg-red-500/12 text-red-200'
                  : row.type === 'hunk'
                    ? 'bg-[#639bff]/10 text-[#93c5fd]'
                    : row.type === 'header'
                      ? 'bg-[#161920] text-[#98a2b3] font-semibold'
                      : 'text-[#cbd5e1]'

            return (
              <tr key={idx} className={bgClass}>
                <td className="w-10 px-2 text-right text-[11px] text-[#667085] select-none border-r border-[#252a36]/60 align-top">
                  {row.oldLine ?? ''}
                </td>
                <td className="w-10 px-2 text-right text-[11px] text-[#667085] select-none border-r border-[#252a36]/60 align-top">
                  {row.newLine ?? ''}
                </td>
                <td className="px-3 whitespace-pre break-all">{row.text}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
