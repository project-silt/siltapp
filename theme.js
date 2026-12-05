(() => {
  "use strict";

  const key = "silt.appearance";
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const toolbar = document.querySelector('meta[name="theme-color"]');

  function updateToolbar() {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : system.matches;
    toolbar.content = dark ? "#101614" : "#f4f5f5";
  }
  system.addEventListener("change", updateToolbar);

  function apply(value) {
    const explicit = value === "light" || value === "dark";
    if (explicit) {
      root.dataset.theme = value;
    } else {
      delete root.dataset.theme;
    }
    updateToolbar();
    const preference = explicit ? value : "system";
    const radio = document.querySelector(`#appearance input[value="${preference}"]`);
    if (radio) radio.checked = true;
  }

  function restore() {
    try {
      apply(localStorage.getItem(key));
    } catch {
      apply(root.dataset.theme);
    }
  }

  // Apply the saved choice before the first stylesheet is loaded.
  restore();
  document.addEventListener("DOMContentLoaded", () => {
    const picker = document.getElementById("appearance");
    if (!picker) return;
    restore();
    picker.addEventListener("change", event => {
      const value = event.target.value;
      apply(value);
      try {
        if (value === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // The choice still works for this page when storage is unavailable.
      }
    });
  });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) restore();
  });
})();
