import { SHIFTS_CONFIG } from '@/types';
import type { ShiftId, WorkShiftAssignment, ShiftInfo, HalfDayPart } from '@/types';

/**
 * Tính số giờ tăng ca làm tròn xuống theo bội số 30 phút (0.5 giờ).
 * Hỗ trợ tăng ca qua nửa đêm (vd: 21:00 -> 01:30 = 4.5h).
 */
export function calcOvertimeHours(startTime?: string, endTime?: string): number {
  if (!startTime || !endTime || !startTime.includes(':') || !endTime.includes(':')) return 0;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return 0;

  const startMins = sh * 60 + sm;
  let endMins = eh * 60 + em;
  if (endMins <= startMins) {
    endMins += 24 * 60; // Qua nửa đêm
  }
  const diffMins = endMins - startMins;
  if (diffMins <= 0) return 0;
  return Math.floor(diffMins / 30) * 0.5;
}

export interface VietnamNowParts {
  dateStr: string; // YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh (UTC+7)
  hours: number;
  minutes: number;
  totalMinutes: number;
  timeStr: string; // HH:mm
}

/**
 * Lấy ngày và giờ hiện tại theo múi giờ thực tế Việt Nam (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamNowParts(now: Date = new Date()): VietnamNowParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const rawHour = Number(map.hour ?? 0);
  const hours = rawHour === 24 ? 0 : rawHour;
  const minutes = Number(map.minute ?? 0);
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

  return {
    dateStr,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
    timeStr,
  };
}

/**
 * Kiểm tra lượt tăng ca đã đến giờ bắt đầu hay chưa (tính theo múi giờ Asia/Ho_Chi_Minh).
 */
export function hasOvertimeStarted(
  dateStr?: string,
  startTime?: string,
  now: Date = new Date()
): boolean {
  if (!dateStr || !startTime || !startTime.includes(':')) return false;
  const [sh, sm] = startTime.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm)) return false;

  const vn = getVietnamNowParts(now);
  if (vn.dateStr > dateStr) return true;
  if (vn.dateStr < dateStr) return false;
  return vn.totalMinutes >= sh * 60 + sm;
}

export interface OvertimeEndOption {
  value: string; // HH:mm
  label: string;
  isOvernight: boolean;
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Tạo danh sách giờ kết thúc tăng ca hợp lệ:
 * - Chỉ hiển thị các mốc thời gian SAU giờ bắt đầu (bước 15 phút + mốc hiện tại nếu đang trong ngày).
 * - Hỗ trợ qua nửa đêm (00:00 - 06:00 hôm sau) và giới hạn theo giờ thực tế múi giờ Asia/Ho_Chi_Minh.
 */
export function getOvertimeEndTimeOptions(
  dateStr: string,
  startTime: string,
  now: Date = new Date(),
  existingEndTime?: string
): OvertimeEndOption[] {
  if (!dateStr || !startTime || !startTime.includes(':')) return [];
  const [sh, sm] = startTime.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm)) return [];

  const startMins = sh * 60 + sm;
  const vn = getVietnamNowParts(now);
  const nextDateStr = addDaysToDateStr(dateStr, 1);

  const options: OvertimeEndOption[] = [];
  const seen = new Set<string>();

  const pushOption = (minsFromMidnight: number, isOvernight: boolean, suffix = '') => {
    const h = Math.floor(minsFromMidnight / 60) % 24;
    const m = minsFromMidnight % 60;
    const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    if (seen.has(value)) return;
    seen.add(value);
    const hrs = calcOvertimeHours(startTime, value);
    const overnightTag = isOvernight ? ' (Hôm sau)' : '';
    options.push({
      value,
      label: `${value}${overnightTag}${suffix} — ${hrs}h`,
      isOvernight,
    });
  };

  // Nếu ngày tăng ca chưa tới -> chưa có mốc kết thúc hợp lệ
  if (vn.dateStr < dateStr) {
    return [];
  }

  const isToday = vn.dateStr === dateStr;
  const isTomorrow = vn.dateStr === nextDateStr;
  const sameDayMaxMins = isToday ? Math.min(23 * 60 + 59, vn.totalMinutes) : 23 * 60 + 59;

  // Các mốc trong cùng ngày, bước 15 phút, bắt đầu từ sau startMins
  const firstStep = Math.floor(startMins / 15) * 15 + 15;
  for (let m = firstStep; m <= sameDayMaxMins; m += 15) {
    pushOption(m, false);
  }

  // Nếu đang trong ngày tăng ca và giờ hiện tại > startMins nhưng không rơi đúng bội số 15 phút
  if (isToday && vn.totalMinutes > startMins && vn.totalMinutes <= 23 * 60 + 59) {
    pushOption(vn.totalMinutes, false, ' (Hiện tại)');
  }

  // Các mốc qua nửa đêm (00:00 -> 06:00 hôm sau) nếu đã qua ngày hôm sau
  if (!isToday) {
    const overnightMaxMins = isTomorrow ? Math.min(6 * 60, vn.totalMinutes) : 6 * 60;
    for (let m = 0; m <= overnightMaxMins; m += 15) {
      if (m < startMins) {
        pushOption(m, true);
      }
    }
    if (isTomorrow && vn.totalMinutes <= 6 * 60 && vn.totalMinutes < startMins) {
      pushOption(vn.totalMinutes, true, ' (Hiện tại)');
    }
  }

  // Giữ lại giá trị existingEndTime nếu đã được lưu từ trước
  if (existingEndTime && existingEndTime.includes(':') && !seen.has(existingEndTime)) {
    const [eh, em] = existingEndTime.split(':').map(Number);
    if (!isNaN(eh) && !isNaN(em)) {
      const eMins = eh * 60 + em;
      const isOvernight = eMins <= startMins;
      const hrs = calcOvertimeHours(startTime, existingEndTime);
      options.push({
        value: existingEndTime,
        label: `${existingEndTime}${isOvernight ? ' (Hôm sau)' : ''} — ${hrs}h`,
        isOvernight,
      });
    }
  }

  return options;
}

