import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { dispatchPushNotifications } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const result = await dispatchPushNotifications([
      {
        id: `test-push-${Date.now()}`,
        userId: session.user.id,
        title: 'Bộ Phận RM • Kiểm tra thông báo',
        message: `Xin chào ${session.user.name}, thông báo đẩy và chấm đỏ trên điện thoại đã hoạt động ổn định!`,
      },
    ]);

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[Push Test Error]:', error?.message);
    return NextResponse.json({ error: error?.message || 'Lỗi gửi thông báo thử.' }, { status: 500 });
  }
}
