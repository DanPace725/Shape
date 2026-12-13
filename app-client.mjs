import "./workshop-client.mjs";

const byId = id => document.getElementById(id);
const root = document.documentElement;
const menu = byId("app-menu");
const menuToggle = menu.querySelector("summary");
const inventoryTitle = document.title;
const headings = {
    login: document.querySelector(".login-view h1"),
    inventory: document.querySelector(".digital-view h1"),
    paper: document.querySelector(".paper-view h1"),
    leaders: document.querySelector(".leaders-view h1"),
    guide: document.querySelector(".guide-view h1")
};
const titles = { login: "Welcome to SHAPE", inventory: inventoryTitle, paper: "Upload results | SHAPE",
    guide: "Gift Guide | SHAPE", leaders: "Leader dashboard | SHAPE" };
const positions = { paper: 0, inventory: 0, leaders: 0 };
const returnFocus = {};
const scrollTopButton = byId("scroll-top");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let activeGift;
let view;

function routeView(path) {
    if (path === "/gift-guide.html") return "guide";
    if (!("signedIn" in root.dataset)) return "login";
    if (path === "/paper") return "paper";
    if (path === "/leaders") return "leaders";
    return "inventory";
}

function closeMenu() {
    menu.open = false;
    menuToggle.focus({ preventScroll: true });
}

document.addEventListener("click", event => {
    if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) closeMenu();
});
menu.addEventListener("click", event => {
    const action = event.target.closest(".menu-items button:not(.theme-toggle), .menu-items a");
    if (!action) return;
    closeMenu();
    if (action.id === "instructions-open") byId("instructions-dialog").showModal();
});

function renderGuide() {
    activeGift?.removeAttribute("data-current-gift");
    activeGift = document.getElementById(location.hash.slice(1));
    if (activeGift?.matches(".guide .gift")) {
        activeGift.setAttribute("data-current-gift", "");
        activeGift.focus({ preventScroll: true });
        activeGift.scrollIntoView({ block: "start" });
    } else if (activeGift?.matches(".guide .index")) {
        activeGift.focus({ preventScroll: true });
        activeGift.scrollIntoView({ block: "start" });
    } else {
        headings.guide.focus({ preventScroll: true });
        window.scrollTo(0, 0);
    }
}

function renderView() {
    const next = routeView(location.pathname);
    const previous = view;
    const changed = next !== previous;
    if (changed && previous && previous in positions) positions[previous] = window.scrollY;
    view = next;
    root.dataset.view = view;
    document.title = titles[view];
    if (changed && view === "paper") {
        import("./paper-client.mjs").catch(() => {
            byId("paper-status").textContent = "The scanner couldn’t load. Reconnect and try again.";
        });
    }
    if (changed && view === "leaders") {
        import("./leader-client.mjs").then(module => {
            if (view === "leaders") module.openDashboard();
        }).catch(() => {
            byId("leader-status").textContent = "The dashboard couldn’t load. Reconnect and try again.";
        });
    }
    if (view === "guide") {
        renderGuide();
    } else if (changed && previous) {
        menu.open = false;
        const target = returnFocus[view];
        (target?.getClientRects().length ? target : headings[view]).focus({ preventScroll: true });
        window.scrollTo(0, positions[view] ?? 0);
    }
    updateScrollTop();
}

function goTo(path) {
    const url = new URL(path, location.href);
    const invite = new URLSearchParams(location.search).get("workshop");
    if (invite && !url.searchParams.has("workshop")) url.searchParams.set("workshop", invite);
    const next = routeView(url.pathname);
    let state = null;
    if (view !== next) returnFocus[view] = document.activeElement;
    if (next === "guide") {
        const previousDepth = history.state?.guideDepth;
        if (view !== "guide") state = { guideDepth: 1 };
        else if (previousDepth) state = { guideDepth: previousDepth + 1 };
    }
    if (url.href !== location.href) history.pushState(state, "", url);
    renderView();
}

document.addEventListener("click", event => {
    const link = event.target.closest("a[data-route], .guide a[href^='#']");
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const depth = history.state?.guideDepth;
    if (link.hasAttribute("data-guide-back") && depth) history.go(-depth);
    else goTo(link.href);
});
window.addEventListener("popstate", () => renderView());
window.addEventListener("shape-session-change", renderView);
window.addEventListener("shape-workshop-result", event => {
    if (view !== "inventory") goTo("/");
    window.shapeInventory.showSaved(event.detail);
});
window.addEventListener("shape-profile-changed", () => {
    for (const page of Object.keys(positions)) {
        positions[page] = 0;
        delete returnFocus[page];
    }
});
byId("view-saved").addEventListener("click", () => {
    if (view !== "inventory") goTo("/");
}, { capture: true });
byId("paper").addEventListener("paper-applied", event => {
    goTo("/");
    window.shapeInventory.applyPaper(event.detail);
});
renderView();

function updateScrollTop() {
    scrollTopButton.hidden = view === "login" || window.scrollY < 400;
}
window.addEventListener("scroll", updateScrollTop, { passive: true });
scrollTopButton.addEventListener("click", () => {
    headings[view].focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
});

function updateConnection() {
    byId("offline").hidden = navigator.onLine;
    byId("open-profile").disabled = !navigator.onLine;
    byId("save-results").disabled = !navigator.onLine;
}
window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);
updateConnection();

const install = byId("install-open");
const offlineReady = byId("offline-ready");
const standalone = matchMedia("(display-mode: standalone)");
let installPrompt;
install.hidden = standalone.matches || navigator.standalone === true;
window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
});
window.addEventListener("appinstalled", () => {
    install.hidden = true;
    installPrompt = null;
});
install.onclick = async () => {
    if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = null;
        try {
            await prompt.prompt();
            return;
        } catch {
            // Show the browser menu instructions if the install event expired.
        }
    }
    byId("install-dialog").showModal();
};

byId("refresh-app").onclick = () => {
    if ((!byId("paper-review").hidden || Object.keys(window.shapeInventory.answers()).length) &&
        !confirm("Refreshing clears scanned pages and unsaved answers. Refresh anyway?")) return;
    location.reload();
};

if ("serviceWorker" in navigator) {
    offlineReady.textContent = "Preparing offline access…";
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
            offlineReady.textContent = "You can use the inventory and scanner offline while SHAPE stays open. Connect to sign in when reopening the app.";
        })
        .catch(() => {
            offlineReady.textContent = "Offline access is unavailable. Reconnect and reload to try again.";
        });
}