/**
 * Kiểm tra tính hợp lệ của giờ kết thúc tăng ca khi người dùng tự nhập (GMT+7 HCMC).
 * Trả về chuỗi thông báo lỗi nếu không hợp lệ, hoặc `null` nếu hợp lệ.
 */
export function validateOvertimeEndTime(
  dateStr: string,
  startTime: string,
  endTime: string,
  now: Date = new Date()
): string | null {
  if (!endTime || !endTime.includes(':')) return 'Vui lòng nhập giờ kết thúc tăng ca!';
  if (!startTime || !startTime.includes(':')) return 'Giờ bắt đầu không hợp lệ!';

  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return 'Định dạng giờ không hợp lệ!';

  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;
  if (endMins === startMins) {
    return 'Giờ kết thúc phải khác giờ bắt đầu!';
  }

  const vn = getVietnamNowParts(now);
  if (vn.dateStr < dateStr) {
    return 'Chưa đến ngày tăng ca!';
  }

  if (vn.dateStr === dateStr) {
    if (endMins < startMins) {
      return `Giờ kết thúc trong cùng ngày phải sau giờ bắt đầu (${startTime})!`;
    }
    if (endMins > vn.totalMinutes) {
      return `Giờ kết thúc (${endTime}) chưa đến (giờ hiện tại là ${vn.timeStr} GMT+7)!`;
    }
  } else {
    const nextDateStr = addDaysToDateStr(dateStr, 1);
    if (vn.dateStr === nextDateStr && endMins < startMins && endMins > vn.totalMinutes) {
      return `Giờ kết thúc qua đêm (${endTime}) chưa đến (giờ hiện tại là ${vn.timeStr} GMT+7)!`;
    }
  }

  return null;
}

export function getHalfDayShortLabel(isHalfDay?: boolean, halfDayPart?: HalfDayPart): string {
  if (!isHalfDay && !halfDayPart) return '';
  if (halfDayPart === 'SECOND_HALF') return 'OFF Sáng • Làm Chiều';
  return 'Làm Sáng • OFF Chiều';
}

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Định dạng ngày theo múi giờ chuẩn Việt Nam GMT+7 (Asia/Ho_Chi_Minh, YYYY-MM-DD),
 * tránh lỗi lệch ngày khi chạy trên server UTC hoặc thiết bị ở múi giờ khác.
 */
export function formatLocalDate(d: Date = new Date()): string {
  return getVietnamNowParts(d).dateStr;
}

