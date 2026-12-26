import { useEffect } from "react";

/**
 * While `unsaved`, asks before leaving: by a link in the dashboard (the router's, which the
 * browser itself does not ask about), or by closing or reloading the page.
 */
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    let leaving = false;
    const unload = (e: BeforeUnloadEvent) => {
      if (!leaving) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank") return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (window.confirm("Leave without saving your changes?")) {
        leaving = true;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", unload);
    // On the window, before the router hears of it.
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("click", click, true);
    };
  }, [unsaved]);
}
