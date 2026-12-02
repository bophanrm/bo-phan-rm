import { NextResponse } from 'next/server';
import {
  DEFAULT_USER_PASSWORD,
  getAuthenticatedSession,
  getUserAuthStore,
  getUsersFromStore,
  hashPassword,
  saveUserAuthStore,
} from '@/lib/auth';
import { canManageStaffPermissions } from '@/utils/permissions';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    if (!canManageStaffPermissions(session.user)) {
      return NextResponse.json(
        { error: 'Bạn không có quyền đặt lại mật khẩu nhân viên.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const customPassword = typeof body?.newPassword === 'string' ? body.newPassword.trim() : '';

    if (!targetUserId) {
      return NextResponse.json({ error: 'Thiếu ID nhân viên cần đặt lại mật khẩu.' }, { status: 400 });
    }

    const [users, authStore] = await Promise.all([getUsersFromStore(), getUserAuthStore()]);
    const targetUser = users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: 'Không tìm thấy nhân viên trong hệ thống.' }, { status: 404 });
    }

    const passwordToSet = customPassword || DEFAULT_USER_PASSWORD;
    if (passwordToSet.length < 4 || passwordToSet.length > 64) {
      return NextResponse.json({ error: 'Mật khẩu đặt lại phải từ 4 đến 64 ký tự.' }, { status: 400 });
    }

    const prevRecord = authStore[targetUserId];
    const nextVersion = (prevRecord?.tokenVersion || 1) + 1;

    authStore[targetUserId] = {
      passwordHash: hashPassword(passwordToSet),
      mustChangePassword: passwordToSet === DEFAULT_USER_PASSWORD,
      tokenVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    await saveUserAuthStore(authStore);

    return NextResponse.json({
      success: true,
      message: `Đã đặt lại mật khẩu cho "${targetUser.name}" (${targetUser.employeeId || targetUser.id}) về "${passwordToSet}".`,
    });
  } catch (error: any) {
    console.error('[Auth ResetPassword Error]:', error?.message);
    return NextResponse.json({ error: 'Lỗi khi đặt lại mật khẩu.' }, { status: 500 });
  }
}
