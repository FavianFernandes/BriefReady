self.addEventListener("push", (event) =>
  event.waitUntil(
    self.registration.showNotification("BriefReady", {
      body: "Your workspace has an update. Open your private project link to review it.",
      tag: "briefready",
    }),
  ),
);
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(
        (pages) => pages[0]?.focus() || self.clients.openWindow("/#workspace"),
      ),
  );
});
