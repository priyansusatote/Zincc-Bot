// Authenticated HTML, responses and drafts are never added to CacheStorage.
self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).pathname !== "/workbench/") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Zincc offline</title><main><h1>Workbench offline</h1><p>Reconnect to open your workspace.</p><a href="/workbench/">Try again</a></main></html>',
    {status:503, headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; base-uri 'none'"}}
  )));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/workbench/"));
});
