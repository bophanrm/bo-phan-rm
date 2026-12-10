import { NextResponse } from 'next/server';
import { zaloBot } from '@/server/zaloBot';
import { getAuthenticatedSession } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }
    const u = session.user;
    const isAuthorized =
      u.role === 'ADMIN' ||
      u.level === 'LEVEL_1_MANAGER' ||
      u.level === 'LEVEL_2_SECRETARY' ||
      u.role === 'MANAGER' ||
      u.role === 'SECRETARY';
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Không có quyền cấu hình Zalo Bot.' }, { status: 403 });
    }

    const body = await req.json();
    await zaloBot.updateConfig(body);
    return NextResponse.json({ success: true, config: zaloBot.config });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
