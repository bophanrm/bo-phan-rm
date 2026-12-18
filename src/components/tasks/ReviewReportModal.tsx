'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '@/context/AppContext';
import { Task, Attachment } from '@/types';
import { compressImage } from '@/lib/imageCompression';
import {
  X,
  CheckCircle,
  AlertTriangle,
  FileText,
  Clock,
  User,
  ShieldCheck,
  Users,
  Camera,
  UploadCloud,
  Trash2,
  Send,
  CheckCircle2,
  Image as ImageIcon,
  Calendar,
  Layers,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  FolderKanban,
  Check,
  RotateCcw,
  TrendingUp,
  Building2,
  Bell,
  BellOff,
  Paperclip,
  Download,
  Pencil,
} from 'lucide-react';
import { getPersonalName } from '@/utils/nameHelper';
import { canReviewTask, canDeleteTask, canEditTask, isLevel4Staff, isLevel1Manager, canSubmitTaskReport } from '@/utils/permissions';

// Helper làm sạch lý do gia hạn, triệt tiêu toàn bộ dấu ngoặc đơn lồng nhau (())
function cleanReasonText(text: string | undefined): string {
  if (!text) return '';
  let s = text.trim();
  s = s.replace(/Nghỉ Ca\s*\([^)]*\)/gi, 'Nghỉ ca');
  s = s.replace(/Nghỉ ca\s*\([^)]*\)/gi, 'Nghỉ ca');
  s = s.replace(/Theo ca trực\s*\(([^()]+)\s*\(([^()]+)\)\)/gi, 'Theo $1: $2');
  s = s.replace(/Theo ca trực\s*\(([^()]+)\)/gi, 'Theo $1');
  s = s.replace(/Theo ca trực\s+/gi, 'Theo ca ');

  while (s.startsWith('(') && s.endsWith(')')) {
    s = s.slice(1, -1).trim();
  }

  s = s.replace(/\(([^()]+)\s*\(([^()]+)\)\)/gi, '$1: $2');
  return s;
}

// Helper định dạng ngày giờ chuẩn không có số giây, tách giờ và ngày gọn gàng
function formatCleanDateTime(dateVal: string | Date | undefined) {
  if (!dateVal) return { time: '--:--', date: 'Chưa xác định', full: 'Chưa xác định' };
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return { time: '--:--', date: 'Chưa xác định', full: 'Chưa xác định' };

  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  return {
    time: `${hours}:${minutes}`,
    date: `${day}/${month}/${year}`,
    full: `${hours}:${minutes} — ${day}/${month}/${year}`,
  };
}

interface ReviewReportModalProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  onEditTask?: (task: Task) => void;
}

