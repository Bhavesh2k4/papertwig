import type { QuestionType } from "@papertwig/core";
import type { BuilderType } from "@papertwig/core/form-edit";
import {
  AlignLeftIcon,
  CalendarIcon,
  ChartNoAxesColumnIncreasingIcon,
  ChevronDownSquareIcon,
  CircleDotIcon,
  Columns4Icon,
  Grid3x3Icon,
  HashIcon,
  ImageIcon,
  ListOrderedIcon,
  type LucideIcon,
  MailIcon,
  MapPinIcon,
  MessageSquareQuoteIcon,
  SignatureIcon,
  SlidersHorizontalIcon,
  SmartphoneIcon,
  SquareCheckIcon,
  StarIcon,
  TextIcon,
  UploadIcon,
  UserRoundIcon,
} from "lucide-react";

// One icon per question type, for the question list and the add-question palette, each on
// a tile in its group's colour (owner's builder handoff).
export const TYPE_ICONS: Record<QuestionType, LucideIcon> = {
  short_text: TextIcon,
  long_text: AlignLeftIcon,
  email: MailIcon,
  phone: SmartphoneIcon,
  number: HashIcon,
  date: CalendarIcon,
  address: MapPinIcon,
  contact: UserRoundIcon,
  single_choice: CircleDotIcon,
  multiple_choice: SquareCheckIcon,
  dropdown: ChevronDownSquareIcon,
  picture_choice: ImageIcon,
  rating: StarIcon,
  opinion_scale: ChartNoAxesColumnIncreasingIcon,
  nps: Columns4Icon,
  slider: SlidersHorizontalIcon,
  ranking: ListOrderedIcon,
  matrix: Grid3x3Icon,
  file_upload: UploadIcon,
  signature: SignatureIcon,
  testimonial_consent: MessageSquareQuoteIcon,
};

/** The palette's groups, in order. Every builder type is in exactly one. */
export const TYPE_GROUPS: { title: string; tile: string; types: BuilderType[] }[] = [
  { title: "Contact", tile: "bg-qtype-contact", types: ["contact", "email", "phone", "address"] },
  {
    title: "Text & numbers",
    tile: "bg-qtype-text",
    types: ["short_text", "long_text", "number", "date"],
  },
  {
    title: "Choice",
    tile: "bg-qtype-choice",
    types: ["single_choice", "multiple_choice", "dropdown", "picture_choice", "ranking", "matrix"],
  },
  { title: "Rating", tile: "bg-qtype-rating", types: ["rating", "opinion_scale", "nps", "slider"] },
  {
    title: "Other",
    tile: "bg-qtype-other",
    types: ["file_upload", "signature", "testimonial_consent"],
  },
];

/** The palette's first column. */
export const POPULAR: BuilderType[] = ["short_text", "email", "single_choice", "contact"];

/** The tile colour class of a type's group. */
export function typeTile(type: QuestionType): string {
  return TYPE_GROUPS.find((g) => (g.types as QuestionType[]).includes(type))?.tile ?? "bg-muted";
}

/** One line per type, in the palette's footer. */
export const TYPE_HINTS: Record<BuilderType, string> = {
  contact: "Name, email and phone in one step",
  email: "An email address, checked as they type",
  phone: "A phone number with its country",
  address: "Street, city, postcode and country",
  short_text: "A line of text, like a name",
  long_text: "A few sentences or more",
  number: "A number, with a lowest and highest if you like",
  date: "A day picked from a calendar",
  single_choice: "Pick one from a list",
  multiple_choice: "Pick any number from a list",
  dropdown: "Pick one from a long list",
  picture_choice: "Pick from pictures",
  ranking: "Put options in order",
  matrix: "The same choice for several rows",
  rating: "Stars, from one to ten",
  opinion_scale: "A number on a scale",
  nps: "How likely they are to recommend you, 0 to 10",
  slider: "A value along a range",
  file_upload: "A file, such as a CV or a photo",
  signature: "A drawn or typed signature",
  testimonial_consent: "Their permission to publish answers as a testimonial",
};
