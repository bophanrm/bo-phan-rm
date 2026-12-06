import {
  MaintenanceFrequency,
  MaintenancePlanItem,
  MaintenanceWeekExecution,
  Task,
} from '@/types';

export interface YearWeekInfo {
  week: number; // 1..53
  month: number; // 1..12 (based on week midpoint or start)
  label: string; // "T1", "T2"...
  shortRange: string; // "01/12-06/12"
  startDateStr: string; // YYYY-MM-DD
  endDateStr: string; // YYYY-MM-DD
}

export const MAINTENANCE_START_YEAR = 2026;
export const MAINTENANCE_START_MONTH = 12; // Bắt đầu áp dụng từ Tháng 12/2026

export const FREQUENCY_META: Record<
  MaintenanceFrequency,
  { label: string; weeksInterval: number; annualTarget: number; targetPerWeek: number }
> = {
  TWICE_WEEKLY: { label: '2 lần/tuần', weeksInterval: 1, annualTarget: 104, targetPerWeek: 2 },
  WEEKLY: { label: '1 tuần/lần', weeksInterval: 1, annualTarget: 52, targetPerWeek: 1 },
  BIWEEKLY: { label: '2 tuần/lần', weeksInterval: 2, annualTarget: 26, targetPerWeek: 1 },
  MONTHLY: { label: '1 tháng/lần', weeksInterval: 4, annualTarget: 12, targetPerWeek: 1 },
  BIMONTHLY: { label: '2 tháng/lần', weeksInterval: 9, annualTarget: 6, targetPerWeek: 1 },
  QUARTERLY: { label: '3 tháng/lần', weeksInterval: 13, annualTarget: 4, targetPerWeek: 1 },
  SEMI_ANNUAL: { label: '6 tháng/lần', weeksInterval: 26, annualTarget: 2, targetPerWeek: 1 },
  ANNUAL: { label: '1 năm/lần', weeksInterval: 52, annualTarget: 1, targetPerWeek: 1 },
  BIENNIAL: { label: '2 năm/lần', weeksInterval: 104, annualTarget: 1, targetPerWeek: 1 },
  CUSTOM: { label: 'Tùy chỉnh chu kỳ', weeksInterval: 4, annualTarget: 12, targetPerWeek: 1 },
};

function fmtYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtDm(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Chia 1 năm thành các tuần rõ ràng (Tuần 1 từ 01/01 đến Chủ Nhật đầu tiên,
 * các tuần tiếp theo từ Thứ 2 -> Chủ Nhật, tuần cuối kết thúc vào 31/12).
 */
export function getYearWeeks(year: number): YearWeekInfo[] {
  const weeks: YearWeekInfo[] = [];
  let cursor = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31);
  let weekNum = 1;

  while (cursor <= yearEnd) {
    const start = new Date(cursor);
    const day = start.getDay(); // 0 = Sun, 1 = Mon...
    const daysToSunday = day === 0 ? 0 : 7 - day;
    const end = new Date(start);
    end.setDate(start.getDate() + daysToSunday);
    if (end > yearEnd) {
      end.setTime(yearEnd.getTime());
    }

    // Gán tháng theo ngày giữa tuần để chia nhóm tháng hợp lý
    const mid = new Date((start.getTime() + end.getTime()) / 2);
    weeks.push({
      week: weekNum,
      month: mid.getMonth() + 1,
      label: `T${weekNum}`,
      shortRange: `${fmtDm(start)}-${fmtDm(end)}`,
      startDateStr: fmtYmd(start),
      endDateStr: fmtYmd(end),
    });

    cursor = new Date(end);
    cursor.setDate(end.getDate() + 1);
    weekNum++;
  }

  return weeks;
}

export function getCurrentWeekInfo(date: Date = new Date()): { year: number; week: number; month: number } {
  const year = date.getFullYear();
  const ymd = fmtYmd(date);
  const weeks = getYearWeeks(year);
  const found = weeks.find((w) => ymd >= w.startDateStr && ymd <= w.endDateStr) || weeks[0];
  return {
    year,
    week: found.week,
    month: found.month,
  };
}

