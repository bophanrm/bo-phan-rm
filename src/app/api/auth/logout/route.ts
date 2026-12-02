import { NextResponse } from 'next/server';
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
