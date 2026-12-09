'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { OvertimeAssignment, OvertimeStatus } from '@/types';
import { calcOvertimeHours, formatLocalDate, hasOvertimeStarted, getOvertimeEndTimeOptions } from '@/utils/shiftHelper';
import { getPersonalName } from '@/utils/nameHelper';
import {
  X,
  Clock,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Check,
  Trash2,
  FileSpreadsheet,
  Pencil,
} from 'lucide-react';
import ExcelJS from 'exceljs';

interface OvertimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialUserId?: string;
  initialDate?: string;
  openAssignFormDirectly?: boolean;
}

export function OvertimeModal({
  isOpen,
  onClose,
  initialUserId,
  initialDate,
  openAssignFormDirectly,
}: OvertimeModalProps) {
  const {
    currentUser,
    users,
    overtimes,
    assignOvertime,
    submitOvertimeEnd,
    reviewOvertime,
    deleteOvertime,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'LIST' | 'SUMMARY'>('LIST');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OvertimeStatus>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    formatLocalDate(new Date()).slice(0, 7)
  );

  // Form sắp tăng ca mới
  const [showAssignForm, setShowAssignForm] = useState(Boolean(openAssignFormDirectly));
  const [assignUserId, setAssignUserId] = useState(initialUserId || '');
  const [assignDate, setAssignDate] = useState(initialDate || formatLocalDate(new Date()));
  const [assignStartTime, setAssignStartTime] = useState('17:00');
  const [assignReason, setAssignReason] = useState('');

  // Form nhân viên chốt giờ kết thúc
  const [endFormId, setEndFormId] = useState<string | null>(null);
  const [endFormStart, setEndFormStart] = useState('17:00');
  const [endFormEnd, setEndFormEnd] = useState('');
  const [endFormNote, setEndFormNote] = useState('');

  // Form Cấp 1 & Cấp 2 (hoặc người giao) duyệt + tùy chỉnh giờ
  const [reviewFormId, setReviewFormId] = useState<string | null>(null);
  const [reviewStart, setReviewStart] = useState('17:00');
  const [reviewEnd, setReviewEnd] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  React.useEffect(() => {
    if (!isOpen) return;
    setNowTick(new Date());
    const timer = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    if (openAssignFormDirectly) {
      setShowAssignForm(true);
      setActiveTab('LIST');
    }
    if (initialUserId) setAssignUserId(initialUserId);
    if (initialDate) setAssignDate(initialDate);
  }, [isOpen, initialUserId, initialDate, openAssignFormDirectly]);

  const canAssignOt =
    currentUser.role === 'ADMIN' ||
    currentUser.level === 'LEVEL_1_MANAGER' ||
    currentUser.level === 'LEVEL_2_SECRETARY' ||
    currentUser.role === 'MANAGER' ||
    currentUser.role === 'SECRETARY';

  const canExportOtExcel =
    currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY';

  const canReviewOt =
    currentUser.role === 'ADMIN' ||
    currentUser.level === 'LEVEL_1_MANAGER' ||
    currentUser.level === 'LEVEL_2_SECRETARY' ||
    currentUser.role === 'MANAGER' ||
    currentUser.role === 'SECRETARY';

  const staffOptions = useMemo(
    () => users.filter((u) => u.role !== 'ADMIN'),
    [users]
  );

  const canViewAllOvertimes =
    currentUser.role === 'ADMIN' ||
    currentUser.level === 'LEVEL_1_MANAGER' ||
    currentUser.level === 'LEVEL_2_SECRETARY' ||
    currentUser.role === 'MANAGER' ||
    currentUser.role === 'SECRETARY';

  const visibleOvertimes = useMemo(() => {
    return overtimes
      .filter((o) => {
        if (!canViewAllOvertimes && o.userId !== currentUser.id) return false;
        if (selectedMonth && !o.date.startsWith(selectedMonth)) return false;
        if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => `${b.date}_${b.startTime}`.localeCompare(`${a.date}_${a.startTime}`));
  }, [overtimes, canViewAllOvertimes, currentUser.id, selectedMonth, statusFilter]);

  const summaryRows = useMemo(() => {
    const map: Record<string, { userId: string; userName: string; count: number; totalHours: number }> = {};
    overtimes
      .filter(
        (o) =>
          o.status === 'APPROVED' &&
          (canViewAllOvertimes || o.userId === currentUser.id) &&
          (!selectedMonth || o.date.startsWith(selectedMonth))
      )
      .forEach((o) => {
        if (!map[o.userId]) {
          map[o.userId] = { userId: o.userId, userName: o.userName, count: 0, totalHours: 0 };
        }
        map[o.userId].count += 1;
        map[o.userId].totalHours += o.calculatedHours || 0;
      });
    return Object.values(map).sort((a, b) => b.totalHours - a.totalHours);
  }, [overtimes, canViewAllOvertimes, currentUser.id, selectedMonth]);

  if (!isOpen) return null;

  const handleExportOtExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const ws1 = wb.addWorksheet('ChiTietTangCa');
    const h1 = ws1.addRow([
      'Nhân viên',
      'Ngày',
      'Bắt đầu',
      'Kết thúc',
      'Số giờ (làm tròn 30p)',
      'Nội dung tăng ca',
      'Trạng thái',
      'Người duyệt',
    ]);
    h1.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } };

    visibleOvertimes.forEach((o) => {
      ws1.addRow([
        o.userName,
        o.date,
        o.startTime,
        o.endTime || '',
        o.calculatedHours ?? 0,
        o.reason,
        o.status === 'APPROVED'
          ? 'Đã duyệt'
          : o.status === 'PENDING_APPROVAL'
          ? 'Chờ duyệt'
          : o.status === 'REJECTED'
          ? 'Từ chối'
          : 'Chờ chốt giờ',
        o.approvedByName || '',
      ]);
    });

    const ws2 = wb.addWorksheet('TongHopThang');
    const h2 = ws2.addRow(['Nhân viên', 'Số lượt OT đã duyệt', 'Tổng số giờ OT']);
    h2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    summaryRows.forEach((r) => ws2.addRow([r.userName, r.count, r.totalHours]));

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bang_Tang_Ca_${selectedMonth}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderOtBadge = (o: OvertimeAssignment) => {
    if (o.status === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          Đã duyệt ({o.calculatedHours ?? 0}h)
        </span>
      );
    }
    if (o.status === 'PENDING_APPROVAL') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
          <Clock className="w-3 h-3" />
          Chờ duyệt ({o.calculatedHours ?? 0}h)
        </span>
      );
    }
    if (o.status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
          <AlertTriangle className="w-3 h-3" />
          Cần kiểm tra lại
        </span>
      );
    }
    if (!hasOvertimeStarted(o.date, o.startTime, nowTick)) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
          <Clock className="w-3 h-3" />
          Chưa đến giờ OT ({o.startTime})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
        <Clock className="w-3 h-3" />
        Đang OT / Chờ chốt giờ
      </span>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-purple-50/70 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">Quản Lý Tăng Ca Linh Hoạt (OT)</h3>
              <p className="text-[11px] text-slate-500">
                Làm tròn theo bội số 30 phút • Cấp 1 &amp; Cấp 2 duyệt chốt &amp; tùy chỉnh giờ
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-500 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('LIST')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                activeTab === 'LIST' ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Lượt tăng ca ({visibleOvertimes.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('SUMMARY')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                activeTab === 'SUMMARY' ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tổng hợp giờ tháng
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-bold border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white"
            />
            {canExportOtExcel && (
              <button
                type="button"
                onClick={handleExportOtExcel}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel OT</span>
              </button>
            )}
            {canAssignOt && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('LIST');
                  setShowAssignForm((v) => !v);
                }}
                className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sắp tăng ca</span>
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {activeTab === 'LIST' ? (
            <>
              {/* Form sắp tăng ca mới */}
              {showAssignForm && canAssignOt && (
                <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-purple-950 uppercase">
                      Sắp xếp nhân viên tăng ca (Giờ bắt đầu linh hoạt)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowAssignForm(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nhân viên *</label>
                      <select
                        value={assignUserId}
                        onChange={(e) => setAssignUserId(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                      >
                        <option value="">-- Chọn nhân viên --</option>
                        {staffOptions.map((u) => (
                          <option key={u.id} value={u.id}>
                            {getPersonalName(u.name, false)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Ngày tăng ca *</label>
                      <input
                        type="date"
                        value={assignDate}
                        onChange={(e) => setAssignDate(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Giờ bắt đầu *</label>
                      <input
                        type="time"
                        value={assignStartTime}
                        onChange={(e) => setAssignStartTime(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Nội dung / Lý do tăng ca *</label>
                    <input
                      type="text"
                      value={assignReason}
                      onChange={(e) => setAssignReason(e.target.value)}
                      placeholder="VD: Sửa đường ống nước khu sân tập, xử lý sự cố điện..."
                      className="w-full text-xs border border-slate-300 rounded-xl px-3 py-2 bg-white"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (!assignUserId || !assignDate || !assignStartTime || !assignReason.trim()) {
                          alert('Vui lòng chọn nhân viên, ngày, giờ bắt đầu và nội dung tăng ca!');
                          return;
                        }
                        assignOvertime({
                          userId: assignUserId,
                          date: assignDate,
                          startTime: assignStartTime,
                          reason: assignReason,
                        });
                        setAssignReason('');
                        setShowAssignForm(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Xác nhận sắp tăng ca
                    </button>
                  </div>
                </div>
              )}

              {/* Bộ lọc trạng thái */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                {(
                  [
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'ASSIGNED', label: 'Chờ chốt giờ' },
                    { id: 'PENDING_APPROVAL', label: 'Chờ duyệt OT' },
                    { id: 'APPROVED', label: 'Đã duyệt' },
                  ] as { id: 'ALL' | OvertimeStatus; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                      statusFilter === f.id
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {visibleOvertimes.length === 0 ? (
                <div className="p-8 text-center border border-slate-200 rounded-2xl bg-slate-50/50">
                  <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-500">
                    Chưa có lượt tăng ca nào trong tháng {selectedMonth}.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleOvertimes.map((ot) => {
                    const isMyOt = ot.userId === currentUser.id;
                    const [y, m, d] = ot.date.split('-');
                    const isEditingEnd = endFormId === ot.id;
                    const isReviewing = reviewFormId === ot.id;
                    const otStarted = hasOvertimeStarted(ot.date, ot.startTime, nowTick);
                    const endOptions = isEditingEnd
                      ? getOvertimeEndTimeOptions(ot.date, endFormStart, nowTick, ot.endTime)
                      : [];
                    const reviewEndOptions = isReviewing
                      ? getOvertimeEndTimeOptions(ot.date, reviewStart, nowTick, reviewEnd || ot.endTime)
                      : [];

                    return (
                      <div key={ot.id} className="p-3.5 rounded-2xl border border-slate-200 bg-white shadow-2xs space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="font-bold text-xs text-slate-900">{ot.userName}</span>
                              <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md">
                                {d}/{m}/{y} • {ot.startTime} → {ot.endTime || 'Chưa chốt'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 mt-1">{ot.reason}</p>
                            {ot.submitNote && (
                              <p className="text-[11px] text-slate-500 italic mt-0.5">Ghi chú NV: {ot.submitNote}</p>
                            )}
                            {ot.adjustedByName && (
                              <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                                ✏️ Giờ đã được điều chỉnh bởi {ot.adjustedByName}
                              </p>
                            )}
                          </div>
                          {renderOtBadge(ot)}
                        </div>

                        {/* Form nhân viên tự chốt giờ kết thúc */}
                        {isEditingEnd && (
                          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Giờ bắt đầu</label>
                                <input
                                  type="time"
                                  value={endFormStart}
                                  onChange={(e) => setEndFormStart(e.target.value)}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Giờ kết thúc *</label>
                                <select
                                  value={endFormEnd}
                                  onChange={(e) => setEndFormEnd(e.target.value)}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                                >
                                  <option value="">-- Chọn giờ kết thúc --</option>
                                  {endOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                {endOptions.length === 0 && (
                                  <p className="text-[10px] text-amber-700 mt-0.5">
                                    Chưa có mốc kết thúc sau giờ bắt đầu ({endFormStart}).
                                  </p>
                                )}
                              </div>
                            </div>
                            <p className="text-[11px] font-bold text-blue-900">
                              ⏱️ Số giờ ghi nhận (làm tròn 30 phút):{' '}
                              <span className="text-blue-700">
                                {endFormEnd ? `${calcOvertimeHours(endFormStart, endFormEnd)} giờ` : 'Vui lòng chọn giờ kết thúc'}
                              </span>
                            </p>
                            <input
                              type="text"
                              value={endFormNote}
                              onChange={(e) => setEndFormNote(e.target.value)}
                              placeholder="Ghi chú kết quả công việc tăng ca (tùy chọn)..."
                              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEndFormId(null)}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                disabled={!endFormEnd}
                                onClick={() => {
                                  if (!endFormEnd) {
                                    alert('Vui lòng nhập giờ kết thúc tăng ca!');
                                    return;
                                  }
                                  submitOvertimeEnd({
                                    overtimeId: ot.id,
                                    startTime: endFormStart,
                                    endTime: endFormEnd,
                                    submitNote: endFormNote,
                                  });
                                  setEndFormId(null);
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white cursor-pointer"
                              >
                                Gửi báo cáo giờ OT
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Form Cấp 1 & Cấp 2 (hoặc người giao) duyệt + tùy chỉnh lại giờ */}
                        {isReviewing && (canReviewOt || ot.assignedBy === currentUser.id) && ot.status === 'PENDING_APPROVAL' && (
                          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                            <p className="text-[11px] font-bold text-amber-950">
                              Kiểm tra &amp; tùy chỉnh lại giờ tăng ca (nếu cần) trước khi duyệt:
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Giờ bắt đầu</label>
                                <input
                                  type="time"
                                  value={reviewStart}
                                  onChange={(e) => setReviewStart(e.target.value)}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Giờ kết thúc</label>
                                <select
                                  value={reviewEnd}
                                  onChange={(e) => setReviewEnd(e.target.value)}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                                >
                                  <option value="">-- Chọn giờ kết thúc --</option>
                                  {reviewEndOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <p className="text-[11px] font-bold text-emerald-800">
                              ⏱️ Tổng giờ chốt (làm tròn 30 phút):{' '}
                              <span>{calcOvertimeHours(reviewStart, reviewEnd)} giờ</span>
                            </p>
                            <input
                              type="text"
                              value={reviewFeedback}
                              onChange={(e) => setReviewFeedback(e.target.value)}
                              placeholder="Ghi chú duyệt / lý do từ chối (tùy chọn)..."
                              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setReviewFormId(null)}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  reviewOvertime({
                                    overtimeId: ot.id,
                                    status: 'REJECTED',
                                    startTime: reviewStart,
                                    endTime: reviewEnd,
                                    feedback: reviewFeedback,
                                  });
                                  setReviewFormId(null);
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                              >
                                Từ chối
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  reviewOvertime({
                                    overtimeId: ot.id,
                                    status: 'APPROVED',
                                    startTime: reviewStart,
                                    endTime: reviewEnd,
                                    feedback: reviewFeedback,
                                  });
                                  setReviewFormId(null);
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                              >
                                Duyệt chốt {calcOvertimeHours(reviewStart, reviewEnd)}h
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {isMyOt &&
                            (ot.status === 'REJECTED' || (ot.status === 'ASSIGNED' && otStarted)) &&
                            !isEditingEnd && (
                            <button
                              type="button"
                              onClick={() => {
                                setEndFormId(ot.id);
                                setEndFormStart(ot.startTime);
                                setEndFormEnd(ot.endTime || '');
                                setEndFormNote(ot.submitNote || '');
                              }}
                              className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Báo cáo giờ OT</span>
                            </button>
                          )}

                          {isMyOt && ot.status === 'ASSIGNED' && !otStarted && (
                            <span className="text-[11px] text-slate-500 italic">
                              🕒 Chưa đến giờ tăng ca (bắt đầu {ot.startTime})
                            </span>
                          )}

                          {(canReviewOt || ot.assignedBy === currentUser.id) &&
                            ot.status === 'PENDING_APPROVAL' &&
                            !isReviewing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewFormId(ot.id);
                                  setReviewStart(ot.startTime);
                                  setReviewEnd(ot.endTime || '');
                                  setReviewFeedback(ot.feedback || '');
                                }}
                                className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Duyệt / Sửa giờ OT</span>
                              </button>
                            )}

                          {(canReviewOt || ot.assignedBy === currentUser.id) && ot.status === 'ASSIGNED' && !isMyOt && (
                            <span className="text-[11px] text-slate-500 italic">
                              {otStarted
                                ? '⏳ Đang chờ nhân viên báo cáo giờ tăng ca'
                                : `🕒 Chưa đến giờ tăng ca (bắt đầu ${ot.startTime})`}
                            </span>
                          )}

                          {(canReviewOt || (ot.assignedBy === currentUser.id && ot.status === 'ASSIGNED')) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Xóa lượt tăng ca của ${ot.userName} ngày ${d}/${m}/${y}?`)) {
                                  deleteOvertime(ot.id);
                                }
                              }}
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer ml-auto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            /* TAB 2: TỔNG HỢP GIỜ OT THÁNG */
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Nhân viên</th>
                    <th className="px-4 py-2.5 text-center">Số lượt đã duyệt</th>
                    <th className="px-4 py-2.5 text-right">Tổng giờ OT (bội 30p)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                        Chưa có giờ tăng ca nào được duyệt trong tháng {selectedMonth}.
                      </td>
                    </tr>
                  ) : (
                    summaryRows.map((r) => (
                      <tr key={r.userId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-bold text-slate-900">{r.userName}</td>
                        <td className="px-4 py-2.5 text-center font-semibold text-slate-700">{r.count} lượt</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-purple-700 tabular-nums">
                          {r.totalHours} giờ
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
