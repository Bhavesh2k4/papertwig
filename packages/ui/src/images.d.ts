// vinext turns a static image import into { src, width, height } (Next.js StaticImageData).
declare module "*.webp" {
  const image: { src: string; width: number; height: number };
  export default image;
}
