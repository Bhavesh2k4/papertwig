"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf, thankYouEmailOf, thankYouQuestion } from "@papertwig/core/form-access";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { cn } from "@papertwig/ui/lib/utils";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { AtSignIcon, BoldIcon, ItalicIcon, LinkIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";
import { secureLink, toDoc } from "./email-doc";
import { bodyOf, extensions, type Fill, openFills, subjectDoc, subjectOf } from "./email-editor";
import { fieldLook } from "./setting-row";

type ThankYou = ReturnType<typeof settingsOf>["thankYou"];
export type EmailPeople = {
  /** What the sender's name starts as. */
  projectName: string;
  /** The workspace's people, its owner first. */
  people: { userId: string; name: string; email: string }[];
};
type Props = EmailPeople & {
  name: string;
  draft: FormDefinition;
  set: (patch: Partial<ThankYou>) => void;
};

// The select beside inputs of this size.
const selectLook = "w-full max-w-96 [&_select]:h-9 [&_select]:rounded-sm [&_select]:border-input";
const questionName = (label: string) => label.trim() || "Untitled question";

// The thank-you email, laid out as an email is (Phase 10; owner, 2026-12-25): who it is from,
// where replies go, who gets it, its subject and its text. All of it starts filled in. Loaded
// only when the email is on, since it brings the editor (Tiptap) with it.
export default function ThankYouEmail({ name, draft, set, projectName, people }: Props) {
  const id = useId();
  const t = settingsOf(draft).thankYou;
  const [sender, setSender] = useState(t.sender ?? projectName);
  const ours = /papertwig/i.test(sender);
  const owner = people[0];
  const replyTo = people.some((p) => p.userId === t.replyTo) ? t.replyTo : owner?.userId;
  return (
    <section
      aria-labelledby={`${id}-h`}
      className="overflow-hidden rounded-sm border border-border bg-card"
    >
      <h3
        id={`${id}-h`}
        className="border-b border-border bg-background px-5 py-3 text-sm font-semibold"
      >
        Thank-you email
      </h3>
      <Row
        label="From"
        htmlFor={`${id}-from`}
        problem={
          sender.trim() === ""
            ? `Enter a name. Until then it says ${projectName}.`
            : ours
              ? "Leave out “Papertwig”: it is added for you."
              : undefined
        }
      >
        <input
          id={`${id}-from`}
          value={sender}
          maxLength={L.thankYouSenderChars}
          aria-invalid={sender.trim() === "" || ours ? true : undefined}
          onChange={(e) => {
            setSender(e.target.value);
            set({ sender: e.target.value.trim() || undefined });
          }}
          className={cn(fieldLook, "w-full max-w-64 min-w-0")}
        />
        <span className="text-[0.8125rem] whitespace-nowrap text-muted-foreground">
          via Papertwig
        </span>
      </Row>
      <Row
        label="Replies to"
        htmlFor={`${id}-reply`}
        note="People who get this email can see this address."
      >
        <NativeSelect
          id={`${id}-reply`}
          compact
          className={selectLook}
          value={replyTo}
          onChange={(e) =>
            set({ replyTo: e.target.value === owner?.userId ? undefined : e.target.value })
          }
        >
          {people.map((p, i) => (
            <option key={p.userId} value={p.userId}>
              {p.email}
              {i === 0 ? " (owner)" : p.name ? ` (${p.name})` : ""}
            </option>
          ))}
        </NativeSelect>
      </Row>
      <Recipient draft={draft} set={set} id={`${id}-to`} />
      <Message name={name} draft={draft} set={set} id={id} />
    </section>
  );
}

function Row({
  label,
  htmlFor,
  labelId,
  note,
  problem,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId?: string;
  note?: string;
  problem?: string;
  children: ReactNode;
}) {
  const look = "text-[0.8125rem] font-medium text-muted-foreground";
  return (
    <div className="grid gap-x-4 gap-y-1.5 border-b border-border px-5 py-3 @2xl:grid-cols-[80px_minmax(0,1fr)] @2xl:items-center">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={look}>
          {label}
        </label>
      ) : (
        <span id={labelId} className={look}>
          {label}
        </span>
      )}
      <div className="flex min-w-0 items-center gap-2.5">{children}</div>
      {problem || note ? (
        <p
          className={cn(
            "text-xs @2xl:col-start-2",
            problem ? "text-destructive" : "text-subtle-foreground",
          )}
        >
          {problem ?? note}
        </p>
      ) : null}
    </div>
  );
}

