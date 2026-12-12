"use client";

import { firstName, greeting } from "@papertwig/core/dashboard";
import { useEffect, useState } from "react";

// The greeting uses the visitor's own clock, so it is set after hydration; the server
// renders a neutral "Hello" (no hydration mismatch).
export function Greeting({ name }: { name: string }) {
  const [hello, setHello] = useState("Hello");
  useEffect(() => setHello(greeting(new Date().getHours())), []);
  const first = firstName(name);
  return (
    <>
      {hello}
      {first ? `, ${first}` : ""}
    </>
  );
}
