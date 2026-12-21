import { NextResponse } from 'next/server';
import { zaloBot } from '@/server/zaloBot';
import { GoogleDriveService } from '@/server/googleDrive';

export const maxDuration = 60; // Thiết lập thời gian thực thi tối đa 60s cho Vercel Serverless
export const dynamic = 'force-dynamic';

// Endpoint này được gọi tự động định kỳ bởi Vercel Cron hoặc GitHub Actions
// để kích hoạt bot kiểm tra và gửi tin nhắn theo lịch kể cả khi không có ai mở website
export async function GET(req: Request) {
  try {
    // 1. Luôn nạp lại phiên và đảm bảo bot đã kết nối từ Supabase
    await zaloBot.ensureConnected();

    // 2. Kích hoạt kiểm tra và gửi tin theo lịch
    await zaloBot.flushQuietHoursDigest();
    await zaloBot.flushMorningTaskDigest();
    await zaloBot.checkAndTriggerWellReport();
    await zaloBot.checkAndTriggerWellSchedule();
    await zaloBot.checkAndTriggerShiftReminders();
    await zaloBot.checkAndTriggerMaintenanceReminders();
    await zaloBot.checkAndTriggerMgmtPendingDigest();
    await zaloBot.checkAndTriggerEventReminders();

    // 3. Tự động kiểm tra và sao lưu định kỳ lên Google Drive (nếu được bật)
    const driveBackupTriggered = await GoogleDriveService.checkAndTriggerAutoBackup();

    const now = new Date();
    const vnTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(now);

    return NextResponse.json({
      success: true,
      timestamp: vnTime,
      botStatus: zaloBot.status,
      user: zaloBot.userInfo?.name || null,
      driveBackupTriggered,
      wellReport: {
        enabled: zaloBot.config.wellReport?.enabled,
        time: zaloBot.config.wellReport?.time,
        lastSentDate: zaloBot.config.wellReport?.lastSentDate,
        targetGroupId: zaloBot.config.wellReport?.targetGroupId,
      },
      wellSchedule: {
        enabled: zaloBot.config.wellSchedule?.enabled,
        time: zaloBot.config.wellSchedule?.time,
        lastSentDate: zaloBot.config.wellSchedule?.lastSentDate,
        targetGroupId: zaloBot.config.wellSchedule?.targetGroupId,
      },
    });
  } catch (error: any) {
    console.error('[ZaloBot Cron Error]:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
