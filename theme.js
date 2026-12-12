(function () {
    "use strict";

    const root = document.documentElement;
    if (location.pathname === "/paper") root.dataset.view = "paper";
    if (location.pathname === "/gift-guide.html") root.dataset.view = "guide";
    const storageKey = "shape-color-theme";
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
    // Browser bars (status and navigation) follow the header so they never clash with the theme.
    const barColors = { light: "#fffefa", dark: "#1d2432" };
    const barMeta = document.querySelector('meta[name="theme-color"]');
    let preference;
    let toggle;

    try {
        preference = localStorage.getItem(storageKey);
    } catch {
        // The toggle still works for the current page when storage is unavailable.
    }

    function applyTheme() {
        const dark = preference === "dark" || (preference !== "light" && prefersDark.matches);
        const theme = dark ? "dark" : "light";
        if (root.dataset.theme !== theme) root.dataset.theme = theme;
        barMeta?.setAttribute("content", barColors[theme]);
        toggle?.setAttribute("aria-checked", String(dark));
    }

    applyTheme();
    prefersDark.addEventListener("change", applyTheme);

    window.addEventListener("storage", event => {
        if (event.key !== storageKey && event.key !== null) return;
        preference = event.newValue;
        applyTheme();
    });

    document.addEventListener("DOMContentLoaded", () => {
        toggle = document.querySelector("#theme-toggle");
        applyTheme();
        toggle.hidden = false;
        toggle.addEventListener("click", () => {
            preference = root.dataset.theme === "dark" ? "light" : "dark";
            try {
                localStorage.setItem(storageKey, preference);
            } catch {
                // Apply the theme even when it cannot be saved.
            }
            applyTheme();
        });
    });
})();
