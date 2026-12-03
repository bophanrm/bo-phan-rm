import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  DEFAULT_USER_PASSWORD,
  ensureUserAuthRecord,
  getAuthenticatedSession,
  getUserAuthStore,
  hashPassword,
  saveUserAuthStore,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }, { status: 401 });
    }

    if (session.impersonatedBy) {
      return NextResponse.json(
        { error: 'Không thể đổi mật khẩu cá nhân của nhân viên khi đang ở chế độ truy cập hỗ trợ.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' }, { status: 400 });
    }

    if (newPassword.length < 4 || newPassword.length > 64) {
      return NextResponse.json({ error: 'Mật khẩu mới phải có từ 4 đến 64 ký tự.' }, { status: 400 });
    }

    if (newPassword === DEFAULT_USER_PASSWORD) {
      return NextResponse.json(
        { error: `Vui lòng chọn mật khẩu mới khác mật khẩu mặc định "${DEFAULT_USER_PASSWORD}".` },
        { status: 400 }
      );
    }

    const authStore = await getUserAuthStore();
    const { record } = await ensureUserAuthRecord(authStore, session.user.id);

    if (!verifyPassword(currentPassword, record.passwordHash)) {
      return NextResponse.json({ error: 'Mật khẩu hiện tại không chính xác.' }, { status: 400 });
    }

    const nextVersion = (record.tokenVersion || 1) + 1;
    authStore[session.user.id] = {
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      tokenVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    await saveUserAuthStore(authStore);

    const newToken = await signSessionToken({
      userId: session.user.id,
      employeeId: session.user.employeeId || '',
      tokenVersion: nextVersion,
    });

    const response = NextResponse.json({
      success: true,
      message: 'Đổi mật khẩu thành công!',
    });
    response.cookies.set(SESSION_COOKIE_NAME, newToken, buildSessionCookieOptions());
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error: any) {
    console.error('[Auth ChangePassword Error]:', error?.message);
    return NextResponse.json({ error: 'Không thể đổi mật khẩu lúc này. Vui lòng thử lại.' }, { status: 500 });
  }
}
