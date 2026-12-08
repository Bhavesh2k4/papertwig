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
  BUILDER_TYPES,
  deleteQuestion,
  duplicateQuestion,
  moveQuestion,
  TYPE_NAMES,
} from "@papertwig/core/form-edit";
import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { cn } from "@papertwig/ui/lib/utils";
import {
  CopyIcon,
  GitBranchIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import type { Edit } from "./builder";
import { problemsFor } from "./problems";

type Props = {
  draft: FormDefinition;
  edit: Edit;
  selected: string | null;
  onSelect: (id: string | null) => void;
  problems: FormProblem[];
};

// Questions in order. Drag by the handle, or focus the handle and press Space, the arrow
// keys and Space again (dnd-kit's keyboard sensor); a live region says where it went.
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
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    edit((d) => moveQuestion(d, from, to));
  };

  const add = (type: (typeof BUILDER_TYPES)[number]) => {
    const after = selected ? ids.indexOf(selected) : -1;
    let id = "";
    edit((d) => {
      const r = addQuestion(d, type, after >= 0 ? after : undefined);
      id = r.id;
      return r.def;
    });
    if (id) onSelect(id);
  };

  const full = draft.questions.length >= FORM_LIMITS.questions;

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Questions</h2>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" disabled={full} />}>
            <PlusIcon aria-hidden /> Add question
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" align="end">
            {BUILDER_TYPES.map((type) => (
              <DropdownMenuItem key={type} onClick={() => add(type)}>
                {TYPE_NAMES[type]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {full ? (
        <p className="text-xs text-muted-foreground">
          A form holds up to {FORM_LIMITS.questions} questions.
        </p>
      ) : null}

      {draft.questions.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-foreground bg-tool-muted p-4 text-sm">
          No questions yet. Use Add question to start.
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
            <ol className="grid gap-2" aria-label="Questions in order">
              {draft.questions.map((q, i) => (
                <Item
                  key={q.id}
                  question={q}
                  index={i}
                  selected={q.id === selected}
                  problems={problemsFor(problems, i).length}
                  onSelect={() => onSelect(q.id)}
                  onDuplicate={() => {
                    let copy = "";
                    edit((d) => {
                      const r = duplicateQuestion(d, q.id);
                      copy = r.id;
                      return r.def;
                    });
                    if (copy) onSelect(copy);
                  }}
                  onDelete={() => setDeleting(q)}
                  canDuplicate={!full}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this question?</DialogTitle>
            <DialogDescription>
              “{deleting?.label}” goes, with any rule, condition or recall that uses its answer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) {
                  const gone = deleting.id;
                  edit((d) => deleteQuestion(d, gone));
                  if (selected === gone) onSelect(null);
                }
                setDeleting(null);
              }}
            >
              Delete question
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Item({
  question: q,
  index,
  selected,
  problems,
  onSelect,
  onDuplicate,
  onDelete,
  canDuplicate,
}: {
  question: Question;
  index: number;
  selected: boolean;
  problems: number;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canDuplicate: boolean;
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
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-1 rounded-2xl border-2 bg-card p-1 pr-2",
        selected ? "border-foreground bg-tool-soft" : "border-input",
        isDragging && "relative z-10 shadow-hard-sm",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move question ${index + 1}, ${q.label}`}
        className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
      >
        <GripVerticalIcon aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        aria-label={[
          `Edit question ${index + 1}: ${q.label}`,
          hasLogic ? "has logic" : "",
          problems > 0 ? (problems === 1 ? "1 problem" : `${problems} problems`) : "",
        ]
          .filter(Boolean)
          .join(", ")}
        className="grid min-w-0 flex-1 gap-0.5 rounded-xl px-1 py-1.5 text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {index + 1} · {TYPE_NAMES[q.type]}
          {hasLogic ? <GitBranchIcon aria-hidden className="size-3.5" /> : null}
          {problems > 0 ? (
            <TriangleAlertIcon aria-hidden className="size-3.5 text-destructive" />
          ) : null}
        </span>
        <span className="truncate text-sm font-semibold">{q.label}</span>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Duplicate question ${index + 1}`}
        onClick={onDuplicate}
        disabled={!canDuplicate}
      >
        <CopyIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete question ${index + 1}`}
        onClick={onDelete}
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}
