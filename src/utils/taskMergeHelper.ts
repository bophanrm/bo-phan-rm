import type { Attachment, NotificationItem, Task, TaskExtensionHistoryItem, TaskProgressUpdate, TaskReport } from '@/types';

function mergeById<T extends { id: string }>(existing: T[] = [], incoming: T[] = []): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of incoming) {
    if (item?.id) map.set(item.id, item);
  }
  return Array.from(map.values());
}

function mergeExtensionHistory(
  existing: TaskExtensionHistoryItem[] = [],
  incoming: TaskExtensionHistoryItem[] = []
): TaskExtensionHistoryItem[] {
  const map = new Map<string, TaskExtensionHistoryItem>();
  for (const item of [...existing, ...incoming]) {
    const key = JSON.stringify(item);
    map.set(key, item);
  }
  return Array.from(map.values());
}

/**
 * Trộn dữ liệu an toàn giữa bản công việc trên cloud và bản cập nhật mới,
 * bảo toàn toàn bộ báo cáo, tiến độ, hình ảnh và trạng thái mới nhất.
 */
export function mergeTaskSafely(existing: Task, incoming: Task): Task {
  const mergedReports = mergeById<TaskReport>(existing.reports || [], incoming.reports || []);
  const mergedProgress = mergeById<TaskProgressUpdate>(existing.progressUpdates || [], incoming.progressUpdates || []);
  const mergedExtHistory = mergeExtensionHistory(existing.extensionHistory || [], incoming.extensionHistory || []);

  mergedProgress.sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
  mergedReports.sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());

  const latestProgress = mergedProgress[mergedProgress.length - 1];
  const resolvedProgressPercent =
    latestProgress && typeof latestProgress.percent === 'number'
      ? latestProgress.percent
      : Math.max(existing.progressPercent || 0, incoming.progressPercent || 0);

  let resolvedStatus = incoming.status;
  if (existing.status === 'APPROVED' && incoming.status !== 'REJECTED') {
    resolvedStatus = 'APPROVED';
  } else if (existing.status === 'TODO' && resolvedProgressPercent > 0 && incoming.status === 'TODO') {
    resolvedStatus = 'IN_PROGRESS';
  }

  return {
    ...existing,
    ...incoming,
    status: resolvedStatus,
    progressPercent: resolvedProgressPercent,
    reports: mergedReports,
    progressUpdates: mergedProgress,
    extensionHistory: mergedExtHistory.length > 0 ? mergedExtHistory : undefined,
  };
}

const STORAGE_BUCKET = 'task-attachments';

function dataUrlToBinary(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (!match) return null;
  const mimeType = match[1] || 'application/octet-stream';
  const base64 = match[2];
  if (typeof Buffer !== 'undefined') {
    return { mimeType, bytes: new Uint8Array(Buffer.from(base64, 'base64')) };
  }
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { mimeType, bytes };
}

function resolveExtension(mimeType: string, fileName?: string): string {
  const fromName = fileName?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && fromName.length <= 6) return fromName;
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('pdf')) return 'pdf';
  return 'bin';
}

export async function offloadAttachmentList(
  list: Attachment[] | undefined,
  supabaseClient: any,
  taskId: string
): Promise<Attachment[] | undefined> {
  if (!list || list.length === 0) return list;
  const next: Attachment[] = [];
  for (const att of list) {
    if (att?.url && att.url.startsWith('data:') && att.url.length > 2048 && att.id) {
      // 1. Ưu tiên đẩy file nhị phân lên Supabase Storage (nhẹ hơn 33% so với Base64, không tốn DB)
      const parsed = dataUrlToBinary(att.url);
      if (parsed && supabaseClient?.storage) {
        try {
          const ext = resolveExtension(parsed.mimeType, att.name);
          const safeId = att.id.replace(/[^a-zA-Z0-9_-]/g, '');
          const storagePath = `${taskId}/${safeId}.${ext}`;
          const { error: upErr } = await supabaseClient.storage
            .from(STORAGE_BUCKET)
            .upload(storagePath, parsed.bytes, {
              contentType: parsed.mimeType,
              upsert: true,
            });
          if (!upErr) {
            const { data: pub } = supabaseClient.storage
              .from(STORAGE_BUCKET)
              .getPublicUrl(storagePath);
            if (pub?.publicUrl) {
              next.push({ ...att, url: pub.publicUrl });
              continue;
            }
          }
        } catch {
          // Rơi xuống fallback app_sync_store nếu bucket chưa tạo hoặc lỗi mạng
        }
      }

      // 2. Fallback an toàn: tách sang dòng riêng att:<id> trong app_sync_store
      const key = `att:${att.id}`;
      try {
        const { error } = await supabaseClient.from('app_sync_store').upsert({
          key,
          value: { dataUrl: att.url, name: att.name, type: att.type },
          updated_at: new Date().toISOString(),
        });
        if (!error) {
          next.push({ ...att, url: `/api/tasks/attachment?id=${encodeURIComponent(key)}` });
          continue;
        }
      } catch {
        // Giữ nguyên dataUrl nếu cả hai phương án đều lỗi
      }
    }
    next.push(att);
  }
  return next;
}

/**
 * Tách các tệp/ảnh base64 nặng ra khỏi JSON công việc:
 * ưu tiên lưu nhị phân lên Supabase Storage (`task-attachments`),
 * fallback sang dòng riêng `att:<id>` trong `app_sync_store`.
 */
export async function offloadTaskAttachments(task: Task, supabaseClient: any): Promise<Task> {
  const reports = task.reports
    ? await Promise.all(
        task.reports.map(async (r) => ({
          ...r,
          attachments: (await offloadAttachmentList(r.attachments, supabaseClient, task.id)) || [],
        }))
      )
    : undefined;

  const progressUpdates = task.progressUpdates
    ? await Promise.all(
        task.progressUpdates.map(async (p) => ({
          ...p,
          attachments: await offloadAttachmentList(p.attachments, supabaseClient, task.id),
        }))
      )
    : undefined;

  return {
    ...task,
    ...(reports ? { reports } : {}),
    ...(progressUpdates ? { progressUpdates } : {}),
  };
}

/**
 * Trộn an toàn danh sách thông báo giữa cloud và máy cục bộ theo `id`,
 * bảo toàn cả thông báo mới từ các thiết bị khác lẫn trạng thái đã đọc (`isRead`).
 */
export function mergeNotificationsSafely(
  cloudList: NotificationItem[] = [],
  localList: NotificationItem[] = [],
  maxItems = 1000
): NotificationItem[] {
  const map = new Map<string, NotificationItem>();
  for (const item of cloudList) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of localList) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      map.set(item.id, {
        ...prev,
        ...item,
        isRead: Boolean(prev.isRead || item.isRead),
      });
    }
  }

  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const filtered = Array.from(map.values())
    .filter((n) => {
      if (!n.isRead) return true;
      const ts = new Date(n.createdAt).getTime();
      return Number.isNaN(ts) || ts >= cutoffMs;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Luôn giữ toàn bộ thông báo CHƯA ĐỌC của mọi nhân sự, chỉ cắt bớt thông báo ĐÃ ĐỌC vượt quá maxItems
  const unread = filtered.filter((n) => !n.isRead);
  const read = filtered.filter((n) => n.isRead);
  const remainingReadSlots = Math.max(0, maxItems - unread.length);
  return [...unread, ...read.slice(0, remainingReadSlots)].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
