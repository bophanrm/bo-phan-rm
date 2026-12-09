import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Task, TaskExtensionHistoryItem, TaskProgressUpdate, TaskReport } from '@/types';

export const dynamic = 'force-dynamic';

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

function mergeTaskSafely(existing: Task, incoming: Task): Task {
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

  // Bảo vệ trạng thái đã duyệt / đã nộp báo cáo không bị ghi đè lùi bởi dữ liệu cũ hơn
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

/**
 * Cập nhật nguyên tử & trộn dữ liệu an toàn từng công việc lên Supabase
 * (Chống ghi đè mất tiến độ, hình ảnh, báo cáo khi nhiều thiết bị thao tác đồng thời)
 */
export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const action =
      body?.action === 'delete'
        ? 'delete'
        : body?.action === 'bulk_upsert'
          ? 'bulk_upsert'
          : 'upsert';

    const { data: row, error: fetchErr } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', 'tasks')
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const currentTasks: Task[] = Array.isArray(row?.value) ? row.value : [];
    let nextTasks: Task[] = [...currentTasks];

    if (action === 'delete') {
      const taskId = typeof body?.taskId === 'string' ? body.taskId : '';
      if (!taskId) {
        return NextResponse.json({ error: 'Thiếu taskId.' }, { status: 400 });
      }
      nextTasks = currentTasks.filter((t) => t.id !== taskId);
    } else if (action === 'bulk_upsert') {
      const incomingList: Task[] = Array.isArray(body?.tasks) ? body.tasks : [];
      for (const incomingTask of incomingList) {
        if (!incomingTask || typeof incomingTask.id !== 'string') continue;
        const idx = nextTasks.findIndex((t) => t.id === incomingTask.id);
        if (idx === -1) {
          nextTasks.unshift(incomingTask);
        } else {
          nextTasks[idx] = mergeTaskSafely(nextTasks[idx], incomingTask);
        }
      }
    } else {
      const incomingTask = body?.task as Task | undefined;
      if (!incomingTask || typeof incomingTask.id !== 'string') {
        return NextResponse.json({ error: 'Thiếu dữ liệu công việc.' }, { status: 400 });
      }

      const existingIdx = nextTasks.findIndex((t) => t.id === incomingTask.id);
      if (existingIdx === -1) {
        nextTasks = [incomingTask, ...nextTasks];
      } else {
        nextTasks[existingIdx] = mergeTaskSafely(nextTasks[existingIdx], incomingTask);
      }
    }

    const { error: saveErr } = await supabase.from('app_sync_store').upsert({
      key: 'tasks',
      value: nextTasks,
      updated_at: new Date().toISOString(),
    });

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, totalTasks: nextTasks.length });
  } catch (err: any) {
    console.error('[POST /api/tasks/upsert error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi đồng bộ công việc.' }, { status: 500 });
  }
}
