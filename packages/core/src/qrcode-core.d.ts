// `qrcode`'s encoder on its own (lib/core/qrcode.js): the grid without the package's file
// and terminal renderers, which load Node's fs. Typed from @types/qrcode.
declare module "qrcode/lib/core/qrcode.js" {
  export const create: typeof import("qrcode").create;
}
