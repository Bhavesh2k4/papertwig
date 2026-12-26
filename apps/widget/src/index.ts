import { LAUNCHER, mountLauncher } from "./launcher";
import { fromFrame } from "./messages";
import { safe } from "./safe";

// The embed loader (Phase 5 slice 1). Customers load the stable `/w.js` from their project's
// pages host, which loads this file under a versioned name. It runs on the customer's page,
// so it stays small and careful: DOM calls only (no innerHTML), no globals, no cookies, no
// storage but the launcher's one date (launcher.ts), and every entry point swallows its own
// errors so a fault here never breaks the host page.
//
//   <div data-papertwig-form="waitlist"></div>             the form, inline
//   <button data-papertwig-popup="waitlist">Join</button>   opens the form in a dialog
//   <div data-papertwig-feedback></div>                    the feedback launcher (launcher.ts)
//   <div data-papertwig-wall="home"></div>                 a testimonial wall (Phase 8 slice 7)
//   <div data-papertwig-board="roadmap"></div>             the board's roadmap, or "changelog"
//
// Either takes `data-papertwig-title` for the frame's accessible name. Elements added later
// (React and other single-page apps) are picked up too. Each form is an iframe of
// `<pages host>/embed/<slug>`; its height follows the form's own messages (messages.ts). A
// wall is an iframe of `<pages host>/embed/testimonials/<slug>`, sized the same way, and so
// is a board's tab, of `<pages host>/embed/<tab>`.

const FORM = "data-papertwig-form";
const POPUP = "data-papertwig-popup";
const WALL = "data-papertwig-wall";
const BOARD = "data-papertwig-board";
/** The board's tabs that can be shown (core BOARD_EMBEDS), and their frames' names. */
const TABS = new Map([
  ["roadmap", "Roadmap"],
  ["changelog", "Changelog"],
]);
const TITLE = "data-papertwig-title";
/** Marks an element as handled, so a second copy of the script leaves it alone. */
const SEEN = "data-papertwig-ready";

// The popup sits in a shadow root, so the host page's CSS cannot reach it. Plain
// colours: the page's theme tokens do not exist on a customer's site.
const POPUP_CSS =
  ":host{all:initial}" +
  "dialog{box-sizing:border-box;width:min(640px,calc(100vw - 32px));max-width:none;max-height:calc(100vh - 32px);padding:0;border:0;border-radius:12px;overflow:auto;background:#fff;box-shadow:0 24px 64px rgba(0,0,0,.3)}" +
  "dialog::backdrop{background:rgba(0,0,0,.5)}" +
  "button{position:absolute;top:6px;right:6px;z-index:1;width:36px;height:36px;padding:0;border:0;border-radius:8px;background:#fff;color:#111;font:26px/1 system-ui,sans-serif;cursor:pointer}" +
  "button:focus-visible{outline:2px solid #111;outline-offset:1px}";

const FRAME_CSS = "display:block;width:100%;height:480px;border:0";

function start(): void {
  const script = document.currentScript;
  if (!(script instanceof HTMLScriptElement) || !script.src) return;
  const origin = new URL(script.src).origin;
  const frames = new Set<HTMLIFrameElement>();
  const popups = new WeakMap<Element, HTMLDialogElement>();

  let launched = false;

  const makeFrame = (src: string, title: string): HTMLIFrameElement => {
    const frame = document.createElement("iframe");
    frame.src = src;
    frame.title = title;
    frames.add(frame);
    return frame;
  };

  const frameFor = (el: Element, slug: string): HTMLIFrameElement => {
    const frame = makeFrame(
      `${origin}/embed/${encodeURIComponent(slug)}`,
      el.getAttribute(TITLE) || "Form",
    );
    frame.style.cssText = FRAME_CSS;
    return frame;
  };

  const scan = safe(() => {
    for (const el of document.querySelectorAll(`[${FORM}]:not([${SEEN}])`)) {
      el.setAttribute(SEEN, "");
      const slug = el.getAttribute(FORM);
      if (!slug) continue;
      const frame = frameFor(el, slug);
      frame.loading = "lazy";
      el.appendChild(frame);
    }
    for (const el of document.querySelectorAll(`[${WALL}]:not([${SEEN}])`)) {
      el.setAttribute(SEEN, "");
      const slug = el.getAttribute(WALL);
      if (!slug) continue;
      const frame = makeFrame(
        `${origin}/embed/testimonials/${encodeURIComponent(slug)}`,
        el.getAttribute(TITLE) || "Testimonials",
      );
      // A testimonial's video player (slice 8) starts and goes full screen in the wall's
      // frame only if this page passes those features down to it.
      frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      frame.style.cssText = FRAME_CSS;
      frame.loading = "lazy";
      el.appendChild(frame);
    }
    for (const el of document.querySelectorAll(`[${BOARD}]:not([${SEEN}])`)) {
      el.setAttribute(SEEN, "");
      const tab = el.getAttribute(BOARD) ?? "";
      const name = TABS.get(tab);
      if (!name) continue;
      const frame = makeFrame(`${origin}/embed/${tab}`, el.getAttribute(TITLE) || name);
      frame.style.cssText = FRAME_CSS;
      frame.loading = "lazy";
      el.appendChild(frame);
    }
    const launcher = document.querySelector(`[${LAUNCHER}]:not([${SEEN}])`);
    if (launcher && !launched) {
      launched = true;
      launcher.setAttribute(SEEN, "");
      mountLauncher(launcher, origin, makeFrame).catch(() => {});
    }
  });

  const popupFor = (trigger: Element, slug: string): HTMLDialogElement => {
    const host = document.createElement("papertwig-popup");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = POPUP_CSS;
    const frame = frameFor(trigger, slug);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", frame.title);
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => dialog.close());
    // A click on the backdrop lands on the dialog itself.
    dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
    dialog.addEventListener("close", () => trigger instanceof HTMLElement && trigger.focus());
    dialog.append(close, frame);
    root.append(style, dialog);
    document.body.appendChild(host);
    return dialog;
  };

  document.addEventListener(
    "click",
    safe((e: MouseEvent) => {
      if (e.defaultPrevented || !(e.target instanceof Element)) return;
      const trigger = e.target.closest(`[${POPUP}]`);
      const slug = trigger?.getAttribute(POPUP);
      if (!trigger || !slug) return;
      // Also stops a second copy of the script opening it twice.
      e.preventDefault();
      let dialog = popups.get(trigger);
      if (!dialog) {
        dialog = popupFor(trigger, slug);
        popups.set(trigger, dialog);
      }
      if (!dialog.open) dialog.showModal();
    }),
  );

  addEventListener(
    "message",
    safe((e: MessageEvent) => {
      for (const frame of frames) {
        if (!frame.isConnected) {
          frames.delete(frame);
          continue;
        }
        const message = fromFrame(e, origin, frame);
        if (!message) continue;
        if (message.type === "height") frame.style.height = `${message.height}px`;
        else if (frame.parentElement instanceof HTMLDialogElement) frame.parentElement.close();
        return;
      }
    }),
  );

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
}

safe(start)();
