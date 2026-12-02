import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { getVapidKeys } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }
    const keys = await getVapidKeys();
    return NextResponse.json(
      { publicKey: keys.publicKey },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: any) {
    console.error('[Push VAPID Error]:', error?.message);
    return NextResponse.json({ error: 'Không thể lấy khóa Push.' }, { status: 500 });
  }
}
