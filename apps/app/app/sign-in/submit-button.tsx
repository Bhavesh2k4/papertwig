"use client";

import { Button } from "@papertwig/ui/components/button";
import { useEffect, useRef, useState } from "react";

/** sessionStorage key for "Send it again" on the check-email page (this tab only). */
export const LAST_EMAIL_KEY = "papertwig:sign-in-email";

// A submit button for a plain HTML form post. It disables itself once the form submits,
// so a double click sends one email, and comes back if the browser restores the page
// from its back-forward cache. Without JavaScript the form still works. With
// `rememberEmail`, the address typed is kept in this tab's sessionStorage, so the next
// page can send the link again without putting the address in a URL.
export function SubmitButton({
  children,
  pendingLabel,
  variant,
  rememberEmail = false,
}: {
  children: React.ReactNode;
  pendingLabel: string;
  variant?: "default" | "outline";
  rememberEmail?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => {
      setPending(true);
      const email = form.elements.namedItem("email");
      if (rememberEmail && email instanceof HTMLInputElement) {
        try {
          sessionStorage.setItem(LAST_EMAIL_KEY, email.value.trim());
        } catch {
          // Storage can be off; "Send it again" then falls back to the sign-in page.
        }
      }
    };
    const onPageShow = () => setPending(false);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [rememberEmail]);

  return (
    <Button
      ref={ref}
      type="submit"
      variant={variant}
      size="lg"
      className="h-[46px] w-full gap-2.5 rounded-[10px] pointer-coarse:h-12"
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
