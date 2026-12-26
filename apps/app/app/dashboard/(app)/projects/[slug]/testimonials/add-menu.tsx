"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { FileTextIcon, LinkIcon, PenLineIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { AddPostForm } from "./add-post";
import { ImportTestimonialsForm } from "./import-testimonials";
import { AddTestimonialForm } from "./own-testimonials";

const WAYS = {
  post: {
    label: "From a social post",
    title: "Add a social post",
    icon: LinkIcon,
    form: AddPostForm,
  },
  hand: {
    label: "Type it in",
    title: "Add a testimonial",
    icon: PenLineIcon,
    form: AddTestimonialForm,
  },
  file: {
    label: "From a CSV file",
    title: "Import a CSV file",
    icon: FileTextIcon,
    form: ImportTestimonialsForm,
  },
} as const;
type Way = keyof typeof WAYS;
const ORDER: readonly Way[] = ["post", "hand", "file"];

// The top bar's Add: testimonials the owner already has. The picked form opens in a panel
// that stays after each one is added, so several can go in one after another.
export function AddMenu({ projectId }: { projectId: string }) {
  const [way, setWay] = useState<Way>("post");
  const [open, setOpen] = useState(false);
  const { title, form: Form } = WAYS[way];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" />}>
          <PlusIcon aria-hidden strokeWidth={2.2} /> Add
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {ORDER.map((key) => {
            const { label, icon: Icon } = WAYS[key];
            return (
              <DropdownMenuItem
                key={key}
                onClick={() => {
                  setWay(key);
                  setOpen(true);
                }}
              >
                <Icon aria-hidden /> {label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-6 overflow-y-auto p-6 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetTitle className="pr-8 text-lg font-semibold">{title}</SheetTitle>
          <Form projectId={projectId} />
        </SheetContent>
      </Sheet>
    </>
  );
}
