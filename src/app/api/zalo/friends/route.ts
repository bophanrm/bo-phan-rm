import { NextResponse } from 'next/server';
import { zaloBot } from '@/server/zaloBot';
import { getAuthenticatedSession } from '@/lib/auth';
import { canManageStaffPermissions } from '@/utils/permissions';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getAuthenticatedSession();
    if (!session || !canManageStaffPermissions(session.user)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền xem danh sách bạn bè Zalo Bot.' },
        { status: 403 }
      );
    }

    await zaloBot.ensureConnected();
    const friends = await zaloBot.getFriendsList();

    return NextResponse.json({
      success: true,
      botStatus: zaloBot.status,
      friends,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Không thể tải danh sách bạn bè Zalo.' },
      { status: 500 }
    );
  }
}
