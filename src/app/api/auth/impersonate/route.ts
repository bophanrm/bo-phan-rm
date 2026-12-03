import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  getAuthenticatedSession,
  getUserAuthStore,
  getUsersFromStore,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const IMPERSONATION_TTL_SECONDS = 60 * 60 * 2; // 2 giờ cho phiên truy cập hỗ trợ

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const isAdminOrImpersonating = session.user.role === 'ADMIN' || Boolean(session.impersonatedBy);
    if (!isAdminOrImpersonating) {
      return NextResponse.json(
        { error: 'Chỉ tài khoản Quản Trị Viên (ADMIN) mới có quyền truy cập hỗ trợ tài khoản khác.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const stop = Boolean(body?.stop);
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId.trim() : '';

    const adminId = session.impersonatedBy || session.user.id;
    const [users, authStore] = await Promise.all([getUsersFromStore(), getUserAuthStore()]);
    const adminUser = users.find((u) => u.id === adminId && u.role === 'ADMIN');

    if (!adminUser) {
      return NextResponse.json({ error: 'Không tìm thấy tài khoản Quản Trị Viên gốc.' }, { status: 403 });
    }

    // 1. Thoát chế độ hỗ trợ -> quay lại tài khoản ADMIN
    if (stop || targetUserId === adminUser.id) {
      const adminAuth = authStore[adminUser.id];
      const token = await signSessionToken({
        userId: adminUser.id,
        employeeId: adminUser.employeeId || 'ADMIN',
        tokenVersion: adminAuth?.tokenVersion ?? 1,
      });

      const response = NextResponse.json({
        success: true,
        user: adminUser,
        impersonatedBy: null,
        impersonatorEmployeeId: null,
      });
      response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }

    // 2. Chuyển sang tài khoản nhân viên mục tiêu (KHÔNG thay đổi passwordHash hay mustChangePassword của nhân viên)
    if (!targetUserId) {
      return NextResponse.json({ error: 'Thiếu ID tài khoản cần truy cập hỗ trợ.' }, { status: 400 });
    }

    const targetUser = users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: 'Không tìm thấy tài khoản nhân viên này.' }, { status: 404 });
    }

    const targetAuth = authStore[targetUser.id];
    const token = await signSessionToken(
      {
        userId: targetUser.id,
        employeeId: targetUser.employeeId || targetUser.id,
        tokenVersion: targetAuth?.tokenVersion ?? 1,
        impersonatedBy: adminUser.id,
        impersonatorEmployeeId: adminUser.employeeId || 'ADMIN',
      },
      IMPERSONATION_TTL_SECONDS
    );

    // Ghi nhận nhật ký truy cập hỗ trợ (Audit Log) lên Supabase
    try {
      const { data: existingLogRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'admin_impersonation_logs')
        .maybeSingle();

      const existingLogs = Array.isArray(existingLogRow?.value) ? existingLogRow.value : [];
      const nextLogs = [
        {
          id: `imp-${Date.now()}`,
          adminId: adminUser.id,
          adminEmployeeId: adminUser.employeeId || 'ADMIN',
          targetUserId: targetUser.id,
          targetUserName: targetUser.name,
          targetEmployeeId: targetUser.employeeId || '',
          timestamp: new Date().toISOString(),
        },
        ...existingLogs,
      ].slice(0, 100);

      await supabase.from('app_sync_store').upsert({
        key: 'admin_impersonation_logs',
        value: nextLogs,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // Không chặn thao tác nếu log gặp lỗi tạm thời
    }

    const response = NextResponse.json({
      success: true,
      user: targetUser,
      impersonatedBy: adminUser.id,
      impersonatorEmployeeId: adminUser.employeeId || 'ADMIN',
    });
    response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions(IMPERSONATION_TTL_SECONDS));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error: any) {
    console.error('[Auth Impersonate Error]:', error?.message);
    return NextResponse.json(
      { error: error?.message || 'Không thể chuyển sang tài khoản hỗ trợ.' },
      { status: 500 }
    );
  }
}
