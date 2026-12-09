import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Task } from '@/types';
import { mergeTaskSafely, offloadTaskAttachments } from '@/utils/taskMergeHelper';

export const dynamic = 'force-dynamic';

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
      for (const rawTask of incomingList) {
        if (!rawTask || typeof rawTask.id !== 'string') continue;
        const incomingTask = await offloadTaskAttachments(rawTask, supabase);
        const idx = nextTasks.findIndex((t) => t.id === incomingTask.id);
        if (idx === -1) {
          nextTasks.unshift(incomingTask);
        } else {
          nextTasks[idx] = mergeTaskSafely(nextTasks[idx], incomingTask);
        }
      }
    } else {
      const rawTask = body?.task as Task | undefined;
      if (!rawTask || typeof rawTask.id !== 'string') {
        return NextResponse.json({ error: 'Thiếu dữ liệu công việc.' }, { status: 400 });
      }
      const incomingTask = await offloadTaskAttachments(rawTask, supabase);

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
