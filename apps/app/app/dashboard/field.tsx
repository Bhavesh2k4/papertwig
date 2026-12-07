import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";

// A labelled input with its hint and error tied to it for screen readers.
export function Field({
  id,
  name,
  label,
  hint,
  error,
  defaultValue,
  maxLength,
  autoComplete = "off",
}: {
  id: string;
  name: string;
  label: string;
  hint?: React.ReactNode;
  error?: string | undefined;
  defaultValue?: string | undefined;
  maxLength: number;
  autoComplete?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        required
        maxLength={maxLength}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
      />
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
