// PHASE Cep çevrimdışı önbelleği: sayfa dosyaları + sabit sürümlü WebLLM kitaplığı. Model ağırlıklarını WebLLM
// kendi önbelleğinde tutar (burada dokunulmaz). Sohbet verisi hiçbir yere gönderilmez.
const CACHE = "phase-cep-1.3.0";
const SHELL = ["./", "index.html", "app.js", "style.css", "manifest.webmanifest", "icon.svg", "icon-180.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("phase-cep-") && k !== CACHE)
    .map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  const lib = url.origin === "https://cdn.jsdelivr.net" && url.pathname.includes("@mlc-ai/web-llm@0.2.89");
  if (!same && !lib) return;                       // model dosyaları: WebLLM'in kendi önbelleği
  if (lib) {                                       // sabit sürüm: önce önbellek
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return r;
    })));
    return;
  }
  // sayfa dosyaları: önce ağ (güncelleme gelsin), çevrimdışıysa önbellek
  e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => {      // tarayıcı önbelleği eski sürüm vermesin
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req).then((hit) => hit || caches.match("index.html"))));
});
