'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  MaintenanceFrequency,
  MaintenancePlanItem,
  MaintenanceScheduleMode,
  Task,
} from '@/types';
import {
  ComputedMaintenanceCell,
  FREQUENCY_META,
  YearWeekInfo,
  computeMaintenanceCell,
  getCurrentWeekInfo,
  getYearWeeks,
  isBeforeMaintenanceStart,
} from '@/utils/maintenanceHelper';
import { canAssignAnyTask, isLevel1Manager } from '@/utils/permissions';
import { getPersonalName } from '@/utils/nameHelper';
import {
  Wrench,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  ArrowRightCircle,
  Clock,
  ChevronLeft,
  ChevronRight,
  Search,
  Plus,
  Send,
  Check,
  X,
  Building2,
  Eye,
  Table as TableIcon,
  ListChecks,
  FileSpreadsheet,
  Settings,
  Pencil,
  Trash2,
} from 'lucide-react';
import ExcelJS from 'exceljs';

interface MaintenanceBoardProps {
  onOpenReviewModal: (task: Task) => void;
}

type QuickFilter = 'WEEK_DUE' | 'MISSED' | 'DEFERRED' | 'DONE' | 'ALL';

const DEFER_REASON_PRESETS = [
  'Tuần này quá tải công việc phát sinh',
  'Chờ vật tư / phụ tùng thay thế',
  'Chờ lịch hẹn của nhà thầu chuyên môn',
  'Ảnh hưởng thời tiết / ngày lễ',
];

