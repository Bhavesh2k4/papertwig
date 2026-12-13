// The embed loader, built from apps/widget by the plugin in vite.config.ts.
declare module "virtual:papertwig-widget" {
  /** The build's name, from its content: `<hash>.js`. */
  export const file: string;
  /** The built script. */
  export const code: string;
}
