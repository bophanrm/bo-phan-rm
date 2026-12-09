import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Task } from '@/types';

export const dynamic = 'force-dynamic';

/**
 * Cập nhật nguyên tử từng công việc lên Supabase (tránh thiết bị khác ghi đè mất tiến độ/báo cáo của nhau)
 */
export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const action = body?.action === 'delete' ? 'delete' : 'upsert';

    const { data: row, error: fetchErr } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', 'tasks')
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const currentTasks: Task[] = Array.isArray(row?.value) ? row.value : [];
    let nextTasks: Task[];

    if (action === 'delete') {
      const taskId = typeof body?.taskId === 'string' ? body.taskId : '';
      if (!taskId) {
        return NextResponse.json({ error: 'Thiếu taskId.' }, { status: 400 });
      }
      nextTasks = currentTasks.filter((t) => t.id !== taskId);
    } else {
      const incomingTask = body?.task as Task | undefined;
      if (!incomingTask || typeof incomingTask.id !== 'string') {
        return NextResponse.json({ error: 'Thiếu dữ liệu công việc.' }, { status: 400 });
      }

      const existingIdx = currentTasks.findIndex((t) => t.id === incomingTask.id);
      if (existingIdx === -1) {
        nextTasks = [incomingTask, ...currentTasks];
      } else {
        nextTasks = [...currentTasks];
        nextTasks[existingIdx] = incomingTask;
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
