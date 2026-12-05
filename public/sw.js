// Minimal service worker so Android offers "Install app". It caches nothing on purpose:
// every visit loads the latest version straight from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