function Recipient({ draft, set, id }: Pick<Props, "draft" | "set"> & { id: string }) {
  const emails = draft.questions.filter((q) => q.type === "email");
  const target = thankYouQuestion(draft);
  const only = emails.length === 1 && target ? emails[0] : undefined;
  if (only) {
    return (
      <Row label="To">
        <span className="text-[0.8125rem]">The answer to “{questionName(only.label)}”</span>
      </Row>
    );
  }
  if (emails.length === 0) {
    return (
      <Row label="To">
        <span className="text-[0.8125rem] text-destructive">
          The form has no Email question now, so none is sent.
        </span>
      </Row>
    );
  }
  return (
    <Row
      label="To"
      htmlFor={id}
      problem={target ? undefined : "Choose which Email question to send to, or none is sent."}
    >
      <NativeSelect
        id={id}
        compact
        className={selectLook}
        value={target ?? ""}
        onChange={(e) => set({ questionId: e.target.value || undefined })}
      >
        <option value="">Choose a question</option>
        {emails.map((q) => (
          <option key={q.id} value={q.id}>
            The answer to “{questionName(q.label)}”
          </option>
        ))}
      </NativeSelect>
    </Row>
  );
}

function Message({ name, draft, set, id }: Pick<Props, "name" | "draft" | "set"> & { id: string }) {
  const answers: Fill[] = draft.questions.map((q) => ({
    id: `q:${q.id}`,
    label: questionName(q.label),
  }));
  const form: Fill = { id: "form", label: "Form name" };
  const all: Fill = { id: "answers", label: "All answers" };
  const label = (key: string) =>
    [form, all, ...answers].find((f) => f.id === key)?.label ?? "Deleted question";
  // The editors are made once; they read the newest through these.
  const latest = useRef({ set, answers });
  latest.current = { set, answers };

  const start = thankYouEmailOf(draft);
  const [subjectText, setSubjectText] = useState(start.subject);
  const [length, setLength] = useState(() => charsOf(start.body));
  const [hasAnswers, setHasAnswers] = useState(() =>
    usesAnswers(`${start.subject}${textOf(start.body)}`),
  );
  const note = (subject: string, body: typeof start.body) => {
    setSubjectText(subject);
    setLength(charsOf(body));
    setHasAnswers(usesAnswers(`${subject}${textOf(body)}`));
  };

  const editorLook = "leading-relaxed outline-none";
  const subject = useEditor({
    immediatelyRender: false,
    extensions: extensions("subject", () => [form, ...latest.current.answers]),
    content: subjectDoc(start.subject, label),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-labelledby": `${id}-subject`,
        class: `${editorLook} text-[0.8125rem] min-h-9 rounded-sm border border-input px-2.5 py-1.5 focus-visible:ring-2 focus-visible:ring-ring`,
      },
    },
    onUpdate: ({ editor }) => {
      const text = subjectOf(editor);
      note(text, body ? bodyOf(body) : start.body);
      latest.current.set({ subject: text || undefined });
    },
  });
  const body = useEditor({
    immediatelyRender: false,
    extensions: extensions("body", () => [form, all, ...latest.current.answers]),
    content: toDoc(start.body, label),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Message",
        class: `${editorLook} text-sm min-h-44 px-5 py-4`,
      },
    },
    onUpdate: ({ editor }) => {
      const lines = bodyOf(editor);
      note(subject ? subjectOf(subject) : start.subject, lines);
      // The message from before the editor is part of these lines now.
      latest.current.set({ body: lines.length > 0 ? lines : undefined, message: undefined });
    },
  });
  if (!subject || !body) return <div className="h-80" />;

  const problem =
    length > L.thankYouBodyChars
      ? `Use ${L.thankYouBodyChars.toLocaleString("en-GB")} characters or fewer: this has ${length.toLocaleString("en-GB")}.`
      : length === 0
        ? "Write a message. Until then the email we started you with is sent."
        : null;
  return (
    <>
      <Row
        label="Subject"
        labelId={`${id}-subject`}
        problem={
          subjectText === ""
            ? "Write a subject. Until then it is “Thanks for your response”."
            : subjectText.length > L.thankYouSubjectChars
              ? `Use ${L.thankYouSubjectChars} characters or fewer.`
              : undefined
        }
      >
        <EditorContent editor={subject} className="w-full min-w-0" />
      </Row>
      <Toolbar editor={body} />
      <EditorContent
        editor={body}
        className="focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset"
      />
      {problem ? <p className="px-5 pb-3 text-xs text-destructive">{problem}</p> : null}
      {hasAnswers ? (
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          Anyone can type any address, so avoid private answers here.
        </p>
      ) : null}
      <p className="border-t border-border bg-background px-5 py-3 text-xs text-muted-foreground">
        You got this because this address was entered on {name.trim() || "the form"}. If that wasn’t
        you, you can ignore it.
      </p>
    </>
  );
}

