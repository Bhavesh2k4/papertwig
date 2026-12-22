/** Wraps an entry point so a fault in the loader never reaches the host page. */
export function safe<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  return (...args) => {
    try {
      fn(...args);
    } catch {
      // Never let a fault reach the host page.
    }
  };
}
