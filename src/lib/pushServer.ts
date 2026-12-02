import crypto from 'node:crypto';
import * as webpush from 'web-push';
import type { PushSubscription } from 'web-push';
import { supabase } from '@/lib/supabase';
import { NotificationItem } from '@/types';

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

export interface StoredPushSubscription {
  userId: string;
  employeeId: string;
  endpoint: string;
  subscription: PushSubscription;
  userAgent?: string;
  updatedAt: string;
}

export type PushSubscriptionStore = Record<string, StoredPushSubscription>;

let cachedVapidKeys: VapidKeyPair | null = null;

function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

/**
 * Lấy hoặc tự động khởi tạo cặp khóa VAPID dùng cho Web Push (Android & iOS Safari PWA)
 */
export async function getVapidKeys(): Promise<VapidKeyPair> {
  const envPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  if (cachedVapidKeys) {
    return cachedVapidKeys;
  }

  const { data, error } = await supabase
    .from('app_sync_store')
    .select('value')
    .eq('key', 'vapid_keys')
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc khóa VAPID từ Supabase: ${error.message}`);
  }

  if (data?.value?.publicKey && data?.value?.privateKey) {
    cachedVapidKeys = {
      publicKey: data.value.publicKey,
      privateKey: data.value.privateKey,
    };
    return cachedVapidKeys;
  }

  const generated = webpush.generateVAPIDKeys();
  const keyPair: VapidKeyPair = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
  };

  const { error: upsertError } = await supabase.from('app_sync_store').upsert({
    key: 'vapid_keys',
    value: { ...keyPair, createdAt: new Date().toISOString() },
    updated_at: new Date().toISOString(),
  });

  if (upsertError) {
    throw new Error(`Không thể lưu khóa VAPID: ${upsertError.message}`);
  }

  cachedVapidKeys = keyPair;
  return keyPair;
}

export async function getSubscriptionsStore(): Promise<PushSubscriptionStore> {
  const { data, error } = await supabase
    .from('app_sync_store')
    .select('value')
    .eq('key', 'push_subscriptions')
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc danh sách thiết bị nhận thông báo: ${error.message}`);
  }

  if (data?.value && typeof data.value === 'object' && !Array.isArray(data.value)) {
    return data.value as PushSubscriptionStore;
  }
  return {};
}

export async function saveSubscriptionsStore(store: PushSubscriptionStore): Promise<void> {
  const { error } = await supabase.from('app_sync_store').upsert({
    key: 'push_subscriptions',
    value: store,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(`Không thể lưu đăng ký thông báo đẩy: ${error.message}`);
  }
}

export async function registerDeviceSubscription(params: {
  userId: string;
  employeeId: string;
  subscription: PushSubscription;
  userAgent?: string;
}): Promise<void> {
  const { userId, employeeId, subscription, userAgent } = params;
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error('Dữ liệu PushSubscription không hợp lệ.');
  }

  const store = await getSubscriptionsStore();
  const key = hashEndpoint(subscription.endpoint);

  store[key] = {
    userId,
    employeeId,
    endpoint: subscription.endpoint,
    subscription,
    userAgent,
    updatedAt: new Date().toISOString(),
  };

  await saveSubscriptionsStore(store);
}

export async function unregisterDeviceSubscription(endpoint: string): Promise<void> {
  if (!endpoint) return;
  const store = await getSubscriptionsStore();
  const key = hashEndpoint(endpoint);
  if (store[key]) {
    delete store[key];
    await saveSubscriptionsStore(store);
  }
}

/**
 * Đếm số thông báo chưa đọc hiện tại của từng userId trên Supabase để đồng bộ chấm đỏ App Icon
 */
async function getUnreadCountsMap(): Promise<Record<string, number>> {
  try {
    const { data } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', 'notifications')
      .maybeSingle();

    const list = (Array.isArray(data?.value) ? data.value : []) as NotificationItem[];
    const counts: Record<string, number> = {};
    for (const n of list) {
      if (n.userId && !n.isRead) {
        counts[n.userId] = (counts[n.userId] || 0) + 1;
      }
    }
    return counts;
  } catch {
    return {};
  }
}

export interface PushDispatchItem {
  id?: string;
  userId: string;
  title: string;
  message: string;
  taskId?: string;
}

/**
 * Gửi thông báo đẩy (Web Push) tới tất cả thiết bị đã đăng ký của từng nhân viên liên quan
 */
export async function dispatchPushNotifications(
  items: PushDispatchItem[]
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!items || items.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const [vapidKeys, store, unreadCounts] = await Promise.all([
    getVapidKeys(),
    getSubscriptionsStore(),
    getUnreadCountsMap(),
  ]);

  webpush.setVapidDetails(
    'mailto:bophanrm@songbegolf.com',
    vapidKeys.publicKey,
    vapidKeys.privateKey
  );

  const allEntries = Object.entries(store);
  if (allEntries.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const keysToRemove = new Set<string>();

  const sendPromises: Promise<void>[] = [];

  for (const item of items) {
    const userDevices = allEntries.filter(([, rec]) => rec.userId === item.userId);
    if (userDevices.length === 0) continue;

    // Tính số chấm đỏ trên icon app (ít nhất 1 nếu vừa gửi thông báo mới)
    const badgeCount = Math.max(1, unreadCounts[item.userId] || 1);

    const payload = JSON.stringify({
      title: item.title,
      body: item.message,
      taskId: item.taskId || null,
      url: item.taskId ? `/?taskId=${encodeURIComponent(item.taskId)}` : '/',
      tag: item.id || (item.taskId ? `task-${item.taskId}` : `notif-${Date.now()}`),
      badgeCount,
    });

    for (const [deviceKey, deviceRecord] of userDevices) {
      const p = webpush
        .sendNotification(deviceRecord.subscription, payload, {
          TTL: 60 * 60 * 24, // Lưu trên máy chủ push tối đa 24h nếu điện thoại đang tắt nguồn/mất mạng
          urgency: 'high',
        })
        .then(() => {
          sent += 1;
        })
        .catch((err: any) => {
          failed += 1;
          const status = err?.statusCode;
          if (status === 404 || status === 410) {
            keysToRemove.add(deviceKey);
          } else {
            console.warn(`[WebPush] Failed sending to ${deviceRecord.employeeId}:`, status || err?.message);
          }
        });
      sendPromises.push(p);
    }
  }

  await Promise.all(sendPromises);

  if (keysToRemove.size > 0) {
    keysToRemove.forEach((k) => delete store[k]);
    await saveSubscriptionsStore(store);
  }

  return { sent, failed, removed: keysToRemove.size };
}
