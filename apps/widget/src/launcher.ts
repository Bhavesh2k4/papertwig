import { safe } from "./safe";

// The feedback launcher (Phase 7 slice 9): a floating "What's new" button on a customer's
// site, put there by `<div data-papertwig-feedback></div>` (one a page; the button floats,
// so where the div sits does not matter). It asks the pages host whether the board is open
// and when its newest post was (`/embed/feedback/latest`); not found, nothing shows. A dot
// marks a post newer than this visitor's last look, the one date kept in the site's
// localStorage (DECISIONS 2026-12-22). A click opens a drawer on the right (all of a
// phone's width): an iframe of the board's `/embed/feedback` (core launcher.ts), which
// asks for nothing and acts on nothing. `data-papertwig-label` renames the button.

export const LAUNCHER = "data-papertwig-feedback";
const LABEL = "data-papertwig-label";
// The drawer is core's LAUNCHER_PATH; the loader imports no package, so the paths are
// spelt out here (e2e/feedback-launcher.spec.ts loads both).
const DRAWER_PATH = "/embed/feedback";
const LATEST_PATH = "/embed/feedback/latest";

// Plain colours: the board's theme tokens do not exist on a customer's site. The frame
// always fills the drawer: `!important` outranks the height its page reports (index.ts).
const CSS =
  ":host{all:initial}" +
  ".open{position:fixed;right:20px;bottom:20px;z-index:2147483000;box-sizing:border-box;min-height:44px;padding:0 18px;border:0;border-radius:999px;background:#111;color:#fff;font:500 15px/1 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);cursor:pointer}" +
  ".open:focus-visible{outline:none;box-shadow:0 0 0 3px #fff,0 0 0 5px #111}" +
  ".dot{position:absolute;top:-3px;right:-3px;box-sizing:border-box;width:14px;height:14px;border:2px solid #fff;border-radius:50%;background:#d93036}" +
  "dialog{position:fixed;inset:0 0 0 auto;box-sizing:border-box;width:min(420px,100vw);height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#fff;box-shadow:-16px 0 48px rgba(0,0,0,.25)}" +
  "dialog::backdrop{background:rgba(0,0,0,.4)}" +
  ".close{position:absolute;top:6px;right:6px;z-index:1;width:36px;height:36px;padding:0;border:0;border-radius:8px;background:#fff;color:#111;font:26px/1 system-ui,sans-serif;cursor:pointer}" +
  ".close:focus-visible{outline:2px solid #111;outline-offset:1px}" +
  "iframe{display:block;width:100%;height:100%!important;border:0}";

/** The one key the loader keeps, per pages host: when this visitor last opened the drawer. */
export const seenKey = (origin: string): string => `papertwig-feedback-seen:${origin}`;

/** The newest post's date from the pages host's answer; undefined for any other shape. */
export function parseLatest(data: unknown): string | null | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const latest = (data as { latest?: unknown }).latest;
  if (latest === null) return null;
  return typeof latest === "string" && !Number.isNaN(Date.parse(latest)) ? latest : undefined;
}

/** A dot: a post is newer than the visitor's last look, or they have never looked. */
export function hasUnread(latest: string | null, seen: string | null): boolean {
  return latest !== null && !(Date.parse(seen ?? "") >= Date.parse(latest));
}

type Store = Pick<Storage, "getItem" | "setItem">;

// Storage can be switched off or throw (private modes, blocked third parties): then
// every visit has the dot until opened.
export function readSeen(store: () => Store, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

export function writeSeen(store: () => Store, key: string, value: string): void {
  try {
    store().setItem(key, value);
  } catch {
    // The dot comes back next visit; nothing else depends on it.
  }
}

export async function mountLauncher(
  el: Element,
  origin: string,
  frameFor: (src: string, title: string) => HTMLIFrameElement,
): Promise<void> {
  const res = await fetch(`${origin}${LATEST_PATH}`, { credentials: "omit" });
  if (!res.ok) return;
  const latest = parseLatest(await res.json());
  if (latest === undefined) return;
  const store = () => localStorage;
  const key = seenKey(origin);
  const label = el.getAttribute(LABEL) || "What's new";

  const host = document.createElement("papertwig-launcher");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = CSS;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "open";
  open.textContent = label;
  const dot = document.createElement("span");
  dot.className = "dot";
  open.append(dot);
  const showDot = (on: boolean) => {
    dot.hidden = !on;
    open.setAttribute("aria-label", on ? `${label}, new updates` : label);
  };
  showDot(hasUnread(latest, readSeen(store, key)));

  let dialog: HTMLDialogElement | undefined;
  const drawer = (): HTMLDialogElement => {
    const d = document.createElement("dialog");
    d.setAttribute("aria-label", label);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => d.close());
    // A click on the backdrop lands on the dialog itself; one in the frame never reaches it.
    d.addEventListener("click", (e) => e.target === d && d.close());
    d.addEventListener("close", () => open.focus());
    d.append(close, frameFor(`${origin}${DRAWER_PATH}`, label));
    root.append(d);
    return d;
  };
  open.addEventListener(
    "click",
    safe(() => {
      writeSeen(store, key, latest ?? new Date().toISOString());
      showDot(false);
      dialog ??= drawer();
      if (!dialog.open) dialog.showModal();
    }),
  );
  root.append(style, open);
  document.body.appendChild(host);
}
