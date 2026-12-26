// Arrow keys between questions (DECISIONS 2026-12-12): down and right go on, up and left
// go back. A control that uses the arrows itself keeps them: radios (they change the
// choice), lists, sliders, text areas. A one-line text box gives up only up and down, as
// left and right move its cursor.

/** What arrowStep reads of the focused element; an HTMLElement has all of it. */
export type ArrowTarget = {
  tagName: string;
  getAttribute(name: string): string | null;
  isContentEditable?: boolean;
};

const OWN_ROLES = new Set([
  "radio",
  "combobox",
  "listbox",
  "option",
  "slider",
  "spinbutton",
  "textbox",
  "menu",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "grid",
  "tab",
]);
/** Input types whose up and down arrows do nothing useful. */
const ONE_LINE = new Set(["text", "email", "tel", "url", "search", "password"]);
/** Input types that ignore the arrows altogether. */
const NO_ARROWS = new Set(["button", "submit", "reset", "checkbox", "file", "image"]);

/** 1 to go on, -1 to go back, 0 when the key is not ours on this element. */
export function arrowStep(key: string, target: ArrowTarget): -1 | 0 | 1 {
  const by =
    key === "ArrowDown" || key === "ArrowRight"
      ? 1
      : key === "ArrowUp" || key === "ArrowLeft"
        ? -1
        : 0;
  if (by === 0 || target.isContentEditable) return 0;
  const role = target.getAttribute("role");
  if (role !== null && OWN_ROLES.has(role)) return 0;
  const tag = target.tagName.toUpperCase();
  const vertical = key === "ArrowUp" || key === "ArrowDown";
  if (tag === "TEXTAREA" && target.getAttribute("data-one-line") !== null) return vertical ? by : 0;
  if (tag === "TEXTAREA" || tag === "SELECT") return 0;
  if (tag === "INPUT") {
    const type = (target.getAttribute("type") ?? "text").toLowerCase();
    if (ONE_LINE.has(type)) return vertical ? by : 0;
    if (!NO_ARROWS.has(type)) return 0;
  }
  return by;
}
