import { EVENT_LOCATIONS } from '@/types';
import type {
  CalendarEvent,
  EventChecklistCheckStatus,
  EventChecklistItem,
  EventChecklistTemplate,
  EventWorkItem,
  EventWorkTemplate,
} from '@/types';

export function getEventChecklistStatus(item: Pick<EventChecklistItem, 'done' | 'checkStatus'>): EventChecklistCheckStatus {
  return item.checkStatus === 'PASS' || item.done ? 'PASS' : 'PENDING';
}

/**
 * Xác định danh sách nhân viên trực được đăng ký Tăng ca (OT) cho Event:
 * - Nếu chưa từng chỉ định riêng (`overtimeStaffIds === undefined`, dữ liệu cũ) -> áp dụng toàn bộ `dutyStaffIds`.
 * - Nếu đã chỉ định riêng -> chỉ giữ những người vẫn đang nằm trong `dutyStaffIds`.
 */
export function resolveEventOvertimeStaffIds(
  dutyStaffIds: string[],
  overtimeStaffIds?: string[]
): string[] {
  const uniqueDuty = Array.from(new Set(dutyStaffIds || []));
  if (!Array.isArray(overtimeStaffIds)) return uniqueDuty;
  const dutySet = new Set(uniqueDuty);
  return Array.from(new Set(overtimeStaffIds.filter((id) => dutySet.has(id))));
}

export { EVENT_LOCATIONS };

/**
 * Lấy chuỗi ngày YYYY-MM-DD theo múi giờ chuẩn Asia/Ho_Chi_Minh (GMT+7).
 */
export function getVnDateString(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
  } catch {
    const vnMs = date.getTime() + 7 * 3600 * 1000;
    return new Date(vnMs).toISOString().slice(0, 10);
  }
}

/**
 * Lấy số phút trong ngày (0..1439) theo giờ Việt Nam (GMT+7).
 */
export function getVnMinutesOfDay(date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    return h * 60 + m;
  } catch {
    const vn = new Date(date.getTime() + 7 * 3600 * 1000);
    return vn.getUTCHours() * 60 + vn.getUTCMinutes();
  }
}

/**
 * Tính số ngày chênh lệch (eventDate - today) theo lịch Việt Nam (GMT+7):
 * - 0: Hôm nay diễn ra sự kiện
 * - 1: Ngày mai diễn ra sự kiện (nhắc chuẩn bị trước 1 ngày)
 * - > 1: Còn nhiều ngày nữa
 * - < 0: Đã qua ngày bắt đầu
 */
