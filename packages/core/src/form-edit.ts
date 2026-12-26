// Pure edits the form builder makes to a draft (Phase 3 slice 4). No Zod import, so the
// builder can run them in the browser. Each returns a new definition and leaves its input
// alone. Moves may break logic (a rule using a question that is now later): the builder
// allows that and flags it (owner, slice 4), and checkLogic lists it. Deletes remove what
// pointed at the deleted thing, except checks of it and sums that read it: those stay, flagged,
// for the owner to fix (owner, 2026-12-25).

import type { FormDefinition } from "./form.ts";
import { choicesOf } from "./form-format.ts";
import { picksMany } from "./form-logic-view.ts";
import type { Question } from "./form-questions.ts";
import { dropOptions, idsUsed, type Ref, renameRef, retarget, stripRef } from "./form-refs.ts";
import { isSafeId, FORM_LIMITS as L, type Layout, type QuestionType } from "./form-rules.ts";

export type { Ref } from "./form-refs.ts";

type Section = NonNullable<FormDefinition["sections"]>[number];
type Ending = NonNullable<FormDefinition["endings"]>[number];
type Variable = NonNullable<FormDefinition["variables"]>[number];

/** Types the builder offers: every type. */
export const BUILDER_TYPES = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "number",
  "date",
  "address",
  "contact",
  "single_choice",
  "multiple_choice",
  "dropdown",
  "picture_choice",
  "rating",
  "opinion_scale",
  "nps",
  "slider",
  "ranking",
  "matrix",
  "file_upload",
  "signature",
  "testimonial_consent",
] as const satisfies readonly QuestionType[];
export type BuilderType = (typeof BUILDER_TYPES)[number];

export const TYPE_NAMES: Record<QuestionType, string> = {
  short_text: "Short text",
  long_text: "Long text",
  email: "Email",
  phone: "Phone",
  number: "Number",
  date: "Date",
  address: "Address",
  contact: "Contact details",
  single_choice: "Single choice",
  multiple_choice: "Multiple choice",
  dropdown: "Dropdown",
  picture_choice: "Picture choice",
  rating: "Rating",
  opinion_scale: "Opinion scale",
  nps: "Net Promoter Score",
  slider: "Slider",
  ranking: "Ranking",
  matrix: "Matrix",
  file_upload: "File upload",
  signature: "Signature",
  testimonial_consent: "Testimonial permission",
};

/** The permission's statement until the owner words it (slice 5a). */
export const TESTIMONIAL_CONSENT_LABEL =
  "You may publish what I wrote here as a testimonial, with my name.";

export function emptyForm(): FormDefinition {
  return { layout: "steps", questions: [] };
}

/** All ids in the shared space (questions, hidden fields, variables). */
export function sharedIds(def: FormDefinition): Set<string> {
  return new Set([
    ...def.questions.map((q) => q.id),
    ...(def.hiddenFields ?? []).map((h) => h.id),
    ...(def.variables ?? []).map((v) => v.id),
  ]);
}

/**
 * An id for a new question, hidden field or variable. Not one of a deleted item that rules still
 * use: the new one would take over the old one's rules.
 */
const newId = (prefix: string, def: FormDefinition) =>
  nextId(prefix, [...sharedIds(def), ...idsUsed(def)]);

/** The first `prefix` + n not in `taken`. Always a safe id for short prefixes. */
export function nextId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = 1; ; n++) {
    const id = `${prefix}${n}`;
    if (!used.has(id)) return id;
  }
}

const opts = (...labels: string[]) => labels.map((label, i) => ({ id: `o${i + 1}`, label }));

/** A new question of `type` that passes its schema as it is. */
const UNTITLED = "Untitled question";

/** What the owner calls a question: its label, or its type until they give it one. */
export const questionName = (q: { type: QuestionType; label: string }): string =>
  q.label === UNTITLED ? TYPE_NAMES[q.type] : q.label;

