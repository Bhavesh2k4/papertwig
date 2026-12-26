"use client";

// Loaded only on forms that ask for a phone number (ARCHITECTURE.md, performance budgets).
// libphonenumber-js (min metadata) turns a national number plus country into E.164, which
// is what the server stores. Its stricter "is this number real" check is not used: the
// server accepts any E.164 shape (DECISIONS, slice 1), and the two must agree.
import { Input } from "@papertwig/ui/components/input";
import {
  AsYouType,
  type CountryCode,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";
import { useEffect, useState } from "react";
import { COUNTRIES } from "./countries";
import SearchSelect from "./search-select";
import { linePart } from "./stage";

const items = COUNTRIES.filter((c) => isSupportedCountry(c.value)).map((c) => ({
  value: c.value,
  label: c.label,
  code: `+${getCountryCallingCode(c.value as CountryCode)}`,
}));

const supported = (c: string | null | undefined): CountryCode | null =>
  c && isSupportedCountry(c) ? c : null;

/** E.164 if the text reads as a number for this country, else the text as typed. */
function toAnswer(text: string, country: CountryCode | null): string | undefined {
  const t = text.trim();
  if (t === "") return undefined;
  const parsed = parsePhoneNumberFromString(t, country ?? undefined);
  return parsed?.number ?? t;
}

/** A country and the number, for a phone question and a contact's phone. */
export default function PhoneInput({
  start,
  value,
  onChange,
  id,
  className,
  ...aria
}: {
  /** The country it starts on; the visitor's own when unset. */
  start: string | undefined;
  value: unknown;
  onChange: (value: string | undefined) => void;
  id: string;
  className?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: true | undefined;
  "aria-required"?: true | undefined;
}) {
  const [text, setText] = useState(typeof value === "string" ? value : "");
  const [picked, setPicked] = useState<CountryCode | null>(null);
  const [local, setLocal] = useState<CountryCode | null>(null);
  const country = picked ?? supported(start) ?? local;

  // The visitor's region from the browser, after hydration so server and client agree.
  useEffect(() => {
    setLocal(supported(new Intl.Locale(navigator.language).maximize().region));
  }, []);

  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-end gap-4">
      <SearchSelect
        id={`${id}-country`}
        aria-label="Country code"
        items={items}
        value={country}
        placeholder="Country"
        search="Search countries"
        className={className ?? linePart}
        onChange={(c) => {
          const next = supported(c);
          setPicked(next);
          onChange(toAnswer(text, next));
        }}
      />
      <Input
        {...aria}
        id={id}
        type="tel"
        autoComplete="tel"
        className={className ?? linePart}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(toAnswer(e.target.value, country));
        }}
        onBlur={() => {
          if (text.trim() !== "") setText(new AsYouType(country ?? undefined).input(text));
        }}
      />
    </div>
  );
}
