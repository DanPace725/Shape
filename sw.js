// The build supplies CACHE_NAME and ASSETS for this release.
const publicAssets = new Set(ASSETS.map(path => new URL(path, self.location.origin).href));
const appRoutes = new Set(["/", "/index.html", "/spiritual-gifts-pilot.html", "/paper", "/leaders", "/gift-guide.html"]);

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(ASSETS.map(path => new Request(path, { cache: "reload", credentials: "omit" })));
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        // Keep the preceding release for lazy imports in already-open tabs.
        const previous = (await caches.keys()).filter(key => key.startsWith("shape-public-") && key !== CACHE_NAME);
        await Promise.all(previous.slice(0, -1).map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || request.headers.has("range")) return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (request.mode === "navigate" && appRoutes.has(url.pathname)) {
        // A normal navigation or pull-to-refresh should see the deployed page
        // even while the next worker is still downloading its offline files.
        event.respondWith((async () => {
            try {
                const live = await fetch(request, { cache: "no-store", signal: AbortSignal.timeout?.(8000) });
                if (live.ok) return live;
                return await caches.match("/", { cacheName: CACHE_NAME }) ?? live;
            } catch (error) {
                const offline = await caches.match("/", { cacheName: CACHE_NAME });
                if (offline) return offline;
                throw error;
            }
        })());
        return;
    }
    if (url.pathname.startsWith("/assets/") && !publicAssets.has(url.href)) {
        event.respondWith(caches.match(request).then(cached => cached ?? fetch(request)));
        return;
    }
    // Leave API requests and unknown URLs to the browser.
    if (!publicAssets.has(url.href)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(url.href) ?? fetch(request);
    })());
});