export function blankQuestion(type: BuilderType, id: string): Question {
  const base = { id, label: UNTITLED, required: false };
  switch (type) {
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "nps":
    case "signature":
      return { ...base, type };
    case "testimonial_consent":
      return { ...base, type, label: TESTIMONIAL_CONSENT_LABEL };
    case "number":
      return { ...base, type, integer: false };
    case "date":
      return { ...base, type };
    case "address":
      return {
        ...base,
        type,
        parts: { line1: "required", line2: "optional", city: "required", postcode: "required" },
      };
    case "contact":
      return { ...base, type, parts: { name: "required", email: "required" } };
    case "single_choice":
    case "dropdown":
    case "multiple_choice":
      return { ...base, type, options: opts("Option 1", "Option 2") };
    case "ranking":
      return { ...base, type, options: opts("First", "Second", "Third") };
    case "picture_choice":
      // Pictures are uploaded next; until each option has one, the form cannot be published.
      return { ...base, type, options: opts("Option 1", "Option 2"), multiple: false };
    case "rating":
      return { ...base, type, scale: 5 };
    case "opinion_scale":
      return { ...base, type, start: 1, end: 10 };
    case "slider":
      return { ...base, type, min: 0, max: 100, step: 1 };
    case "matrix":
      return {
        ...base,
        type,
        rows: opts("Row 1", "Row 2"),
        columns: opts("Poor", "Fair", "Good"),
        multiple: false,
      };
    case "file_upload":
      return {
        ...base,
        type,
        maxFiles: 1,
        maxFileBytes: 10 * 1024 * 1024,
        kinds: ["image", "pdf"],
      };
  }
}

/** Adds a blank question after index `after` (at the end when absent). */
export function addQuestion(
  def: FormDefinition,
  type: BuilderType,
  after?: number,
): { def: FormDefinition; id: string } {
  const id = newId("q", def);
  const at = after === undefined ? def.questions.length : after + 1;
  let q = blankQuestion(type, id);
  let next = def;
  if (def.layout === "sections") {
    // Join the section of the question before it, or the first section.
    next = ensureSection(def);
    const before = next.questions[at - 1]?.section ?? next.sections?.[0]?.id;
    if (before) q = { ...q, section: before };
  }
  const questions = [...next.questions];
  questions.splice(at, 0, q);
  return { def: { ...next, questions }, id };
}

/** The names options, rows and columns have until the owner writes their own. */
const UNNAMED = /^(Option|Row) \d+$|^New (option|row|column)$/;

/**
 * Adds a pasted list, one on each line, skipping blank lines and repeats. Options nobody has
 * named yet take the first lines, ids and all, so rules on them stay. `left` counts the lines
 * past `most`.
 */
export function pasteOptions<T extends { id: string; label: string }>(
  items: readonly T[],
  text: string,
  most: number,
): { items: (T | { id: string; label: string })[]; left: number } {
  const have = new Set(items.map((o) => o.label));
  const lines = text
    .split(/[\r\n]+/)
    .map((l) =>
      l
        .replace(/\p{Cc}+/gu, " ")
        .trim()
        .slice(0, L.optionChars)
        .trim(),
    )
    .filter((l) => l !== "" && !have.has(l) && have.add(l));
  const next: (T | { id: string; label: string })[] = items.map((o) =>
    UNNAMED.test(o.label) ? { ...o, label: lines.shift() ?? o.label } : o,
  );
  const fit = lines.splice(0, Math.max(0, most - next.length));
  for (const label of fit) {
    const id = nextId(
      "o",
      next.map((o) => o.id),
    );
    next.push({ id, label });
  }
  return { items: next, left: lines.length };
}

