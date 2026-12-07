// The account picture from lib/avatar.ts (the user's https image or a DiceBear data URI).
// Decorative: the name is always written next to it. No referrer goes to the image host.
export function UserAvatar({
  src,
  size,
  className,
}: {
  src: string;
  size: number;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`shrink-0 rounded-full border border-border bg-muted ${className ?? ""}`}
    />
  );
}
