self.importScripts("./service-worker-assets.js");
self.addEventListener("install", (event) => event.waitUntil(onInstall()));
self.addEventListener("activate", (event) => event.waitUntil(onActivate()));
self.addEventListener("fetch", (event) => event.respondWith(onFetch(event)));

const cacheNamePrefix = "eldriving-offline-";
const cacheName = `${cacheNamePrefix}${self.assetsManifest.version}`;
const includedAsset = /\.(dll|pdb|wasm|html|js|json|css|woff|png|jpe?g|gif|webp|ico|blat|dat|webmanifest)$/i;
const excludedAsset = /^service-worker(\.published)?\.js$/i;
const scopeUrl = (assetUrl) => new URL(assetUrl, self.registration.scope).href;
const manifestUrls = self.assetsManifest.assets.map((asset) => scopeUrl(asset.url));

async function onInstall() {
    const assets = self.assetsManifest.assets
        .filter((asset) => includedAsset.test(asset.url) && !excludedAsset.test(asset.url))
        .map((asset) => new Request(scopeUrl(asset.url), { integrity: asset.hash, cache: "no-cache" }));
    const cache = await caches.open(cacheName);
    await cache.addAll(assets);
    await self.skipWaiting();
}

async function onActivate() {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
        .filter((name) => name.startsWith(cacheNamePrefix) && name !== cacheName)
        .map((name) => caches.delete(name)));
    await self.clients.claim();
}

async function onFetch(event) {
    if (event.request.method !== "GET") return fetch(event.request);

    const isAppNavigation = event.request.mode === "navigate"
        && !manifestUrls.includes(event.request.url);
    const request = isAppNavigation ? scopeUrl("index.html") : event.request;
    const cache = await caches.open(cacheName);
    return await cache.match(request) ?? fetch(event.request);
}
