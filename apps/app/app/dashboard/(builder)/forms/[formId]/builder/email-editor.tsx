"use client";

import type { EmailRun } from "@papertwig/core/form-access";
import { cn } from "@papertwig/ui/lib/utils";
import { type Editor, Node as EditorNode } from "@tiptap/core";
import { Mention, type MentionNodeAttrs } from "@tiptap/extension-mention";
import { ReactRenderer } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import type { SuggestionOptions } from "@tiptap/suggestion";
import { fromDoc, type Node, secureLink, toDoc } from "./email-doc";

/** Something that fills in when the email is sent: `id` as in its token, {{id}}. */
export type Fill = { id: string; label: string };

// The thank-you email's two editors (Phase 10): Tiptap, cut down to lines of text with bold,
// italic, https links and @ for what fills in. The subject is one line without looks.

const OneLine = EditorNode.create({ name: "doc", topNode: true, content: "paragraph" });

/** What the editor knows, by kind. `fills` is asked each time the @ list opens. */
export function extensions(kind: "subject" | "body", fills: () => Fill[]) {
  const text = StarterKit.configure({
    blockquote: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    hardBreak: false,
    heading: false,
    horizontalRule: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    strike: false,
    trailingNode: false,
    underline: false,
    ...(kind === "subject"
      ? { document: false, bold: false, italic: false, link: false }
      : {
          link: {
            autolink: false,
            openOnClick: false,
            isAllowedUri: (url: string) => secureLink(url) !== null,
            HTMLAttributes: { class: "underline underline-offset-4" },
          },
        }),
  });
  const mention = Mention.configure({
    HTMLAttributes: {
      class: "rounded-[3px] bg-accent px-1 py-0.5 text-accent-foreground",
    },
    renderText: ({ node }) => String(node.attrs.label ?? ""),
    renderHTML: ({ options, node }) => [
      "span",
      { ...options.HTMLAttributes, "data-fill": node.attrs.id },
      String(node.attrs.label ?? ""),
    ],
    deleteTriggerWithBackspace: true,
    suggestion: suggestion(fills),
  });
  return kind === "subject" ? [OneLine, text, mention] : [text, mention];
}

export const subjectDoc = (subject: string, label: (id: string) => string): Node =>
  toDoc([[{ text: subject }]], label);
export const subjectOf = (editor: Editor): string =>
  (fromDoc(editor.getJSON() as Node)[0] ?? [])
    .map((r) => r.text)
    .join("")
    .trim();
export const bodyOf = (editor: Editor): EmailRun[][] => fromDoc(editor.getJSON() as Node);

/** Opens the @ list where the cursor is, for the toolbar's button. */
export function openFills(editor: Editor) {
  const { $from } = editor.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
  // The list opens after a space or at the start of a line, so an email address never opens it.
  editor
    .chain()
    .focus()
    .insertContent(before === "" || before.endsWith(" ") ? "@" : " @")
    .run();
}

type ListProps = { items: Fill[]; active: number; onPick: (item: Fill) => void };

function FillList({ items, active, onPick }: ListProps) {
  if (items.length === 0) return null;
  return (
    <div
      role="listbox"
      aria-label="Fill in"
      className="max-h-64 w-60 overflow-y-auto rounded-sm border border-border bg-popover py-1 text-popover-foreground shadow-md"
    >
      {items.map((item, i) => (
        <div
          key={item.id}
          role="option"
          tabIndex={-1}
          aria-selected={i === active}
          // Keeps the cursor in the text.
          onPointerDown={(e) => {
            e.preventDefault();
            onPick(item);
          }}
          className={cn(
            "cursor-pointer truncate px-3 py-1.5 text-[0.8125rem] hover:bg-accent pointer-coarse:py-3",
            i === active && "bg-accent font-medium",
          )}
        >
          {item.label}
        </div>
      ))}
    </div>
  );
}

// The list under an @: filtered as they type, arrows and Enter pick, Escape closes.
function suggestion(
  fills: () => Fill[],
): Omit<SuggestionOptions<Fill, MentionNodeAttrs>, "editor"> {
  return {
    char: "@",
    items: ({ query }) =>
      fills().filter((f) => f.label.toLowerCase().includes(query.toLowerCase())),
    render: () => {
      let list: ReactRenderer<unknown, ListProps> | null = null;
      let unmount: (() => void) | null = null;
      let active = 0;
      let items: Fill[] = [];
      let pick: (item: Fill) => void = () => {};
      const show = () => list?.updateProps({ items, active, onPick: pick });
      return {
        onStart: (props) => {
          ({ items, command: pick } = props);
          active = 0;
          list = new ReactRenderer(FillList, {
            editor: props.editor,
            props: { items, active, onPick: pick },
            className: "z-50",
          });
          unmount = props.mount(list.element);
        },
        onUpdate: (props) => {
          ({ items, command: pick } = props);
          active = 0;
          show();
        },
        onKeyDown: ({ event }) => {
          if (items.length === 0) return false;
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          if (step) {
            active = (active + step + items.length) % items.length;
            show();
            return true;
          }
          const item = items[active];
          if ((event.key === "Enter" || event.key === "Tab") && item) {
            pick(item);
            return true;
          }
          return false;
        },
        onExit: () => {
          unmount?.();
          list?.destroy();
          list = null;
          unmount = null;
        },
      };
    },
  };
}
