// The owner's official reply under an idea (Phase 7 slice 3): on the board's list and,
// pinned above the comments, on the idea's page (slice 4). Plain text.
export function ReplyNote({
  projectName,
  reply,
}: {
  projectName: string;
  reply: { text: string; at: string; date: string };
}) {
  return (
    <div
      className="grid gap-1 rounded-lg border-l-2 border-foreground/30 bg-muted px-3 py-2"
      data-testid="idea-reply"
    >
      <p className="text-xs font-semibold">
        Reply from {projectName} ·{" "}
        <time dateTime={reply.at} className="font-normal">
          {reply.date}
        </time>
      </p>
      <p className="text-sm whitespace-pre-line break-words">{reply.text}</p>
    </div>
  );
}
