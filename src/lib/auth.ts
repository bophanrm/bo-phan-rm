import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import { User } from '@/types';
import { INITIAL_USERS } from '@/data/seedData';

export const SESSION_COOKIE_NAME = 'rm_auth_session';
export const DEFAULT_USER_PASSWORD = '123456';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 ngày

export interface UserAuthRecord {
  passwordHash: string;
  mustChangePassword: boolean;
  tokenVersion: number;
  updatedAt: string;
}

export type UserAuthStore = Record<string, UserAuthRecord>;

export interface SessionPayload {
  userId: string;
  employeeId: string;
  tokenVersion: number;
  impersonatedBy?: string;
  impersonatorEmployeeId?: string;
  iat: number;
  exp: number;
}

// Bộ nhớ đệm signing secret trên serverless instance
let cachedSigningSecret: string | null = null;

// Bộ nhớ đệm rate limiting đơn giản chống dò mật khẩu
const loginAttemptMap = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 12;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

export function checkLoginRateLimit(identifier: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttemptMap.get(identifier);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedLoginAttempt(identifier: string): void {
  const now = Date.now();
  const entry = loginAttemptMap.get(identifier);
  if (!entry || now > entry.resetAt) {
    loginAttemptMap.set(identifier, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginAttempts(identifier: string): void {
  loginAttemptMap.delete(identifier);
}

/**
 * Băm mật khẩu an toàn bằng scrypt + salt ngẫu nhiên 16 byte
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

/**
 * Đối chiếu mật khẩu an toàn chống timing attack
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) return false;
  try {
    const keyBuffer = Buffer.from(hashHex, 'hex');
    const derivedKey = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedKey.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

/**
 * Lấy signing secret từ biến môi trường hoặc lưu trữ bền vững trên máy chủ
 */
export async function getSigningSecret(): Promise<string> {
  const envSecret = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (cachedSigningSecret) {
    return cachedSigningSecret;
  }

  const { data, error } = await supabase
    .from('app_sync_store')
    .select('value')
    .eq('key', 'auth_signing_secret')
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể kết nối kho khóa xác thực: ${error.message}`);
  }

  if (data?.value?.secret && typeof data.value.secret === 'string') {
    cachedSigningSecret = data.value.secret;
    return data.value.secret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  const { error: upsertErr } = await supabase.from('app_sync_store').upsert({
    key: 'auth_signing_secret',
    value: { secret: generated, createdAt: new Date().toISOString() },
    updated_at: new Date().toISOString(),
  });
  if (upsertErr) {
    throw new Error(`Không thể khởi tạo khóa xác thực: ${upsertErr.message}`);
  }
  cachedSigningSecret = generated;
  return generated;
}

export async function signSessionToken(
  payload: Omit<SessionPayload, 'iat' | 'exp'>,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const secret = await getSigningSecret();
  const now = Date.now();
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const secret = await getSigningSecret();
    const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!decoded.userId || !decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function getUsersFromStore(): Promise<User[]> {
  try {
    const { data } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', 'users')
      .maybeSingle();

    if (data?.value && Array.isArray(data.value) && data.value.length > 0) {
      return data.value as User[];
    }
  } catch {
    // fallback to INITIAL_USERS
  }
  return INITIAL_USERS;
}

export async function getUserAuthStore(): Promise<UserAuthStore> {
  const { data, error } = await supabase
    .from('app_sync_store')
    .select('value')
    .eq('key', 'user_auth')
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc dữ liệu tài khoản: ${error.message}`);
  }

  if (data?.value && typeof data.value === 'object' && !Array.isArray(data.value)) {
    return data.value as UserAuthStore;
  }
  return {};
}

export async function saveUserAuthStore(store: UserAuthStore): Promise<void> {
  const { error } = await supabase.from('app_sync_store').upsert({
    key: 'user_auth',
    value: store,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(`Không thể lưu thông tin xác thực: ${error.message}`);
  }
}

export async function ensureUserAuthRecord(
  authStore: UserAuthStore,
  userId: string
): Promise<{ record: UserAuthRecord; storeUpdated: boolean }> {
  if (authStore[userId]?.passwordHash) {
    return { record: authStore[userId], storeUpdated: false };
  }
  const record: UserAuthRecord = {
    passwordHash: hashPassword(DEFAULT_USER_PASSWORD),
    mustChangePassword: true,
    tokenVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  authStore[userId] = record;
  await saveUserAuthStore(authStore);
  return { record, storeUpdated: true };
}

export function buildSessionCookieOptions(maxAge: number = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

/**
 * Xác thực người dùng hiện tại từ HttpOnly session cookie
 */
export async function getAuthenticatedSession(): Promise<{
  user: User;
  mustChangePassword: boolean;
  tokenVersion: number;
  impersonatedBy: string | null;
  impersonatorEmployeeId: string | null;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const [users, authStore] = await Promise.all([getUsersFromStore(), getUserAuthStore()]);
  const user = users.find((u) => u.id === payload.userId);
  if (!user) return null;

  if (payload.impersonatedBy) {
    const adminUser = users.find((u) => u.id === payload.impersonatedBy && u.role === 'ADMIN');
    if (!adminUser) return null;
  }

  const authRecord = authStore[user.id];
  if (authRecord && typeof authRecord.tokenVersion === 'number' && payload.tokenVersion !== authRecord.tokenVersion) {
    return null;
  }

  return {
    user,
    // Khi Admin đang truy cập hỗ trợ -> không ép đổi mật khẩu và không ảnh hưởng trạng thái mật khẩu thật của nhân viên
    mustChangePassword: payload.impersonatedBy ? false : (authRecord ? authRecord.mustChangePassword : true),
    tokenVersion: authRecord?.tokenVersion ?? 1,
    impersonatedBy: payload.impersonatedBy || null,
    impersonatorEmployeeId: payload.impersonatorEmployeeId || null,
  };
}
