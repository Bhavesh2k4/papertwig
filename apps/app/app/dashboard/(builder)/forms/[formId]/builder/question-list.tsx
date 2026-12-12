"use client";

import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { FormDefinition, FormProblem, Question } from "@papertwig/core";
import {
  addQuestion,
  type BuilderType,
  deleteQuestion,
  duplicateQuestion,
  moveQuestion,
  TYPE_NAMES,
} from "@papertwig/core/form-edit";
import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { cn } from "@papertwig/ui/lib/utils";
import { GitBranchIcon, GripVerticalIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { AddQuestion } from "./add-question";
import type { Edit, Selection } from "./builder";
import { problemsFor } from "./problems";
import { ConfirmDelete, RowMenu } from "./row-menu";
import { TYPE_ICONS } from "./type-icons";

type Props = {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  problems: FormProblem[];
};

/** Adds a question after the selected one (at the end when none is) and selects it. */
export function useAddQuestion(
  draft: FormDefinition,
  edit: Edit,
  selected: Selection,
  onSelect: (s: Selection) => void,
) {
  return (type: BuilderType) => {
    const after =
      selected?.kind === "question" ? draft.questions.findIndex((q) => q.id === selected.id) : -1;
    let id = "";
    edit((d) => {
      const r = addQuestion(d, type, after >= 0 ? after : undefined);
      id = r.id;
      return r.def;
    });
    if (id) onSelect({ kind: "question", id });
  };
}

// Questions in order (builder refresh): number, type icon and title per row; Duplicate and
// Delete in a ⋯ menu shown on hover or when the row is selected. Drag a row by its handle,
// or focus the handle and press Space, the arrow keys and Space again (dnd-kit's keyboard
// sensor); a live region says where it went.
export function QuestionList({ draft, edit, selected, onSelect, problems }: Props) {
  const [deleting, setDeleting] = useState<Question | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = draft.questions.map((q) => q.id);
  const name = (id: string | number) => {
    const i = ids.indexOf(String(id));
    return `question ${i + 1}, ${draft.questions[i]?.label ?? ""}`;
  };
  const position = (id: string | number | undefined) =>
    id === undefined ? "" : `position ${ids.indexOf(String(id)) + 1} of ${ids.length}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${name(active.id)} is over ${position(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${name(active.id)} at ${position(over.id)}.` : `Dropped ${name(active.id)}.`,
    onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    edit((d) => moveQuestion(d, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };
  const add = useAddQuestion(draft, edit, selected, onSelect);
  const full = draft.questions.length >= FORM_LIMITS.questions;

  return (
    <div className="grid gap-2">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Questions
      </h2>
      {draft.questions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input p-3 text-sm text-muted-foreground">
          No questions yet. Add one to start.
        </p>
      ) : (
        <DndContext
          id="question-order"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "To move this question, press Space. Use the up and down arrow keys to move it, Space to drop it here, or Escape to cancel.",
            },
          }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol className="grid gap-0.5" aria-label="Questions in order">
              {draft.questions.map((q, i) => (
                <Row
                  key={q.id}
                  question={q}
                  index={i}
                  selected={selected?.kind === "question" && selected.id === q.id}
                  problems={problemsFor(problems, i).length}
                  onSelect={() => onSelect({ kind: "question", id: q.id })}
                  onDuplicate={
                    full
                      ? undefined
                      : () => {
                          let copy = "";
                          edit((d) => {
                            const r = duplicateQuestion(d, q.id);
                            copy = r.id;
                            return r.def;
                          });
                          if (copy) onSelect({ kind: "question", id: copy });
                        }
                  }
                  onDelete={() => setDeleting(q)}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <AddQuestion onAdd={add} disabled={full} />
      {full ? (
        <p className="px-1 text-xs text-muted-foreground">
          A form holds up to {FORM_LIMITS.questions} questions.
        </p>
      ) : null}
      <ConfirmDelete
        open={deleting !== null}
        title="Delete this question?"
        description={`“${deleting?.label ?? ""}” goes, with any rule, condition or recall that uses its answer.`}
        action="Delete question"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            const gone = deleting.id;
            edit((d) => deleteQuestion(d, gone));
            if (selected?.id === gone) onSelect(null);
          }
          setDeleting(null);
        }}
      />
    </div>
  );
}

function Row({
  question: q,
  index,
  selected,
  problems,
  onSelect,
  onDuplicate,
  onDelete,
}: {
  question: Question;
  index: number;
  selected: boolean;
  problems: number;
  onSelect: () => void;
  onDuplicate: (() => void) | undefined;
  onDelete: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: q.id });
  const hasLogic = q.showIf !== undefined || (q.rules?.length ?? 0) > 0;
  const Icon = TYPE_ICONS[q.type];
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-selected={selected || undefined}
      className={cn(
        "group flex items-center gap-0.5 rounded-lg pr-1 hover:bg-muted data-selected:bg-tool-soft",
        isDragging && "relative z-10 bg-card shadow-hard-sm",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move question ${index + 1}, ${q.label}`}
        className="grid h-9 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 group-data-selected:opacity-100 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing pointer-coarse:opacity-100"
      >
        <GripVerticalIcon aria-hidden className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        aria-label={[
          `Question ${index + 1}, ${TYPE_NAMES[q.type]}: ${q.label}`,
          hasLogic ? "has logic" : "",
          problems > 0 ? (problems === 1 ? "1 problem" : `${problems} problems`) : "",
        ]
          .filter(Boolean)
          .join(", ")}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {index + 1}
        </span>
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-tool-soft text-tool-ink">
          <Icon aria-hidden className="size-3.5" />
        </span>
        <span className="truncate font-medium">{q.label || "Untitled"}</span>
        {hasLogic ? (
          <GitBranchIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        ) : null}
        {problems > 0 ? (
          <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0 text-destructive" />
        ) : null}
      </button>
      <RowMenu
        label={`Question ${index + 1} actions`}
        items={[
          { label: "Duplicate", onClick: onDuplicate },
          { label: "Delete", onClick: onDelete, destructive: true },
        ]}
      />
    </li>
  );
}
