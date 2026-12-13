import { readSignupSource } from "@papertwig/core/badge";
import type { Metadata } from "next";
import { MAGIC_LINK_MINUTES } from "@/lib/auth.ts";
import { AuthShell, AuthTitle } from "../auth-shell";
import { SendAgain } from "./send-again";

export const metadata: Metadata = { title: "Check your email" };

// The address is not shown: putting it in the URL would write it to request logs. A signup
// source (`?from=badge`) is kept for "Send it again".
export default async function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const source = readSignupSource((await searchParams).from);
  return (
    <AuthShell>
      <AuthTitle>Check your email</AuthTitle>
      <p className="mt-3 text-[0.9375rem] leading-[1.55] text-muted-foreground">
        We sent a sign-in link to your inbox. It works once and expires in {MAGIC_LINK_MINUTES}{" "}
        minutes.
      </p>
      <div className="mt-7 rounded-[10px] border-[1.5px] border-dashed border-input px-4 py-3.5 text-sm leading-normal text-muted-foreground">
        Nothing yet? Check spam, or wait a minute and send it again.
      </div>
      <SendAgain source={source} />
    </AuthShell>
  );
}