export function formatVnDateDisplay(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatVnTimeDisplay(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export interface ShiftTimeCalculation {
  shiftId: ShiftId;
  shiftInfo: ShiftInfo;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  reminderHour: number;
  reminderMinute: number;
  startDateIso: string;
  dueDateIso: string;
  reportDeadlineIso: string;
  reminderDateIso: string;
  formattedShiftText: string;
  formattedDeadlineText: string;
  formattedReminderText: string;
  isOff: boolean;
}

/**
 * Tính toán giờ bắt đầu, hạn chót và mốc nhắc nhở (1 tiếng trước khi hết ca)
 * theo ca làm việc được chỉ định và ngày cơ sở.
 */
export function calculateShiftTimes(
  shiftId: ShiftId = 'HANH_CHINH',
  baseDate: Date = new Date(),
  customShiftsMap?: Record<string, ShiftInfo>,
  halfDayPart?: HalfDayPart
): ShiftTimeCalculation {
  const isOff =
    shiftId === 'OFF' ||
    shiftId === 'OFF_HALF' ||
    Boolean(customShiftsMap?.[shiftId]?.hasNoTime) ||
    Boolean(SHIFTS_CONFIG[shiftId]?.hasNoTime);
  const effectiveShiftId: ShiftId = isOff ? 'HANH_CHINH' : shiftId;
  const shiftInfo =
    (customShiftsMap && customShiftsMap[shiftId]) ||
    (customShiftsMap && customShiftsMap[effectiveShiftId]) ||
    SHIFTS_CONFIG[shiftId] ||
    SHIFTS_CONFIG[effectiveShiftId] ||
    SHIFTS_CONFIG.HANH_CHINH;

  let startH = 7,
    startM = 30;
  let endH = 16,
    endM = 0;
  let reminderH = 15,
    reminderM = 0;
  let isNextDay = false;

  if (shiftInfo.startTime && shiftInfo.endTime) {
    const [sH, sM] = shiftInfo.startTime.split(':').map(Number);
    const [eH, eM] = shiftInfo.endTime.split(':').map(Number);
    startH = isNaN(sH) ? 7 : sH;
    startM = isNaN(sM) ? 30 : sM;
    endH = isNaN(eH) ? 16 : eH;
    endM = isNaN(eM) ? 0 : eM;
    isNextDay = endH < startH;
    reminderH = (endH - 1 + 24) % 24;
    reminderM = endM;
  } else if (effectiveShiftId === 'CA_1') {
    startH = 6;
    startM = 0;
    endH = 14;
    endM = 0;
    reminderH = 13;
    reminderM = 0;
  } else if (effectiveShiftId === 'CA_2') {
    startH = 14;
    startM = 0;
    endH = 22;
    endM = 0;
    reminderH = 21;
    reminderM = 0;
  } else if (effectiveShiftId === 'CA_3') {
    startH = 22;
    startM = 0;
    endH = 6;
    endM = 0;
    reminderH = 5;
    reminderM = 0;
    isNextDay = true;
  } else {
    // HANH_CHINH
    startH = 7;
    startM = 30;
    endH = 16;
    endM = 0;
    reminderH = 15;
    reminderM = 0;
  }

  const baseVnDateStr = getVietnamNowParts(baseDate).dateStr;
  const endVnDateStr = isNextDay ? addDaysToDateStr(baseVnDateStr, 1) : baseVnDateStr;
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const startD = new Date(`${baseVnDateStr}T${pad2(startH)}:${pad2(startM)}:00+07:00`);
  const endD = new Date(`${endVnDateStr}T${pad2(endH)}:${pad2(endM)}:00+07:00`);

  // Điều chỉnh mốc bắt đầu/kết thúc nếu làm nửa ca (FIRST_HALF = OFF nửa sau, SECOND_HALF = OFF nửa đầu)
  if (!isOff && halfDayPart) {
    const midMs = Math.round((startD.getTime() + endD.getTime()) / 2);
    if (halfDayPart === 'FIRST_HALF') {
      endD.setTime(midMs);
      const endVn = getVietnamNowParts(endD);
      endH = endVn.hours;
      endM = endVn.minutes;
      isNextDay = endVn.dateStr !== baseVnDateStr;
    } else if (halfDayPart === 'SECOND_HALF') {
      startD.setTime(midMs);
      const startVn = getVietnamNowParts(startD);
      startH = startVn.hours;
      startM = startVn.minutes;
    }
  }

  const reminderD = new Date(endD.getTime() - 60 * 60 * 1000);
  const remVn = getVietnamNowParts(reminderD);
  reminderH = remVn.hours;
  reminderM = remVn.minutes;

  const formatHourMin = (h: number, m: number) =>
    `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;

  return {
    shiftId,
    shiftInfo,
    startHour: startH,
    startMinute: startM,
    endHour: endH,
    endMinute: endM,
    reminderHour: reminderH,
    reminderMinute: reminderM,
    startDateIso: startD.toISOString(),
    dueDateIso: endD.toISOString(),
    reportDeadlineIso: endD.toISOString(),
    reminderDateIso: reminderD.toISOString(),
    formattedShiftText: isOff ? `${shiftInfo.name} (${shiftInfo.timeRange || 'Chế độ nghỉ'})` : `${shiftInfo.name} (${shiftInfo.timeRange})`,
    formattedDeadlineText: `${formatHourMin(endH, endM)}${isNextDay ? ' (hôm sau)' : ''}`,
    formattedReminderText: `${formatHourMin(reminderH, reminderM)}${isNextDay ? ' (hôm sau)' : ''}`,
    isOff,
  };
}

export interface AssigneeShiftEntry {
  userId: string;
  shiftId: ShiftId;
  calc: ShiftTimeCalculation;
}

export interface MultiAssigneeShiftResolution {
  earliestStartCalc: ShiftTimeCalculation | null;
  latestEndCalc: ShiftTimeCalculation | null;
  allOff: boolean;
  hasAnyWorkingShift: boolean;
  hasAnyScheduledShift: boolean;
  assigneeEntries: AssigneeShiftEntry[];
}

/**
 * Đối chiếu ca làm việc của nhiều nhân sự vào một ngày cụ thể.
 * - Ca bắt đầu sớm nhất dùng làm mốc khởi đầu.
 * - Ca kết thúc muộn nhất (trong các nhân sự đang đi làm) dùng làm hạn chót chung
 *   để tránh báo quá hạn sớm khi vẫn còn nhân sự làm ca sau.
 */
export function resolveShiftsForAssignees(
  assigneeIds: string[],
  targetDate: Date,
  getShiftForUser: (userId: string, dateStr: string) => WorkShiftAssignment | undefined,
  customShiftsMap?: Record<string, ShiftInfo>
): MultiAssigneeShiftResolution {
  const dateStr = formatLocalDate(targetDate);
  const assigneeEntries: AssigneeShiftEntry[] = [];
  const workingEntries: AssigneeShiftEntry[] = [];
  let scheduledCount = 0;

  assigneeIds.forEach((userId) => {
    const userShift = getShiftForUser(userId, dateStr);
    if (!userShift) return;
    scheduledCount += 1;
    const calc = calculateShiftTimes(userShift.shiftId, targetDate, customShiftsMap);
    const entry: AssigneeShiftEntry = { userId, shiftId: userShift.shiftId, calc };
    assigneeEntries.push(entry);
    if (!calc.isOff) {
      workingEntries.push(entry);
    }
  });

  let earliestStartCalc: ShiftTimeCalculation | null = null;
  let latestEndCalc: ShiftTimeCalculation | null = null;

  workingEntries.forEach(({ calc }) => {
    if (
      !earliestStartCalc ||
      new Date(calc.startDateIso).getTime() < new Date(earliestStartCalc.startDateIso).getTime()
    ) {
      earliestStartCalc = calc;
    }
    if (
      !latestEndCalc ||
      new Date(calc.dueDateIso).getTime() > new Date(latestEndCalc.dueDateIso).getTime()
    ) {
      latestEndCalc = calc;
    }
  });

  return {
    earliestStartCalc,
    latestEndCalc,
    allOff: assigneeIds.length > 0 && scheduledCount === assigneeIds.length && workingEntries.length === 0,
    hasAnyWorkingShift: workingEntries.length > 0,
    hasAnyScheduledShift: scheduledCount > 0,
    assigneeEntries,
  };
}
