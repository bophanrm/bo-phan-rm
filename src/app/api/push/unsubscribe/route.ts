import { NextResponse } from 'next/server';
import { unregisterDeviceSubscription } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    if (endpoint) {
      await unregisterDeviceSubscription(endpoint);
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Push Unsubscribe Error]:', error?.message);
    return NextResponse.json({ error: 'Lỗi hủy đăng ký thông báo.' }, { status: 500 });
  }
}
