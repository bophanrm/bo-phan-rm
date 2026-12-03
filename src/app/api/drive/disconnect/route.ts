import { NextResponse } from 'next/server';
import { GoogleDriveService } from '@/server/googleDrive';

export async function POST() {
  try {
    const saved = await GoogleDriveService.disconnectOAuth();
    return NextResponse.json({
      success: true,
      config: {
        ...saved,
        hasPrivateKey: !!saved.privateKey,
        hasClientSecret: !!saved.oauthClientSecret,
        isOAuthConnected: false,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Không thể ngắt kết nối Google Drive.' },
      { status: 500 }
    );
  }
}