export function getEventDiffDaysVn(eventDateStr: string, now: Date = new Date()): number {
  const todayStr = getVnDateString(now);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = (eventDateStr || '').slice(0, 10).split('-').map(Number);
  if (!ty || !tm || !td || !ey || !em || !ed) return 999;

  const todayUtc = Date.UTC(ty, tm - 1, td);
  const eventUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((eventUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

export function formatVnDateShort(ymd: string): string {
  const parts = (ymd || '').slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function buildChecklistFromTemplate(template: EventChecklistTemplate): EventChecklistItem[] {
  const now = Date.now();
  return (template.items || [])
    .map((label) => label.trim())
    .filter(Boolean)
    .map((label, idx) => ({
      id: `chk-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      done: false,
    }));
}

export function buildWorkItemsFromTemplate(template: EventWorkTemplate): EventWorkItem[] {
  const now = Date.now();
  return (template.items || [])
    .map((label) => label.trim())
    .filter(Boolean)
    .map((label, idx) => ({
      id: `wrk-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      assigneeIds: [],
      assigneeNames: [],
      done: false,
    }));
}

/**
 * Gộp các đầu việc từ Mẫu Yêu cầu công việc vào danh sách hiện tại:
 * - Bỏ qua các dòng trống mặc định.
 * - Giữ nguyên các đầu việc đã nhập (kèm phân công & trạng thái done).
 * - Chỉ thêm các đầu việc chưa trùng tên (không phân biệt hoa/thường).
 */
export function mergeWorkItemsWithTemplate(
  existing: EventWorkItem[],
  template: EventWorkTemplate
): EventWorkItem[] {
  const nonEmpty = (existing || []).filter((item) => item.label.trim() !== '');
  const existingLabels = new Set(nonEmpty.map((item) => item.label.trim().toLowerCase()));
  const merged = [...nonEmpty];
  buildWorkItemsFromTemplate(template).forEach((item) => {
    const key = item.label.trim().toLowerCase();
    if (!existingLabels.has(key)) {
      existingLabels.add(key);
      merged.push(item);
    }
  });
  return merged;
}

/**
 * Tạo nội dung nhắc nhở TRƯỚC 1 NGÀY: tập trung vào các Yêu cầu công việc chuẩn bị cho sự kiện.
 * (Checklist do nhân viên trực kiểm tra tại hiện trường ~2 tiếng trước giờ nên không đưa vào tin nhắn nhắc).
 */
export function buildEventDayBeforeMessage(ev: CalendarEvent): string {
  const dateLabel = formatVnDateShort(ev.eventDate);
  const timeLabel = ev.startTime && ev.endTime ? `${ev.startTime} - ${ev.endTime}` : ev.startTime || 'Trong ngày';

  const pendingWorkItems = (ev.workItems || []).filter((w) => !w.done);
  const workText =
    pendingWorkItems.length > 0
      ? pendingWorkItems
          .map((w, i) => {
            const who = w.assigneeNames?.length ? ` (Phân công: ${w.assigneeNames.join(', ')})` : '';
            return `  ${i + 1}. ${w.label}${who}`;
          })
          .join('\n')
      : ev.workItems && ev.workItems.length > 0
        ? '  ✓ Toàn bộ yêu cầu chuẩn bị tiệc đã hoàn tất'
        : ev.requirements
          ? `  • ${ev.requirements}`
          : '  (Chưa có yêu cầu công việc cụ thể)';

  const dutyText = ev.dutyStaffNames?.length ? ev.dutyStaffNames.join(', ') : 'Chưa phân công';
  const otStaffLabel = ev.overtimeStaffNames?.length
    ? ` — ${ev.overtimeStaffNames.join(', ')}`
    : '';
  const otText = ev.hasOvertime
    ? `Có tăng ca (từ ${ev.overtimeStartTime || ev.endTime || 'sau ca'}${otStaffLabel})`
    : 'Không tăng ca';

  return `📣 [NHẮC CHUẨN BỊ EVENT NGÀY MAI] ${ev.title}
━━━━━━━━━━━━━━━━━━━━
📅 Ngày diễn ra: ${dateLabel} (${timeLabel})
📍 Địa điểm: ${ev.location}
👥 Nhân viên trực: ${dutyText}
🕒 Tăng ca (OT): ${otText}
📌 Yêu cầu công việc chuẩn bị (${pendingWorkItems.length} việc chưa xong):
${workText}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng mở mục "Sự kiện" trên app Bộ Phận RM để hoàn tất công tác chuẩn bị.`;
}

/**
 * Tạo nội dung nhắc nhở SÁNG NGÀY DIỄN RA: thông báo lịch Event hôm nay.
 */
export function buildEventTodayMessage(ev: CalendarEvent): string {
  const dateLabel = formatVnDateShort(ev.eventDate);
  const timeLabel = ev.startTime && ev.endTime ? `${ev.startTime} - ${ev.endTime}` : ev.startTime || 'Trong ngày';
  const dutyText = ev.dutyStaffNames?.length ? ev.dutyStaffNames.join(', ') : 'Chưa phân công';
  const otStaffLabel = ev.overtimeStaffNames?.length
    ? ` — ${ev.overtimeStaffNames.join(', ')}`
    : '';
  const otText = ev.hasOvertime
    ? `Có tăng ca (từ ${ev.overtimeStartTime || ev.endTime || 'sau ca'}${otStaffLabel})`
    : 'Không tăng ca';
  const totalWork = ev.workItems?.length || 0;
  const doneWork = (ev.workItems || []).filter((w) => w.done).length;

  return `🗓️ [LỊCH EVENT HÔM NAY] ${ev.title}
━━━━━━━━━━━━━━━━━━━━
📅 Thời gian: Hôm nay ${dateLabel} (${timeLabel})
📍 Địa điểm: ${ev.location}
👥 Nhân viên trực sự kiện: ${dutyText}
🕒 Tăng ca (OT): ${otText}
📌 Yêu cầu công việc: ${doneWork}/${totalWork} hạng mục${ev.requirements ? ` (${ev.requirements})` : ''}
━━━━━━━━━━━━━━━━━━━━
👉 Mọi người chủ động phối hợp theo đúng lịch sự kiện hôm nay.`;
}
