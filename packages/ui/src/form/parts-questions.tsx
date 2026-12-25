"use client";

import type { AddressPart, ContactPart } from "@papertwig/core/form-rules";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Skeleton } from "@papertwig/ui/components/skeleton";
import { lazy, Suspense } from "react";
import { COUNTRIES } from "./countries";
import { linePart } from "./stage";
import type { QuestionProps } from "./types";

const PhoneInput = lazy(() => import("./phone-input"));
const SearchSelect = lazy(() => import("./search-select"));
const waiting = <Skeleton className="h-10 w-full rounded-lg" />;

const ADDRESS: Record<AddressPart, { label: string; auto: string }> = {
  line1: { label: "Address line 1", auto: "address-line1" },
  line2: { label: "Address line 2", auto: "address-line2" },
  city: { label: "City", auto: "address-level2" },
  region: { label: "State or region", auto: "address-level1" },
  postcode: { label: "Postcode", auto: "postal-code" },
  country: { label: "Country", auto: "country" },
};

const CONTACT: Record<ContactPart, { label: string; auto: string; type: string }> = {
  name: { label: "Name", auto: "name", type: "text" },
  email: { label: "Email", auto: "email", type: "email" },
  phone: { label: "Phone", auto: "tel", type: "tel" },
};

const asParts = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function Part({
  id,
  label,
  mode,
  children,
}: {
  id: string;
  label: string;
  mode: "optional" | "required";
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {mode === "optional" ? (
          <span className="font-normal text-muted-foreground">(optional)</span>
        ) : null}
      </Label>
      {children}
    </div>
  );
}

export function Address({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"address">) {
  const parts = asParts(value);
  const set = (part: string, v: unknown) => onChange({ ...parts, [part]: v });
  return (
    <div className="grid gap-x-6 gap-y-5 @xl:grid-cols-2">
      {(Object.keys(ADDRESS) as AddressPart[]).flatMap((part) => {
        const mode = q.parts[part];
        if (!mode) return [];
        const id = `${inputId}-${part}`;
        const v = typeof parts[part] === "string" ? (parts[part] as string) : "";
        return [
          <Part key={part} id={id} label={ADDRESS[part].label} mode={mode}>
            {part === "country" ? (
              <Suspense fallback={waiting}>
                <SearchSelect
                  id={id}
                  items={COUNTRIES}
                  value={v || null}
                  onChange={(c) => set(part, c ?? undefined)}
                  placeholder="Pick a country"
                  search="Search countries"
                  className={linePart}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                />
              </Suspense>
            ) : (
              <Input
                id={id}
                autoComplete={ADDRESS[part].auto}
                className={linePart}
                value={v}
                onChange={(e) => set(part, e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                aria-required={mode === "required" || undefined}
              />
            )}
          </Part>,
        ];
      })}
    </div>
  );
}

export function Contact({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"contact">) {
  const parts = asParts(value);
  return (
    <div className="grid gap-5">
      {(Object.keys(CONTACT) as ContactPart[]).flatMap((part) => {
        const mode = q.parts[part];
        if (!mode) return [];
        const id = `${inputId}-${part}`;
        return [
          <Part key={part} id={id} label={CONTACT[part].label} mode={mode}>
            {part === "phone" ? (
              <Suspense fallback={waiting}>
                <PhoneInput
                  key={q.country}
                  id={id}
                  start={q.country}
                  value={parts.phone}
                  onChange={(phone) => onChange({ ...parts, phone })}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  aria-required={mode === "required" || undefined}
                />
              </Suspense>
            ) : (
              <Input
                id={id}
                type={CONTACT[part].type}
                autoComplete={CONTACT[part].auto}
                className={linePart}
                value={typeof parts[part] === "string" ? (parts[part] as string) : ""}
                onChange={(e) => onChange({ ...parts, [part]: e.target.value })}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                aria-required={mode === "required" || undefined}
              />
            )}
          </Part>,
        ];
      })}
    </div>
  );
}
