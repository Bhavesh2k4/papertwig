// Sample forms for /dev/form (development only) and e2e/form-renderer.spec.ts. Each is
// parsed with the real FormDefinition schema on the page, so a sample that breaks the
// schema fails loudly. Not customer content: invented questions for testing.

const picture = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const opts = (...labels: string[]) =>
  labels.map((label) => ({ id: label.toLowerCase().replace(/\W+/g, "-"), label }));

/** Every question type on one page; only the name is required. */
const every = {
  layout: "single",
  questions: [
    {
      id: "name",
      type: "short_text",
      label: "Your name",
      required: true,
      help: "First name is fine.",
    },
    { id: "story", type: "long_text", label: "Tell us more, {{q:name}}", required: false },
    { id: "email", type: "email", label: "Email", required: false },
    { id: "phone", type: "phone", label: "Phone", required: false },
    { id: "age", type: "number", label: "Age", required: false, integer: true, min: 0, max: 130 },
    { id: "day", type: "date", label: "Start date", required: false, min: "2020-01-01" },
    {
      id: "home",
      type: "address",
      label: "Address",
      required: false,
      parts: { line1: "required", city: "required", postcode: "optional", country: "required" },
    },
    {
      id: "who",
      type: "contact",
      label: "Contact details",
      required: false,
      parts: { name: "required", email: "required", phone: "optional" },
    },
    {
      id: "plan",
      type: "single_choice",
      label: "Plan",
      required: false,
      options: opts("Free", "Pro"),
    },
    {
      id: "tools",
      type: "multiple_choice",
      label: "Tools you use",
      required: false,
      options: opts("Forms", "Board", "Wall"),
      maxPicks: 2,
    },
    {
      id: "city",
      type: "dropdown",
      label: "Nearest city",
      required: false,
      options: opts("Leeds", "Pune", "Lagos"),
    },
    {
      id: "look",
      type: "picture_choice",
      label: "Pick a look",
      required: false,
      multiple: false,
      options: [
        { id: "calm", label: "Calm", imageId: picture(1) },
        { id: "bold", label: "Bold", imageId: picture(2) },
      ],
    },
    { id: "stars", type: "rating", label: "Rate us", required: false, scale: 5 },
    {
      id: "agree",
      type: "opinion_scale",
      label: "It was easy",
      required: false,
      start: 1,
      end: 5,
      startLabel: "Disagree",
      endLabel: "Agree",
    },
    { id: "nps", type: "nps", label: "Would you recommend us?", required: false },
    { id: "budget", type: "slider", label: "Budget", required: false, min: 0, max: 100, step: 5 },
    {
      id: "order",
      type: "ranking",
      label: "Rank these",
      required: false,
      options: opts("Price", "Speed", "Support"),
    },
    {
      id: "grid",
      type: "matrix",
      label: "How do you feel about",
      required: false,
      multiple: false,
      rows: opts("Setup", "Design"),
      columns: opts("Bad", "Fine", "Great"),
    },
    {
      id: "files",
      type: "file_upload",
      label: "Attachments",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1_048_576,
      kinds: ["image", "pdf"],
    },
    { id: "sign", type: "signature", label: "Sign here", required: false },
    {
      id: "permission",
      type: "testimonial_consent",
      label: "You may publish what I wrote here as a testimonial, with my name.",
      required: false,
    },
  ],
};

/** Steps with logic: a jump, a quiz score, recall and two endings. */
const branching = {
  layout: "steps",
  hiddenFields: [{ id: "ref" }],
  variables: [{ id: "score", initial: 0 }],
  endings: [
    {
      id: "done",
      title: "Thanks, {{q:name}}",
      body: "You scored {{v:score}}. Came from: {{h:ref}}",
    },
    { id: "nopet", title: "No pet, no problem", body: "Thanks for stopping by." },
  ],
  questions: [
    { id: "name", type: "short_text", label: "What is your name?", required: true },
    {
      id: "pet",
      type: "single_choice",
      label: "Do you have a pet, {{q:name}}?",
      required: true,
      options: opts("Yes", "No"),
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "pet" }, op: "any_of", value: ["no"] }],
          },
          jump: { ending: "nopet" },
        },
      ],
    },
    {
      id: "kind",
      type: "single_choice",
      label: "Which kind?",
      required: true,
      options: opts("Cat", "Dog"),
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "kind" }, op: "any_of", value: ["dog"] }],
          },
          set: [{ var: "score", op: "add", value: 10 }],
        },
      ],
    },
    { id: "about", type: "long_text", label: "Tell us about them", required: false },
    {
      id: "pet-age",
      type: "number",
      label: "How old is your {{q:kind}}?",
      required: true,
      integer: true,
      min: 0,
    },
  ],
};

/** Sections, with a jump out of the first section part way through. */
const sections = {
  layout: "sections",
  sections: [
    { id: "you", title: "About you" },
    { id: "work", title: "Your work", description: "A few questions about your job." },
    { id: "end", title: "Last thing" },
  ],
  questions: [
    {
      id: "student",
      type: "single_choice",
      label: "Are you a student?",
      required: true,
      section: "you",
      options: opts("Yes", "No"),
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "student" }, op: "any_of", value: ["yes"] }],
          },
          jump: { question: "comments" },
        },
      ],
    },
    { id: "email", type: "email", label: "Work email", required: true, section: "you" },
    { id: "role", type: "short_text", label: "Job title", required: true, section: "work" },
    {
      id: "team",
      type: "number",
      label: "Team size",
      required: false,
      section: "work",
      integer: true,
      min: 1,
    },
    { id: "comments", type: "long_text", label: "Anything else?", required: false, section: "end" },
  ],
};

/** No heavy question types: the page must not load their code. */
const light = {
  layout: "single",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: true },
    {
      id: "plan",
      type: "single_choice",
      label: "Plan",
      required: false,
      options: opts("Free", "Pro"),
    },
  ],
};

/** Goes on by itself after a choice, unless that choice ends the form. */
const auto = {
  layout: "steps",
  settings: { autoAdvance: true },
  endings: [{ id: "done", title: "All done" }],
  questions: [
    {
      id: "more",
      type: "single_choice",
      label: "Got a minute?",
      required: true,
      options: opts("Yes", "No"),
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "more" }, op: "any_of", value: ["yes"] }],
          },
          jump: { question: "how" },
        },
        { jump: { ending: "done" } },
      ],
    },
    {
      id: "how",
      type: "single_choice",
      label: "How was it?",
      required: true,
      options: opts("Good", "Bad"),
    },
  ],
};

/** Room for more text than one response may hold. */
const long = {
  layout: "single",
  questions: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    id: `part-${n}`,
    type: "long_text",
    label: `Part ${n}`,
    required: false,
  })),
};

export const SAMPLES = { every, branching, sections, light, auto, long } as const;
export type SampleName = keyof typeof SAMPLES;
