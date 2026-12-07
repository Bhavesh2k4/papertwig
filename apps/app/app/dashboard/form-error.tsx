import { Alert, AlertDescription } from "@papertwig/ui/components/alert";

// An error about the whole form, such as a project that no longer exists or a plan limit.
export function FormError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
