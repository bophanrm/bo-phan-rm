import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { dispatchPushNotifications, PushDispatchItem } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const rawItems = Array.isArray(body?.notifications) ? body.notifications : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ success: true, sent: 0, failed: 0, removed: 0 });
    }

    const items: PushDispatchItem[] = rawItems
      .filter((n: any) => n && typeof n.userId === 'string' && typeof n.title === 'string' && typeof n.message === 'string')
      .slice(0, 50)
      .map((n: any) => ({
        id: typeof n.id === 'string' ? n.id : undefined,
        userId: n.userId,
        title: n.title,
        message: n.message,
        taskId: typeof n.taskId === 'string' ? n.taskId : undefined,
      }));

    const result = await dispatchPushNotifications(items);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[Push Dispatch Error]:', error?.message);
    return NextResponse.json({ error: 'Lỗi gửi thông báo đẩy.' }, { status: 500 });
  }
}
