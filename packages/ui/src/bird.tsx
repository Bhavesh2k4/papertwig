/// <reference path="./images.d.ts" />
import Image from "next/image";
import magpie256 from "./birds/magpie-256.webp";
import magpie512 from "./birds/magpie-512.webp";
import owl256 from "./birds/owl-256.webp";
import owl512 from "./birds/owl-512.webp";
import parrot256 from "./birds/parrot-256.webp";
import parrot512 from "./birds/parrot-512.webp";

// One bird per tool (docs/DESIGN.md): Magpie Forms, Owl Board, Parrot Wall.
// The WebP files are made once from assets/illustrations/*.png (see packages/ui/README.md).
// They are already sized, so the image is served as is (no Cloudflare Images binding).
const birds = {
  magpie: { small: magpie256, large: magpie512 },
  owl: { small: owl256, large: owl512 },
  parrot: { small: parrot256, large: parrot512 },
} as const;

export type BirdName = keyof typeof birds;

// Sketches are for 64px and up; smaller spots use a Lucide icon instead.
export type BirdSize = 64 | 96 | 128 | 192 | 256;

type BirdProps = {
  bird: BirdName;
  /** Length of the longer side in CSS pixels. */
  size: BirdSize;
  /** Describe the bird, or pass "" when the text next to it already says the same. */
  alt: string;
  className?: string;
  priority?: boolean;
};

export function Bird({ bird, size, alt, className, priority }: BirdProps) {
  // The 256px file is sharp up to 128 CSS px on 2x screens; the 512px file up to 256.
  const image = size <= 128 ? birds[bird].small : birds[bird].large;
  const scale = size / Math.max(image.width, image.height);
  return (
    <Image
      src={image.src}
      width={Math.round(image.width * scale)}
      height={Math.round(image.height * scale)}
      alt={alt}
      className={className}
      priority={priority}
      unoptimized
    />
  );
}
