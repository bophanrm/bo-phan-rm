import { NextResponse } from 'next/server';
import { zaloBot } from '@/server/zaloBot';
import { extractProjectTaskIdFromEventKey } from '@/utils/zaloHelper';

export async function POST(req: Request) {
  try {
    // 1. Luôn đảm bảo nạp phiên và cấu hình mới nhất từ Supabase Cloud khi có yêu cầu gửi tin
    await zaloBot.ensureConnected();

    const {
      groupId,
      message,
      type,
      mode,
      recipientUserIds,
      directZaloUserIds,
      eventKeyPrefix,
      cooldownKeyPrefix,
      cooldownMs,
      meta,
    } = await req.json();

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Nội dung tin nhắn không hợp lệ!' },
        { status: 400 }
      );
    }

    // Nếu không phải tin nhắn TEST thì phải tuân thủ triệt để cài đặt BẬT/TẮT của người dùng
    if (type !== 'TEST') {
      if (zaloBot.config.enabled === false) {
        console.log('[ZaloBot] ĐÃ CHẶN GỬI TIN: Toàn bộ tính năng gửi tin Zalo đang TẮT (enabled = false)');
        return NextResponse.json({ success: true, skipped: true, reason: 'Bot Zalo đang tạm tắt' });
      }

      if (type === 'NEW_TASK' && zaloBot.config.notifyOnNewTask === false) {
        return NextResponse.json({ success: true, skipped: true, reason: 'Thông báo việc mới đang tắt' });
      }

      if (type === 'DAILY_REMINDER' && zaloBot.config.notifyDailyShiftReminder === false) {
        return NextResponse.json({ success: true, skipped: true, reason: 'Nhắc nhở ca trực đang tắt' });
      }

      // Mọi yêu cầu nhắc ca trực (kể cả từ các tab trình duyệt cũ còn cache) đều gom về 1 luồng duy nhất trên server
      // để dùng chung 1 khóa nguyên tử, tuyệt đối không gửi trùng 2 tin nhắn.
      if (type === 'DAILY_REMINDER') {
        await zaloBot.checkAndTriggerShiftReminders();
        return NextResponse.json({
          success: true,
          handledByServer: true,
          reason: 'Đã xử lý nhắc ca trực qua luồng tập trung trên server',
        });
      }

      if (type === 'PROJECT_REMINDER') {
        if (zaloBot.config.notifyProjectDeadline === false) {
          return NextResponse.json({ success: true, skipped: true, reason: 'Nhắc nhở dự án đang tắt' });
        }
        const projectTaskId = meta?.taskId || extractProjectTaskIdFromEventKey(eventKeyPrefix);
        if (projectTaskId) {
          const shouldSuppress = await zaloBot.shouldSuppressProjectReminderOnServer(projectTaskId);
          if (shouldSuppress) {
            return NextResponse.json({
              success: true,
              skipped: true,
              reason: 'Dự án đã nộp báo cáo hoặc đã được duyệt hoàn thành',
            });
          }
        }
      }

      if (
        (type === 'OVERTIME_ASSIGN' || type === 'OVERTIME_DECISION') &&
        zaloBot.config.notifyOvertime === false
      ) {
        return NextResponse.json({ success: true, skipped: true, reason: 'Thông báo tăng ca đang tắt' });
      }
    }

    // 2. Luồng gửi tin nhắn riêng 1-1 (Phương án 1: Bảo mật tuyệt đối theo từng người liên quan)
    if (mode === 'DIRECT') {
      if (type !== 'TEST' && zaloBot.config.notifyPersonalDirect === false) {
        return NextResponse.json({ success: true, skipped: true, reason: 'Thông báo Zalo cá nhân đang tắt' });
      }

      if (type !== 'TEST' && zaloBot.isQuietHours()) {
        const queued = await zaloBot.enqueueQuietHourNotification({
          targetType: 'DIRECT',
          recipientUserIds: Array.isArray(recipientUserIds) ? recipientUserIds : [],
          directZaloUserIds: Array.isArray(directZaloUserIds) ? directZaloUserIds : [],
          message,
          type: type || 'DIRECT',
          eventKeyPrefix,
        });
        return NextResponse.json({
          success: true,
          queuedForMorning: true,
          queuedCount: queued.queuedCount,
          reason: 'Đang trong khung giờ nghỉ ngơi (21:00 - 06:00), đã gom vào bản tin tổng hợp 06:00 sáng',
        });
      }

      if (
        type === 'NEW_TASK' &&
        meta?.priority !== 'URGENT' &&
        zaloBot.isMorningBatchWindow() &&
        Array.isArray(recipientUserIds) &&
        recipientUserIds.length > 0
      ) {
        const queued = await zaloBot.enqueueMorningTaskNotification({
          recipientUserIds,
          taskId: meta?.taskId,
          title: meta?.title || 'Công việc mới',
          priority: meta?.priority,
          deadlineText: meta?.deadlineText,
          creatorName: meta?.creatorName,
        });
        return NextResponse.json({
          success: true,
          queuedFor0720: true,
          queuedCount: queued.queuedCount,
          reason: 'Đã gom công việc sáng vào bản tin tổng hợp lúc 07:20',
        });
      }

      const result = await zaloBot.sendDirectNotificationsWithGuard({
        recipientUserIds: Array.isArray(recipientUserIds) ? recipientUserIds : [],
        directZaloUserIds: Array.isArray(directZaloUserIds) ? directZaloUserIds : [],
        message,
        eventKeyPrefix,
        cooldownKeyPrefix,
        cooldownMs,
        type: type || 'DIRECT',
      });
      return NextResponse.json(result);
    }

    // 3. Luồng gửi nhóm chung (bị chặn đối với các tin công việc trừ khi bật notifyGroupOnTask)
    const isTaskNotification =
      type === 'NEW_TASK' ||
      type === 'DAILY_REMINDER' ||
      type === 'PROJECT_REMINDER';
    if (isTaskNotification && zaloBot.config.notifyGroupOnTask !== true) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: 'Đã tắt gửi thông báo công việc vào nhóm chung để bảo mật',
      });
    }

    const targetGroupId = groupId || zaloBot.config.groupId;

    if (!targetGroupId) {
      return NextResponse.json(
        { success: false, error: 'Chưa cấu hình hoặc chọn nhóm Zalo để gửi tin!' },
        { status: 400 }
      );
    }

    if (type !== 'TEST' && zaloBot.isQuietHours()) {
      const queued = await zaloBot.enqueueQuietHourNotification({
        targetType: 'GROUP',
        groupId: targetGroupId,
        message,
        type: type || 'GROUP',
        eventKeyPrefix,
      });
      return NextResponse.json({
        success: true,
        queuedForMorning: true,
        queuedCount: queued.queuedCount,
        reason: 'Đang trong khung giờ nghỉ ngơi (21:00 - 06:00), đã gom vào bản tin tổng hợp 06:00 sáng',
      });
    }

    const result = await zaloBot.sendGroupMessage(targetGroupId, message);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
