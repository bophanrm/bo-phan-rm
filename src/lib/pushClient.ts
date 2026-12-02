'use client';

export type PushSupportState =
  | 'unsupported'
  | 'ios-needs-install'
  | 'default'
  | 'granted'
  | 'denied';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

export function getPushSupportState(): PushSupportState {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosDevice() && !isStandalonePwa()) {
    return 'ios-needs-install';
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return registration;
  } catch (err) {
    console.warn('[PushClient] Service Worker register failed:', err);
    return null;
  }
}

export async function setAppIconBadge(count: number): Promise<void> {
  if (typeof window === 'undefined') return;
  const safeCount = Math.max(0, Math.floor(count || 0));

  try {
    const nav = navigator as any;
    if (typeof nav.setAppBadge === 'function') {
      if (safeCount > 0) {
        await nav.setAppBadge(safeCount);
      } else if (typeof nav.clearAppBadge === 'function') {
        await nav.clearAppBadge();
      }
    }
  } catch {
    // Ignore on unsupported browsers
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const target = reg?.active || navigator.serviceWorker.controller;
      target?.postMessage({ type: 'SET_BADGE', count: safeCount });
    }
  } catch {
    // Ignore
  }
}

export async function enablePushNotifications(): Promise<{
  success: boolean;
  state: PushSupportState;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, state: 'unsupported', error: 'Trình duyệt không hỗ trợ.' };
  }

  if (isIosDevice() && !isStandalonePwa()) {
    return {
      success: false,
      state: 'ios-needs-install',
      error: 'Trên iPhone/iPad, vui lòng bấm Chia sẻ → Thêm vào Màn hình chính trước rồi mở App mới bật được thông báo.',
    };
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return {
      success: false,
      state: 'unsupported',
      error: 'Trình duyệt này chưa hỗ trợ thông báo đẩy Web Push.',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        success: false,
        state: permission === 'denied' ? 'denied' : 'default',
        error:
          permission === 'denied'
            ? 'Bạn đã chặn quyền thông báo. Vui lòng vào Cài đặt trình duyệt/điện thoại để cho phép lại.'
            : 'Bạn chưa cấp quyền hiển thị thông báo.',
      };
    }

    await registerServiceWorker();
    const registration = await navigator.serviceWorker.ready;

    const vapidRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
    const vapidData = await vapidRes.json();
    if (!vapidRes.ok || !vapidData?.publicKey) {
      throw new Error(vapidData?.error || 'Không lấy được khóa Push từ máy chủ.');
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
      });
    }

    const subRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });

    if (!subRes.ok) {
      const errData = await subRes.json().catch(() => ({}));
      throw new Error(errData?.error || 'Không thể lưu đăng ký thiết bị.');
    }

    return { success: true, state: 'granted' };
  } catch (err: any) {
    return {
      success: false,
      state: getPushSupportState(),
      error: err?.message || 'Không thể bật thông báo đẩy.',
    };
  }
}

export async function syncExistingPushSubscription(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return false;
  }

  try {
    await registerServiceWorker();
    if (Notification.permission !== 'granted') return false;

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      const vapidRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
      const vapidData = await vapidRes.json();
      if (vapidRes.ok && vapidData?.publicKey) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
        });
      }
    }

    if (!subscription) return false;

    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function unregisterDevicePushOnLogout(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await setAppIconBadge(0);
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager?.getSubscription();
      if (sub?.endpoint) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}
