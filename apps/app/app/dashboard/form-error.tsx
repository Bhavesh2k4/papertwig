import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import type { ReactNode } from "react";

// An error about the whole form, such as a project that no longer exists or a plan limit.
// `children` follow the message: a link to what to do about it.
export function FormError({
  message,
  children,
}: {
  message: string | undefined;
  children?: ReactNode;
}) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>
        {message}
        {children}
      </AlertDescription>
    </Alert>
  );
}
