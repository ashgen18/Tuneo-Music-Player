/**
 * Shared drag-and-drop list, used by both the queue drawer and playlist detail.
 *
 * dnd-kit is configured with a keyboard sensor and live-region announcements,
 * so reordering works without a pointer — which is the part of drag-and-drop
 * that is usually missing.
 */

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { HTMLAttributes, ReactNode } from 'react'

/** Spread onto whichever element should start the drag. */
export type DragHandleProps = HTMLAttributes<HTMLElement> & {
  ref: (node: HTMLElement | null) => void
}

export interface SortableRenderContext {
  handleProps: DragHandleProps
  isDragging: boolean
}

export interface SortableListProps {
  /** Must be unique. For queues that can repeat a track, combine id and index. */
  ids: string[]
  onReorder: (from: number, to: number) => void
  children: (id: string, index: number, context: SortableRenderContext) => ReactNode
  /** Human-readable name for a row, used in drag announcements. */
  describe?: (id: string, index: number) => string
  className?: string
}

export function SortableList({ ids, onReorder, children, describe, className }: SortableListProps) {
  const sensors = useSensors(
    // A small distance threshold keeps a click on a row from being read as a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const nameOf = (id: string) => {
    const index = ids.indexOf(id)
    return describe ? describe(id, index) : `item ${index + 1}`
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(String(active.id))}. Use the arrow keys to move it, space to drop.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(String(active.id))} is now at position ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped ${nameOf(String(active.id))} at position ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.`
        : `Dropped ${nameOf(String(active.id))}.`,
    onDragCancel: ({ active }) => `Move cancelled. ${nameOf(String(active.id))} returned.`,
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from === -1 || to === -1) return
    onReorder(from, to)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={handleDragEnd}
      accessibility={{ announcements }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className={className}>
          {ids.map((id, index) => (
            <SortableItem key={id} id={id}>
              {(context) => children(id, index, context)}
            </SortableItem>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

function SortableItem({
  id,
  children,
}: {
  id: string
  children: (context: SortableRenderContext) => ReactNode
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        // Lift the dragged row above its siblings without a portal.
        zIndex: isDragging ? 10 : undefined,
        position: isDragging ? 'relative' : undefined,
      }}
      className={isDragging ? 'opacity-90' : undefined}
    >
      {children({
        handleProps: {
          ...attributes,
          ...listeners,
          ref: setActivatorNodeRef,
        } as DragHandleProps,
        isDragging,
      })}
    </li>
  )
}
