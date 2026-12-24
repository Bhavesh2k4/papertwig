"use client";

// Loaded only on forms with a phone question (ARCHITECTURE.md, performance budgets).
// libphonenumber-js (min metadata) turns a national number plus country into E.164, which
// is what the server stores. Its stricter "is this number real" check is not used: the
// server accepts any E.164 shape (DECISIONS, slice 1), and the two must agree.
import { Input } from "@papertwig/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@papertwig/ui/components/select";
import {
  AsYouType,
  type CountryCode,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";
import { useEffect, useState } from "react";
import { COUNTRIES } from "./countries";
import { usePopupTheme } from "./theme";
import type { QuestionProps } from "./types";

const items = COUNTRIES.filter((c) => isSupportedCountry(c.value)).map((c) => ({
  value: c.value,
  label: `${c.label} +${getCountryCallingCode(c.value as CountryCode)}`,
}));

/** E.164 if the text reads as a number for this country, else the text as typed. */
function toAnswer(text: string, country: CountryCode | null): string | undefined {
  const t = text.trim();
  if (t === "") return undefined;
  const parsed = parsePhoneNumberFromString(t, country ?? undefined);
  return parsed?.number ?? t;
}

export default function PhoneQuestion({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  invalid,
}: QuestionProps<"phone">) {
  const [text, setText] = useState(typeof value === "string" ? value : "");
  const [country, setCountry] = useState<CountryCode | null>(null);

  // The visitor's region from the browser, after hydration so server and client agree.
  useEffect(() => {
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (region && isSupportedCountry(region)) setCountry((c) => c ?? region);
  }, []);

  return (
    <div className="flex max-w-md flex-wrap gap-2">
      <Select
        items={items}
        value={country}
        onValueChange={(c) => {
          const next = c && isSupportedCountry(c) ? c : null;
          setCountry(next);
          onChange(toAnswer(text, next));
        }}
      >
        <SelectTrigger
          id={`${inputId}-country`}
          className="h-11 w-full sm:w-48"
          aria-label="Country code"
        >
          <SelectValue placeholder="Country code" />
        </SelectTrigger>
        <SelectContent className="customer-look" style={usePopupTheme()}>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id={inputId}
        type="tel"
        autoComplete="tel"
        className="min-w-0 flex-1"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(toAnswer(e.target.value, country));
        }}
        onBlur={() => {
          if (text.trim() !== "") setText(new AsYouType(country ?? undefined).input(text));
        }}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-required={q.required || undefined}
      />
    </div>
  );
}
