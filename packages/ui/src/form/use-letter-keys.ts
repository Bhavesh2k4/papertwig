import { type RefObject, useEffect } from "react";

/** The list of choices whose letters a key press means: the one in focus, else the page's only one. */
function listFor(form: HTMLElement, target: Element | null): Element | null {
  if (target && !form.contains(target) && target !== document.body) return null;
  const own = target?.closest("[data-question]");
  const lists = (own ?? form).querySelectorAll("[data-letters]");
  return lists.length === 1 ? (lists[0] ?? null) : null;
}

const typing = (el: Element | null) =>
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && el.type !== "radio" && el.type !== "checkbox") ||
  (el instanceof HTMLElement && el.isContentEditable);

/** A, B, C… pick the choice with that letter, wherever the focus is, but never while typing. */
export function useLetterKeys(form: RefObject<HTMLFormElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return;
      if (!/^[a-z]$/i.test(e.key) || !form.current || typing(document.activeElement)) return;
      const list = listFor(form.current, document.activeElement);
      const row = list?.querySelectorAll<HTMLElement>("[data-letter]");
      const at = e.key.toLowerCase().charCodeAt(0) - 97;
      const control = row?.[at]?.querySelector<HTMLElement>("input[type=radio], [role=checkbox]");
      if (!control) return;
      e.preventDefault();
      control.focus();
      control.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [form, on]);
}
