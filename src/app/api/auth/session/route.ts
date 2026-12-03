import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json(
        { authenticated: false, user: null, mustChangePassword: false, impersonatedBy: null, impersonatorEmployeeId: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        authenticated: true,
        user: session.user,
        mustChangePassword: session.mustChangePassword,
        impersonatedBy: session.impersonatedBy,
        impersonatorEmployeeId: session.impersonatorEmployeeId,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: any) {
    console.error('[Auth Session Error]:', error?.message);
    return NextResponse.json(
      { authenticated: false, user: null, mustChangePassword: false },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
