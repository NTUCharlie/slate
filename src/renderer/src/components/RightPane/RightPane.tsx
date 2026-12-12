import React, { useMemo } from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  FileCode2,
  GitCommitHorizontal,
  GitCompare,
  Globe,
  Image as ImageIcon,
  PanelRightClose,
  X
} from 'lucide-react'
import type { SessionRecord, TabDescriptor } from '../../../../shared/types'
import { buildTabLabels, isImageFilePath } from '../../../../shared/path-utils'
import { useWorkspaceStore } from '../../store/workspaceStore'
import { TRANSLATIONS } from '../../i18n/translations'
import { AddTabMenu } from './AddTabMenu'
import { HtmlPreviewTab } from '../viewers/HtmlPreviewTab'
import { FileViewerTab } from '../viewers/FileViewerTab'
import { GitHistoryTab } from '../viewers/GitHistoryTab'
import { GitDiffTab } from '../viewers/GitDiffTab'

interface SortableTabProps {
  tab: TabDescriptor
  label: string
  tooltip: string
  isActive: boolean
  onSelect: () => void
  onClose: () => void
}

const SortableTab: React.FC<SortableTabProps> = ({
  tab,
  label,
  tooltip,
  isActive,
  onSelect,
  onClose
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tab.id
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1
  }

  const icon =
    tab.type === 'html' ? (
      <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
    ) : tab.type === 'file' ? (
      isImageFilePath(tab.filePath) ? (
        <ImageIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
      ) : (
        <FileCode2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      )
    ) : tab.type === 'git-history' ? (
      <GitCommitHorizontal className="w-3.5 h-3.5 text-purple-400 shrink-0" />
    ) : (
      <GitCompare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
    )

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      title={tooltip}
      className={`group flex items-center gap-1.5 h-8 px-2.5 rounded-t-md text-xs border-t border-x cursor-pointer select-none max-w-[200px] shrink-0 transition-colors ${
        isActive
          ? 'bg-[#111318] border-[#32394a] text-[#e6e9ef] font-medium'
          : 'bg-transparent border-transparent text-[#98a2b3] hover:bg-[#1d212b] hover:text-[#e6e9ef]'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="ml-0.5 p-0.5 rounded hover:bg-[#32394a] text-[#667085] hover:text-[#e6e9ef] opacity-60 group-hover:opacity-100 cursor-pointer"
        aria-label="Close tab"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  )
}

interface RightPaneProps {
  width: number
}

export const RightPane: React.FC<RightPaneProps> = ({ width }) => {
  const locale = useWorkspaceStore((s) => s.locale)
  const sessionOrder = useWorkspaceStore((s) => s.sessionOrder)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const activeSessionId = useWorkspaceStore((s) => s.activeSessionId)
  const selectTab = useWorkspaceStore((s) => s.selectTab)
  const closeTab = useWorkspaceStore((s) => s.closeTab)
  const reorderTabs = useWorkspaceStore((s) => s.reorderTabs)
  const toggleRightPane = useWorkspaceStore((s) => s.toggleRightPane)

  const t = TRANSLATIONS[locale]
  const activeSession: SessionRecord | null = activeSessionId ? sessions[activeSessionId] : null

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 }
    })
  )

  const tabLabels = useMemo(() => {
    if (!activeSession) return {}
    return buildTabLabels(
      activeSession.tabs.map((tab) => {
        if (tab.type === 'html' || tab.type === 'file') {
          return { id: tab.id, type: tab.type, filePath: tab.filePath }
        }
        if (tab.type === 'git-history') {
          return { id: tab.id, type: tab.type, label: t.tabTypes['git-history'] }
        }
        const commitLabel =
          tab.mode === 'commit' && tab.commitHash
            ? `Diff · ${tab.commitHash.slice(0, 7)}`
            : t.tabTypes['git-diff']
        return { id: tab.id, type: tab.type, label: commitLabel }
      })
    )
  }, [activeSession, t.tabTypes])

  if (!activeSession || activeSession.layout.rightPaneCollapsed) {
    // Still render mounted HTML webviews hidden so interactive filter/scroll state survives collapse & switches!
    return (
      <div className="hidden" aria-hidden="true">
        {sessionOrder.map((sid) => {
          const s = sessions[sid]
          if (!s) return null
          return s.tabs
            .filter((tab) => tab.type === 'html')
            .map((tab) => (
              <HtmlPreviewTab
                key={`${sid}:${tab.id}`}
                sessionId={sid}
                tab={tab}
                isVisible={false}
              />
            ))
        })}
      </div>
    )
  }

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = activeSession.tabs.findIndex((tb) => tb.id === active.id)
    const newIdx = activeSession.tabs.findIndex((tb) => tb.id === over.id)
    if (oldIdx !== -1 && newIdx !== -1) {
      reorderTabs(activeSession.id, oldIdx, newIdx)
    }
  }

  return (
    <section
      style={{ width }}
      className="shrink-0 h-full bg-[#111318] border-l border-[#252a36] flex flex-col overflow-hidden"
      data-testid="right-pane"
    >
      {/* Tab bar */}
      <div className="h-11 shrink-0 px-2 pt-2 bg-[#161920] border-b border-[#252a36] flex items-end justify-between gap-1.5">
        <div className="flex items-end gap-1 overflow-x-auto min-w-0 flex-1 no-scrollbar">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={activeSession.tabs.map((tb) => tb.id)}
              strategy={horizontalListSortingStrategy}
            >
              {activeSession.tabs.map((tab) => {
                const label = tabLabels[tab.id] || tab.type
                const tooltip =
                  tab.type === 'html' || tab.type === 'file'
                    ? tab.filePath
                    : tab.type === 'git-diff' && tab.mode === 'commit' && tab.commitHash
                      ? `${tab.commitHash.slice(0, 7)} — ${tab.commitSubject || ''}`
                      : tab.repoRoot
                return (
                  <SortableTab
                    key={tab.id}
                    tab={tab}
                    label={label}
                    tooltip={tooltip}
                    isActive={tab.id === activeSession.activeTabId}
                    onSelect={() => selectTab(activeSession.id, tab.id)}
                    onClose={() => closeTab(activeSession.id, tab.id)}
                  />
                )
              })}
            </SortableContext>
          </DndContext>
        </div>

        <div className="flex items-center gap-0.5 pb-1 shrink-0">
          <AddTabMenu session={activeSession} />
          <button
            type="button"
            onClick={() => toggleRightPane(activeSession.id, true)}
            className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[#252b38] text-[#98a2b3] hover:text-[#e6e9ef] transition-colors cursor-pointer"
            title={t.collapseRightPane}
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tab viewports — all sessions' tabs kept mounted/hidden so switching is instantaneous & preserves state */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {sessionOrder.map((sid) => {
          const s = sessions[sid]
          if (!s) return null
          return s.tabs.map((tab) => {
            const isVisible = sid === activeSession.id && tab.id === activeSession.activeTabId
            if (tab.type === 'html') {
              return (
                <HtmlPreviewTab
                  key={`${sid}:${tab.id}`}
                  sessionId={sid}
                  tab={tab}
                  isVisible={isVisible}
                />
              )
            }
            if (tab.type === 'file') {
              return (
                <FileViewerTab
                  key={`${sid}:${tab.id}`}
                  sessionId={sid}
                  tab={tab}
                  isVisible={isVisible}
                />
              )
            }
            if (tab.type === 'git-history') {
              return (
                <GitHistoryTab
                  key={`${sid}:${tab.id}`}
                  session={s}
                  tab={tab}
                  isVisible={isVisible}
                />
              )
            }
            return (
              <GitDiffTab
                key={`${sid}:${tab.id}`}
                session={s}
                tab={tab}
                isVisible={isVisible}
              />
            )
          })
        })}
      </div>
    </section>
  )
}
