// The owner's official reply on an idea's page (Phase 7 slice 3), above the comments; the
// board's list only says there is one. Plain text.
export function ReplyNote({
  projectName,
  reply,
}: {
  projectName: string;
  reply: { text: string; at: string; date: string };
}) {
  return (
    <div
      className="grid gap-1 rounded-sm border border-border bg-background px-4 py-3"
      data-testid="idea-reply"
    >
      <p className="flex flex-wrap gap-x-3 text-[0.8125rem] font-semibold">
        Reply from {projectName}
        <time dateTime={reply.at} className="font-normal text-muted-foreground">
          {reply.date}
        </time>
      </p>
      <p className="text-sm whitespace-pre-line break-words">{reply.text}</p>
    </div>
  );
}
