import { NextResponse } from 'next/server';
import { GoogleDriveService } from '@/server/googleDrive';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const fileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
    if (!fileId) {
      return NextResponse.json({ success: false, error: 'Thiếu fileId bản sao lưu.' }, { status: 400 });
    }

    const backupData = await GoogleDriveService.downloadBackupFile(fileId);
    return NextResponse.json({ success: true, backupData });
  } catch (error: any) {
    console.error('[API /api/drive/restore error]:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Không thể tải bản sao lưu từ Google Drive.' },
      { status: 500 }
    );
  }
}
