"use client";

import { peopleLabel } from "@papertwig/core";
import { NAME_MAX } from "@papertwig/core/project-rules";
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
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { useSidebar } from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import {
  CheckIcon,
  ChevronDownIcon,
  GaugeIcon,
  PlusIcon,
  SettingsIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import type { ShellData } from "./app-sidebar";
import { COMING_SOON, type ComingSoon, ComingSoonDialog } from "./coming-soon";
import { Field } from "./field";
import { FormError } from "./form-error";
import { initialState } from "./form-state";
import { SETTINGS_HREF } from "./nav";
import { rowHover } from "./sidebar-styles";
import { createWorkspaceAction, openWorkspaceAction } from "./workspace-actions";

// The workspace menu at the top of the sidebar (Phase 6b slice 2): the open workspace's
// links, then every workspace this person belongs to, to switch between, and "New
// workspace". Switching and making one both reload the dashboard on Projects.

// The workspace's Sprouts picture. Decorative: its name is always written next to it.
function WorkspaceAvatar({ src, className }: { src: string; className: string }) {
  return <img src={src} alt="" className={cn("shrink-0 bg-muted", className)} />;
}

const item = "h-9 gap-2.5 px-2 text-[0.8125rem] font-medium";

function NewWorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspaceAction, initialState);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <Field
        id="new-workspace-name"
        name="name"
        label="Name"
        maxLength={NAME_MAX}
        error={state.fields?.name}
        defaultValue={state.values?.name}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Making…" : "Make workspace"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Opened by its owner (a menu item cannot hold a dialog that outlives the menu). */
function NewWorkspaceDialog({
  open,
  blocked,
  owner,
  onClose,
}: {
  open: boolean;
  blocked: string | null;
  /** The open workspace is the person's own, so its Plan page shows their plan. */
  owner: boolean;
  onClose: () => void;
}) {
  const { closeOverlays } = useSidebar();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New workspace</DialogTitle>
          <DialogDescription>
            {blocked ??
              "A workspace keeps its own projects, for example one per client. Your plan's limits cover all the workspaces you own."}
          </DialogDescription>
        </DialogHeader>
        {blocked && !owner ? (
          <p className="text-sm text-muted-foreground">
            Your plan is on the Plan page of a workspace you own.
          </p>
        ) : blocked ? (
          <DialogFooter>
            <Button
              render={
                <Link
                  href={`${SETTINGS_HREF}/plan`}
                  onClick={() => {
                    onClose();
                    closeOverlays();
                  }}
                />
              }
            >
              See plans
            </Button>
          </DialogFooter>
        ) : open ? (
          <NewWorkspaceForm />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function WorkspaceMenu({ data }: { data: ShellData }) {
  const [soon, setSoon] = useState<ComingSoon | null>(null);
  const [making, setMaking] = useState(false);
  const [switching, startSwitch] = useTransition();
  const { closeOverlays } = useSidebar();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="sidebar-workspace"
          title={data.workspace.name}
          aria-busy={switching || undefined}
          className={cn(
            "group/ws flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1 text-left data-popup-open:bg-foreground/5 pointer-coarse:h-11",
            rowHover,
          )}
        >
          {/* 24px with the mark's corner radius (14 of 64), so the two read as a pair. */}
          <WorkspaceAvatar src={data.workspace.avatar} className="size-6 rounded-[5px]" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            {data.workspace.name}
          </span>
          <span className="sr-only">, workspace menu</span>
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 shrink-0 text-subtle-foreground transition-transform group-data-popup-open/ws:rotate-180"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-62 p-1.5">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 pt-1.5 pb-2 font-normal text-subtle-foreground">
              {data.workspace.planName} plan · {peopleLabel(data.workspace.people)}
            </DropdownMenuLabel>
            {/* Invites, the plan and people's removal are the owner's (Phase 6b slice 3a). */}
            {data.workspace.owner ? (
              <DropdownMenuItem
                className={cn(item, "font-semibold text-success")}
                onClick={() => setSoon(COMING_SOON.invite)}
              >
                <UserPlusIcon aria-hidden className="text-success" />
                Invite people
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              className={item}
              render={<Link href={SETTINGS_HREF} onClick={closeOverlays} />}
            >
              <SettingsIcon aria-hidden />
              Workspace settings
            </DropdownMenuItem>
            {data.workspace.owner ? (
              <DropdownMenuItem
                className={item}
                render={<Link href={`${SETTINGS_HREF}/plan`} onClick={closeOverlays} />}
              >
                <GaugeIcon aria-hidden />
                Plan and usage
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-baseline justify-between px-2 pt-0.5 pb-1">
              Switch workspace
              <span className="text-[0.6875rem] font-normal text-subtle-foreground">
                {data.workspaces.length}
              </span>
            </DropdownMenuLabel>
            {data.workspaces.map((w) => (
              <DropdownMenuItem
                key={w.id}
                className={item}
                disabled={switching}
                // The open one just closes the menu.
                onClick={() => {
                  if (!w.open) startSwitch(() => openWorkspaceAction(w.id));
                }}
              >
                <WorkspaceAvatar src={w.avatar} className="size-5 rounded-[5px]" />
                <span className="min-w-0 flex-1 truncate">{w.name}</span>
                {w.owner ? null : (
                  <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
                    Member
                  </span>
                )}
                {w.open ? (
                  <CheckIcon aria-label="Open" role="img" className="text-success" />
                ) : null}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              className={cn(item, "text-muted-foreground")}
              onClick={() => setMaking(true)}
            >
              <PlusIcon aria-hidden />
              New workspace
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ComingSoonDialog value={soon} onClose={() => setSoon(null)} />
      <NewWorkspaceDialog
        open={making}
        blocked={data.newWorkspaceBlocked}
        owner={data.workspace.owner}
        onClose={() => setMaking(false)}
      />
    </>
  );
}
