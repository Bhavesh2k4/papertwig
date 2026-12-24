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
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { useSidebar } from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  GaugeIcon,
  PlusIcon,
  SettingsIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import type { ShellData } from "./app-sidebar";
import { Field } from "./field";
import { FormError } from "./form-error";
import { initialState } from "./form-state";
import { SETTINGS_HREF } from "./nav";
import { menuItem, rowHover } from "./sidebar-styles";
import { createWorkspaceAction, openWorkspaceAction } from "./workspace-actions";

// The workspace menu at the top of the sidebar (Phase 6b slice 2): every workspace this person
// belongs to, to switch between, "New workspace", then the open workspace's links. Switching and making one both reload the dashboard on Projects.

// The workspace's Sprouts picture. Decorative: its name is always written next to it.
function WorkspaceAvatar({ src }: { src: string }) {
  return <img src={src} alt="" className="size-6 shrink-0 rounded-sm bg-muted" />;
}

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
  onClose,
}: {
  open: boolean;
  blocked: string | null;
  onClose: () => void;
}) {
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
        {blocked ? null : open ? <NewWorkspaceForm /> : null}
      </DialogContent>
    </Dialog>
  );
}

export function WorkspaceMenu({ data }: { data: ShellData }) {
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
            rowHover,
            "flex h-12 w-full items-center gap-2.5 rounded-none px-2.5 text-left data-popup-open:bg-foreground/10",
          )}
        >
          <WorkspaceAvatar src={data.workspace.avatar} />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            {data.workspace.name}
          </span>
          <span className="sr-only">, workspace menu</span>
          <ChevronsUpDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent sideOffset={6} className="ink-panel w-64 p-1.5">
          {data.workspaces.map((w) => (
            <DropdownMenuItem
              key={w.id}
              className={cn(menuItem, "h-10", w.open && "font-semibold")}
              disabled={switching}
              // The open one just closes the menu.
              onClick={() => {
                if (!w.open) startSwitch(() => openWorkspaceAction(w.id));
              }}
            >
              <WorkspaceAvatar src={w.avatar} />
              <span className="min-w-0 flex-1 truncate">{w.name}</span>
              {w.owner ? null : (
                <span className="shrink-0 text-xs font-normal text-muted-foreground">Member</span>
              )}
              {w.open ? <CheckIcon aria-label="Open" role="img" /> : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            className={cn(menuItem, "text-muted-foreground")}
            onClick={() => setMaking(true)}
          >
            <PlusIcon aria-hidden className="mx-1" />
            New workspace
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1.5" />
          <p className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground">
            {data.workspace.planName} plan · {peopleLabel(data.workspace.people)}
          </p>
          {/* Invites, the plan and people's removal are the owner's (Phase 6b slice 3a). */}
          {data.workspace.owner ? (
            <DropdownMenuItem
              className={menuItem}
              render={<Link href={`${SETTINGS_HREF}/people`} onClick={closeOverlays} />}
            >
              <UserPlusIcon aria-hidden className="mx-1" />
              Invite people
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            className={menuItem}
            render={<Link href={SETTINGS_HREF} onClick={closeOverlays} />}
          >
            <SettingsIcon aria-hidden className="mx-1" />
            Workspace settings
          </DropdownMenuItem>
          {data.workspace.owner ? (
            <DropdownMenuItem
              className={menuItem}
              render={<Link href={`${SETTINGS_HREF}/plan`} onClick={closeOverlays} />}
            >
              <GaugeIcon aria-hidden className="mx-1" />
              Plan and usage
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <NewWorkspaceDialog
        open={making}
        blocked={data.newWorkspaceBlocked}
        onClose={() => setMaking(false)}
      />
    </>
  );
}
