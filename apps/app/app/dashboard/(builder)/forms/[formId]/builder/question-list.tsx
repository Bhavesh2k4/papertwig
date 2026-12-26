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
import { questionGoes } from "./delete-words";
import { problemsFor } from "./problems";
import { ConfirmDelete, RowMenu } from "./row-menu";
import { TYPE_ICONS, typeTile } from "./type-icons";
import { WelcomeRow } from "./welcome-row";

type Props = {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  problems: FormProblem[];
};

/** Adds a question at `at`, else after the selected one (at the end when none is), and selects it. */
export function useAddQuestion(
  draft: FormDefinition,
  edit: Edit,
  selected: Selection,
  onSelect: (s: Selection) => void,
) {
  return (type: BuilderType, place?: number) => {
    const after =
      selected?.kind === "question" ? draft.questions.findIndex((q) => q.id === selected.id) : -1;
    let id = "";
    edit((d) => {
      const r = addQuestion(
        d,
        type,
        place !== undefined ? place - 1 : after >= 0 ? after : undefined,
      );
      id = r.id;
      return r.def;
    });
    if (id) onSelect({ kind: "question", id });
  };
}

// Questions in order (owner's builder mockups): number, type tile and title per row;
// Duplicate and Delete in a ⋯ menu shown on hover or when the row is selected. The number
// turns into a drag handle on hover or focus. Drag a row by it,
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
    <div>
      <div className="sticky top-0 z-10 flex h-12 items-center gap-2 bg-card pr-2.5 pl-4">
        <h2 className="text-[0.8125rem] font-semibold">Questions</h2>
        <span className="text-xs text-subtle-foreground tabular-nums">
          {draft.questions.length}
        </span>
        <AddQuestion
          onAdd={add}
          anonymous={draft.settings?.anonymous ?? false}
          disabled={full}
          variant="header"
        />
      </div>
      <div className="px-2 pt-px pb-2">
        <WelcomeRow draft={draft} edit={edit} selected={selected} onSelect={onSelect} />
        {draft.questions.length === 0 ? (
          <p className="px-2 py-2 text-[0.8125rem] text-subtle-foreground">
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
              <ol className="flex flex-col gap-px" aria-label="Questions in order">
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
        {full ? (
          <p className="px-2 pt-2 text-xs text-subtle-foreground">
            A form holds up to {FORM_LIMITS.questions} questions.
          </p>
        ) : null}
      </div>
      <ConfirmDelete
        open={deleting !== null}
        title="Delete this question?"
        description={deleting ? questionGoes(draft, deleting) : ""}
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
        "group flex h-10 items-center gap-2.5 rounded-lg pr-2 pl-2.5 text-[0.8125rem] text-foreground/85 hover:bg-muted data-selected:bg-muted data-selected:font-semibold data-selected:text-foreground data-selected:ring-1 data-selected:ring-border",
        isDragging && "relative z-10 bg-card shadow-lift",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        onClick={onSelect}
        aria-label={`Move question ${index + 1}, ${q.label}`}
        className="group/grip relative grid h-7 w-4 shrink-0 cursor-grab touch-none place-items-center rounded text-xs font-normal text-subtle-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      >
        <span className="group-hover:opacity-0 group-focus-visible/grip:opacity-0">
          {index + 1}
        </span>
        <GripVerticalIcon
          aria-hidden
          className="absolute size-3.5 opacity-0 group-hover:opacity-100 group-focus-visible/grip:opacity-100"
        />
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
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            "grid size-[22px] shrink-0 place-items-center rounded-md text-foreground/85",
            typeTile(q.type),
          )}
        >
          <Icon aria-hidden className="size-[13px]" strokeWidth={2} />
        </span>
        <span className="truncate">{q.label || "Untitled"}</span>
        {hasLogic ? (
          <GitBranchIcon aria-hidden className="size-3.5 shrink-0 text-subtle-foreground" />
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
