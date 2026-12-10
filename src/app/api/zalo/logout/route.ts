import { NextResponse } from 'next/server';
import { zaloBot } from '@/server/zaloBot';
import { getAuthenticatedSession } from '@/lib/auth';

export async function POST() {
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
      return NextResponse.json({ error: 'Không có quyền đăng xuất Zalo Bot.' }, { status: 403 });
    }

    zaloBot.logout();
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