/**
 * Kiểm tra xem tuần (year, week) có nằm trước mốc triển khai (Tháng 12/2026) hay không
 */
export function isBeforeMaintenanceStart(year: number, weekInfo: YearWeekInfo): boolean {
  if (year < MAINTENANCE_START_YEAR) return true;
  if (year === MAINTENANCE_START_YEAR) {
    return weekInfo.endDateStr < '2026-12-01';
  }
  return false;
}

/**
 * Kiểm tra xem một hạng mục có đến kỳ bảo trì cố định tại tuần (year, week) hay không
 */
export function isScheduledByFrequency(
  item: MaintenancePlanItem,
  year: number,
  week: number,
  totalWeeks: number
): boolean {
  // Dùng offset nhỏ theo orderIndex để việc định kỳ tháng/quý rải đều các tuần trong tháng thay vì dồn hết vào tuần 1
  const offset = item.orderIndex % 4;
  switch (item.frequency) {
    case 'TWICE_WEEKLY':
    case 'WEEKLY':
      return true;
    case 'BIWEEKLY':
      return (week + (item.orderIndex % 2)) % 2 === 1;
    case 'MONTHLY': {
      // Mỗi tháng 1 lần (chọn tuần theo offset trong mỗi chu kỳ 4.3 tuần)
      const monthWeeks = [1, 5, 9, 14, 18, 22, 27, 31, 36, 40, 44, 49];
      return monthWeeks.some((baseW) => {
        const targetW = Math.min(totalWeeks, baseW + offset);
        return targetW === week;
      });
    }
    case 'BIMONTHLY': {
      const biMonthWeeks = [1, 9, 18, 27, 36, 45];
      return biMonthWeeks.some((baseW) => {
        const targetW = Math.min(totalWeeks, baseW + offset);
        return targetW === week;
      });
    }
    case 'QUARTERLY': {
      const qWeeks = [2, 15, 28, 41];
      return qWeeks.some((baseW) => {
        const targetW = Math.min(totalWeeks, baseW + offset);
        return targetW === week;
      });
    }
    case 'SEMI_ANNUAL': {
      const semiWeeks = [6, 32];
      return semiWeeks.some((baseW) => {
        const targetW = Math.min(totalWeeks, baseW + offset);
        return targetW === week;
      });
    }
    case 'ANNUAL': {
      const annualWeek = Math.min(totalWeeks, 18 + (item.orderIndex % 8));
      return week === annualWeek;
    }
    case 'BIENNIAL': {
      // 2 năm/lần: thực hiện vào các năm lẻ (2027, 2029...)
      if (year % 2 === 0) return false;
      const biennialWeek = Math.min(totalWeeks, 28 + (item.orderIndex % 4));
      return week === biennialWeek;
    }
    case 'CUSTOM': {
      const interval = Math.max(1, item.customIntervalWeeks || 4);
      if (interval === 1) return true;
      return (week - 1) % interval === 0;
    }
    default:
      return false;
  }
}

export type ComputedCellVisualState =
  | 'PRE_START'
  | 'DONE'
  | 'IN_PROGRESS'
  | 'DEFERRED'
  | 'MISSED'
  | 'DUE_NOW'
  | 'PLANNED'
  | 'NONE';

export interface ComputedMaintenanceCell {
  state: ComputedCellVisualState;
  execution?: MaintenanceWeekExecution;
  linkedTasks: Task[];
  deferredFromWeeks: number[];
  completedCount: number;
  targetCount: number;
  isDue: boolean;
}