/** Puts `q` in place of the question with its id. Rules forget the options it no longer has. */
export function replaceQuestion(def: FormDefinition, q: Question): FormDefinition {
  const old = def.questions.find((x) => x.id === q.id);
  const next = { ...def, questions: def.questions.map((x) => (x.id === q.id ? q : x)) };
  if (!old || !("options" in old)) return next;
  const kept = new Set(choicesOf(q).map((o) => o.id));
  const gone = new Set(
    choicesOf(old)
      .map((o) => o.id)
      .filter((id) => !kept.has(id)),
  );
  return gone.size ? dropOptions(next, q.id, gone) : next;
}

/** A question's options for another type that has them: as many as it takes, without pictures. */
function carryOptions(options: readonly { id: string; label: string }[], type: BuilderType) {
  const most =
    type === "dropdown" ? L.dropdownOptions : type === "ranking" ? L.rankingOptions : L.options;
  const kept = options.slice(0, most).map(({ id, label }) => ({ id, label }));
  // One answer cannot be put in order.
  if (type === "ranking" && kept.length === 1)
    kept.push({
      id: nextId(
        "o",
        kept.map((o) => o.id),
      ),
      label: "Option 2",
    });
  return kept;
}

/**
 * Turns a question into another type (the builder's "Question type" menu). It keeps its
 * id, title, description, required flag, section, button label, picture, its own logic and, between
 * types that have them, its options (so rules still mean the same answers); the type's other
 * settings start blank. Logic that reads its answer may no longer fit the new type: that is
 * flagged, not fixed.
 */
export function changeType(def: FormDefinition, id: string, type: BuilderType): FormDefinition {
  const q = def.questions.find((x) => x.id === id);
  if (!q || q.type === type) return def;
  const next: Record<string, unknown> = { ...blankQuestion(type, id) };
  const keep = {
    label: q.label,
    help: q.help,
    required: q.required,
    section: q.section,
    button: q.button,
    picture: q.picture,
    showIf: q.showIf,
    rules: q.rules,
    options: "options" in q && "options" in next ? carryOptions(q.options, type) : undefined,
    multiple: type === "picture_choice" ? picksMany(q) : undefined,
    ...(type === "single_choice" || type === "multiple_choice"
      ? {
          other: ("other" in q && q.other) || undefined,
          shuffle: ("shuffle" in q && q.shuffle) || undefined,
        }
      : {}),
  };
  for (const [k, v] of Object.entries(keep)) if (v !== undefined) next[k] = v;
  return replaceQuestion(def, next as Question);
}

/** Moves the question at `from` to index `to`. Logic it breaks is flagged, not fixed. */
export function moveQuestion(def: FormDefinition, from: number, to: number): FormDefinition {
  const n = def.questions.length;
  if (from === to || from < 0 || from >= n || to < 0 || to >= n) return def;
  const questions = [...def.questions];
  const [q] = questions.splice(from, 1);
  if (!q) return def;
  questions.splice(to, 0, q);
  return { ...def, questions };
}

/** A copy of the question right after it, with a new id and no logic of its own. */
export function duplicateQuestion(
  def: FormDefinition,
  id: string,
): { def: FormDefinition; id: string } {
  const i = def.questions.findIndex((q) => q.id === id);
  const q = def.questions[i];
  if (!q) return { def, id };
  const copyId = newId("q", def);
  const { rules: _r, showIf: _s, ...rest } = q;
  const questions = [...def.questions];
  questions.splice(i + 1, 0, { ...rest, id: copyId });
  return { def: { ...def, questions }, id: copyId };
}

/**
 * Deletes a question. Rules that went to it go to what came after it; checks and sums that
 * use its answer stay, unfinished.
 */
export function deleteQuestion(def: FormDefinition, id: string): FormDefinition {
  const next = def.questions[def.questions.findIndex((q) => q.id === id) + 1];
  const end = def.endings?.[0];
  const to = next ? { question: next.id } : end && { ending: end.id };
  const kept = to ? retarget(def, { question: id }, to) : def;
  const rest = { ...kept, questions: kept.questions.filter((q) => q.id !== id) };
  return stripRef(rest, { kind: "answer", id });
}

// Layout ---------------------------------------------------------------------------------

