const byId = id => document.getElementById(id);
const menu = byId("app-menu");
const menuToggle = menu.querySelector("summary");
const inventoryTitle = document.title;
const positions = { paper: 0, inventory: 0 };
const currentView = () => location.pathname === "/paper" ? "paper" : "inventory";
let view = currentView();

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
    if (event.target.closest(".menu-items button, .menu-items a")) closeMenu();
});

function renderView(initial = false) {
    const next = currentView();
    if (!initial && view === next) return;
    positions[view] = window.scrollY;
    view = next;
    document.documentElement.dataset.view = view;
    document.title = view === "paper" ? "Paper inventory | SHAPE" : inventoryTitle;
    if (view === "paper") {
        import("./paper-client.mjs").catch(() => {
            byId("paper-status").textContent = "The scanner couldn’t load. Reconnect and try again.";
        });
    }
    if (!initial) {
        menu.open = false;
        document.querySelector(view === "paper" ? ".paper-view h1" : ".digital-view h1").focus({ preventScroll: true });
        window.scrollTo(0, positions[view]);
    }
}

function goTo(path) {
    history.pushState(null, "", path);
    renderView();
}

for (const link of document.querySelectorAll("[data-route]")) {
    link.addEventListener("click", event => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        goTo(link.pathname);
    });
}
window.addEventListener("popstate", () => renderView());
byId("paper").addEventListener("paper-applied", event => {
    goTo("/");
    window.shapeInventory.applyPaper(event.detail);
});
renderView(true);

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

if ("serviceWorker" in navigator) {
    offlineReady.textContent = "Preparing offline access…";
    navigator.serviceWorker.register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
            offlineReady.textContent = "The inventory, paper scanner and gift guide are ready offline.";
        })
        .catch(() => {
            offlineReady.textContent = "Offline access is unavailable. Reconnect and reload to try again.";
        });
}