export function ReviewReportModal({ task, isOpen, onClose, onEditTask }: ReviewReportModalProps) {
  const { currentUser, users, teams, reviewReport, submitReport, toggleDismissOverdue, deleteTask, delegateTaskToStaff } = useApp();

  // Cấp 3 điều phối xuống Cấp 4
  const [showDelegatePanel, setShowDelegatePanel] = useState(false);
  const [delegateStaffIds, setDelegateStaffIds] = useState<string[]>([]);
  const [delegateIncludeSelf, setDelegateIncludeSelf] = useState(true);

  // Review states
  const [feedback, setFeedback] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Submit report states
  const [reportType, setReportType] = useState<'PROGRESS' | 'COMPLETION'>('COMPLETION');
  const [progressPercent, setProgressPercent] = useState<number>(50);
  const [summary, setSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressionStats, setCompressionStats] = useState<{ original: number; compressed: number } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState(false);
  const [showSubmissionForm, setShowSubmissionForm] = useState(true);

  useEffect(() => {
    if (task) {
      setShowSubmissionForm(true);
      setSubmitSuccessMsg(false);
      if ((task.durationDays && task.durationDays > 1) || task.isContractor) {
        if ((task.progressPercent || 0) < 100 && task.status !== 'APPROVED') {
          setReportType('PROGRESS');
          setProgressPercent(task.progressPercent || 50);
        } else {
          setReportType('COMPLETION');
          setProgressPercent(100);
        }
      } else {
        setReportType('COMPLETION');
        setProgressPercent(100);
      }
    }
  }, [task]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const isImageAttachment = (att: Attachment) =>
    att.type?.startsWith('image/') || att.url?.startsWith('data:image/');

  const getFileExtLabel = (name: string) => {
    const ext = name.split('.').pop()?.trim().toUpperCase();
    return ext && ext.length <= 5 ? ext : 'FILE';
  };

  const openOrDownloadAttachment = (att: Attachment) => {
    if (!att.url) {
      alert('Tệp đang được đồng bộ từ máy chủ, vui lòng tải lại trang sau giây lát!');
      return;
    }
    if (isImageAttachment(att)) {
      setSelectedImage(att.url);
      return;
    }
    const link = document.createElement('a');
    link.href = att.url;
    link.download = att.name || 'tai-lieu';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen || !task) return null;

  const isReviewer = canReviewTask(currentUser, task, users);
  const isAssigned = canSubmitTaskReport(currentUser, task, teams);
  const isApproved = task.status === 'APPROVED';
  const latestReport = task.reports && task.reports.length > 0 ? task.reports[task.reports.length - 1] : null;

  // Resolve creator display name
  const creatorUser = users.find((u) => u.id === task.createdBy);
  const createdByNameDisplay = task.createdByName
    ? getPersonalName(task.createdByName, true)
    : creatorUser
    ? getPersonalName(creatorUser.name, true)
    : 'Ban Quản Lý';

  // Resolve reviewer display names
  const reviewerDisplayNames = task.isDirectToStaff
    ? 'Ban Quản Lý (Cấp 1 duyệt trực tiếp)'
    : task.reviewerNames && task.reviewerNames.length > 0
    ? task.reviewerNames.map((n) => getPersonalName(n, true)).join(' & ')
    : 'Tống Trường Xa & Nguyễn Trần Hoàng Vũ';

  // Resolve assigned display names
  const assignedDisplayNames =
    task.assignedToNames && task.assignedToNames.length > 0
      ? task.assignedToNames.map((n) => getPersonalName(n, true))
      : task.assignedTo
          .map((id) => users.find((u) => u.id === id)?.name || id)
          .map((n) => getPersonalName(n, true));

  // Clean formatted deadlines (không giây, tách giờ và ngày)
  const reportDeadlineClean = formatCleanDateTime(task.reportDeadline);
  const dueDateClean = formatCleanDateTime(task.dueDate);

  // Handle Review action (Duyệt hoặc Yêu cầu sửa)
  const handleReviewAction = (status: 'ACCEPTED' | 'REVISION_NEEDED') => {
    if (!latestReport) return;
    reviewReport(task.id, latestReport.id, status, feedback.trim() || undefined);
    onClose();
  };

  // Handle File Input & Image Compression (supports both images and documents)
  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setIsCompressing(true);
    try {
      const newAttachments: Attachment[] = [];
      let totalOriginal = 0;
      let totalCompressed = 0;
      const MAX_DOC_SIZE = 10 * 1024 * 1024; // 10MB per document

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/') && file.size > MAX_DOC_SIZE) {
          alert(`Tài liệu "${file.name}" vượt quá 10MB. Vui lòng chọn tệp nhỏ hơn 10MB!`);
          continue;
        }

        const res = await compressImage(file);

        totalOriginal += res.originalSize;
        totalCompressed += res.compressedSize;

        newAttachments.push({
          id: `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          url: res.dataUrl,
          size: res.compressedSize,
          type: file.type || 'application/octet-stream',
        });
      }

      if (newAttachments.length > 0) {
        setAttachments((prev) => [...prev, ...newAttachments]);
        setCompressionStats(
          totalOriginal > totalCompressed
            ? { original: totalOriginal, compressed: totalCompressed }
            : null
        );
      }
    } catch (err) {
      alert('Có lỗi khi xử lý tệp đính kèm: ' + err);
    } finally {
      setIsCompressing(false);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Handle Report Submission
  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) {
      alert(
        reportType === 'PROGRESS'
          ? 'Vui lòng nhập tóm tắt khối lượng tiến độ đã thực hiện hôm nay!'
          : 'Vui lòng nhập tóm tắt kết quả công việc đã hoàn thành!'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      submitReport(task.id, {
        taskId: task.id,
        submittedBy: currentUser.id,
        submittedByName: getPersonalName(currentUser.name, true),
        summary: summary.trim(),
        notes: notes.trim() || undefined,
        attachments,
        reportType,
        progressPercent: reportType === 'PROGRESS' ? progressPercent : 100,
      });

      setSubmitSuccessMsg(true);
      setTimeout(() => {
        setSubmitSuccessMsg(false);
        setSummary('');
        setNotes('');
        setAttachments([]);
        setCompressionStats(null);
      }, 1500);
    } catch (err) {
      alert('Có lỗi khi gửi báo cáo: ' + err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Status Badge config
  const getStatusBadge = () => {
    if (task.extensionRequest?.status === 'PENDING') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
          ⏳ Đang xin gia hạn
        </span>
      );
    }
    switch (task.status) {
      case 'TODO':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Chưa thực hiện
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
            Đang tiến hành
          </span>
        );
      case 'SUBMITTED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
            Chờ duyệt nghiệm thu
          </span>
        );
      case 'APPROVED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Đã nghiệm thu hoàn tất</span>
          </span>
        );
      case 'REJECTED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300">
            Cần chỉnh sửa lại
          </span>
        );
      default:
        return null;
    }
  };

  const getPriorityBadge = () => {
    switch (task.priority) {
      case 'URGENT':
        return <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">🔴 Khẩn cấp</span>;
      case 'HIGH':
        return <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">🟠 Ưu tiên cao</span>;
      case 'MEDIUM':
        return <span className="text-[10px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">🔵 Bình thường</span>;
      case 'LOW':
        return <span className="text-[10px] font-medium text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">⚪ Thấp</span>;
      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
        
        {/* HEADER: Tên công việc & Huy hiệu phân loại */}
        <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-blue-50/40 to-slate-50 flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            {/* Tag Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {getStatusBadge()}
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                task.isDaily ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-indigo-50 text-indigo-900 border-indigo-200'
              }`}>
                {task.isDaily ? '☀️ Việc Trong Ngày' : '📋 Kế Hoạch - Dự Án'}
              </span>
              {getPriorityBadge()}
              {task.teamName && (
                <span className="text-[10px] font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md border border-blue-200">
                  📁 {task.teamName}
                </span>
              )}
              {task.isDismissedOverdue && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-300 flex items-center gap-1">
                  <span>🔕</span>
                  <span>Đã tắt nhắc nhở</span>
                </span>
              )}
            </div>

            {/* Task Title */}
            <h3 className="font-extrabold text-slate-900 text-lg sm:text-xl leading-snug tracking-tight">
              {task.title}
            </h3>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            {onEditTask && canEditTask(currentUser, task) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditTask(task);
                }}
                title="Sửa thông tin công việc đã giao"
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 hover:border-amber-500 text-xs font-bold transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Sửa việc</span>
              </button>
            )}
            {canDeleteTask(currentUser, task) && (
              <button
                type="button"
                onClick={() => {
                  const reason = window.prompt(
                    `Nhập lý do xóa công việc "${task.title}" (bắt buộc):`,
                    'Giao sai thông tin / Không còn triển khai'
                  );
                  if (reason !== null) {
                    if (!reason.trim()) {
                      alert('Vui lòng nhập lý do xóa công việc!');
                      return;
                    }
                    deleteTask(task.id, reason.trim());
                    onClose();
                  }
                }}
                title="Xóa công việc này (ghi nhận người xóa & lý do)"
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-bold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa việc</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* MODAL BODY (Cuộn linh hoạt) */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-sm">

          {task.isDirectToStaff && (
            <div className="bg-purple-50/90 border border-purple-200 rounded-2xl p-3.5 flex items-center space-x-2.5 text-xs text-purple-950">
              <span className="text-lg">🔒</span>
              <div>
                <p className="font-bold text-purple-950">Công việc riêng Ban Quản Lý (Cấp 1):</p>
                <p className="text-[11px] text-purple-800 leading-relaxed mt-0.5">
                  Nhiệm vụ được giao trực tiếp cho nhân viên, không thông qua Giám sát hiện trường. Báo cáo nghiệm thu sẽ do Ban Quản Lý (Cấp 1) trực tiếp phê duyệt.
                </p>
              </div>
            </div>
          )}

          {/* Điều phối Cấp 4 dành cho Cấp 3 (Giám Sát) */}
          {currentUser.level === 'LEVEL_3_LEAD' &&
            task.status !== 'APPROVED' &&
            !task.isDirectToStaff &&
            !task.isManagementOnly &&
            (task.assignedTo.includes(currentUser.id) || task.leadId === currentUser.id) && (() => {
              const myTeams = teams.filter((tm) => tm.leaderId === currentUser.id || tm.memberIds.includes(currentUser.id));
              const myTeamIds = new Set(myTeams.flatMap((tm) => tm.memberIds));
              const eligibleStaff = users.filter(
                (u) => isLevel4Staff(u) && (myTeamIds.size === 0 || myTeamIds.has(u.id))
              );

              return (
                <div className="border border-purple-200 bg-purple-50/60 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center space-x-2">
                      <Users className="w-4 h-4 text-purple-700 shrink-0" />
                      <span className="text-xs font-extrabold text-purple-950">
                        Điều phối nhân viên Cấp 4 tiếp nhận công việc
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!showDelegatePanel) {
                          const existingStaff = task.assignedTo.filter((id) => isLevel4Staff(users.find((u) => u.id === id)));
                          setDelegateStaffIds(existingStaff);
                          setDelegateIncludeSelf(task.assignedTo.includes(currentUser.id));
                        }
                        setShowDelegatePanel((prev) => !prev);
                      }}
                      className="text-xs font-bold px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white transition-colors cursor-pointer"
                    >
                      {showDelegatePanel ? 'Đóng điều phối' : 'Chọn Cấp 4 thực hiện'}
                    </button>
                  </div>

                  {showDelegatePanel && (
                    <div className="bg-white rounded-xl p-3 border border-purple-200 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                        {eligibleStaff.map((staff) => {
                          const checked = delegateStaffIds.includes(staff.id);
                          return (
                            <label
                              key={staff.id}
                              className={`flex items-center space-x-2 p-2 rounded-lg border text-xs cursor-pointer ${
                                checked ? 'bg-purple-50 border-purple-300 font-bold text-purple-950' : 'border-slate-200 text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setDelegateStaffIds((prev) =>
                                    prev.includes(staff.id) ? prev.filter((id) => id !== staff.id) : [...prev, staff.id]
                                  )
                                }
                                className="rounded text-purple-600"
                              />
                              <span>{getPersonalName(staff.name, true)}</span>
                            </label>
                          );
                        })}
                      </div>

                      <label className="flex items-center space-x-2 text-xs font-semibold text-slate-800 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={delegateIncludeSelf}
                          onChange={(e) => setDelegateIncludeSelf(e.target.checked)}
                          className="rounded text-purple-600"
                        />
                        <span>Tôi (Cấp 3) cùng trực tiếp tham gia thực hiện với Cấp 4</span>
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (delegateStaffIds.length === 0 && !delegateIncludeSelf) {
                              alert('Vui lòng chọn ít nhất 1 nhân viên Cấp 4 thực hiện.');
                              return;
                            }
                            delegateTaskToStaff(task.id, delegateStaffIds, delegateIncludeSelf);
                            setShowDelegatePanel(false);
                            onClose();
                          }}
                          className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
                        >
                          Xác nhận điều phối Cấp 4
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

          {/* ==================================================== */}
          {/* KHỐI 1: BẢNG HỒ SƠ & THÔNG TIN CHI TIẾT CÔNG VIỆC    */}
          {/* ==================================================== */}
          <div className="bg-slate-50/90 rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3.5">
            <div className="flex items-center space-x-2 pb-2 border-b border-slate-200">
              <FolderKanban className="w-4 h-4 text-blue-600" />
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Hồ Sơ & Thông Tin Giao Việc
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* Người giao việc */}
              <div className="space-y-1">
                <span className="text-slate-500 font-medium flex items-center space-x-1.5">
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  <span>Người giao việc:</span>
                </span>
                <p className="font-bold text-slate-900 pl-5">
                  {createdByNameDisplay}
                  {task.createdAt && (
                    <span className="text-slate-500 font-normal text-[11px] block">
                      Giao lúc: {new Date(task.createdAt).toLocaleString('vi-VN')}
                    </span>
                  )}
                </p>
              </div>

              {/* Nơi nhận báo cáo (Đồng nhận) */}
              <div className="space-y-1">
                <span className="text-slate-500 font-medium flex items-center space-x-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Nơi nhận báo cáo (Đồng nhận):</span>
                </span>
                <p className="font-bold text-amber-950 pl-5">
                  {reviewerDisplayNames}
                </p>
              </div>

              {/* Thành viên thực hiện */}
              <div className="space-y-1 sm:col-span-2">
                <span className="text-slate-500 font-medium flex items-center space-x-1.5">
                  <Users className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Thành viên thực hiện ({assignedDisplayNames.length} người):</span>
                </span>
                <div className="pl-5 pt-0.5 flex flex-wrap gap-1.5">
                  {assignedDisplayNames.map((name, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-slate-800 font-semibold text-xs shadow-2xs flex items-center space-x-1"
                    >
                      <span className="text-slate-500 text-[11px]">👤</span>
                      <span>{name}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Mốc thời gian hạn chót gọn gàng & phân tầng */}
              <div className="sm:col-span-2 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Thẻ 1: Hạn nộp báo cáo */}
                  <div className="bg-rose-50/70 border border-rose-200/90 rounded-xl p-3 flex items-center justify-between shadow-2xs">
                    <div className="space-y-0.5">
                      <span className="text-rose-900 font-bold text-xs flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Hạn nộp báo cáo</span>
                      </span>
                      <p className="text-[11px] text-rose-700/80">Thời hạn nộp kết quả nghiệm thu</p>
                    </div>
                    <div className="text-right pl-2 shrink-0">
                      <span className="text-base font-black text-rose-700 tracking-tight block">
                        {reportDeadlineClean.time}
                      </span>
                      <span className="text-xs font-semibold text-rose-950 block">
                        {reportDeadlineClean.date}
                      </span>
                    </div>
                  </div>

                  {/* Thẻ 2: Hạn hoàn thành công việc */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between shadow-2xs">
                    <div className="space-y-0.5">
                      <span className="text-slate-900 font-bold text-xs flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Hạn hoàn thành công việc</span>
                      </span>
                      <p className="text-[11px] text-slate-500">Thời hạn thi công & bàn giao</p>
                    </div>
                    <div className="text-right pl-2 shrink-0">
                      <span className="text-base font-black text-slate-900 tracking-tight block">
                        {dueDateClean.time}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 block">
                        {dueDateClean.date}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Cảnh báo quá hạn & Cơ chế Bỏ qua thông báo (quá hạn >= 30 ngày) */}
                {(() => {
                  const deadlineToCheck = task.reportDeadline ? new Date(task.reportDeadline) : (task.dueDate ? new Date(task.dueDate) : null);
                  const isTaskOverdue = deadlineToCheck && !isNaN(deadlineToCheck.getTime()) && Date.now() > deadlineToCheck.getTime() && task.status !== 'APPROVED';
                  if (!isTaskOverdue) return null;

                  const overdueDays = deadlineToCheck ? Math.floor((Date.now() - deadlineToCheck.getTime()) / (24 * 3600 * 1000)) : 0;
                  const canDismissOverdue = overdueDays >= 30 || !!task.isDismissedOverdue;

                  return (
                    <div className={`mt-2.5 rounded-xl p-3 border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 transition-all ${
                      task.isDismissedOverdue
                        ? 'bg-slate-100/90 border-slate-300 text-slate-700'
                        : 'bg-rose-50/90 border-rose-300 text-rose-900'
                    }`}>
                      <div className="flex items-center gap-2">
                        <span className="text-base shrink-0">{task.isDismissedOverdue ? '🔕' : '⚠️'}</span>
                        <div>
                          <p className="font-bold text-xs">
                            {task.isDismissedOverdue
                              ? `Đã tắt nhắc nhở công việc này (quá hạn ${Math.max(1, overdueDays)} ngày)`
                              : `Công việc này hiện đã quá hạn ${overdueDays > 0 ? `${overdueDays} ngày` : ''}!`}
                          </p>
                          <p className="text-[11px] opacity-85 leading-snug">
                            {task.isDismissedOverdue
                              ? `Đã bỏ qua thông báo bởi ${task.dismissedOverdueByName || 'Người dùng'} lúc ${task.dismissedOverdueAt ? new Date(task.dismissedOverdueAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date(task.dismissedOverdueAt).toLocaleDateString('vi-VN') : ''}.`
                              : canDismissOverdue
                              ? 'Hệ thống và Zalo Bot đang gửi thông báo nhắc nhở định kỳ. Công việc đã quá hạn trên 30 ngày, bạn có thể chọn bỏ qua để không bị làm phiền.'
                              : `Hệ thống và Zalo Bot đang gửi thông báo nhắc nhở định kỳ về công việc này. (Cơ chế bỏ qua thông báo chỉ xuất hiện khi công việc quá hạn từ 30 ngày trở lên — hiện đã quá hạn ${Math.max(0, overdueDays)} ngày).`}
                          </p>
                        </div>
                      </div>

                      {canDismissOverdue && (
                        <button
                          type="button"
                          onClick={() => toggleDismissOverdue(task.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 flex items-center gap-1.5 border shadow-2xs transition-all cursor-pointer ${
                            task.isDismissedOverdue
                              ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                              : 'bg-white hover:bg-rose-100 text-rose-700 border-rose-300'
                          }`}
                        >
                          {task.isDismissedOverdue ? (
                            <>
                              <Bell className="w-3.5 h-3.5 text-blue-600" />
                              <span>Bật lại thông báo</span>
                            </>
                          ) : (
                            <>
                              <BellOff className="w-3.5 h-3.5 text-rose-600" />
                              <span>Bỏ qua thông báo</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Mô tả / Yêu cầu ban đầu */}
            <div className="pt-2.5 border-t border-slate-200">
              <span className="text-slate-500 text-xs font-semibold block mb-1">
                Yêu cầu & Hướng dẫn thực hiện:
              </span>
              <div className="bg-white p-3 rounded-xl border border-slate-200/80 text-xs leading-relaxed text-slate-800 whitespace-pre-line font-medium shadow-2xs">
                {task.description || 'Không có mô tả chi tiết'}
              </div>
            </div>

            {/* Lịch sử gia hạn / chuyển giao nếu có */}
            {task.extensionHistory && task.extensionHistory.length > 0 && (
              <div className="pt-2.5 border-t border-slate-200 text-xs">
                <span className="font-bold text-amber-950 flex items-center gap-1.5 mb-2">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Lịch sử gia hạn & điều chỉnh ca:</span>
                </span>
                <div className="space-y-1.5">
                  {task.extensionHistory.map((ext, idx) => {
                    const extTime = formatCleanDateTime(ext.newDeadline);
                    const reasonClean = cleanReasonText(ext.reason);
                    return (
                      <div
                        key={idx}
                        className="bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2 text-[11px] text-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 shadow-2xs"
                      >
                        <div className="flex items-center space-x-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                          <span className="font-bold text-slate-900">
                            {getPersonalName(ext.extendedByName, true)}
                          </span>
                          <span className="text-slate-500">gia hạn đến:</span>
                          <span className="font-extrabold text-amber-950 bg-white px-2 py-0.5 rounded-md border border-amber-300 shadow-2xs font-mono text-xs">
                            {extTime.time} — {extTime.date}
                          </span>
                        </div>
                        {reasonClean && (
                          <div className="text-slate-600 pl-3.5 sm:pl-0">
                            <span className="text-slate-500">Lý do: </span>
                            <span className="font-semibold text-slate-800">{reasonClean}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ==================================================== */}
          {/* KHỐI 2: BÁO CÁO ĐÃ NỘP TRƯỚC ĐÓ (NẾU CÓ)             */}
          {/* ==================================================== */}
          {latestReport && (
            <div className="border border-blue-200 bg-blue-50/30 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                <span className="font-bold text-xs uppercase tracking-wider text-blue-900 flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  <span>Bản Báo Cáo Kết Quả Mới Nhất</span>
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {getPersonalName(latestReport.submittedByName, true)} &bull;{' '}
                  {new Date(latestReport.submittedAt).toLocaleTimeString('vi-VN')}{' '}
                  {new Date(latestReport.submittedAt).toLocaleDateString('vi-VN')}
                </span>
              </div>

              {/* Nội dung báo cáo */}
              <div className="bg-white rounded-xl p-3.5 border border-blue-100 shadow-2xs text-xs leading-relaxed text-slate-800">
                <p className="font-bold text-slate-900 mb-1">Nội dung báo cáo kết quả:</p>
                <p className="whitespace-pre-line text-slate-700">{latestReport.summary}</p>
                {latestReport.notes && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 text-slate-600">
                    <strong>Ghi chú / Đề xuất vật tư:</strong> {latestReport.notes}
                  </div>
                )}
              </div>

              {/* Hình ảnh & tài liệu nghiệm thu thực tế */}
              {latestReport.attachments && latestReport.attachments.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-slate-800 mb-2 flex items-center space-x-1">
                    <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                    <span>Hình ảnh & Tài liệu báo cáo ({latestReport.attachments.length}):</span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {latestReport.attachments.map((att) => {
                      const isImg = isImageAttachment(att);
                      return (
                        <div
                          key={att.id}
                          onClick={() => openOrDownloadAttachment(att)}
                          title={isImg ? 'Nhấn để phóng to ảnh' : `Nhấn để tải xuống ${att.name}`}
                          className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs hover:border-blue-400 transition-all cursor-pointer group"
                        >
                          {isImg ? (
                            <div className="relative aspect-video bg-slate-100 overflow-hidden">
                              <img
                                src={att.url}
                                alt={att.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                          ) : (
                            <div className="aspect-video bg-blue-50/70 flex flex-col items-center justify-center text-blue-700 gap-1 px-2">
                              <div className="flex items-center gap-1.5">
                                <FileText className="w-6 h-6 text-blue-600" />
                                <span className="text-[10px] font-extrabold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">
                                  {getFileExtLabel(att.name)}
                                </span>
                              </div>
                              <span className="text-[10px] font-semibold text-blue-600 flex items-center gap-0.5">
                                <Download className="w-3 h-3" />
                                Tải xuống
                              </span>
                            </div>
                          )}
                          <div className="p-1.5 text-left bg-slate-50/50">
                            <p className="text-[11px] font-semibold text-slate-800 truncate">{att.name}</p>
                            <p className="text-[9px] text-slate-500">{(att.size / 1024).toFixed(0)} KB</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Đã duyệt sơ bộ hiện trường bởi Giám Sát (chờ Cấp 1/2 chốt) */}
              {latestReport.leadStatus === 'LEAD_ACCEPTED' && latestReport.status !== 'ACCEPTED' && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-950 space-y-1">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                    <p>
                      Giám sát hiện trường <strong>{getPersonalName(latestReport.leadReviewedByName, true)}</strong> đã duyệt sơ bộ lúc{' '}
                      {latestReport.leadReviewedAt ? new Date(latestReport.leadReviewedAt).toLocaleString('vi-VN') : ''} —{' '}
                      <span className="font-bold text-indigo-700">Đang chờ Ban Quản Lý / Điều Phối nghiệm thu cuối.</span>
                    </p>
                  </div>
                  {latestReport.leadFeedback && (
                    <p className="pl-6 italic text-indigo-900">&ldquo;{latestReport.leadFeedback}&rdquo;</p>
                  )}
                </div>
              )}

              {/* Đã nghiệm thu hoàn tất */}
              {latestReport.reviewedAt && latestReport.status === 'ACCEPTED' && (
                <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-950 flex items-center space-x-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <p>
                    Đã nghiệm thu hoàn tất bởi <strong>{getPersonalName(latestReport.reviewedByName, true)}</strong> vào lúc{' '}
                    {new Date(latestReport.reviewedAt).toLocaleString('vi-VN')}
                  </p>
                </div>
              )}

              {/* Yêu cầu chỉnh sửa lại */}
              {latestReport.status === 'REVISION_NEEDED' && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-950 space-y-1">
                  <div className="flex items-center space-x-1.5 font-bold text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Lãnh đạo yêu cầu chỉnh sửa lại báo cáo:</span>
                  </div>
                  <p className="pl-5 italic text-rose-900">
                    &ldquo;{latestReport.managerFeedback || latestReport.leadFeedback || 'Cần kiểm tra và nộp lại báo cáo khắc phục.'}&rdquo;
                  </p>
                  <p className="pl-5 text-[10px] text-rose-600">
                    Vui lòng sử dụng bảng nộp báo cáo bên dưới để nộp bản khắc phục mới kèm ảnh.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ==================================================== */}
          {/* KHỐI TIẾN ĐỘ: NHẬT KÝ TIẾN ĐỘ TỪNG NGÀY KÈM ẢNH     */}
          {/* ==================================================== */}
          {task.progressUpdates && task.progressUpdates.length > 0 && (
            <div className="border border-indigo-200 bg-indigo-50/40 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-indigo-200/60">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-sm">
                      Nhật Ký Tiến Độ Thi Công ({task.progressUpdates.length} đợt cập nhật)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Tiến độ hiện tại: <span className="font-bold text-indigo-700">{task.progressPercent || 0}%</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {task.progressUpdates.map((up) => {
                  const dateStr = new Intl.DateTimeFormat('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                  }).format(new Date(up.updatedAt));

                  return (
                    <div key={up.id} className="bg-white rounded-xl p-3 border border-indigo-100 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-xs">
                          {up.updatedByName} ({up.percent}%)
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium">{dateStr}</span>
                      </div>
                      <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">{up.note}</p>

                      {up.attachments && up.attachments.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <p className="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center gap-1">
                            <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Ảnh & Tài liệu đính kèm ({up.attachments.length}):</span>
                          </p>
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {up.attachments.map((att) => {
                              const isImg = isImageAttachment(att);
                              return (
                                <div
                                  key={att.id}
                                  onClick={() => openOrDownloadAttachment(att)}
                                  title={isImg ? 'Nhấn để phóng to ảnh' : `Nhấn để tải xuống ${att.name}`}
                                  className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer hover:scale-105 transition-transform"
                                >
                                  {isImg ? (
                                    <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full bg-blue-50 flex flex-col items-center justify-center p-1.5 text-center">
                                      <FileText className="w-5 h-5 text-blue-600 mb-0.5" />
                                      <span className="text-[10px] font-semibold text-slate-700 truncate w-full">
                                        {att.name}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================================================== */}
          {/* KHỐI 3: BẢNG NỘP CÔNG VIỆC TRỰC TIẾP (TÍCH HỢP)     */}
          {/* ==================================================== */}
          {isAssigned && !isApproved && (
            <div className="border-2 border-blue-500/30 bg-gradient-to-br from-blue-50/50 via-white to-indigo-50/30 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-blue-200/60">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-sm">
                      {latestReport ? 'Nộp Bổ Sung / Cập Nhật Báo Cáo Công Việc' : 'Bảng Nộp Báo Cáo Kết Quả Công Việc'}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {currentUser.level === 'LEVEL_3_LEAD'
                        ? 'Khi Giám sát Cấp 3 nộp báo cáo, hệ thống tự động xác nhận đã sơ duyệt hiện trường và chuyển Cấp 1 & Cấp 2 duyệt chính thức'
                        : 'Điền tóm tắt kết quả và đính kèm ảnh hiện trường để gửi Ban Quản Lý nghiệm thu'}
                    </p>
                  </div>
                </div>

                {latestReport && (
                  <button
                    type="button"
                    onClick={() => setShowSubmissionForm(!showSubmissionForm)}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
                  >
                    <span>{showSubmissionForm ? 'Thu gọn' : 'Mở bảng nộp'}</span>
                    {showSubmissionForm ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>

              {submitSuccessMsg ? (
                <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl text-center space-y-1 animate-fade-in">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <p className="font-bold text-emerald-900 text-sm">Gửi báo cáo thành công!</p>
                  <p className="text-xs text-emerald-700">
                    Báo cáo đã được lưu và gửi thông báo đến Ban Quản Lý & Nhân Viên Điều Phối.
                  </p>
                </div>
              ) : (
                showSubmissionForm && (
                  <form onSubmit={handleSubmitReport} className="space-y-3.5">
                    {/* Tùy chọn loại báo cáo: Tiến độ hôm nay vs Hoàn thành (Dành cho việc nhiều ngày / Nhà thầu) */}
                    {((task.durationDays && task.durationDays > 1) || task.isContractor) && (
                      <div className="space-y-2.5">
                        <div className="bg-slate-100 p-1 rounded-xl flex items-center">
                          <button
                            type="button"
                            onClick={() => setReportType('PROGRESS')}
                            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                              reportType === 'PROGRESS'
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>⏳ Báo Cáo Tiến Độ Hôm Nay</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReportType('COMPLETION')}
                            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                              reportType === 'COMPLETION'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span>✅ Nghiệm Thu Hoàn Thành (100%)</span>
                          </button>
                        </div>

                        {reportType === 'PROGRESS' && (
                          <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-amber-950 uppercase tracking-wider">
                                Mức độ tiến độ hiện tại:
                              </label>
                              <span className="text-sm font-black text-amber-900 bg-white px-2 py-0.5 rounded-lg border border-amber-200 shadow-2xs">
                                {progressPercent}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min="5"
                              max="95"
                              step="5"
                              value={progressPercent}
                              onChange={(e) => setProgressPercent(parseInt(e.target.value, 10))}
                              className="w-full accent-amber-600 cursor-pointer"
                            />
                            <p className="text-[11px] text-amber-900 leading-relaxed font-medium">
                              💡 <strong>Tiếp tục thực hiện:</strong> Báo cáo này ghi nhận tiến độ trong ngày hôm nay kèm ảnh hiện trường, công việc vẫn sẽ tiếp tục ở trạng thái <em>Đang thực hiện</em> để làm tiếp vào ngày mai.
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tóm tắt kết quả */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        {reportType === 'PROGRESS'
                          ? 'Nội dung khối lượng đã làm hôm nay '
                          : 'Tóm tắt kết quả công việc đã hoàn thành '}
                        <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        required
                        rows={3}
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        placeholder={
                          reportType === 'PROGRESS'
                            ? 'Mô tả cụ thể hôm nay đã thi công/lắp đặt được những gì, các hạng mục đã hoàn thành trong ngày...'
                            : 'VD: Đã hoàn thành sửa chữa máy bơm, căn chỉnh áp lực nước và kiểm tra hoạt động ổn định...'
                        }
                        className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl p-3 focus:ring-2 focus:ring-blue-500 outline-none font-medium leading-relaxed bg-white shadow-2xs"
                      />
                    </div>

                    {/* Ghi chú thêm */}
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Ghi chú phát sinh / Đề xuất vật tư (Tùy chọn)
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ghi chú thêm về thiết bị hỏng cần thanh lý hoặc phụ tùng cần mua bổ sung..."
                        className="w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none font-medium bg-white shadow-2xs"
                      />
                    </div>

                    {/* Đính kèm ảnh, camera & tài liệu báo cáo */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Hình ảnh & Tài liệu báo cáo
                      </label>

                      {/* Hidden inputs */}
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                        onChange={(e) => {
                          handleFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => {
                          handleFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <input
                        ref={docInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                        onChange={(e) => {
                          handleFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />

                      {/* Ba nút chụp ảnh, tải ảnh & đính kèm tài liệu */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 font-bold text-xs shadow-2xs transition-all cursor-pointer active:scale-98"
                        >
                          <Camera className="w-4 h-4 text-blue-600 shrink-0" />
                          <span>Chụp ảnh hiện trường</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs shadow-2xs transition-all cursor-pointer active:scale-98"
                        >
                          <UploadCloud className="w-4 h-4 text-slate-600 shrink-0" />
                          <span>Tải ảnh từ máy</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => docInputRef.current?.click()}
                          className="flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 font-bold text-xs shadow-2xs transition-all cursor-pointer active:scale-98"
                        >
                          <Paperclip className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>Đính kèm tài liệu</span>
                        </button>
                      </div>

                      {isCompressing && (
                        <p className="text-xs text-blue-600 mt-2 flex items-center gap-1.5 animate-pulse font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Đang xử lý &amp; nén ảnh tự động chuẩn Web để gửi siêu nhanh...</span>
                        </p>
                      )}

                      {/* Preview ảnh & tài liệu đã chọn */}
                      {attachments.length > 0 && (
                        <div className="mt-3 space-y-2">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                            <span>Đã đính kèm ({attachments.length} tệp):</span>
                            {compressionStats && compressionStats.original > compressionStats.compressed && (
                              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                Tiết kiệm {Math.round((1 - compressionStats.compressed / compressionStats.original) * 100)}% dung lượng ảnh
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {attachments.map((att) => {
                              const isImg = isImageAttachment(att);
                              return (
                                <div key={att.id} className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100 group shadow-2xs">
                                  {isImg ? (
                                    <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full bg-blue-50/80 flex flex-col items-center justify-center p-2 text-center">
                                      <FileText className="w-6 h-6 text-blue-600 mb-1 shrink-0" />
                                      <span className="text-[9px] font-extrabold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded mb-1">
                                        {getFileExtLabel(att.name)}
                                      </span>
                                      <span className="text-[10px] font-semibold text-slate-800 line-clamp-2 break-all leading-tight">
                                        {att.name}
                                      </span>
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAttachment(att.id)}
                                    className="absolute top-1 right-1 p-1 bg-black/60 hover:bg-rose-600 text-white rounded-full transition-colors cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                  <div className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[9px] px-1 py-0.5 truncate text-center">
                                    {att.size >= 1024 * 1024
                                      ? `${(att.size / (1024 * 1024)).toFixed(1)} MB`
                                      : `${Math.max(1, Math.round(att.size / 1024))} KB`}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Nút gửi báo cáo */}
                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isSubmitting || isCompressing}
                        className={`w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-xl text-white font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed ${
                          reportType === 'PROGRESS'
                            ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 shadow-amber-500/25'
                            : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-500/25'
                        }`}
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {isSubmitting
                            ? 'Đang lưu báo cáo...'
                            : reportType === 'PROGRESS'
                            ? 'Lưu Tiến Độ & Ảnh Hiện Trường Hôm Nay'
                            : 'Gửi Báo Cáo Nghiệm Thu Hoàn Thành'}
                        </span>
                      </button>
                    </div>
                  </form>
                )
              )}
            </div>
          )}

          {/* ==================================================== */}
          {/* KHỐI 4: KHU VỰC PHÊ DUYỆT CỦA LÃNH ĐẠO (REVIEWER)    */}
          {/* ==================================================== */}
          {isReviewer && !isApproved && (task.status !== 'SUBMITTED' || !latestReport) && !isAssigned && (
            <div className="border border-slate-200 bg-slate-50 rounded-2xl p-4 text-xs text-slate-700 flex items-start space-x-2.5">
              <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-800">
                  {latestReport?.status === 'REVISION_NEEDED'
                    ? 'Đã yêu cầu nhân sự chỉnh sửa lại báo cáo.'
                    : 'Đang chờ nhân sự thực hiện nộp báo cáo nghiệm thu.'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Khung phê duyệt sẽ tự động hiển thị ngay sau khi nhân sự gửi báo cáo hoàn thành công việc.
                </p>
              </div>
            </div>
          )}

          {isReviewer && task.status === 'SUBMITTED' && latestReport && (
            currentUser.level === 'LEVEL_3_LEAD' &&
            latestReport.leadStatus === 'LEAD_ACCEPTED' ? (
              <div className="border border-indigo-200 bg-indigo-50/70 rounded-2xl p-4 text-xs text-indigo-950 flex items-center space-x-2.5">
                <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
                <div>
                  <p className="font-bold">Bạn đã duyệt sơ bộ hiện trường cho báo cáo này.</p>
                  <p className="text-[11px] text-indigo-800 mt-0.5">
                    Công việc đang chờ Ban Quản Lý (Cấp 1) hoặc Điều Phối (Cấp 2) nghiệm thu hoàn tất.
                  </p>
                </div>
              </div>
            ) : (
            <div className="border border-purple-200 bg-purple-50/40 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center space-x-2 pb-2 border-b border-purple-100">
                <ShieldCheck className="w-4 h-4 text-purple-700" />
                <h4 className="text-xs font-bold text-purple-950 uppercase tracking-wider">
                  Thẩm Quyền Phê Duyệt Của Lãnh Đạo
                </h4>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Ý kiến nhận xét & Chỉ đạo (Tùy chọn)
                </label>
                <input
                  type="text"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="VD: Nghiệm thu đạt, hồ sơ thiết bị đầy đủ / Cần chụp lại chi tiết phụ tùng..."
                  className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                />

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    onClick={() => handleReviewAction('REVISION_NEEDED')}
                    className="flex items-center justify-center space-x-1.5 py-3 px-4 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Yêu Cầu Sửa Lại</span>
                  </button>

                  <button
                    onClick={() => handleReviewAction('ACCEPTED')}
                    className="flex items-center justify-center space-x-1.5 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-500/20 transition-all cursor-pointer active:scale-98"
                  >
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {task.maintenanceMeta && !isLevel1Manager(currentUser)
                        ? 'Duyệt Sơ Bộ (Chờ Cấp 1 Chốt)'
                        : currentUser.level === 'LEVEL_3_LEAD'
                          ? 'Duyệt Sơ Bộ Hiện Trường'
                          : 'Phê Duyệt Nghiệm Thu (Đạt)'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
            )
          )}

        </div>

        {/* FOOTER ĐÓNG MODAL */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <p className="text-[11px] text-slate-500 font-medium">
            Hồ sơ chi tiết công việc • Đồng bộ tức thì
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>

      </div>

      {/* Full-Screen Image Lightbox Preview */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4 cursor-pointer animate-fade-in"
        >
          <img src={selectedImage} alt="Full view" className="max-w-full max-h-[90vh] object-contain rounded-xl" />
        </div>
      )}
    </div>
  );
}