/** Changing to sections puts every question in one section; leaving it drops sections. */
export function setLayout(def: FormDefinition, layout: Layout): FormDefinition {
  if (layout === def.layout) return def;
  if (layout === "sections") {
    const withSection = ensureSection({ ...def, layout });
    const first = withSection.sections?.[0]?.id;
    return {
      ...withSection,
      questions: withSection.questions.map((q) => (q.section ? q : { ...q, section: first })),
    };
  }
  const { sections: _s, ...rest } = def;
  return {
    ...rest,
    layout,
    questions: def.questions.map(({ section: _x, ...q }) => q as Question),
  };
}

function ensureSection(def: FormDefinition): FormDefinition {
  if ((def.sections?.length ?? 0) > 0) return def;
  return { ...def, sections: [{ id: "s1", title: "Page 1" }] };
}

export function addSection(def: FormDefinition): FormDefinition {
  const sections = def.sections ?? [];
  const id = nextId(
    "s",
    sections.map((s) => s.id),
  );
  return { ...def, sections: [...sections, { id, title: `Page ${sections.length + 1}` }] };
}

export function replaceSection(def: FormDefinition, section: Section): FormDefinition {
  return {
    ...def,
    sections: (def.sections ?? []).map((s) => (s.id === section.id ? section : s)),
  };
}

/** Deletes a section; its questions join the section before it (or the next one). */
export function deleteSection(def: FormDefinition, id: string): FormDefinition {
  const sections = def.sections ?? [];
  const k = sections.findIndex((s) => s.id === id);
  if (k < 0 || sections.length <= 1) return def;
  const heir = (sections[k - 1] ?? sections[k + 1])?.id;
  return {
    ...def,
    sections: sections.filter((s) => s.id !== id),
    questions: def.questions.map((q) => (q.section === id ? { ...q, section: heir } : q)),
  };
}

// Hidden fields, variables, endings --------------------------------------------------------

export function addHiddenField(def: FormDefinition): FormDefinition {
  const id = newId("h", def);
  return { ...def, hiddenFields: [...(def.hiddenFields ?? []), { id }] };
}

export function addVariable(def: FormDefinition): FormDefinition {
  const id = newId("score", def);
  return { ...def, variables: [...(def.variables ?? []), { id, initial: 0 }] };
}

export function replaceVariable(def: FormDefinition, v: Variable): FormDefinition {
  return { ...def, variables: (def.variables ?? []).map((x) => (x.id === v.id ? v : x)) };
}

export function setWelcome(
  def: FormDefinition,
  welcome: FormDefinition["welcome"],
): FormDefinition {
  const { welcome: _, ...rest } = def;
  return welcome ? { ...rest, welcome: dropUndefined(welcome) } : rest;
}

export function addEnding(def: FormDefinition): FormDefinition {
  const endings = def.endings ?? [];
  const id = nextId(
    "end",
    endings.map((e) => e.id),
  );
  return { ...def, endings: [...endings, { id, title: "Thank you!" }] };
}

/** A copy of an ending right after it, with a new id. Rules keep pointing at the original. */
export function duplicateEnding(
  def: FormDefinition,
  id: string,
): { def: FormDefinition; id: string } {
  const endings = [...(def.endings ?? [])];
  const i = endings.findIndex((e) => e.id === id);
  const e = endings[i];
  if (!e) return { def, id };
  const copyId = nextId(
    "end",
    endings.map((x) => x.id),
  );
  endings.splice(i + 1, 0, { ...e, id: copyId });
  return { def: { ...def, endings }, id: copyId };
}

export function replaceEnding(def: FormDefinition, ending: Ending): FormDefinition {
  return { ...def, endings: (def.endings ?? []).map((e) => (e.id === ending.id ? ending : e)) };
}

/**
 * Moves an ending. The first is the default, shown when no rule picks another (walk), so
 * "make default" is a move to the top (builder refresh, DECISIONS 2026-12-12).
 */
