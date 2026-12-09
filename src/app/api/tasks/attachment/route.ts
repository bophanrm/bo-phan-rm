import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/**
 * Trả về tệp/hình ảnh đính kèm đã tách khỏi bảng `tasks` (lưu tại `app_sync_store` với key `att:...`).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawId = searchParams.get('id')?.trim() || '';
    if (!rawId) {
      return NextResponse.json({ error: 'Thiếu id đính kèm.' }, { status: 400 });
    }

    const key = rawId.startsWith('att:') ? rawId : `att:${rawId}`;
    const { data, error } = await supabase
      .from('app_sync_store')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (error || !data?.value) {
      return NextResponse.json({ error: 'Không tìm thấy tệp đính kèm.' }, { status: 404 });
    }

    const dataUrl: string =
      typeof data.value === 'string' ? data.value : data.value?.dataUrl || '';

    const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/);
    if (!match) {
      return NextResponse.json({ error: 'Định dạng đính kèm không hợp lệ.' }, { status: 400 });
    }

    const mimeType = match[1] || 'application/octet-stream';
    const buffer = Buffer.from(match[2], 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (err: any) {
    console.error('[GET /api/tasks/attachment error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi tải đính kèm.' }, { status: 500 });
  }
}
