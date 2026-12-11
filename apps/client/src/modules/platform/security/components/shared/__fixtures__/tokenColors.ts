/**
 * The computed text color and background of a class, read from a probe in `root`: what an element with that class
 * shows in the story's theme. A play compares an element's computed colors with these, so both sides serialise the
 * same way (an OKLCH token computes to `oklch(...)`, a hex to `rgb(...)`).
 */
export function tokenColors(root: HTMLElement, className: string) {
  const probe = document.createElement("span");
  probe.className = className;
  root.appendChild(probe);
  const { color, backgroundColor } = getComputedStyle(probe);
  probe.remove();
  // A class missing from the built CSS computes to transparent on the probe and on the element alike.
  if (/\bbg-/.test(className) && backgroundColor === "rgba(0, 0, 0, 0)") throw new Error(`${className} has no color`);
  return { color, backgroundColor };
}
