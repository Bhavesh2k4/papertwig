import type { QuestionType } from "@papertwig/core";
import type { BuilderType } from "@papertwig/core/form-edit";
import {
  AlignLeftIcon,
  ArrowDownUpIcon,
  AtSignIcon,
  CalendarIcon,
  ChevronDownSquareIcon,
  CircleDotIcon,
  ContactIcon,
  GaugeIcon,
  Grid3x3Icon,
  HashIcon,
  ImageIcon,
  type LucideIcon,
  MapPinIcon,
  PaperclipIcon,
  PenLineIcon,
  PhoneIcon,
  SlidersHorizontalIcon,
  SquareCheckIcon,
  StarIcon,
  TextCursorInputIcon,
  ThumbsUpIcon,
} from "lucide-react";

// One icon per question type, for the question list and the add-question palette.
export const TYPE_ICONS: Record<QuestionType, LucideIcon> = {
  short_text: TextCursorInputIcon,
  long_text: AlignLeftIcon,
  email: AtSignIcon,
  phone: PhoneIcon,
  number: HashIcon,
  date: CalendarIcon,
  address: MapPinIcon,
  contact: ContactIcon,
  single_choice: CircleDotIcon,
  multiple_choice: SquareCheckIcon,
  dropdown: ChevronDownSquareIcon,
  picture_choice: ImageIcon,
  rating: StarIcon,
  opinion_scale: GaugeIcon,
  nps: ThumbsUpIcon,
  slider: SlidersHorizontalIcon,
  ranking: ArrowDownUpIcon,
  matrix: Grid3x3Icon,
  file_upload: PaperclipIcon,
  signature: PenLineIcon,
};

/** The palette's groups, in order. Every builder type is in exactly one. */
export const TYPE_GROUPS: { title: string; types: BuilderType[] }[] = [
  {
    title: "Text and contact",
    types: ["short_text", "long_text", "email", "phone", "number", "date", "address", "contact"],
  },
  {
    title: "Choices",
    types: ["single_choice", "multiple_choice", "dropdown", "picture_choice", "ranking", "matrix"],
  },
  { title: "Rating and scales", types: ["rating", "opinion_scale", "nps", "slider"] },
  { title: "Files and signatures", types: ["file_upload", "signature"] },
];
