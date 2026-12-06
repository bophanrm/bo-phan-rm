import { ShiftId, SHIFTS_CONFIG, WorkShiftAssignment, ShiftInfo, HalfDayPart } from '@/types';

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

export function getHalfDayShortLabel(isHalfDay?: boolean, halfDayPart?: HalfDayPart): string {
  if (!isHalfDay && !halfDayPart) return '';
  if (halfDayPart === 'SECOND_HALF') return 'OFF Sáng • Làm Chiều';
  return 'Làm Sáng • OFF Chiều';
}

/**
 * Định dạng ngày theo múi giờ địa phương (YYYY-MM-DD),
 * tránh lỗi lệch 1 ngày khi gọi toISOString() ở múi giờ UTC+7.
 */
export function formatLocalDate(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

  const startD = new Date(baseDate);
  startD.setHours(startH, startM, 0, 0);

  const endD = new Date(baseDate);
  if (isNextDay) {
    endD.setDate(endD.getDate() + 1);
  }
  endD.setHours(endH, endM, 0, 0);

  // Điều chỉnh mốc bắt đầu/kết thúc nếu làm nửa ca (FIRST_HALF = OFF nửa sau, SECOND_HALF = OFF nửa đầu)
  if (!isOff && halfDayPart) {
    const midMs = Math.round((startD.getTime() + endD.getTime()) / 2);
    if (halfDayPart === 'FIRST_HALF') {
      endD.setTime(midMs);
      endH = endD.getHours();
      endM = endD.getMinutes();
      isNextDay = endD.getDate() !== startD.getDate();
    } else if (halfDayPart === 'SECOND_HALF') {
      startD.setTime(midMs);
      startH = startD.getHours();
      startM = startD.getMinutes();
    }
  }

  const reminderD = new Date(endD.getTime() - 60 * 60 * 1000);
  reminderH = reminderD.getHours();
  reminderM = reminderD.getMinutes();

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