const textOf = (body: { text: string }[][]) => body.flatMap((l) => l.map((r) => r.text)).join("");
const charsOf = (body: { text: string }[][]) => textOf(body).trim().length;
const usesAnswers = (text: string) => /\{\{(?:answers|q:)/.test(text);

function Toolbar({ editor }: { editor: Editor }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      link: e.isActive("link"),
    }),
  });
  return (
    <div
      role="toolbar"
      aria-label="Message"
      className="flex items-center gap-0.5 border-b border-border px-3.5 py-1.5"
    >
      <Tool
        label="Bold"
        pressed={on.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <BoldIcon />
      </Tool>
      <Tool
        label="Italic"
        pressed={on.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <ItalicIcon />
      </Tool>
      <LinkTool editor={editor} pressed={on.link} />
      <button
        type="button"
        // Keeps the cursor where it is in the text.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => openFills(editor)}
        className={cn(toolLook, "ml-1 gap-1.5 px-2 text-[0.8125rem]")}
      >
        <AtSignIcon aria-hidden />
        Form name or answer
      </button>
    </div>
  );
}

const toolLook =
  "inline-flex h-8 min-w-8 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground pointer-coarse:h-11 pointer-coarse:min-w-11 [&_svg]:size-4";

function Tool({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onPointerDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={toolLook}
    >
      {children}
    </button>
  );
}

function LinkTool({ editor, pressed }: { editor: Editor; pressed: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState(false);
  const close = () => {
    setOpen(false);
    editor.commands.focus();
  };
  const apply = () => {
    const href = secureLink(typed);
    if (!href) return setBad(true);
    const chain = editor.chain().focus().extendMarkRange("link");
    // Nothing chosen: the address itself goes in, linked.
    if (editor.state.selection.empty && !pressed) {
      chain
        .insertContent({
          type: "text",
          text: typed.trim(),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    } else chain.setLink({ href }).run();
    close();
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setBad(false);
        if (next) setTyped(String(editor.getAttributes("link").href ?? ""));
      }}
    >
      <PopoverTrigger aria-label="Link" title="Link" aria-pressed={pressed} className={toolLook}>
        <LinkIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] rounded-sm p-3">
        <label htmlFor={id} className="text-[0.8125rem] font-medium">
          Web address
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            value={typed}
            inputMode="url"
            placeholder="https://"
            aria-invalid={bad || undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              setBad(false);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              apply();
            }}
            className={cn(fieldLook, "min-w-0 flex-1")}
          />
          <button
            type="button"
            onClick={apply}
            className={cn(
              toolLook,
              "h-9 border border-input px-3 text-[0.8125rem] text-foreground",
            )}
          >
            Apply
          </button>
        </div>
        {bad ? (
          <p className="text-xs text-destructive">Enter an address starting with https://.</p>
        ) : null}
        {pressed ? (
          <button
            type="button"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              close();
            }}
            className="justify-self-start text-left text-[0.8125rem] text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Remove link
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
