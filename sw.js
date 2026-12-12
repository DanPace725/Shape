// The build supplies CACHE_NAME and ASSETS for this release. Keep each
// document with its own scripts and CSP until its tabs have closed.
const publicAssets = new Set(ASSETS.map(path => new URL(path, self.location.origin).href));
const appRoutes = new Set(["/", "/index.html", "/spiritual-gifts-pilot.html", "/paper", "/gift-guide.html"]);

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(ASSETS.map(path => new Request(path, { cache: "reload", credentials: "omit" })));
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith("shape-public-") && key !== CACHE_NAME)
            .map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || request.headers.has("range")) return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (request.mode === "navigate" && appRoutes.has(url.pathname)) {
        url.pathname = "/";
        url.search = "";
        url.hash = "";
    }
    // Only intercept the exact public files from the current build.
    if (!publicAssets.has(url.href)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(url.href) ?? fetch(request);
    })());
});