export function moveEnding(def: FormDefinition, from: number, to: number): FormDefinition {
  const endings = [...(def.endings ?? [])];
  const n = endings.length;
  if (from === to || from < 0 || from >= n || to < 0 || to >= n) return def;
  const [e] = endings.splice(from, 1);
  if (!e) return def;
  endings.splice(to, 0, e);
  return { ...def, endings };
}

type Settings = NonNullable<FormDefinition["settings"]>;

/**
 * Changes the form's settings. A key set to undefined is removed, and settings with
 * nothing left are dropped, so a form that keeps the defaults stores none.
 */
export function setSettings(def: FormDefinition, patch: Partial<Settings>): FormDefinition {
  const merged: Record<string, unknown> = { ...def.settings, ...patch };
  const preview = patch.preview ?? def.settings?.preview;
  merged.preview = preview && dropUndefined(preview);
  if (merged.preview && Object.keys(merged.preview).length === 0) merged.preview = undefined;
  const theme = patch.theme ?? def.settings?.theme;
  merged.theme = theme && dropUndefined(theme);
  if (merged.theme && Object.keys(merged.theme).length === 0) merged.theme = undefined;
  const settings = dropUndefined(merged) as Settings;
  const { settings: _, ...rest } = def;
  return Object.keys(settings).length === 0 ? rest : { ...rest, settings };
}

function dropUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Deletes a hidden field, variable or ending. Rules that check it and sums that read it stay,
 * unfinished; calculations that change a deleted variable go. Rules that went to a deleted
 * ending go to the usual one, so they still end the form.
 */
export function deleteItem(from: FormDefinition, ref: Exclude<Ref, { kind: "answer" }>) {
  const usual = ref.kind === "ending" && from.endings?.find((e) => e.id !== ref.id);
  const def = usual ? retarget(from, { ending: ref.id }, { ending: usual.id }) : from;
  const drop = <T extends { id: string }>(list: T[] | undefined) =>
    list?.filter((x) => x.id !== ref.id);
  const next: FormDefinition =
    ref.kind === "hidden"
      ? { ...def, hiddenFields: drop(def.hiddenFields) }
      : ref.kind === "var"
        ? { ...def, variables: drop(def.variables) }
        : { ...def, endings: drop(def.endings) };
  return stripRef(next, ref);
}

/**
 * Renames a hidden field or variable and every use of it. Hidden-field ids are the names
 * in the form's link (?plan=pro). Returns the definition unchanged when `to` is not a safe
 * id or is taken. The name of a deleted one is free: typing it again gives it its rules back.
 */
export function renameItem(
  def: FormDefinition,
  ref: Extract<Ref, { kind: "hidden" | "var" }>,
  to: string,
): FormDefinition {
  if (to === ref.id || !isSafeId(to) || sharedIds(def).has(to)) return def;
  const swap = <T extends { id: string }>(list: T[] | undefined) =>
    list?.map((x) => (x.id === ref.id ? { ...x, id: to } : x));
  const renamed =
    ref.kind === "hidden"
      ? { ...def, hiddenFields: swap(def.hiddenFields) }
      : { ...def, variables: swap(def.variables) };
  return renameRef(renamed, ref, to);
}

/**
 * Where a hidden field or variable is used: the ids of the questions and the names of the
 * endings ("ending 2") whose logic or text would change if it were renamed.
 */
export function usesOf(
  def: FormDefinition,
  ref: Extract<Ref, { kind: "hidden" | "var" }>,
): string[] {
  const probe = renameRef(def, ref, `${ref.id}\u0000`);
  const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  return [
    ...(changed(def.welcome, probe.welcome) ? ["welcome page"] : []),
    ...def.questions.filter((q, i) => changed(q, probe.questions[i])).map((q) => q.id),
    ...(def.endings ?? []).flatMap((e, i) =>
      changed(e, probe.endings?.[i]) ? [`ending ${i + 1}`] : [],
    ),
  ];
}
