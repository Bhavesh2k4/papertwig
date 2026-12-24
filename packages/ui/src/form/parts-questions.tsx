"use client";

import type { AddressPart, ContactPart } from "@papertwig/core/form-rules";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@papertwig/ui/components/select";
import { COUNTRIES } from "./countries";
import { usePopupTheme } from "./theme";
import type { QuestionProps } from "./types";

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
  phone: { label: "Phone, with country code", auto: "tel", type: "tel" },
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
  const popupTheme = usePopupTheme();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(Object.keys(ADDRESS) as AddressPart[]).flatMap((part) => {
        const mode = q.parts[part];
        if (!mode) return [];
        const id = `${inputId}-${part}`;
        const v = typeof parts[part] === "string" ? (parts[part] as string) : "";
        return [
          <Part key={part} id={id} label={ADDRESS[part].label} mode={mode}>
            {part === "country" ? (
              <Select
                items={COUNTRIES}
                value={v || null}
                onValueChange={(c) => set(part, c ?? undefined)}
              >
                <SelectTrigger
                  id={id}
                  className="h-11 w-full"
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                >
                  <SelectValue placeholder="Pick a country" />
                </SelectTrigger>
                <SelectContent className="customer-look" style={popupTheme}>
                  {COUNTRIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={id}
                autoComplete={ADDRESS[part].auto}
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
    <div className="grid gap-3">
      {(Object.keys(CONTACT) as ContactPart[]).flatMap((part) => {
        const mode = q.parts[part];
        if (!mode) return [];
        const id = `${inputId}-${part}`;
        return [
          <Part key={part} id={id} label={CONTACT[part].label} mode={mode}>
            <Input
              id={id}
              type={CONTACT[part].type}
              autoComplete={CONTACT[part].auto}
              value={typeof parts[part] === "string" ? (parts[part] as string) : ""}
              onChange={(e) => onChange({ ...parts, [part]: e.target.value })}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              aria-required={mode === "required" || undefined}
            />
          </Part>,
        ];
      })}
    </div>
  );
}