export function MaintenanceBoard({ onOpenReviewModal }: MaintenanceBoardProps) {
  const {
    currentUser,
    users,
    tasks,
    maintenanceItems,
    maintenanceExecutions,
    saveMaintenanceItem,
    deleteMaintenanceItem,
    dispatchMaintenanceTask,
    deferMaintenanceWeek,
    markMaintenanceDone,
  } = useApp();

  const currentInfo = useMemo(() => getCurrentWeekInfo(new Date()), []);
  const [selectedYear, setSelectedYear] = useState<number>(
    currentInfo.year >= 2026 ? currentInfo.year : 2026
  );
  const [selectedWeek, setSelectedWeek] = useState<number>(currentInfo.week);
  const [viewMode, setViewMode] = useState<'WEEK' | 'MATRIX'>('WEEK');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('WEEK_DUE');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');

  // Action Modals
  const [dispatchModal, setDispatchModal] = useState<{
    item: MaintenancePlanItem;
    week: number;
  } | null>(null);
  const [dispatchAssignees, setDispatchAssignees] = useState<string[]>([]);
  const [dispatchLeadId, setDispatchLeadId] = useState<string>('');

  const [deferModal, setDeferModal] = useState<{
    item: MaintenancePlanItem;
    week: number;
  } | null>(null);
  const [deferTargetWeek, setDeferTargetWeek] = useState<number>(currentInfo.week + 1);
  const [deferReason, setDeferReason] = useState<string>(DEFER_REASON_PRESETS[0]);

  const [doneModal, setDoneModal] = useState<{
    item: MaintenancePlanItem;
    week: number;
  } | null>(null);
  const [doneNote, setDoneNote] = useState<string>('');

  const [cellDetailModal, setCellDetailModal] = useState<{
    item: MaintenancePlanItem;
    weekInfo: YearWeekInfo;
    cell: ComputedMaintenanceCell;
  } | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [catalogMode, setCatalogMode] = useState<'LIST' | 'FORM'>('LIST');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [newItemForm, setNewItemForm] = useState<{
    stt: string;
    groupName: string;
    title: string;
    description: string;
    frequency: MaintenanceFrequency;
    customIntervalWeeks: number;
    targetPerWeek: number;
    frequencyLabel: string;
    scheduleMode: MaintenanceScheduleMode;
    isContractor: boolean;
  }>({
    stt: '',
    groupName: '22. Các hệ thống khác',
    title: '',
    description: '',
    frequency: 'MONTHLY',
    customIntervalWeeks: 4,
    targetPerWeek: 1,
    frequencyLabel: '',
    scheduleMode: 'FIXED',
    isContractor: false,
  });

  const openCatalogAdd = () => {
    setEditingItemId(null);
    setNewItemForm({
      stt: '',
      groupName: groupsList[0] || '22. Các hệ thống khác',
      title: '',
      description: '',
      frequency: 'MONTHLY',
      customIntervalWeeks: 4,
      targetPerWeek: 1,
      frequencyLabel: '',
      scheduleMode: 'FIXED',
      isContractor: false,
    });
    setCatalogMode('FORM');
    setItemModalOpen(true);
  };

  const openCatalogEdit = (item: MaintenancePlanItem) => {
    setEditingItemId(item.id);
    setNewItemForm({
      stt: item.stt,
      groupName: item.groupName,
      title: item.title,
      description: item.description || '',
      frequency: item.frequency,
      customIntervalWeeks: item.customIntervalWeeks || FREQUENCY_META[item.frequency]?.weeksInterval || 4,
      targetPerWeek: item.targetPerWeek || FREQUENCY_META[item.frequency]?.targetPerWeek || 1,
      frequencyLabel: item.frequencyLabel || '',
      scheduleMode: item.scheduleMode || 'FIXED',
      isContractor: Boolean(item.isContractor),
    });
    setCatalogMode('FORM');
    setItemModalOpen(true);
  };

  const matrixScrollRef = useRef<HTMLDivElement>(null);

  const canOperate = canAssignAnyTask(currentUser);
  const canEditCatalog = isLevel1Manager(currentUser) || currentUser.role === 'ADMIN' || currentUser.level === 'LEVEL_2_SECRETARY';

  const yearWeeks = useMemo(() => getYearWeeks(selectedYear), [selectedYear]);
  const totalWeeks = yearWeeks.length;

  const activeWeekInfo = useMemo(
    () => yearWeeks.find((w) => w.week === selectedWeek) || yearWeeks[0],
    [yearWeeks, selectedWeek]
  );

  const groupsList = useMemo(
    () => Array.from(new Set(maintenanceItems.map((it) => it.groupName))),
    [maintenanceItems]
  );

  // Tính toàn bộ ma trận (item x week) một lần để đồng bộ KPI + Danh sách Tuần + Bảng 53 tuần
  const computedMatrix = useMemo(() => {
    const map: Record<string, Record<number, ComputedMaintenanceCell>> = {};
    for (const item of maintenanceItems) {
      map[item.id] = {};
      for (const w of yearWeeks) {
        map[item.id][w.week] = computeMaintenanceCell({
          item,
          year: selectedYear,
          weekInfo: w,
          totalWeeks,
          executions: maintenanceExecutions,
          tasks,
          currentYear: currentInfo.year,
          currentWeek: currentInfo.week,
        });
      }
    }
    return map;
  }, [maintenanceItems, yearWeeks, selectedYear, totalWeeks, maintenanceExecutions, tasks, currentInfo.year, currentInfo.week]);

  // Thống kê KPI tổng quan năm & tuần hiện tại
  const kpiStats = useMemo(() => {
    let weekDueCount = 0;
    let missedCount = 0;
    let deferredCount = 0;
    let doneCount = 0;
    let totalPlannedActive = 0;

    for (const item of maintenanceItems) {
      const row = computedMatrix[item.id] || {};
      const selCell = row[selectedWeek];
      if (selCell && (selCell.isDue || selCell.state === 'IN_PROGRESS' || selCell.state === 'DONE')) {
        weekDueCount++;
      }

      for (const w of yearWeeks) {
        const cell = row[w.week];
        if (!cell || cell.state === 'PRE_START' || cell.state === 'NONE') continue;
        if (cell.isDue || cell.state === 'DONE' || cell.state === 'IN_PROGRESS') {
          totalPlannedActive++;
        }
        if (cell.state === 'DONE') doneCount++;
        if (cell.state === 'MISSED') missedCount++;
        if (cell.state === 'DEFERRED') deferredCount++;
      }
    }

    const percent = totalPlannedActive > 0 ? Math.round((doneCount / totalPlannedActive) * 100) : 0;
    return { weekDueCount, missedCount, deferredCount, doneCount, totalPlannedActive, percent };
  }, [maintenanceItems, computedMatrix, selectedWeek, yearWeeks]);

  // Lọc danh sách hạng mục theo tìm kiếm & nhóm
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return maintenanceItems.filter((it) => {
      if (selectedGroup !== 'ALL' && it.groupName !== selectedGroup) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.stt.toLowerCase().includes(q) ||
        it.groupName.toLowerCase().includes(q) ||
        (it.description || '').toLowerCase().includes(q)
      );
    });
  }, [maintenanceItems, selectedGroup, searchTerm]);

  // Danh sách các dòng hiển thị trong Tab "Điều phối Tuần"
  const weekDispatchRows = useMemo(() => {
    const rows: {
      item: MaintenancePlanItem;
      week: number;
      weekInfo: YearWeekInfo;
      cell: ComputedMaintenanceCell;
    }[] = [];

    if (quickFilter === 'MISSED') {
      // Gom tất cả các ô bị sót trong năm của các hạng mục đang lọc
      for (const item of filteredItems) {
        for (const w of yearWeeks) {
          const cell = computedMatrix[item.id]?.[w.week];
          if (cell?.state === 'MISSED') {
            rows.push({ item, week: w.week, weekInfo: w, cell });
          }
        }
      }
      return rows;
    }

    if (quickFilter === 'DEFERRED') {
      for (const item of filteredItems) {
        for (const w of yearWeeks) {
          const cell = computedMatrix[item.id]?.[w.week];
          if (cell?.state === 'DEFERRED') {
            rows.push({ item, week: w.week, weekInfo: w, cell });
          }
        }
      }
      return rows;
    }

    // Lọc theo Tuần đang chọn (selectedWeek)
    for (const item of filteredItems) {
      const cell = computedMatrix[item.id]?.[selectedWeek];
      if (!cell || cell.state === 'PRE_START') continue;

      if (quickFilter === 'WEEK_DUE') {
        if (cell.isDue || cell.state === 'IN_PROGRESS' || cell.state === 'DONE' || cell.state === 'DEFERRED') {
          rows.push({ item, week: selectedWeek, weekInfo: activeWeekInfo, cell });
        }
      } else if (quickFilter === 'DONE') {
        if (cell.state === 'DONE') {
          rows.push({ item, week: selectedWeek, weekInfo: activeWeekInfo, cell });
        }
      } else {
        rows.push({ item, week: selectedWeek, weekInfo: activeWeekInfo, cell });
      }
    }

    return rows;
  }, [filteredItems, yearWeeks, computedMatrix, quickFilter, selectedWeek, activeWeekInfo]);

  const staffOptions = useMemo(
    () => users.filter((u) => u.role !== 'ADMIN'),
    [users]
  );

  const openDispatchModal = (item: MaintenancePlanItem, week: number) => {
    setDispatchAssignees(item.defaultAssigneeIds || []);
    setDispatchLeadId(item.defaultLeadId || '');
    setDispatchModal({ item, week });
  };

  const openDeferModal = (item: MaintenancePlanItem, week: number) => {
    const nextW = week < totalWeeks ? week + 1 : 1;
    setDeferTargetWeek(nextW);
    setDeferReason(DEFER_REASON_PRESETS[0]);
    setDeferModal({ item, week });
  };

  const openDoneModal = (item: MaintenancePlanItem, week: number) => {
    setDoneNote('');
    setDoneModal({ item, week });
  };

  const handleExportExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(`BaoTri_${selectedYear}`);

    const headerRow1 = ['STT', 'Nhóm hạng mục', 'Danh mục bảo trì', 'Tần suất', 'Đạt/Kế hoạch', ...yearWeeks.map((w) => `T${w.week}`)];
    const r1 = sheet.addRow(headerRow1);
    r1.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };

    for (const item of filteredItems) {
      let itemDone = 0;
      let itemDue = 0;
      const weekSymbols = yearWeeks.map((w) => {
        const c = computedMatrix[item.id]?.[w.week];
        if (!c || c.state === 'PRE_START' || c.state === 'NONE') return '';
        itemDue++;
        if (c.state === 'DONE') {
          itemDone++;
          return '✓';
        }
        if (c.state === 'IN_PROGRESS') return '⏳';
        if (c.state === 'DEFERRED') return `Dời->T${c.execution?.deferredToWeek || ''}`;
        if (c.state === 'MISSED') return 'SÓT';
        return 'x';
      });
      sheet.addRow([
        item.stt,
        item.groupName,
        item.title,
        item.frequencyLabel,
        `${itemDone}/${itemDue}`,
        ...weekSymbols,
      ]);
    }

    sheet.getColumn(1).width = 8;
    sheet.getColumn(2).width = 26;
    sheet.getColumn(3).width = 42;
    sheet.getColumn(4).width = 14;
    sheet.getColumn(5).width = 14;

    const buf = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `KeHoach_BaoTri_DinhKy_${selectedYear}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Nhóm các tuần theo 12 tháng cho header Bảng Ma Trận 53 tuần
  const monthSpans = useMemo(() => {
    const spans: { month: number; count: number }[] = [];
    yearWeeks.forEach((w) => {
      const last = spans[spans.length - 1];
      if (last && last.month === w.month) {
        last.count++;
      } else {
        spans.push({ month: w.month, count: 1 });
      }
    });
    return spans;
  }, [yearWeeks]);

  const scrollToCurrentWeek = () => {
    setSelectedYear(currentInfo.year >= 2026 ? currentInfo.year : 2026);
    setSelectedWeek(currentInfo.week);
    setTimeout(() => {
      const el = document.getElementById(`maint-week-col-${currentInfo.week}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }, 80);
  };

  const renderStatusBadge = (cell: ComputedMaintenanceCell) => {
    switch (cell.state) {
      case 'DONE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            <span>Đã làm {cell.targetCount > 1 ? `(${cell.completedCount}/${cell.targetCount})` : ''}</span>
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
            <Clock className="w-3 h-3" />
            <span>Đang thực hiện {cell.targetCount > 1 ? `(${cell.completedCount}/${cell.targetCount})` : ''}</span>
          </span>
        );
      case 'DEFERRED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
            <ArrowRightCircle className="w-3 h-3" />
            <span>Đã dời sang T{cell.execution?.deferredToWeek}</span>
          </span>
        );
      case 'MISSED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
            <AlertTriangle className="w-3 h-3" />
            <span>Bị sót / Chưa làm</span>
          </span>
        );
      case 'DUE_NOW':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
            <Calendar className="w-3 h-3" />
            <span>Đến kỳ tuần này {cell.targetCount > 1 ? `(${cell.completedCount}/${cell.targetCount})` : ''}</span>
          </span>
        );
      case 'PLANNED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
            <span>Kế hoạch sắp tới</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-50 text-slate-500">
            Không đến kỳ
          </span>
        );
    }
  };

  if (!canOperate) {
    return (
      <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 shadow-xs">
        <Wrench className="w-10 h-10 text-slate-300 mx-auto mb-2" />
        <p className="text-sm font-bold text-slate-800">Bạn không có quyền truy cập Kế hoạch Bảo trì năm</p>
        <p className="text-xs text-slate-500 mt-1">
          Chỉ các tài khoản có chức năng giao việc mới được xem và lên kế hoạch bảo trì định kỳ.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 animate-fade-in">
      {/* Header & Thanh công cụ đơn giản */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                Kế Hoạch Bảo Trì Định Kỳ Hằng Năm
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Triển khai từ Tháng 12/2026 • Theo dõi 24 nhóm thiết bị &amp; chống sót việc theo chu kỳ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => {
                const y = Number(e.target.value);
                setSelectedYear(y);
                setSelectedWeek(y === 2026 ? Math.max(49, currentInfo.week) : 1);
              }}
              className="text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl px-3 py-2 border border-slate-200 outline-none cursor-pointer"
            >
              {Array.from(
                { length: Math.max(currentInfo.year + 5, 2035) - 2026 + 1 },
                (_, idx) => 2026 + idx
              ).map((y) => (
                <option key={y} value={y}>
                  {y === 2026 ? 'Năm 2026 (Từ T12)' : `Năm ${y}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Xuất Excel</span>
            </button>

            {canEditCatalog && (
              <button
                type="button"
                onClick={() => {
                  setCatalogMode('LIST');
                  setCatalogSearch('');
                  setItemModalOpen(true);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                <span>Quản lý hạng mục</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Thẻ KPI bấm để lọc nhanh */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setViewMode('WEEK');
              setQuickFilter('WEEK_DUE');
            }}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
              viewMode === 'WEEK' && quickFilter === 'WEEK_DUE'
                ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-500/20'
                : 'bg-slate-50/70 border-slate-200 hover:bg-blue-50/40'
            }`}
          >
            <p className="text-[11px] font-bold text-slate-600 uppercase">Đến kỳ Tuần {selectedWeek}</p>
            <p className="text-xl font-extrabold text-blue-700 mt-0.5 tabular-nums">{kpiStats.weekDueCount} mục</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('WEEK');
              setQuickFilter('MISSED');
            }}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
              viewMode === 'WEEK' && quickFilter === 'MISSED'
                ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20'
                : kpiStats.missedCount > 0
                ? 'bg-rose-50/60 border-rose-200 hover:bg-rose-50'
                : 'bg-slate-50/70 border-slate-200'
            }`}
          >
            <p className="text-[11px] font-bold text-rose-700 uppercase flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Bị sót / Quá hạn</span>
            </p>
            <p className="text-xl font-extrabold text-rose-700 mt-0.5 tabular-nums">{kpiStats.missedCount} lượt</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('WEEK');
              setQuickFilter('DEFERRED');
            }}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
              viewMode === 'WEEK' && quickFilter === 'DEFERRED'
                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20'
                : 'bg-slate-50/70 border-slate-200 hover:bg-amber-50/40'
            }`}
          >
            <p className="text-[11px] font-bold text-amber-800 uppercase">Đã dời tuần</p>
            <p className="text-xl font-extrabold text-amber-700 mt-0.5 tabular-nums">{kpiStats.deferredCount} lượt</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('MATRIX');
            }}
            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
              viewMode === 'MATRIX'
                ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20'
                : 'bg-slate-50/70 border-slate-200 hover:bg-emerald-50/40'
            }`}
          >
            <p className="text-[11px] font-bold text-emerald-800 uppercase">Hoàn thành năm {selectedYear}</p>
            <p className="text-xl font-extrabold text-emerald-700 mt-0.5 tabular-nums">
              {kpiStats.doneCount}/{kpiStats.totalPlannedActive}{' '}
              <span className="text-xs font-bold">({kpiStats.percent}%)</span>
            </p>
          </button>
        </div>

        {/* Bộ lọc & Chuyển 2 chế độ xem */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm hạng mục, mã 1.1..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-100 rounded-xl border-none outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="text-xs font-medium bg-slate-100 text-slate-700 rounded-xl px-3 py-1.5 border-none outline-none focus:ring-2 focus:ring-blue-500 max-w-[230px]"
            >
              <option value="ALL">Tất cả 24 nhóm ({maintenanceItems.length} mục)</option>
              {groupsList.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('WEEK')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'WEEK' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Điều phối Tuần</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('MATRIX')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'MATRIX' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Bảng 53 Tuần</span>
            </button>
          </div>
        </div>
      </div>

      {/* CHẾ ĐỘ 1: ĐIỀU PHỐI TUẦN (TRỰC QUAN, DỄ BẤM) */}
      {viewMode === 'WEEK' ? (
        <div className="space-y-3">
          {/* Thanh chọn tuần & bộ lọc trạng thái */}
          <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {quickFilter === 'MISSED' || quickFilter === 'DEFERRED' ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  {quickFilter === 'MISSED'
                    ? `Đang lọc: Toàn bộ việc BỊ SÓT / CHƯA LÀM trong năm ${selectedYear} (${weekDispatchRows.length})`
                    : `Đang lọc: Toàn bộ việc ĐÃ DỜI LỊCH trong năm ${selectedYear} (${weekDispatchRows.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => setQuickFilter('WEEK_DUE')}
                  className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Quay lại Tuần {selectedWeek}
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setSelectedWeek((w) => Math.max(1, w - 1))}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-center min-w-[175px]">
                  <p className="text-xs font-extrabold text-slate-900">
                    Tuần {activeWeekInfo?.week}/{selectedYear}{' '}
                    {selectedYear === currentInfo.year && activeWeekInfo?.week === currentInfo.week && (
                      <span className="ml-1 text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded-full">
                        Tuần này
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">{activeWeekInfo?.shortRange}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWeek((w) => Math.min(totalWeeks, w + 1))}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {(selectedYear !== currentInfo.year || selectedWeek !== currentInfo.week) && (
                  <button
                    type="button"
                    onClick={scrollToCurrentWeek}
                    className="text-[11px] font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    Về tuần này
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              {(
                [
                  { id: 'WEEK_DUE', label: 'Đến kỳ tuần này' },
                  { id: 'MISSED', label: `Bị sót (${kpiStats.missedCount})` },
                  { id: 'DEFERRED', label: `Đã dời (${kpiStats.deferredCount})` },
                  { id: 'DONE', label: 'Đã xong tuần này' },
                  { id: 'ALL', label: 'Tất cả mục' },
                ] as { id: QuickFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setQuickFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                    quickFilter === f.id
                      ? f.id === 'MISSED'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Danh sách thẻ công việc tuần */}
          {weekDispatchRows.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-800">
                {quickFilter === 'MISSED'
                  ? 'Tuyệt vời! Hiện chưa có hạng mục bảo trì nào bị sót.'
                  : 'Không có hạng mục bảo trì nào trong bộ lọc này.'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {selectedYear === 2026 && selectedWeek < 49
                  ? 'Hệ thống bắt đầu theo dõi từ Tháng 12/2026 (Tuần 49 trở đi).'
                  : 'Bạn có thể chuyển sang Tuần khác hoặc xem toàn bộ ở Bảng 53 Tuần.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {weekDispatchRows.map(({ item, week, weekInfo, cell }) => {
                const latestLinkedTask =
                  cell.linkedTasks.length > 0 ? cell.linkedTasks[cell.linkedTasks.length - 1] : null;
                return (
                  <div
                    key={`${item.id}_W${week}`}
                    className={`bg-white rounded-2xl p-4 border shadow-2xs flex flex-col justify-between gap-3 ${
                      cell.state === 'MISSED'
                        ? 'border-rose-300 bg-rose-50/20'
                        : cell.state === 'DEFERRED'
                        ? 'border-amber-200 bg-amber-50/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                            {item.stt}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                            {item.frequencyLabel}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                            Tuần {week} ({weekInfo.shortRange})
                          </span>
                          {item.isContractor && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-200">
                              <Building2 className="w-3 h-3" />
                              Nhà thầu ngoài
                            </span>
                          )}
                        </div>
                        {renderStatusBadge(cell)}
                      </div>

                      <div>
                        <h4 className="font-bold text-sm text-slate-900 leading-snug">{item.title}</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.groupName}</p>
                        {item.description && (
                          <p className="text-xs text-slate-600 mt-1 bg-slate-50 p-2 rounded-lg border border-slate-100">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {cell.deferredFromWeeks.length > 0 && (
                        <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                          ↪️ Được dời từ Tuần {cell.deferredFromWeeks.join(', T')} sang tuần này để làm bù
                        </div>
                      )}

                      {cell.execution?.deferReason && (
                        <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                          Lý do dời: <strong>{cell.execution.deferReason}</strong>
                        </div>
                      )}

                      {cell.execution?.note && cell.state === 'DONE' && (
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                          ✓ {cell.execution.note}
                        </div>
                      )}
                    </div>

                    {/* Nút thao tác gọn gàng */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                      {latestLinkedTask && (
                        <button
                          type="button"
                          onClick={() => onOpenReviewModal(latestLinkedTask)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Xem việc ({latestLinkedTask.status === 'APPROVED' ? 'Đã duyệt' : 'Đang xử lý'})</span>
                        </button>
                      )}

                      {canOperate && cell.state !== 'DONE' && cell.state !== 'DEFERRED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openDispatchModal(item, week)}
                            className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Giao việc</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openDeferModal(item, week)}
                            className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <ArrowRightCircle className="w-3.5 h-3.5 text-amber-700" />
                            <span>Dời tuần sau</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openDoneModal(item, week)}
                            className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Xong</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* CHẾ ĐỘ 2: BẢNG MA TRẬN 53 TUẦN TOÀN CẢNH */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded bg-emerald-500 text-white inline-flex items-center justify-center text-[10px] font-bold">✓</span>
                Đã làm
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded bg-blue-500 text-white inline-flex items-center justify-center text-[10px] font-bold">⏳</span>
                Đang làm
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded bg-amber-400 text-amber-950 inline-flex items-center justify-center text-[10px] font-bold">↪</span>
                Đã dời
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded bg-rose-500 text-white inline-flex items-center justify-center text-[10px] font-bold">!</span>
                Bị sót
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-4 h-4 rounded bg-slate-200 text-slate-600 inline-flex items-center justify-center text-[10px] font-bold">•</span>
                Kế hoạch
              </span>
            </div>

            <button
              type="button"
              onClick={scrollToCurrentWeek}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg cursor-pointer"
            >
              Tới tuần hiện tại (T{currentInfo.week})
            </button>
          </div>

          <div ref={matrixScrollRef} className="overflow-x-auto max-h-[68vh]">
            <table className="border-collapse text-xs w-max min-w-full">
              <thead className="sticky top-0 z-20 bg-slate-900 text-white">
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-30 bg-slate-900 px-2.5 py-2 text-left border-r border-slate-700 w-12">
                    STT
                  </th>
                  <th rowSpan={2} className="sticky left-12 z-30 bg-slate-900 px-3 py-2 text-left border-r border-slate-700 min-w-[230px] max-w-[260px]">
                    Hạng mục bảo trì
                  </th>
                  <th rowSpan={2} className="px-2.5 py-2 text-center border-r border-slate-700 whitespace-nowrap">
                    Tần suất
                  </th>
                  <th rowSpan={2} className="px-2.5 py-2 text-center border-r border-slate-700 whitespace-nowrap">
                    Đạt năm
                  </th>
                  {monthSpans.map((ms) => (
                    <th
                      key={ms.month}
                      colSpan={ms.count}
                      className="px-2 py-1 text-center border-r border-b border-slate-700 font-bold text-[11px] bg-slate-800"
                    >
                      Tháng {String(ms.month).padStart(2, '0')}
                    </th>
                  ))}
                </tr>
                <tr>
                  {yearWeeks.map((w) => {
                    const isCurr = selectedYear === currentInfo.year && w.week === currentInfo.week;
                    return (
                      <th
                        key={w.week}
                        id={`maint-week-col-${w.week}`}
                        title={`Tuần ${w.week}: ${w.shortRange}`}
                        className={`px-1 py-1.5 text-center border-r border-slate-700 min-w-[34px] text-[10px] font-bold ${
                          isCurr ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        T{w.week}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.map((item) => {
                  let doneCount = 0;
                  let plannedCount = 0;
                  yearWeeks.forEach((w) => {
                    const c = computedMatrix[item.id]?.[w.week];
                    if (c && c.state !== 'PRE_START' && c.state !== 'NONE') {
                      if (c.isDue || c.state === 'DONE' || c.state === 'IN_PROGRESS') plannedCount++;
                      if (c.state === 'DONE') doneCount++;
                    }
                  });

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white px-2.5 py-2 font-mono font-bold text-slate-700 border-r border-slate-200">
                        {item.stt}
                      </td>
                      <td className="sticky left-12 z-10 bg-white px-3 py-2 border-r border-slate-200 min-w-[230px] max-w-[260px]">
                        <p className="font-bold text-slate-900 text-[11px] leading-snug line-clamp-2" title={item.title}>
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-[10px] text-slate-500 truncate">{item.groupName}</span>
                          {item.isContractor && (
                            <span className="text-[9px] font-bold bg-purple-100 text-purple-800 px-1 rounded shrink-0">
                              Nhà thầu
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-center text-[11px] font-semibold text-slate-700 border-r border-slate-200 whitespace-nowrap">
                        {item.frequencyLabel}
                      </td>
                      <td className="px-2.5 py-2 text-center text-[11px] font-extrabold border-r border-slate-200 whitespace-nowrap tabular-nums">
                        <span className={doneCount > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                          {doneCount}/{plannedCount}
                        </span>
                      </td>
                      {yearWeeks.map((w) => {
                        const cell = computedMatrix[item.id]?.[w.week];
                        const isCurr = selectedYear === currentInfo.year && w.week === currentInfo.week;
                        if (!cell || cell.state === 'PRE_START') {
                          return (
                            <td
                              key={w.week}
                              className="p-0.5 text-center border-r border-slate-100 bg-slate-50 text-slate-300 text-[10px]"
                              title="Trước thời điểm triển khai (T12/2026)"
                            >
                              —
                            </td>
                          );
                        }

                        let cellClass = 'bg-white hover:bg-slate-100 text-slate-300';
                        let symbol = '';
                        if (cell.state === 'DONE') {
                          cellClass = 'bg-emerald-500 text-white hover:bg-emerald-600 font-bold';
                          symbol = cell.targetCount > 1 ? `${cell.completedCount}/${cell.targetCount}` : '✓';
                        } else if (cell.state === 'IN_PROGRESS') {
                          cellClass = 'bg-blue-500 text-white hover:bg-blue-600 font-bold';
                          symbol = '⏳';
                        } else if (cell.state === 'DEFERRED') {
                          cellClass = 'bg-amber-300 text-amber-950 hover:bg-amber-400 font-bold';
                          symbol = '↪';
                        } else if (cell.state === 'MISSED') {
                          cellClass = 'bg-rose-500 text-white hover:bg-rose-600 font-extrabold';
                          symbol = '!';
                        } else if (cell.state === 'DUE_NOW') {
                          cellClass = 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200 font-bold';
                          symbol = cell.targetCount > 1 ? `${cell.completedCount}/${cell.targetCount}` : '•';
                        } else if (cell.state === 'PLANNED') {
                          cellClass = 'bg-slate-100 text-slate-500 hover:bg-slate-200 font-bold';
                          symbol = '•';
                        }

                        return (
                          <td
                            key={w.week}
                            onClick={() => setCellDetailModal({ item, weekInfo: w, cell })}
                            title={`${item.title} — Tuần ${w.week} (${w.shortRange})`}
                            className={`p-0.5 text-center border-r border-slate-100 cursor-pointer ${
                              isCurr ? 'ring-1 ring-inset ring-blue-500' : ''
                            }`}
                          >
                            <div
                              className={`w-7 h-7 mx-auto rounded-md flex items-center justify-center text-[10px] transition-colors ${cellClass}`}
                            >
                              {symbol}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: CHI TIẾT Ô TUẦN (Khi bấm vào 1 ô trên Bảng 53 Tuần) */}
      {cellDetailModal && (
        <div
          onClick={() => setCellDetailModal(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                  {cellDetailModal.item.stt} • Tuần {cellDetailModal.weekInfo.week}/{selectedYear} ({cellDetailModal.weekInfo.shortRange})
                </span>
                <h3 className="font-bold text-base text-slate-900 mt-1.5">{cellDetailModal.item.title}</h3>
                <p className="text-xs text-slate-500">{cellDetailModal.item.groupName} • {cellDetailModal.item.frequencyLabel}</p>
              </div>
              <button onClick={() => setCellDetailModal(null)} className="p-1.5 text-slate-500 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">Trạng thái:</span>
                {renderStatusBadge(cellDetailModal.cell)}
              </div>
              {cellDetailModal.cell.execution?.deferReason && (
                <p className="text-amber-800">
                  Lý do dời: <strong>{cellDetailModal.cell.execution.deferReason}</strong>
                </p>
              )}
              {cellDetailModal.cell.execution?.note && (
                <p className="text-emerald-800">
                  Ghi chú: <strong>{cellDetailModal.cell.execution.note}</strong>
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {cellDetailModal.cell.linkedTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const t = cellDetailModal.cell.linkedTasks[cellDetailModal.cell.linkedTasks.length - 1];
                    setCellDetailModal(null);
                    onOpenReviewModal(t);
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Xem công việc &amp; báo cáo
                </button>
              )}

              {canOperate &&
                cellDetailModal.cell.state !== 'DONE' &&
                cellDetailModal.cell.state !== 'DEFERRED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const { item, weekInfo } = cellDetailModal;
                        setCellDetailModal(null);
                        openDispatchModal(item, weekInfo.week);
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Giao việc
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const { item, weekInfo } = cellDetailModal;
                        setCellDetailModal(null);
                        openDeferModal(item, weekInfo.week);
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                    >
                      Dời tuần sau
                    </button>
                    {(isLevel1Manager(currentUser) || currentUser.role === 'ADMIN') && (
                      <button
                        type="button"
                        onClick={() => {
                          const { item, weekInfo } = cellDetailModal;
                          setCellDetailModal(null);
                          openDoneModal(item, weekInfo.week);
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Đánh dấu xong
                      </button>
                    )}
                  </>
                )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GIAO VIỆC NHANH TỪ BẢO TRÌ NĂM */}
      {dispatchModal && (
        <div
          onClick={() => setDispatchModal(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900">Giao Việc Bảo Trì (Tuần {dispatchModal.week})</h3>
                <p className="text-xs text-slate-500 mt-0.5">{dispatchModal.item.title}</p>
              </div>
              <button onClick={() => setDispatchModal(null)} className="p-1 text-slate-500 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">Chọn người thực hiện:</label>
              <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-1">
                {staffOptions.map((u) => {
                  const selected = dispatchAssignees.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        setDispatchAssignees((prev) =>
                          prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                        )
                      }
                      className={`text-left px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'bg-blue-50 border-blue-500 text-blue-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {getPersonalName(u.name, false)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Giám sát hiện trường (tùy chọn):
              </label>
              <select
                value={dispatchLeadId}
                onChange={(e) => setDispatchLeadId(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-xl px-3 py-2 bg-white outline-none"
              >
                <option value="">-- Không chỉ định giám sát riêng --</option>
                {staffOptions
                  .filter((u) => u.level === 'LEVEL_3_LEAD')
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {getPersonalName(u.name, false)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDispatchModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dispatchAssignees.length === 0) {
                    alert('Vui lòng chọn ít nhất 1 nhân sự thực hiện!');
                    return;
                  }
                  dispatchMaintenanceTask({
                    itemId: dispatchModal.item.id,
                    year: selectedYear,
                    week: dispatchModal.week,
                    assigneeIds: dispatchAssignees,
                    leadId: dispatchLeadId || undefined,
                  });
                  setDispatchModal(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                Xác nhận giao việc
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DỜI QUA TUẦN SAU */}
      {deferModal && (
        <div
          onClick={() => setDeferModal(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900">Dời Lịch Bảo Trì</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {deferModal.item.title} (Tuần {deferModal.week})
                </p>
              </div>
              <button onClick={() => setDeferModal(null)} className="p-1 text-slate-500 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Dời sang tuần:</label>
              <select
                value={deferTargetWeek}
                onChange={(e) => setDeferTargetWeek(Number(e.target.value))}
                className="w-full text-xs font-bold border border-slate-300 rounded-xl px-3 py-2 bg-white outline-none"
              >
                {yearWeeks
                  .filter((w) => w.week > deferModal.week || (deferModal.week === totalWeeks && w.week === 1))
                  .slice(0, 8)
                  .map((w) => (
                    <option key={w.week} value={w.week}>
                      Tuần {w.week} ({w.shortRange})
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase">Lý do dời lịch:</label>
              <div className="flex flex-wrap gap-1.5">
                {DEFER_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDeferReason(preset)}
                    className={`text-[11px] px-2.5 py-1 rounded-lg border cursor-pointer ${
                      deferReason === preset
                        ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={deferReason}
                onChange={(e) => setDeferReason(e.target.value)}
                placeholder="Hoặc nhập lý do khác..."
                className="w-full text-xs border border-slate-300 rounded-xl px-3 py-2 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeferModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const isWrapNextYear = deferModal.week === totalWeeks && deferTargetWeek === 1;
                  deferMaintenanceWeek({
                    itemId: deferModal.item.id,
                    year: selectedYear,
                    week: deferModal.week,
                    targetWeek: deferTargetWeek,
                    targetYear: isWrapNextYear ? selectedYear + 1 : selectedYear,
                    reason: deferReason,
                  });
                  setDeferModal(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white cursor-pointer"
              >
                Xác nhận dời sang Tuần {deferTargetWeek}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ĐÁNH DẤU ĐÃ LÀM */}
      {doneModal && (
        <div
          onClick={() => setDoneModal(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900">Xác Nhận Đã Bảo Trì (Tuần {doneModal.week})</h3>
                <p className="text-xs text-slate-500 mt-0.5">{doneModal.item.title}</p>
              </div>
              <button onClick={() => setDoneModal(null)} className="p-1 text-slate-500 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Ghi chú kết quả / Biên bản nghiệm thu (tùy chọn):
              </label>
              <textarea
                rows={3}
                value={doneNote}
                onChange={(e) => setDoneNote(e.target.value)}
                placeholder="VD: Đã kiểm tra và vệ sinh xong, thiết bị hoạt động bình thường..."
                className="w-full text-xs border border-slate-300 rounded-xl p-2.5 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDoneModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  markMaintenanceDone({
                    itemId: doneModal.item.id,
                    year: selectedYear,
                    week: doneModal.week,
                    note: doneNote || 'Đã hoàn thành bảo trì',
                  });
                  setDoneModal(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                Đánh dấu Đã làm ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: QUẢN LÝ HẠNG MỤC (THÊM / SỬA / XÓA / TÙY CHỈNH TẦN SUẤT GỌN TRONG 1 Ô) */}
      {itemModalOpen && (
        <div
          onClick={() => setItemModalOpen(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Settings className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Quản Lý Hạng Mục &amp; Tần Suất Bảo Trì
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Thêm mới, chỉnh sửa, xóa hoặc tùy chỉnh chu kỳ tần suất ngay tại đây
                  </p>
                </div>
              </div>
              <button onClick={() => setItemModalOpen(false)} className="p-1.5 text-slate-500 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
              <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCatalogMode('LIST')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    catalogMode === 'LIST' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Danh sách ({maintenanceItems.length})
                </button>
                <button
                  type="button"
                  onClick={openCatalogAdd}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    catalogMode === 'FORM' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {editingItemId ? 'Đang sửa hạng mục' : '+ Thêm hạng mục mới'}
                </button>
              </div>

              {catalogMode === 'LIST' && (
                <button
                  type="button"
                  onClick={openCatalogAdd}
                  className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm mới</span>
                </button>
              )}
            </div>

            {catalogMode === 'LIST' ? (
              <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Tìm nhanh theo mã STT, tên hạng mục, nhóm..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-100 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {maintenanceItems
                    .filter((it) => {
                      const q = catalogSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        it.title.toLowerCase().includes(q) ||
                        it.stt.toLowerCase().includes(q) ||
                        it.groupName.toLowerCase().includes(q)
                      );
                    })
                    .map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-white hover:bg-slate-50 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                              {item.stt}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                              {item.frequencyLabel}
                            </span>
                            {item.isContractor && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-800">
                                Nhà thầu
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 mt-1 truncate">{item.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">{item.groupName}</p>
                        </div>

                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openCatalogEdit(item)}
                            title="Sửa hạng mục & tần suất"
                            className="p-2 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Bạn có chắc muốn xóa hạng mục "[${item.stt}] ${item.title}"?`)) {
                                deleteMaintenanceItem(item.id);
                              }
                            }}
                            title="Xóa hạng mục này"
                            className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Mã STT</label>
                    <input
                      type="text"
                      value={newItemForm.stt}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, stt: e.target.value }))}
                      placeholder="VD: 24.6"
                      className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Tần suất định kỳ</label>
                    <select
                      value={newItemForm.frequency}
                      onChange={(e) => {
                        const freq = e.target.value as MaintenanceFrequency;
                        const meta = FREQUENCY_META[freq];
                        setNewItemForm((f) => ({
                          ...f,
                          frequency: freq,
                          customIntervalWeeks: meta.weeksInterval,
                          targetPerWeek: meta.targetPerWeek,
                          frequencyLabel: freq === 'CUSTOM' ? f.frequencyLabel : meta.label,
                        }));
                      }}
                      className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                    >
                      {Object.entries(FREQUENCY_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tùy chỉnh chu kỳ & số lần linh hoạt */}
                {newItemForm.frequency === 'CUSTOM' && (
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                    <p className="text-[11px] font-bold text-blue-950">Tùy chỉnh tần suất riêng:</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Lặp lại mỗi (tuần)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={104}
                          value={newItemForm.customIntervalWeeks}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setNewItemForm((f) => ({
                              ...f,
                              customIntervalWeeks: val,
                              frequencyLabel:
                                val === 1
                                  ? `${f.targetPerWeek} lần/tuần`
                                  : `${val} tuần/lần`,
                            }));
                          }}
                          className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Số lần / tuần đến kỳ
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={7}
                          value={newItemForm.targetPerWeek}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setNewItemForm((f) => ({
                              ...f,
                              targetPerWeek: val,
                              frequencyLabel:
                                val > 1
                                  ? `${val} lần/tuần`
                                  : f.customIntervalWeeks > 1
                                  ? `${f.customIntervalWeeks} tuần/lần`
                                  : '1 tuần/lần',
                            }));
                          }}
                          className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Tên hiển thị tần suất
                      </label>
                      <input
                        type="text"
                        value={newItemForm.frequencyLabel}
                        onChange={(e) => setNewItemForm((f) => ({ ...f, frequencyLabel: e.target.value }))}
                        placeholder="VD: 3 tuần/lần hoặc 3 lần/tuần"
                        className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Nhóm hạng mục</label>
                    <input
                      type="text"
                      list="maint-groups-datalist"
                      value={newItemForm.groupName}
                      onChange={(e) => setNewItemForm((f) => ({ ...f, groupName: e.target.value }))}
                      className="w-full text-xs border border-slate-300 rounded-xl px-3 py-2"
                    />
                    <datalist id="maint-groups-datalist">
                      {groupsList.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Cách tính chu kỳ khi dời</label>
                    <select
                      value={newItemForm.scheduleMode}
                      onChange={(e) =>
                        setNewItemForm((f) => ({
                          ...f,
                          scheduleMode: e.target.value as MaintenanceScheduleMode,
                        }))
                      }
                      className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                    >
                      <option value="FIXED">Chu kỳ cố định theo lịch</option>
                      <option value="COMPLETION_BASED">Tịnh tiến theo ngày làm xong</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Tên công việc bảo trì *</label>
                  <input
                    type="text"
                    value={newItemForm.title}
                    onChange={(e) => setNewItemForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="VD: Kiểm tra máy phát điện dự phòng"
                    className="w-full text-xs border border-slate-300 rounded-xl px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Diễn giải kỹ thuật</label>
                  <textarea
                    rows={2}
                    value={newItemForm.description}
                    onChange={(e) => setNewItemForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full text-xs border border-slate-300 rounded-xl p-2.5"
                  />
                </div>

                <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newItemForm.isContractor}
                    onChange={(e) => setNewItemForm((f) => ({ ...f, isContractor: e.target.checked }))}
                    className="rounded text-blue-600"
                  />
                  <span>Hạng mục thuê nhà thầu chuyên môn ngoài</span>
                </label>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItemId(null);
                      setCatalogMode('LIST');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Quay lại danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newItemForm.title.trim()) {
                        alert('Vui lòng nhập tên công việc bảo trì!');
                        return;
                      }
                      saveMaintenanceItem({
                        id: editingItemId || undefined,
                        stt: newItemForm.stt.trim() || String(maintenanceItems.length + 1),
                        groupName: newItemForm.groupName.trim() || 'Hạng mục bổ sung',
                        title: newItemForm.title.trim(),
                        description: newItemForm.description.trim() || undefined,
                        frequency: newItemForm.frequency,
                        customIntervalWeeks:
                          newItemForm.frequency === 'CUSTOM' ? newItemForm.customIntervalWeeks : undefined,
                        targetPerWeek:
                          newItemForm.frequency === 'CUSTOM'
                            ? newItemForm.targetPerWeek
                            : FREQUENCY_META[newItemForm.frequency].targetPerWeek,
                        frequencyLabel:
                          newItemForm.frequency === 'CUSTOM'
                            ? newItemForm.frequencyLabel.trim() || `${newItemForm.customIntervalWeeks} tuần/lần`
                            : FREQUENCY_META[newItemForm.frequency].label,
                        scheduleMode: newItemForm.scheduleMode,
                        isContractor: newItemForm.isContractor,
                      });
                      setEditingItemId(null);
                      setCatalogMode('LIST');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                  >
                    {editingItemId ? 'Lưu thay đổi' : 'Thêm hạng mục'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
