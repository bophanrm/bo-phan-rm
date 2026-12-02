// Service Worker cho Bộ Phận RM PWA - Hỗ trợ Web Push & App Icon Badge (iOS & Android)

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function updateAppBadge(count) {
  try {
    if (typeof count !== 'number') return;
    if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
      if (count > 0) {
        await self.navigator.setAppBadge(count);
      } else if (typeof self.navigator.clearAppBadge === 'function') {
        await self.navigator.clearAppBadge();
      }
    }
  } catch (err) {
    // Một số trình duyệt không hỗ trợ App Badging API sẽ bỏ qua an toàn
  }
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Bộ Phận RM - Thông báo mới',
    body: 'Bạn có thông báo công việc mới trên hệ thống.',
    url: '/',
    tag: 'bophanrm-notif',
    taskId: null,
    badgeCount: undefined,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch (e) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: payload.tag || `rm-${Date.now()}`,
    renotify: true,
    vibrate: [180, 90, 180],
    data: {
      url: payload.url || '/',
      taskId: payload.taskId || null,
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, options),
      updateAppBadge(payload.badgeCount),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/';
  const taskId = data.taskId || null;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'PUSH_NOTIFICATION_CLICK',
            taskId,
            url: targetUrl,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        const openPath = taskId ? `/?taskId=${encodeURIComponent(taskId)}` : targetUrl;
        return self.clients.openWindow(openPath);
      }
    })
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'SET_BADGE') {
    event.waitUntil(updateAppBadge(msg.count));
  }
});
