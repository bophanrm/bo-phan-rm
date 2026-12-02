import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  checkLoginRateLimit,
  clearLoginAttempts,
  ensureUserAuthRecord,
  getUserAuthStore,
  getUsersFromStore,
  recordFailedLoginAttempt,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const rawEmployeeId = typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!rawEmployeeId || !password) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ Mã nhân viên và Mật khẩu.' },
        { status: 400 }
      );
    }

    if (rawEmployeeId.length > 50 || password.length > 128) {
      return NextResponse.json(
        { error: 'Thông tin đăng nhập không hợp lệ.' },
        { status: 400 }
      );
    }

    const normalizedEmpId = rawEmployeeId.toUpperCase();
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rateKey = `${clientIp}:${normalizedEmpId}`;

    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${rateCheck.retryAfterSec} giây.` },
        { status: 429 }
      );
    }

    const [users, authStore] = await Promise.all([getUsersFromStore(), getUserAuthStore()]);
    const user = users.find(
      (u) => (u.employeeId || '').trim().toUpperCase() === normalizedEmpId
    );

    if (!user) {
      recordFailedLoginAttempt(rateKey);
      return NextResponse.json(
        { error: 'Mã nhân viên hoặc mật khẩu không chính xác.' },
        { status: 401 }
      );
    }

    const { record } = await ensureUserAuthRecord(authStore, user.id);
    const isValid = verifyPassword(password, record.passwordHash);

    if (!isValid) {
      recordFailedLoginAttempt(rateKey);
      return NextResponse.json(
        { error: 'Mã nhân viên hoặc mật khẩu không chính xác.' },
        { status: 401 }
      );
    }

    clearLoginAttempts(rateKey);

    const token = await signSessionToken({
      userId: user.id,
      employeeId: user.employeeId || normalizedEmpId,
      tokenVersion: record.tokenVersion || 1,
    });

    const response = NextResponse.json({
      success: true,
      user,
      mustChangePassword: record.mustChangePassword,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error: any) {
    console.error('[Auth Login Error]:', error?.message);
    return NextResponse.json(
      { error: 'Đã có lỗi xảy ra khi đăng nhập. Vui lòng thử lại.' },
      { status: 500 }
    );
  }
}