export function computeMaintenanceCell(params: {
  item: MaintenancePlanItem;
  year: number;
  weekInfo: YearWeekInfo;
  totalWeeks: number;
  executions: MaintenanceWeekExecution[];
  tasks: Task[];
  currentYear: number;
  currentWeek: number;
}): ComputedMaintenanceCell {
  const { item, year, weekInfo, totalWeeks, executions, tasks, currentYear, currentWeek } = params;
  const week = weekInfo.week;
  const targetCount = item.targetPerWeek || FREQUENCY_META[item.frequency]?.targetPerWeek || 1;

  if (isBeforeMaintenanceStart(year, weekInfo)) {
    return {
      state: 'PRE_START',
      linkedTasks: [],
      deferredFromWeeks: [],
      completedCount: 0,
      targetCount,
      isDue: false,
    };
  }

  const exec = executions.find((e) => e.year === year && e.itemId === item.id && e.week === week);
  const linkedTasks = tasks.filter(
    (t) =>
      (t.maintenanceMeta &&
        t.maintenanceMeta.itemId === item.id &&
        t.maintenanceMeta.year === year &&
        t.maintenanceMeta.week === week) ||
      exec?.taskIds?.includes(t.id)
  );

  // Tìm các tuần trước đã dời sang tuần này
  const deferredFromWeeks = executions
    .filter(
      (e) =>
        e.itemId === item.id &&
        e.status === 'DEFERRED' &&
        (e.deferredToYear || e.year) === year &&
        e.deferredToWeek === week
    )
    .map((e) => e.week);

  const approvedTaskCount = linkedTasks.filter((t) => t.status === 'APPROVED').length;
  const activeTaskCount = linkedTasks.filter((t) => t.status !== 'APPROVED').length;

  let completedCount = Math.max(exec?.completedCount || 0, approvedTaskCount);
  if (exec?.status === 'DONE' && completedCount === 0) {
    completedCount = targetCount;
  }

  // Kiểm tra tuần này có đến kỳ không (theo chu kỳ hoặc được dời sang)
  let scheduled = isScheduledByFrequency(item, year, week, totalWeeks);

  // Nếu chế độ COMPLETION_BASED (3 tháng, 6 tháng, 1 năm) và đã có lần hoàn thành trước đó trong năm -> tịnh tiến kỳ kế tiếp
  if (item.scheduleMode === 'COMPLETION_BASED' && !scheduled) {
    const prevDone = executions
      .filter((e) => e.year === year && e.itemId === item.id && e.status === 'DONE' && e.week < week)
      .sort((a, b) => b.week - a.week)[0];
    if (prevDone) {
      const interval =
        item.frequency === 'CUSTOM'
          ? Math.max(1, item.customIntervalWeeks || 4)
          : FREQUENCY_META[item.frequency]?.weeksInterval || 13;
      if ((week - prevDone.week) % interval === 0) {
        scheduled = true;
      }
    }
  }

  const isDue = scheduled || deferredFromWeeks.length > 0;
  const isPastWeek = year < currentYear || (year === currentYear && week < currentWeek);
  const isCurrentWeek = year === currentYear && week === currentWeek;

  if (exec?.status === 'DEFERRED') {
    return {
      state: 'DEFERRED',
      execution: exec,
      linkedTasks,
      deferredFromWeeks,
      completedCount,
      targetCount,
      isDue,
    };
  }

  if (exec?.status === 'SKIPPED' || completedCount >= targetCount) {
    return {
      state: 'DONE',
      execution: exec,
      linkedTasks,
      deferredFromWeeks,
      completedCount: Math.max(completedCount, targetCount),
      targetCount,
      isDue,
    };
  }

  if (activeTaskCount > 0 || exec?.status === 'IN_PROGRESS') {
    return {
      state: 'IN_PROGRESS',
      execution: exec,
      linkedTasks,
      deferredFromWeeks,
      completedCount,
      targetCount,
      isDue,
    };
  }

  if (isDue) {
    if (isPastWeek) {
      return {
        state: 'MISSED',
        execution: exec,
        linkedTasks,
        deferredFromWeeks,
        completedCount,
        targetCount,
        isDue,
      };
    }
    if (isCurrentWeek) {
      return {
        state: 'DUE_NOW',
        execution: exec,
        linkedTasks,
        deferredFromWeeks,
        completedCount,
        targetCount,
        isDue,
      };
    }
    return {
      state: 'PLANNED',
      execution: exec,
      linkedTasks,
      deferredFromWeeks,
      completedCount,
      targetCount,
      isDue,
    };
  }

  return {
    state: 'NONE',
    execution: exec,
    linkedTasks,
    deferredFromWeeks,
    completedCount,
    targetCount,
    isDue: false,
  };
}
