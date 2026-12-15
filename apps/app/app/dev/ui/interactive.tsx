"use client";

import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { Label } from "@papertwig/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@papertwig/ui/components/select";
import { Toaster, toast } from "@papertwig/ui/components/sonner";
import { Switch } from "@papertwig/ui/components/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@papertwig/ui/components/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@papertwig/ui/components/tooltip";
import { CopyIcon, EllipsisIcon } from "lucide-react";

const tools = [
  { value: "forms", label: "Pitcher Forms" },
  { value: "feedback", label: "Acorn Feedback" },
  { value: "testimonials", label: "Dandelion Testimonials" },
];

export function Interactive() {
  return (
    <TooltipProvider>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="grid gap-3">
          <h3 className="font-medium">Select</h3>
          <Label htmlFor="tool">Tool</Label>
          <Select items={tools}>
            <SelectTrigger id="tool" className="w-56">
              <SelectValue placeholder="Pick a tool" />
            </SelectTrigger>
            <SelectContent>
              {tools.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select items={tools} disabled>
            <SelectTrigger aria-label="Tool (disabled)" className="w-56">
              <SelectValue placeholder="Disabled" />
            </SelectTrigger>
            <SelectContent />
          </Select>
        </div>

        <div className="grid gap-3">
          <h3 className="font-medium">Checkbox and switch</h3>
          <Label className="gap-2">
            <Checkbox defaultChecked /> Email me new responses
          </Label>
          <Label className="gap-2">
            <Checkbox /> Unchecked
          </Label>
          <Label className="gap-2">
            <Checkbox disabled /> Disabled
          </Label>
          <Label className="gap-2">
            <Checkbox aria-invalid /> Invalid
          </Label>
          <Label className="gap-2">
            <Switch defaultChecked /> Form is open
          </Label>
          <Label className="gap-2">
            <Switch disabled /> Disabled
          </Label>
        </div>

        <div className="grid gap-3">
          <h3 className="font-medium">Tabs</h3>
          <Tabs defaultValue="questions">
            <TabsList>
              <TabsTrigger value="questions">Questions</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
              <TabsTrigger value="settings" disabled>
                Settings
              </TabsTrigger>
            </TabsList>
            <TabsContent value="questions" className="text-muted-foreground text-sm">
              Questions pane.
            </TabsContent>
            <TabsContent value="preview" className="text-muted-foreground text-sm">
              Live preview pane.
            </TabsContent>
          </Tabs>
        </div>

        <div className="grid gap-3">
          <h3 className="font-medium">Dialog, menu, tooltip, toast</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Dialog>
              <DialogTrigger render={<Button variant="outline" />}>Delete form</DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete this form?</DialogTitle>
                  <DialogDescription>
                    Its responses are deleted too. This cannot be undone.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                  <DialogClose render={<Button variant="destructive" />}>Delete</DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon" aria-label="More actions" />}
              >
                <EllipsisIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Rename</DropdownMenuItem>
                <DropdownMenuItem>Duplicate</DropdownMenuItem>
                <DropdownMenuItem disabled>Move (disabled)</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip>
              <TooltipTrigger
                render={<Button variant="outline" size="icon" aria-label="Copy link" />}
              >
                <CopyIcon />
              </TooltipTrigger>
              <TooltipContent>Copy link</TooltipContent>
            </Tooltip>

            <Button variant="secondary" onClick={() => toast.success("Link copied.")}>
              Success toast
            </Button>
            <Button variant="secondary" onClick={() => toast.error("Could not save. Try again.")}>
              Error toast
            </Button>
          </div>
        </div>
      </div>
      <Toaster />
    </TooltipProvider>
  );
}
