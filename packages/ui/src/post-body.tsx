import { cn } from "@papertwig/ui/lib/utils";

// A changelog post's text (Acorn Feedback, Phase 7 slice 6), on the public changelog and in
// the dashboard's Preview tab, so both look the same. `html` must come from core
// renderMarkdown, which allows only a short list of tags and attributes; nothing else may
// be passed here. Headings arrive one level down (the page has the h1).

const PROSE = [
  "min-w-0 break-words text-base leading-relaxed text-foreground",
  "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_p]:my-3 [&_ul]:my-3 [&_ol]:my-3 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6",
  "[&_li]:my-1 [&_li.task-list-item]:list-none [&_ul.contains-task-list]:pl-1",
  "[&_li.task-list-item_input]:mr-2 [&_li.task-list-item_input]:align-middle",
  "[&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-medium",
  "[&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-medium",
  "[&_h4]:mt-4 [&_h4]:mb-1 [&_h4]:font-medium [&_h5]:font-medium [&_h6]:font-medium",
  "[&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_a]:rounded-sm",
  "[&_a]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-ring",
  "[&_strong]:font-semibold [&_del]:text-muted-foreground",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg",
  "[&_hr]:my-6 [&_hr]:border-border",
  "[&_table]:my-3 [&_table]:block [&_table]:overflow-x-auto [&_table]:text-sm",
  "[&_th]:border-b [&_th]:border-border [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium",
  "[&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-1.5",
].join(" ");

export function PostBody({ html, className }: { html: string; className?: string }) {
  return (
    <div
      className={cn(PROSE, className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: core renderMarkdown output, sanitized by an allow-list
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
