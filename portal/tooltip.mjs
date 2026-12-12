// A real tooltip for every explained term. It shows with no delay on hover, on keyboard focus and on a
// tap, and never relies on the browser's title attribute (which waits a second and never shows on touch).
// Explanations are written as h("span", {tip: "..."}, label) or tip(label, text) in ui.mjs; a stray
// title="..." attribute is moved into data-tip here, so nothing is left on the slow native tooltip.
import {explain} from "./lib/glossary.mjs";
let box = null, current = null, shownAt = 0;
const ID = "tooltip-box";

function ensure() {
  if (box) return box;
  box = document.createElement("div");
  box.id = ID; box.setAttribute("role", "tooltip"); box.hidden = true;
  document.body.append(box);
  return box;
}
function place(el) {
  const b = ensure(), r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
  b.hidden = false; b.style.left = "0px"; b.style.top = "0px";
  const w = b.offsetWidth, hgt = b.offsetHeight, gap = 8;
  let top = r.top - hgt - gap;
  if (top < 4) top = Math.min(r.bottom + gap, vh - hgt - 4);
  const left = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, vw - w - 6));
  b.style.left = Math.round(left) + "px"; b.style.top = Math.round(top) + "px";
}
export function show(el) {
  const text = el.getAttribute("data-tip");
  if (!text) return;
  if (current !== el) shownAt = Date.now();
  current = el; ensure().textContent = text;
  el.setAttribute("aria-describedby", ID);
  place(el);
}
export function hide() {
  if (current) current.removeAttribute("aria-describedby");
  current = null;
  if (box) box.hidden = true;
}
const target = e => e.target instanceof Element ? e.target.closest("[data-tip]") : null;

// Elements that carry a native title become tooltips too (tabbable and marked, so they can be found).
const FOCUSABLE = "a[href],button,input,select,textarea,[tabindex]";
export function adopt(root) {
  if (!(root instanceof Element)) return;
  for (const el of [root, ...root.querySelectorAll("[title]")]) {
    if (!el.hasAttribute?.("title") || el.closest("svg") || el.tagName === "IFRAME") continue;
    const text = el.getAttribute("title");
    el.removeAttribute("title");
    if (!text) continue;
    el.setAttribute("data-tip", text);
    if (!el.matches(FOCUSABLE)) el.setAttribute("tabindex", "0");
    if (!el.getAttribute("aria-label") && !el.textContent.trim() && el.tagName === "BUTTON") el.setAttribute("aria-label", text);
    if (!el.matches("button,a,input,select")) el.classList.add("tip");
  }
}

// Headings and labels with no explanation of their own get the shared one (lib/glossary.mjs).
export function explainHeadings(root) {
  if (!(root instanceof Element)) return;
  for (const el of [root, ...root.querySelectorAll("th, dt, .stat-label")]) {
    if (!el.matches?.("th, dt, .stat-label") || el.closest("[data-tip]") && !el.hasAttribute("data-tip") || el.querySelector("[data-tip]") || el.hasAttribute("data-tip")) continue;
    const label = el.textContent.trim(), text = explain(label) ?? (el.matches("th") && /^[A-Z][A-Z0-9]{1,7}$/.test(label) ? `${label}: the amount of this subnet’s alpha token.` : null);
    if (!text) continue;
    el.setAttribute("data-tip", text); el.setAttribute("tabindex", "0"); el.classList.add("tip");
  }
}

export function installTooltips() {
  if (box) return;
  ensure();
  document.addEventListener("mouseover", e => { const t = target(e); if (t && t !== current) show(t); else if (!t && current && !e.target.closest?.("#" + ID)) hide(); });
  document.addEventListener("focusin", e => { const t = target(e); if (t) show(t); });
  document.addEventListener("focusout", () => hide());
  // A tap: a touch on a term opens it (and keeps it open); a tap anywhere else closes it.
  document.addEventListener("click", e => {
    const t = target(e);
    if (!t) { hide(); return; }
    // A tap fires mouseover first (which already showed it): only a second tap closes it.
    if (current === t && Date.now() - shownAt > 600 && e.pointerType === "touch") { hide(); return; }
    show(t);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
  window.addEventListener("scroll", () => current && place(current), {passive: true, capture: true});
  window.addEventListener("resize", () => current && place(current));
  adopt(document.body); explainHeadings(document.body);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) { adopt(n); explainHeadings(n); } for (const m of ms) if (m.type === "attributes") adopt(m.target); })
    .observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ["title"]});
}
