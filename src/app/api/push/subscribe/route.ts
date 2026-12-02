import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { registerDeviceSubscription } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const subscription = body?.subscription;

    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return NextResponse.json({ error: 'Thông tin đăng ký Push không hợp lệ.' }, { status: 400 });
    }

    await registerDeviceSubscription({
      userId: session.user.id,
      employeeId: session.user.employeeId || session.user.id,
      subscription,
      userAgent: req.headers.get('user-agent') || undefined,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Push Subscribe Error]:', error?.message);
    return NextResponse.json({ error: error?.message || 'Lỗi đăng ký thông báo đẩy.' }, { status: 500 });
  }
}
