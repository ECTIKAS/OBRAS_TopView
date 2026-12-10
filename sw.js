const CACHE_NAME = "obras-topview-v2";
const APP_SHELL = [
    "./",
    "./index.html"
];

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(APP_SHELL).catch(() => {});
        })
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((cacheNames) => {
                return Promise.all(
                    cacheNames
                        .filter((name) => name !== CACHE_NAME)
                        .map((name) => caches.delete(name))
                );
            })
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;

    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);
    const esSupabase = url.hostname.includes("supabase.co");
    const esNavegacion = request.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");

    if (esSupabase) {
        event.respondWith(
            fetch(new Request(request, { cache: "no-store" })).catch(() => caches.match(request))
        );
        return;
    }

    if (esNavegacion) {
        event.respondWith(
            fetch(new Request(request, { cache: "no-store" }))
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        const copia = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copia)).catch(() => {});
                    }
                    return networkResponse;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match("./index.html")))
        );
        return;
    }

    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
                fetch(request).then((freshResponse) => {
                    if (freshResponse && freshResponse.ok) {
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, freshResponse.clone())).catch(() => {});
                    }
                }).catch(() => {});
                return cachedResponse;
            }

            return fetch(request).then((networkResponse) => {
                if (networkResponse && networkResponse.ok) {
                    const copia = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copia)).catch(() => {});
                }
                return networkResponse;
            });
        })
    );
});