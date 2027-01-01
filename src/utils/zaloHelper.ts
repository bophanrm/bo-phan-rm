import type { OvertimeAssignment, Task, TaskExtensionRequest, TaskReport, User } from '@/types';
import { getPersonalName } from './nameHelper';

/**
 * Kiểm tra công việc / dự án đã nộp báo cáo hoàn thành (chờ duyệt) hoặc đã được duyệt hoàn thành hay chưa.
 * Lưu ý: Không tính báo cáo cập nhật tiến độ giữa kỳ (`reportType === 'PROGRESS'`) là đã hoàn thành dự án.
 */
export function hasSubmittedOrApprovedCompletionReport(
  task?: Pick<Task, 'status' | 'reports'> | null
): boolean {
  if (!task) return true;
  if (task.status === 'APPROVED' || task.status === 'SUBMITTED') return true;
  if (Array.isArray(task.reports) && task.reports.length > 0) {
    return task.reports.some(
      (r) =>
        r &&
        r.reportType !== 'PROGRESS' &&
        (r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW')
    );
  }
  return false;
}

/**
 * Quyết định có BỎ QUA tin nhắn nhắc hạn dự án dài hạn qua Zalo hay không:
 * - Dự án không tồn tại / đã xóa
 * - Dự án nội bộ riêng Ban Quản Lý hoặc đã tắt nhắc quá hạn
 * - Dự án đã nộp báo cáo nghiệm thu (SUBMITTED / PENDING_REVIEW) hoặc đã duyệt hoàn thành (APPROVED / ACCEPTED)
 */
export function shouldSkipProjectZaloReminder(
  task?: Pick<Task, 'status' | 'reports' | 'isManagementOnly' | 'isDismissedOverdue'> | null
): boolean {
  if (!task) return true;
  if (task.isManagementOnly || task.isDismissedOverdue) return true;
  return hasSubmittedOrApprovedCompletionReport(task);
}

/**
 * Tách taskId từ khóa chống trùng `proj-remind-<taskId>-YYYY-MM-DD` (dự phòng cho các tab cũ không gửi `meta.taskId`).
 */
export function extractProjectTaskIdFromEventKey(eventKeyPrefix?: string | null): string | null {
  if (!eventKeyPrefix || typeof eventKeyPrefix !== 'string') return null;
  const match = eventKeyPrefix.match(/^proj-remind-(.+)-\d{4}-\d{2}-\d{2}$/);
  return match?.[1] || null;
}

function formatVnDateTime(isoOrDate?: string | Date): string {
  if (!isoOrDate) return 'Chưa xác định';
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return 'Chưa xác định';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${hh}:${mm} ngày ${dd}/${mo}/${yyyy}`;
}

function getTodayVnStr(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

/**
 * Gửi tin nhắn qua API Zalo Bot (Nhóm hoặc Test)
 */
export async function sendZaloMessage(
  message: string,
  groupId?: string,
  type: 'NEW_TASK' | 'DAILY_REMINDER' | 'PROJECT_REMINDER' | 'TEST' = 'TEST'
): Promise<{ success: boolean; error?: string; skipped?: boolean }> {
  try {
    const res = await fetch('/api/zalo/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, groupId, type }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Gửi tin nhắn riêng 1-1 qua Zalo Bot kèm khóa chống gửi trùng & cooldown
 */
export async function sendDirectZaloNotifications(params: {
  recipientUserIds: string[];
  message: string;
  type:
    | 'NEW_TASK'
    | 'DAILY_REMINDER'
    | 'PROJECT_REMINDER'
    | 'REPORT_SUBMIT'
    | 'LEAD_APPROVE'
    | 'EXTENSION_REQUEST'
    | 'EXTENSION_DECISION'
    | 'OVERTIME_ASSIGN'
    | 'OVERTIME_DECISION'
    | 'TEST';
  eventKeyPrefix?: string;
  cooldownKeyPrefix?: string;
  cooldownMs?: number;
  meta?: {
    taskId?: string;
    title?: string;
    priority?: string;
    deadlineText?: string;
    creatorName?: string;
  };
}): Promise<{ success: boolean; sentCount?: number; error?: string; skipped?: boolean }> {
  try {
    const uniqueIds = Array.from(new Set(params.recipientUserIds.filter(Boolean)));
    if (uniqueIds.length === 0) return { success: true, sentCount: 0, skipped: true };

    const res = await fetch('/api/zalo/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'DIRECT',
        recipientUserIds: uniqueIds,
        message: params.message,
        type: params.type,
        eventKeyPrefix: params.eventKeyPrefix,
        cooldownKeyPrefix: params.cooldownKeyPrefix,
        cooldownMs: params.cooldownMs,
        meta: params.meta,
      }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Mẫu 1: Thông báo Giao Việc Mới gửi riêng cho đúng người thực hiện & giám sát liên quan
 */
export async function notifyNewTaskToZalo(task: Task, users: User[], creatorUser?: User) {
  try {
    const recipientIds = new Set<string>(task.assignedTo || []);

    // Chỉ gửi cho Giám sát nếu công việc có liên quan đến giám sát (không phải việc riêng/nội bộ BQL)
    if (!task.isDirectToStaff && !task.isManagementOnly && task.leadId) {
      recipientIds.add(task.leadId);
    }

    if (creatorUser?.id) {
      recipientIds.delete(creatorUser.id);
    }

    if (recipientIds.size === 0) return;

    const assigneesText =
      users
        .filter((u) => task.assignedTo.includes(u.id))
        .map((u) => getPersonalName(u.name, false))
        .join(', ') || 'Chưa chỉ định';

    const supervisor = !task.isDirectToStaff ? users.find((u) => u.id === task.leadId) : undefined;
    const creatorText = creatorUser ? getPersonalName(creatorUser.name, false) : 'Ban Quản Lý';

    const priorityLabels: Record<string, string> = {
      LOW: '🟢 Thấp',
      MEDIUM: '🔵 Bình thường',
      HIGH: '🟠 Ưu tiên cao',
      URGENT: '🔴 Khẩn cấp',
    };

    const deadlineText = task.reportDeadline
      ? formatVnDateTime(task.reportDeadline)
      : task.dueDate
      ? formatVnDateTime(task.dueDate)
      : 'Toàn ca trực hôm nay';

    const typeLabel = task.isDirectToStaff
      ? 'Giao riêng trực tiếp'
      : task.isDaily
      ? 'Hằng ngày'
      : 'Dự án / Kế hoạch';

    const supervisorLine = supervisor
      ? `\n🛡️ Giám sát hiện trường: ${getPersonalName(supervisor.name, false)}`
      : '';
    const descLine = task.description?.trim()
      ? `\n📝 Nội dung: ${task.description.trim().slice(0, 180)}`
      : '';

    const message =
`🔔 [BỘ PHẬN RM] CÔNG VIỆC MỚI ĐƯỢC GIAO
━━━━━━━━━━━━━━━━━━━━
📌 Nhiệm vụ: ${task.title}
📋 Loại việc: ${typeLabel}
👤 Người thực hiện: ${assigneesText}${supervisorLine}
⏰ Hạn nộp báo cáo: ${deadlineText}
⚡ Mức độ: ${priorityLabels[task.priority] || '🔵 Bình thường'}
✍️ Người giao: ${creatorText}${descLine}
━━━━━━━━━━━━━━━━━━━━
👉 Mở app Bộ Phận RM để xem chi tiết & thực hiện.`;

    await sendDirectZaloNotifications({
      recipientUserIds: Array.from(recipientIds),
      message,
      type: 'NEW_TASK',
      eventKeyPrefix: `new-task-${task.id}`,
      meta: {
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        deadlineText,
        creatorName: creatorText,
      },
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyNewTaskToZalo:', error);
  }
}

/**
 * Mẫu 2: Nhắc hạn nộp báo cáo riêng từng nhân viên (chỉ hiện công việc của chính người đó)
 */
export async function notifyDailyShiftReminderToZalo(
  unsubmittedItems:
    | {
        task: Task;
        assignees?: User[];
      }[]
    | Task[],
  users: User[],
  shiftInfo?: {
    id?: string;
    name: string;
    timeRange: string;
    reminderTime: string;
    endTime: string;
  }
) {
  try {
    if (!unsubmittedItems || unsubmittedItems.length === 0) return;

    const tasksByUser: Record<string, { user: User; tasks: Task[] }> = {};

    unsubmittedItems.forEach((item) => {
      const t = 'task' in item ? item.task : (item as Task);
      if (t.isManagementOnly) return;

      const targetUsers =
        'task' in item && item.assignees && item.assignees.length > 0
          ? item.assignees
          : users.filter((u) => t.assignedTo.includes(u.id));

      targetUsers.forEach((u) => {
        if (!tasksByUser[u.id]) {
          tasksByUser[u.id] = { user: u, tasks: [] };
        }
        if (!tasksByUser[u.id].tasks.some((x) => x.id === t.id)) {
          tasksByUser[u.id].tasks.push(t);
        }
      });
    });

    const todayStr = getTodayVnStr();
    const shiftKey = shiftInfo?.id || shiftInfo?.name || 'HANH_CHINH';
    const shiftName = shiftInfo?.name || 'Ca làm việc';
    const endTimeStr = shiftInfo?.endTime || '16:00';

    for (const { user, tasks } of Object.values(tasksByUser)) {
      if (tasks.length === 0) continue;

      let taskListText = '';
      tasks.slice(0, 10).forEach((t, idx) => {
        const statusText = t.status === 'IN_PROGRESS' ? 'Đang thực hiện' : 'Chưa thực hiện';
        const extraTag =
          t.durationDays && t.durationDays > 1 ? ` [Tiến độ: ${t.progressPercent || 0}%]` : '';
        taskListText += `${idx + 1}. ${t.title}${extraTag}\n   • Trạng thái: ${statusText}\n   • Hạn nộp: ${endTimeStr} hôm nay\n`;
      });

      if (tasks.length > 10) {
        taskListText += `... và ${tasks.length - 10} công việc khác.\n`;
      }

      const displayName = getPersonalName(user.name, false);
      const message =
`⏰ [NHẮC HẠN BÁO CÁO] ${shiftName} (Hạn: ${endTimeStr})
━━━━━━━━━━━━━━━━━━━━
Chào ${displayName}, bạn còn ${tasks.length} công việc chưa nộp báo cáo hôm nay:

${taskListText.trim()}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng hoàn tất và nộp báo cáo trên app Bộ Phận RM trước ${endTimeStr}!`;

      await sendDirectZaloNotifications({
        recipientUserIds: [user.id],
        message,
        type: 'DAILY_REMINDER',
        eventKeyPrefix: `shift-remind-${shiftKey}_${user.id}_${todayStr}`,
      });
    }
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyDailyShiftReminderToZalo:', error);
  }
}

/**
 * Nhắc hạn Dự án / Kế hoạch dài hạn gửi riêng người thực hiện & giám sát liên quan
 */
export async function notifyProjectDeadlineReminderToZalo(task: Task, users: User[], daysLeft: number) {
  try {
    if (shouldSkipProjectZaloReminder(task)) return;

    const recipientIds = new Set<string>(task.assignedTo || []);
    if (!task.isDirectToStaff && task.leadId) {
      recipientIds.add(task.leadId);
    }
    if (recipientIds.size === 0) return;

    const deadlineText = formatVnDateTime(task.reportDeadline || task.dueDate);
    const daysText = daysLeft === 0 ? 'HÔM NAY là hạn chót!' : `Còn ${daysLeft} ngày nữa đến hạn nộp!`;
    const todayStr = getTodayVnStr();

    const message =
`🚨 [NHẮC HẠN DỰ ÁN] ${task.title}
━━━━━━━━━━━━━━━━━━━━
⏳ Tình trạng: ${daysText}
📅 Hạn hoàn thành: ${deadlineText}
📊 Tiến độ hiện tại: ${task.progressPercent || 0}%
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng cập nhật tiến độ hoặc nộp báo cáo nghiệm thu trên app Bộ Phận RM đúng hạn!`;

    await sendDirectZaloNotifications({
      recipientUserIds: Array.from(recipientIds),
      message,
      type: 'PROJECT_REMINDER',
      eventKeyPrefix: `proj-remind-${task.id}-${todayStr}`,
      meta: {
        taskId: task.id,
        title: task.title,
      },
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyProjectDeadlineReminderToZalo:', error);
  }
}

/**
 * Mẫu 3 & Mẫu 4: Thông báo khi nhân viên nộp báo cáo nghiệm thu (duyệt từng bước & bảo mật)
 */
export async function notifyReportSubmittedToZalo(params: {
  task: Task;
  report: TaskReport;
  users: User[];
  submitter: User;
  previousReportStatus?: string;
}) {
  const { task, report, users, submitter, previousReportStatus } = params;
  if (report.reportType === 'PROGRESS') return;

  try {
    const submitterName = getPersonalName(submitter.name, false);
    const submittedTime = formatVnDateTime(report.submittedAt);
    const attCount = report.attachments?.length || 0;
    const imgCount =
      report.attachments?.filter((a) => a.type?.startsWith('image/') || a.url?.startsWith('data:image/')).length || 0;
    const docCount = attCount - imgCount;
    const attParts: string[] = [];
    if (imgCount > 0) attParts.push(`${imgCount} ảnh`);
    if (docCount > 0) attParts.push(`${docCount} tài liệu`);
    const attSummary = attParts.length > 0 ? attParts.join(', ') : 'Không có tệp đính kèm';

    const cooldownMs = previousReportStatus === 'REVISION_NEEDED' ? 0 : 5 * 60 * 1000;

    // 1. Việc giao trực tiếp (không qua Giám sát) -> Gửi thẳng Cấp 1 (Ban Quản Lý)
    if (task.isDirectToStaff) {
      const level1Ids = users
        .filter(
          (u) =>
            u.id !== submitter.id &&
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' || u.role === 'MANAGER') &&
            (!task.reviewers?.length || task.reviewers.includes(u.id))
        )
        .map((u) => u.id);

      const message =
`✅ [CHỜ DUYỆT CHÍNH THỨC] Báo cáo việc giao trực tiếp
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Nhân sự thực hiện: ${submitterName}
🕒 Thời gian nộp: ${submittedTime}
📝 Kết quả báo cáo: ${report.summary}
📎 Đính kèm: ${attSummary}
━━━━━━━━━━━━━━━━━━━━
👉 Kính mời Ban Quản Lý mở app Bộ Phận RM để phê duyệt hoàn tất.`;

      await sendDirectZaloNotifications({
        recipientUserIds: level1Ids,
        message,
        type: 'REPORT_SUBMIT',
        eventKeyPrefix: `rep-sub-${task.id}-${report.id}`,
        cooldownKeyPrefix: `rep-sub-${task.id}`,
        cooldownMs,
      });
      return;
    }

    // 2. Cấp 3 tự nộp báo cáo (dù có tự giao/thực hiện hay thay mặt tổ) -> Tự động xem như đã sơ duyệt hiện trường, gửi thẳng Cấp 1 & Cấp 2 nghiệm thu hoàn tất
    // Giảm tải Zalo cho Cấp 1 & 2: Việc hằng ngày thông thường gom vào bản tin tổng hợp cuối ngày (16:45), chỉ gửi tức thì với Dự án / Bảo trì
    const isLevel3SelfAssigned = submitter.level === 'LEVEL_3_LEAD';
    if (isLevel3SelfAssigned) {
      if (task.isDaily && !task.maintenanceMeta) {
        return;
      }
      const mgmtIds = users
        .filter(
          (u) =>
            u.id !== submitter.id &&
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY')
        )
        .map((u) => u.id);

      const message =
`✅ [CHỜ DUYỆT CHÍNH THỨC] Báo cáo cần nghiệm thu
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Người thực hiện (Tự giao): ${submitterName}
🕒 Thời gian nộp: ${submittedTime}
📝 Kết quả báo cáo: ${report.summary}
📎 Đính kèm: ${attSummary}
━━━━━━━━━━━━━━━━━━━━
👉 Kính mời Ban Quản Lý mở app Bộ Phận RM để phê duyệt hoàn tất.`;

      await sendDirectZaloNotifications({
        recipientUserIds: mgmtIds,
        message,
        type: 'REPORT_SUBMIT',
        eventKeyPrefix: `rep-sub-${task.id}-${report.id}`,
        cooldownKeyPrefix: `rep-sub-${task.id}`,
        cooldownMs,
      });
      return;
    }

    // 3. Công việc thông thường có Giám sát / Cấp 3 liên quan -> Chỉ gửi Giám sát liên quan duyệt sơ bộ trước
    const supervisorIds = new Set<string>();
    if (task.leadId && task.leadId !== submitter.id) {
      const leadUser = users.find((u) => u.id === task.leadId);
      if (leadUser && leadUser.level === 'LEVEL_3_LEAD') {
        supervisorIds.add(leadUser.id);
      }
    }
    (task.reviewers || []).forEach((rId) => {
      if (rId === submitter.id) return;
      const u = users.find((usr) => usr.id === rId);
      if (u && u.level === 'LEVEL_3_LEAD') {
        supervisorIds.add(u.id);
      }
    });

    if (supervisorIds.size > 0) {
      const message =
`📥 [CHỜ DUYỆT SƠ BỘ] Nhân viên đã nộp báo cáo
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Người nộp: ${submitterName}
🕒 Thời gian nộp: ${submittedTime}
📝 Tóm tắt kết quả: ${report.summary}
📎 Đính kèm: ${attSummary}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng mở app Bộ Phận RM để kiểm tra & Duyệt sơ bộ hiện trường.`;

      await sendDirectZaloNotifications({
        recipientUserIds: Array.from(supervisorIds),
        message,
        type: 'REPORT_SUBMIT',
        eventKeyPrefix: `rep-sub-${task.id}-${report.id}`,
        cooldownKeyPrefix: `rep-sub-${task.id}`,
        cooldownMs,
      });
      return;
    }

    // Fallback: Nếu công việc không có Giám sát Cấp 3 nào liên quan -> gửi thẳng Cấp Quản Lý
    // Giảm tải Zalo: Việc hằng ngày thông thường gom vào bản tin tổng hợp cuối ngày (16:45)
    if (task.isDaily && !task.maintenanceMeta) {
      return;
    }
    const mgmtIds = (task.reviewers || []).filter((id) => id !== submitter.id);
    const fallbackMessage =
`✅ [CHỜ DUYỆT CHÍNH THỨC] Báo cáo cần nghiệm thu
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Nhân sự thực hiện: ${submitterName}
🕒 Thời gian nộp: ${submittedTime}
📝 Kết quả báo cáo: ${report.summary}
📎 Đính kèm: ${attSummary}
━━━━━━━━━━━━━━━━━━━━
👉 Kính mời Ban Quản Lý mở app Bộ Phận RM để phê duyệt hoàn tất.`;

    await sendDirectZaloNotifications({
      recipientUserIds: mgmtIds,
      message: fallbackMessage,
      type: 'REPORT_SUBMIT',
      eventKeyPrefix: `rep-sub-${task.id}-${report.id}`,
      cooldownKeyPrefix: `rep-sub-${task.id}`,
      cooldownMs,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyReportSubmittedToZalo:', error);
  }
}

/**
 * Mẫu 4: Sau khi Cấp 3 duyệt sơ bộ hiện trường -> Gửi thông báo Zalo cho Cấp Quản Lý nghiệm thu chính thức
 */
export async function notifyLeadApprovedReportToZalo(params: {
  task: Task;
  report: TaskReport;
  users: User[];
  leadUser: User;
  feedback?: string;
}) {
  const { task, report, users, leadUser, feedback } = params;
  try {
    // Giảm tải Zalo cho Cấp 1 & 2: Việc hằng ngày thông thường gom vào bản tin tổng hợp cuối ngày (16:45)
    // Chỉ gửi Zalo tức thì với Dự án (!isDaily), Bảo trì định kỳ, hoặc Việc giao trực tiếp
    if (task.isDaily && !task.isDirectToStaff && !task.maintenanceMeta) {
      return;
    }
    const mgmtIds = users
      .filter(
        (u) =>
          u.id !== leadUser.id &&
          u.role !== 'ADMIN' &&
          (u.level === 'LEVEL_1_MANAGER' ||
            u.level === 'LEVEL_2_SECRETARY' ||
            u.role === 'MANAGER' ||
            u.role === 'SECRETARY') &&
          (!task.reviewers?.length || task.reviewers.includes(u.id) || u.level === 'LEVEL_1_MANAGER')
      )
      .map((u) => u.id);

    if (mgmtIds.length === 0) return;

    const leadName = getPersonalName(leadUser.name, false);
    const approvedTime = formatVnDateTime(new Date());
    const feedbackLine = feedback?.trim() ? `\n💬 Ý kiến giám sát: ${feedback.trim()}` : '';

    const message =
`✅ [CHỜ DUYỆT CHÍNH THỨC] Báo cáo cần nghiệm thu
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Nhân sự thực hiện: ${report.submittedByName}
🛡️ Giám sát sơ duyệt: ${leadName} (Đã duyệt lúc ${approvedTime})
📝 Kết quả báo cáo: ${report.summary}${feedbackLine}
━━━━━━━━━━━━━━━━━━━━
👉 Kính mời Ban Quản Lý mở app Bộ Phận RM để phê duyệt hoàn tất.`;

    await sendDirectZaloNotifications({
      recipientUserIds: mgmtIds,
      message,
      type: 'LEAD_APPROVE',
      eventKeyPrefix: `lead-ok-${task.id}-${report.id}`,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyLeadApprovedReportToZalo:', error);
  }
}

/**
 * Mẫu 5: Thông báo Xin Gia Hạn Nộp Báo Cáo (gửi riêng người có thẩm quyền duyệt gia hạn)
 */
export async function notifyExtensionRequestToZalo(params: {
  task: Task;
  extRequest: TaskExtensionRequest;
  users: User[];
  requester: User;
}) {
  const { task, extRequest, users, requester } = params;
  try {
    const approverIds = users
      .filter((u) => {
        if (u.id === requester.id || u.role === 'ADMIN') return false;
        if (u.level === 'LEVEL_1_MANAGER' || u.role === 'MANAGER') return true;
        if (task.isDirectToStaff) return false;
        if (u.level === 'LEVEL_2_SECRETARY' || u.role === 'SECRETARY') return true;
        if (u.level === 'LEVEL_3_LEAD' && (task.createdBy === u.id || task.leadId === u.id)) return true;
        return false;
      })
      .map((u) => u.id);

    if (approverIds.length === 0) return;

    const oldDeadline = formatVnDateTime(task.reportDeadline || task.dueDate);
    const newDeadline = formatVnDateTime(extRequest.requestedNewDeadline);
    const transferLine = extRequest.suggestedAssigneeName
      ? `\n🔄 Đề xuất chuyển giao cho: ${extRequest.suggestedAssigneeName}`
      : '';

    const message =
`⏳ [XIN GIA HẠN BÁO CÁO] Đề xuất lùi hạn hoàn thành
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
👤 Người xin gia hạn: ${getPersonalName(requester.name, false)}
📅 Hạn cũ: ${oldDeadline}
🆕 Hạn xin gia hạn đến: ${newDeadline}
📝 Lý do xin gia hạn: ${extRequest.reason}${transferLine}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng mở app Bộ Phận RM để Chấp thuận hoặc Từ chối đề xuất gia hạn.`;

    await sendDirectZaloNotifications({
      recipientUserIds: approverIds,
      message,
      type: 'EXTENSION_REQUEST',
      eventKeyPrefix: `ext-req-${task.id}-${extRequest.id}`,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyExtensionRequestToZalo:', error);
  }
}

/**
 * Phản hồi kết quả Duyệt / Từ chối gia hạn gửi riêng lại nhân viên xin gia hạn
 */
export async function notifyExtensionDecisionToZalo(params: {
  task: Task;
  extRequest: TaskExtensionRequest;
  approved: boolean;
  reviewerName: string;
  reason?: string;
}) {
  const { task, extRequest, approved, reviewerName, reason } = params;
  try {
    const newDeadline = formatVnDateTime(extRequest.requestedNewDeadline);
    const statusHeader = approved
      ? '✅ [ĐÃ DUYỆT GIA HẠN] Đề xuất gia hạn được chấp thuận'
      : '❌ [TỪ CHỐI GIA HẠN] Đề xuất gia hạn không được duyệt';
    const detailLine = approved
      ? `\n🆕 Hạn mới: ${newDeadline}`
      : reason?.trim()
      ? `\n📝 Lý do từ chối: ${reason.trim()}`
      : '';

    const message =
`${statusHeader}
━━━━━━━━━━━━━━━━━━━━
📌 Công việc: ${task.title}
✍️ Người xét duyệt: ${reviewerName}${detailLine}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng mở app Bộ Phận RM để kiểm tra và thực hiện.`;

    await sendDirectZaloNotifications({
      recipientUserIds: [extRequest.requestedBy],
      message,
      type: 'EXTENSION_DECISION',
      eventKeyPrefix: `ext-res-${task.id}-${extRequest.id}`,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyExtensionDecisionToZalo:', error);
  }
}

/**
 * Thông báo Zalo 1-1 cho nhân viên khi được sắp xếp lịch tăng ca linh hoạt
 */
export async function notifyOvertimeAssignedToZalo(overtime: OvertimeAssignment) {
  try {
    const [, m, d] = overtime.date.split('-');
    const dateText = `${d}/${m}/${overtime.date.split('-')[0]}`;
    const message =
`🕒 [LỊCH TĂNG CA MỚI] Phân công tăng ca linh hoạt
━━━━━━━━━━━━━━━━━━━━
👤 Nhân sự: ${overtime.userName}
📅 Ngày: ${dateText}
⏰ Bắt đầu từ: ${overtime.startTime}
📝 Nội dung: ${overtime.reason}
✍️ Người sắp xếp: ${overtime.assignedByName}
━━━━━━━━━━━━━━━━━━━━
👉 Khi hoàn thành, bạn mở mục Lịch Làm Việc -> Tăng Ca để tự bổ sung giờ kết thúc thực tế nhé!`;

    await sendDirectZaloNotifications({
      recipientUserIds: [overtime.userId],
      message,
      type: 'OVERTIME_ASSIGN',
      eventKeyPrefix: `ot-assign-${overtime.id}`,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyOvertimeAssignedToZalo:', error);
  }
}

/**
 * Thông báo Zalo 1-1 cho nhân viên khi Cấp 1 / Cấp 2 duyệt chốt giờ tăng ca
 */
export async function notifyOvertimeDecisionToZalo(overtime: OvertimeAssignment) {
  try {
    const [y, m, d] = overtime.date.split('-');
    const dateText = `${d}/${m}/${y}`;
    const isApproved = overtime.status === 'APPROVED';
    const header = isApproved
      ? '✅ [ĐÃ DUYỆT TĂNG CA] Xác nhận giờ công tăng ca'
      : '❌ [TỪ CHỐI TĂNG CA] Cần kiểm tra lại thông tin';

    const adjustedLine = overtime.adjustedByName
      ? `\n✏️ Điều chỉnh giờ bởi: ${overtime.adjustedByName}`
      : '';
    const feedbackLine = overtime.feedback ? `\n💬 Ghi chú: ${overtime.feedback}` : '';

    const message =
`${header}
━━━━━━━━━━━━━━━━━━━━
📅 Ngày: ${dateText}
⏰ Khung giờ chốt: ${overtime.startTime} - ${overtime.endTime || '--:--'}
⏱️ Tổng giờ ghi nhận: ${overtime.calculatedHours ?? 0} giờ (làm tròn 30 phút)${adjustedLine}
✍️ Người duyệt: ${overtime.approvedByName || 'Quản lý'}${feedbackLine}`;

    await sendDirectZaloNotifications({
      recipientUserIds: [overtime.userId],
      message,
      type: 'OVERTIME_DECISION',
      eventKeyPrefix: `ot-dec-${overtime.id}-${overtime.status}`,
    });
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyOvertimeDecisionToZalo:', error);
  }
}

/**
 * Thông báo Zalo 1-1 riêng cho từng nhân viên có lịch làm việc thay đổi trong tuần (không gửi nhóm chung)
 */
export async function notifyScheduleChangedDirectToZalo(params: {
  mondayDate: string;
  managerName: string;
  userChanges: {
    userId: string;
    userName: string;
    changes: { date: string; oldLabel: string; newLabel: string }[];
  }[];
}) {
  const { mondayDate, managerName, userChanges } = params;
  try {
    const revStamp = Date.now();
    for (const item of userChanges) {
      if (!item.changes || item.changes.length === 0) continue;

      const lines = item.changes
        .map((c) => {
          const [y, m, d] = c.date.split('-');
          return `• ${d}/${m}/${y}: ${c.oldLabel} → ${c.newLabel}`;
        })
        .join('\n');

      const message =
`🔄 [THAY ĐỔI LỊCH LÀM VIỆC] Tuần ${mondayDate}
━━━━━━━━━━━━━━━━━━━━
Chào ${item.userName}, Ban Quản Lý (${managerName}) vừa phê duyệt điều chỉnh lịch ca của bạn:

${lines}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng mở app Bộ Phận RM để xem chi tiết ca trực mới của bạn.`;

      await sendDirectZaloNotifications({
        recipientUserIds: [item.userId],
        message,
        type: 'TEST',
        eventKeyPrefix: `sched-rev-${mondayDate}-${item.userId}-${revStamp}`,
      });
    }
  } catch (error) {
    console.error('[ZaloHelper] Error in notifyScheduleChangedDirectToZalo:', error);
  }
}
