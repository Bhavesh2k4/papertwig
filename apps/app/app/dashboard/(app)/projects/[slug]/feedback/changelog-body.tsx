"use client";

import { POST_BODY_MAX } from "@papertwig/core/changelog";
import { type Mark, markEdit } from "@papertwig/core/post-text";
import { cn } from "@papertwig/ui/lib/utils";
import { PostBody } from "@papertwig/ui/post-body";
import {
  BoldIcon,
  EyeIcon,
  Heading2Icon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { previewPostAction } from "./changelog-actions";

const TOOL =
  "inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-sm text-[0.8125rem] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-muted aria-pressed:text-foreground pointer-coarse:h-11 pointer-coarse:min-w-11 [&_svg]:size-4";

const TOOLS: { mark: Mark; name: string; Icon: typeof BoldIcon }[] = [
  { mark: "heading", name: "Heading", Icon: Heading2Icon },
  { mark: "bold", name: "Bold", Icon: BoldIcon },
  { mark: "italic", name: "Italic", Icon: ItalicIcon },
  { mark: "list", name: "List", Icon: ListIcon },
  { mark: "link", name: "Link", Icon: LinkIcon },
  { mark: "image", name: "Picture", Icon: ImageIcon },
];

/** The post's text: Markdown, with buttons for its marks, and Preview in the same place. */
export function PostText({
  body,
  onChange,
  errorId,
}: {
  body: string;
  onChange: (body: string) => void;
  /** The error under it, when there is one. */
  errorId?: string | undefined;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  /** What Preview shows; null while writing. */
  const [preview, setPreview] = useState<string | null>(null);
  const previewing = preview !== null;

  async function togglePreview() {
    if (previewing) return setPreview(null);
    setPreview("loading");
    const result = await previewPostAction(body).catch(() => null);
    // Pressed again meanwhile: they are writing.
    setPreview((now) => (now === null ? null : (result?.html ?? "failed")));
  }

  function press(mark: Mark) {
    const el = area.current;
    if (!el) return;
    const edit = markEdit(el.value, el.selectionStart, el.selectionEnd, mark);
    el.focus();
    el.setSelectionRange(edit.from, edit.to);
    // Typed in like this, the browser's undo can take it back; setting the value can't.
    document.execCommand(edit.insert ? "insertText" : "delete", false, edit.insert);
    el.setSelectionRange(...edit.select);
  }

  return (
    <>
      <input type="hidden" name="body" value={body} />
      <div
        role="toolbar"
        aria-label="Format"
        className="flex flex-wrap gap-0.5 border-y border-divider px-4 py-1"
      >
        {TOOLS.map(({ mark, name, Icon }) => (
          <button
            key={mark}
            type="button"
            title={name}
            aria-label={name}
            disabled={previewing}
            onClick={() => press(mark)}
            className={TOOL}
          >
            <Icon aria-hidden />
          </button>
        ))}
        <button
          type="button"
          aria-pressed={previewing}
          onClick={togglePreview}
          className={cn(TOOL, "ml-auto px-2")}
        >
          <EyeIcon aria-hidden />
          Preview
        </button>
      </div>
      {previewing ? <Preview html={preview} /> : null}
      <textarea
        ref={area}
        aria-label="Post"
        value={body}
        onChange={(e) => onChange(e.target.value)}
        maxLength={POST_BODY_MAX}
        placeholder="What changed, and who does it help?"
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        hidden={previewing}
        className="field-sizing-content min-h-96 w-full resize-none bg-transparent px-6 py-5 text-[0.9375rem] leading-relaxed outline-none placeholder:text-subtle-foreground"
      />
    </>
  );
}

/** What Preview says in place of a post (whose HTML always starts with a tag). */
const NOTES: Record<string, string> = {
  loading: "Loading…",
  failed: "The preview couldn't load. Try again.",
  "": "Nothing written yet.",
};

/** The text as visitors will read it, rendered by the same code as the changelog. */
function Preview({ html }: { html: string }) {
  const note = NOTES[html];
  return (
    <div className="min-h-96 min-w-0 px-6 py-5" data-testid="post-preview">
      {note ? (
        <p role="status" className="text-sm text-muted-foreground">
          {note}
        </p>
      ) : (
        <PostBody html={html} />
      )}
    </div>
  );
}
