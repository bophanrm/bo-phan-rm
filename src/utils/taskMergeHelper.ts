import { Task, TaskExtensionHistoryItem, TaskProgressUpdate, TaskReport } from '@/types';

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
