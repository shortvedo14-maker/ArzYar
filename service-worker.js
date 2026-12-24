const CACHE_PREFIX = "arzyar-cache-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const BASE_PATH = "/ArzYar/";

const REQUIRED_ASSETS = [
  BASE_PATH,
  `${BASE_PATH}index.html`,
  `${BASE_PATH}manifest.json`
];

const OPTIONAL_ASSETS = [
  `${BASE_PATH}content.json`,
  `${BASE_PATH}icon-192.png`,
  `${BASE_PATH}icon-512.png`
];

async function cacheAssetSafely(cache, url) {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (response && response.ok) {
      await cache.put(url, response.clone());
    }
  } catch (err) {
    // اگر فایل اختیاری موجود نبود یا شبکه قطع بود، نصب متوقف نمی‌شود
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // فایل‌های اصلی و اختیاری طوری کش می‌شوند که نبودن فایل اختیاری باعث شکست نصب نشود
      await Promise.allSettled(
        REQUIRED_ASSETS.map((url) => cacheAssetSafely(cache, url))
      );
      await Promise.allSettled(
        OPTIONAL_ASSETS.map((url) => cacheAssetSafely(cache, url))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && (key.startsWith(CACHE_PREFIX) || key === "arzyar-cache-v1" || key === "arzyar-cache-v2"))
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // فقط درخواست‌های مربوط به دامنه و مسیر خود برنامه مدیریت شوند
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE_PATH)) return;

  const acceptHeader = req.headers.get("accept") || "";
  const isHtmlRequest =
    req.mode === "navigate" ||
    acceptHeader.includes("text/html") ||
    url.pathname === BASE_PATH ||
    url.pathname.endsWith(".html");

  const isDynamicContent = url.pathname.endsWith("content.json");

  // Network-First برای صفحات HTML و content.json جهت دریافت سریع تغییرات بدون نصب مجدد APK
  if (isHtmlRequest || isDynamicContent) {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;

          // فقط برای صفحات HTML از index.html ذخیره‌شده به‌عنوان جایگزین استفاده شود
          if (isHtmlRequest) {
            return (await caches.match(`${BASE_PATH}index.html`)) || caches.match(BASE_PATH);
          }

          return Response.error();
        })
    );
    return;
  }

  // Cache-First برای سایر منابع (تصاویر، CSS، JS، manifest و...) بدون بازگرداندن HTML به‌عنوان جایگزین
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;

      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => Response.error());
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
