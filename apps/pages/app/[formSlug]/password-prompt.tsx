import { PASSWORD_ERRORS, PASSWORD_MAX } from "@papertwig/core/form-password";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";

// The form's password (builder refresh). A plain HTML form to POST /unlock, so it works
// before scripts load; the questions stay on the server until the password is right. The
// link's values ride along in `back`, so prefilled and hidden fields survive.
export function PasswordPrompt({
  formSlug,
  link,
  failed,
}: {
  formSlug: string;
  link: URLSearchParams;
  failed: boolean;
}) {
  const back = new URLSearchParams(link);
  back.delete("unlock");
  return (
    <form
      method="post"
      action={`/unlock?${new URLSearchParams({ form: formSlug })}`}
      className="grid max-w-sm gap-4"
    >
      <p className="text-muted-foreground">This form needs a password.</p>
      <input type="hidden" name="back" value={back.toString()} />
      <div className="grid gap-2">
        <Label htmlFor="form-password">Password</Label>
        <Input
          id="form-password"
          name="password"
          type="password"
          required
          maxLength={PASSWORD_MAX}
          autoComplete="off"
          autoFocus
          aria-invalid={failed || undefined}
          aria-describedby={failed ? "form-password-error" : undefined}
        />
        {failed ? (
          <p id="form-password-error" role="alert" className="text-sm font-medium text-destructive">
            {PASSWORD_ERRORS.wrong}
          </p>
        ) : null}
      </div>
      <Button type="submit" size="lg" className="justify-self-start">
        Open the form
      </Button>
    </form>
  );
}
