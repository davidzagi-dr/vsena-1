self.addEventListener("push", event => {
  let data;
  try { data = event.data.json(); } catch { return; }
  const supported = ["project","deadline","task","important","invoice","backup"];
  if (!supported.includes(data.kind) || typeof data.id !== "string" || typeof data.owner !== "string") return;
  event.waitUntil(self.registration.showNotification(data.title || "kamenZAGI", {
    body: "Odpri zapis v aplikaciji kamenZAGI.", tag: data.tag, data: {kind:data.kind,id:data.id,owner:data.owner}
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("./", self.registration.scope);
  const data = event.notification.data;
  if (data) url.search = new URLSearchParams({obvestilo:data.kind,zapis:data.id,uporabnik:data.owner}).toString();
  event.waitUntil(clients.openWindow(url.href));
});