"use client";

import type { TestimonialAction } from "@papertwig/core/testimonial";
import { type TestimonialFilters, testimonialsHref } from "@papertwig/core/testimonial-organise";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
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
import { cn } from "@papertwig/ui/lib/utils";
import { XIcon } from "lucide-react";
import { type ReactNode, useActionState, useState, useTransition } from "react";
import { initialState } from "../../../../form-state";
import { decideTestimonialsAction } from "./actions";
import { CardsLook, ListLook } from "./testimonial-looks";
import type { Doing } from "./testimonial-parts";
import { AddTag, EditTags } from "./testimonial-tags";

// The Testimonials tab's list: approve, reject, tag or delete one, or those ticked. Ticking
// some swaps the strip on top for what can be done with them, as on Responses.
export function TestimonialBoard({
  projectId,
  base,
  filters,
  rows,
  known,
  canDelete,
  strip,
  empty,
  pager,
}: {
  projectId: string;
  /** The page's own address; the tab, look and filters go in its query. */
  base: string;
  filters: TestimonialFilters;
  rows: OwnerTestimonial[];
  /** The project's tags. */
  known: string[];
  canDelete: boolean;
  strip: ReactNode;
  /** In place of the testimonials when there are none. */
  empty: ReactNode;
  pager: ReactNode;
}) {
  const [state, action, pending] = useActionState(decideTestimonialsAction, initialState);
  const [, start] = useTransition();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [tagged, setTagged] = useState<string | undefined>();
  const [tagging, setTagging] = useState<OwnerTestimonial | null>(null);
  const [removing, setRemoving] = useState<{ ids: string[]; name?: string } | null>(null);
  // The message and the ticks go when what is listed changes: another tab, page, search or
  // filter. A tick out of sight would come back later, on something nobody meant to change.
  const here = testimonialsHref(base, { ...filters, as: undefined });
  const [at, setAt] = useState(here);
  const [stale, setStale] = useState(false);
  if (at !== here) {
    setAt(here);
    setStale(true);
    setTagged(undefined);
    setTicked(new Set());
  }
  // Those that left (approved, deleted, another page) leave their ticks behind.
  const picked = rows.filter((t) => ticked.has(t.id)).map((t) => t.id);

  const act = (what: TestimonialAction, ids: readonly string[]) => {
    const data = new FormData();
    data.set("projectId", projectId);
    data.set("action", what);
    for (const id of ids) data.append("ids", id);
    setTagged(undefined);
    setStale(false);
    start(() => action(data));
  };
  const doing: Doing = {
    pending,
    canDelete,
    ticked,
    tick: (id, on) =>
      setTicked((now) => {
        const next = new Set(now);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    act,
    editTags: setTagging,
    remove: (t) => setRemoving({ ids: [t.id], name: t.authorName }),
    tagHref: (tag) => testimonialsHref(base, { ...filters, tag, page: undefined }),
  };
  const failed = state.status === "error" && !pending && !tagged;
  const note = pending ? "Working…" : (tagged ?? (stale ? undefined : state.message));
  const Look = filters.as === "list" ? ListLook : CardsLook;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="overflow-hidden rounded-sm border border-border bg-background">
        {picked.length > 0 ? (
          <section
            aria-label="Selected testimonials"
            className="flex min-h-11 flex-wrap items-center gap-2 px-[18px] py-1.5"
          >
            <p className="mr-2 text-sm font-medium tabular-nums">{picked.length} selected</p>
            {filters.show === "approved" ? null : (
              <Button size="sm" disabled={pending} onClick={() => act("approve", picked)}>
                Approve
              </Button>
            )}
            {filters.show === "rejected" ? null : (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => act("reject", picked)}
              >
                Reject
              </Button>
            )}
            <AddTag projectId={projectId} ids={picked} known={known} onDone={setTagged} />
            {canDelete ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => setRemoving({ ids: picked })}
              >
                Delete
              </Button>
            ) : null}
            {picked.length === rows.length ? null : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setTicked(new Set(rows.map((t) => t.id)))}
              >
                Select all {rows.length}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() => setTicked(new Set())}
            >
              <XIcon aria-hidden /> Clear
            </Button>
          </section>
        ) : (
          strip
        )}
        {note ? (
          <p
            role={failed ? "alert" : "status"}
            className={cn(
              "border-t border-border bg-card px-[18px] py-2.5 text-[0.8125rem]",
              failed && "font-medium text-destructive",
            )}
          >
            {note}
          </p>
        ) : null}
      </div>
      {rows.length === 0 ? empty : <Look rows={rows} doing={doing} />}
      {pager}
      {tagging ? (
        <EditTags
          projectId={projectId}
          id={tagging.id}
          name={tagging.authorName}
          tags={tagging.tags}
          known={known}
          onClose={() => setTagging(null)}
        />
      ) : null}
      <Dialog
        open={removing !== null}
        onOpenChange={(on) => {
          if (!on) setRemoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {removing?.name
                ? `Delete the testimonial of ${removing.name}?`
                : `Delete ${removing?.ids.length ?? 0} selected?`}
            </DialogTitle>
            <DialogDescription>
              The words and photo are deleted. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (removing) act("delete", removing.ids);
                setRemoving(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
