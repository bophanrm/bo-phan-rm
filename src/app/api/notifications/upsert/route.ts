import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { NotificationItem } from '@/types';
import { mergeNotificationsSafely } from '@/utils/taskMergeHelper';

export const dynamic = 'force-dynamic';

/**
 * Trộn và lưu thông báo an toàn lên Supabase theo `id`,
 * chống ghi đè mất thông báo khi nhiều thiết bị thao tác đồng thời.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const incomingList: NotificationItem[] = Array.isArray(body?.notifications)
      ? body.notifications
      : [];

    const { data: row, error: fetchErr } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', 'notifications')
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const cloudList: NotificationItem[] = Array.isArray(row?.value) ? row.value : [];
    const merged = mergeNotificationsSafely(cloudList, incomingList);

    const { error: saveErr } = await supabase.from('app_sync_store').upsert({
      key: 'notifications',
      value: merged,
      updated_at: new Date().toISOString(),
    });

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, total: merged.length, notifications: merged });
  } catch (err: any) {
    console.error('[POST /api/notifications/upsert error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi đồng bộ thông báo.' }, { status: 500 });
  }
}
