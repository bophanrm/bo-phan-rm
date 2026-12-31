'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { Task, SHIFTS_CONFIG, ShiftId } from '@/types';
import { Navbar } from '@/components/layout/Navbar';
import { CreateTaskModal } from '@/components/tasks/CreateTaskModal';
import { SubmitReportModal } from '@/components/tasks/SubmitReportModal';
import { ReviewReportModal } from '@/components/tasks/ReviewReportModal';
import { PlanningBoard } from '@/components/planning/PlanningBoard';
import { EventBoard } from '@/components/events/EventBoard';
import { ScheduleBoard } from '@/components/schedule/ScheduleBoard';
import { OvertimeModal } from '@/components/schedule/OvertimeModal';
import { TeamDirectory } from '@/components/teams/TeamDirectory';
import { DailyTracker } from '@/components/daily/DailyTracker';
import { MaintenanceBoard } from '@/components/maintenance/MaintenanceBoard';
import { AssetBoard } from '@/components/assets/AssetBoard';
import { ChatCenter } from '@/components/chat/ChatCenter';
import { LoginScreen } from '@/components/auth/LoginScreen';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { PushNotificationCard } from '@/components/notifications/PushNotificationCard';
import { getPushSupportState } from '@/lib/pushClient';
import { getPersonalName } from '@/utils/nameHelper';
import { formatLocalDate, hasOvertimeStarted } from '@/utils/shiftHelper';
import {
  canAssignProject as checkCanAssignProject,
  canViewTask,
  canReviewTask,
  canAssignAnyTask,
  canReviewReports,
  canApproveSchedule,
  canAccessAssetModule,
} from '@/utils/permissions';
import {
  PlusCircle,
  CheckCircle2,
  Clock,
  AlertCircle,
  Layers,
} from 'lucide-react';

export default function Home() {
  const {
    tasks,
    currentUser,
    authLoading,
    isAuthenticated,
    mustChangePassword,
    showPasswordPrompt,
    dismissPasswordPrompt,
    users,
    shifts,
    getShiftForUser,
    teams,
    shiftsConfig,
    scheduleApprovals,
    getScheduleApproval,
    overtimes,
  } = useApp();

  const [mounted, setMounted] = useState(false);
  const [currentTab, setCurrentTab] = useState<'tasks' | 'planning' | 'events' | 'maintenance' | 'assets' | 'schedule' | 'teams' | 'chat'>('tasks');
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [isHomeOvertimeOpen, setIsHomeOvertimeOpen] = useState(false);
  const [deepLinkAssetCode, setDeepLinkAssetCode] = useState<string | null>(null);
  const [eventTaskPrefill, setEventTaskPrefill] = useState<{
    eventId: string;
    eventTitle: string;
    initialTitle: string;
    initialDescription: string;
    initialDueDate: string;
    initialAssigneeIds?: string[];
  } | null>(null);
  const [assetTaskPrefill, setAssetTaskPrefill] = useState<{
    assetId: string;
    assetCode: string;
    assetName: string;
    initialTitle: string;
    initialDescription: string;
  } | null>(null);

  React.useEffect(() => {
    setMounted(true);
    try {
      const dismissed = sessionStorage.getItem('rm_push_prompt_dismissed') === '1';
      const state = getPushSupportState();
      if (!dismissed && (state === 'default' || state === 'ios-needs-install')) {
        setShowPushPrompt(true);
      }
    } catch {
      // ignore
    }
  }, []);

  // Modal States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreateDaily, setIsCreateDaily] = useState(true);
  const [createTaskDueDate, setCreateTaskDueDate] = useState<string | undefined>(undefined);
  const [reportTask, setReportTask] = useState<Task | null>(null);
  const [reviewTask, setReviewTask] = useState<Task | null>(null);

  // Mở trực tiếp hồ sơ thiết bị khi quét mã QR (/?assetCode=...) cho tài khoản được phép truy cập mục Tài sản
  React.useEffect(() => {
    if (!isAuthenticated || !canAccessAssetModule(currentUser)) return;
    const params = new URLSearchParams(window.location.search);
    const assetCodeParam = params.get('assetCode');
    if (assetCodeParam) {
      setDeepLinkAssetCode(assetCodeParam);
      setCurrentTab('assets');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [isAuthenticated, currentUser]);

  // Mở trực tiếp công việc khi người dùng bấm vào thông báo đẩy trên điện thoại
  React.useEffect(() => {
    if (!isAuthenticated || tasks.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const taskIdParam = params.get('taskId');
    if (taskIdParam) {
      const target = tasks.find((t) => t.id === taskIdParam);
      if (target) {
        setReviewTask(target);
      }
      window.history.replaceState({}, '', window.location.pathname);
    }

    if ('serviceWorker' in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'PUSH_NOTIFICATION_CLICK' && event.data?.taskId) {
          const target = tasks.find((t) => t.id === event.data.taskId);
          if (target) {
            setReviewTask(target);
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
  }, [isAuthenticated, tasks]);

  // Lọc chỉ những task mà currentUser có quyền thấy theo phân quyền:
  // - Cấp 4 chỉ thấy việc được giao cho mình
  // - Cấp 3 chỉ thấy việc hằng ngày của Cấp 4 để duyệt (và việc giao cho chính mình)
  // - Cấp 1 & 2 thấy tất cả
  const visibleTasks = tasks.filter((t) => canViewTask(currentUser, t, users));

  const canAssign = canAssignAnyTask(currentUser);
  const canReview = canReviewReports(currentUser);
  const canApproveSched = canApproveSchedule(currentUser);

  // Kiểm tra có đề xuất lịch làm việc nào đang chờ Cấp 1 phê duyệt không
  const pendingScheduleItem = canApproveSched
    ? Object.keys(scheduleApprovals)
        .map((mon) => getScheduleApproval(mon))
        .find((ap) => ap.status === 'PENDING_APPROVAL')
    : undefined;

  // Kiểm tra có lượt tăng ca (OT) nào nhân viên đã chốt giờ đang chờ Cấp 1 / Cấp 2 duyệt không
  const canReviewOt =
    currentUser.role !== 'ADMIN' &&
    (currentUser.level === 'LEVEL_1_MANAGER' ||
      currentUser.level === 'LEVEL_2_SECRETARY' ||
      currentUser.role === 'MANAGER' ||
      currentUser.role === 'SECRETARY');
  const pendingOvertimeItems = canReviewOt
    ? overtimes.filter((o) => o.status === 'PENDING_APPROVAL')
    : [];

  // Lấy thông tin ca làm việc hôm nay và ngày mai cho tất cả các cấp độ
  const today = new Date();
  const todayStr = formatLocalDate(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatLocalDate(tomorrow);

  // Lọc công việc TRONG NGÀY HÔM NAY để hiển thị trên 4 ô thống kê chính
  const todayVisibleTasks = visibleTasks.filter((t) => {
    const startStr = t.startDate ? formatLocalDate(new Date(t.startDate)) : '';
    const dueStr = t.reportDeadline
      ? formatLocalDate(new Date(t.reportDeadline))
      : t.dueDate
      ? formatLocalDate(new Date(t.dueDate))
      : startStr;
    const createdStr = t.createdAt ? formatLocalDate(new Date(t.createdAt)) : '';
    if (createdStr === todayStr || startStr === todayStr || dueStr === todayStr) return true;
    if (startStr && dueStr && startStr <= todayStr && todayStr <= dueStr) return true;
    return false;
  });

  // Thống kê TRONG NGÀY (4 ô chính)
  const totalTasks = todayVisibleTasks.length;
  const inProgressTasks = todayVisibleTasks.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'TODO' || t.status === 'REJECTED').length;
  const submittedTasks = todayVisibleTasks.filter(
    (t) => t.status === 'SUBMITTED' && canReviewTask(currentUser, t, users)
  ).length;
  const completedTasks = todayVisibleTasks.filter((t) => t.status === 'APPROVED').length;

  // Thống kê TOÀN BỘ CÔNG VIỆC (hiển thị ở tag riêng)
  const allTotalTasks = visibleTasks.length;
  const allInProgressTasks = visibleTasks.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'TODO' || t.status === 'REJECTED').length;
  const allSubmittedTasks = visibleTasks.filter(
    (t) => t.status === 'SUBMITTED' && canReviewTask(currentUser, t, users)
  ).length;
  const allCompletedTasks = visibleTasks.filter((t) => t.status === 'APPROVED').length;

  const todayShift = getShiftForUser
    ? getShiftForUser(currentUser.id, todayStr)
    : shifts.find((s) => s.userId === currentUser.id && s.date === todayStr);

  const tomorrowShift = getShiftForUser
    ? getShiftForUser(currentUser.id, tomorrowStr)
    : shifts.find((s) => s.userId === currentUser.id && s.date === tomorrowStr);

  const getShiftDisplay = (shift?: { shiftId: ShiftId; isHalfDay?: boolean } | null, date?: Date) => {
    const shiftId = shift?.shiftId;
    const isHalfDay = !!shift?.isHalfDay;
    const halfSuffix = isHalfDay ? ' (Nghỉ 1/2 ca)' : '';

    const customConfig = shiftsConfig?.find((s) => s.id === shiftId);
    if (customConfig) {
      return {
        name: `${customConfig.name}${halfSuffix}`,
        time: customConfig.hasNoTime ? '' : customConfig.timeRange,
        isOff: shiftId === 'OFF' || Boolean(customConfig.hasNoTime),
      };
    }
    if (shiftId && SHIFTS_CONFIG[shiftId]) {
      const config = SHIFTS_CONFIG[shiftId];
      return {
        name: `${config.name}${halfSuffix}`,
        time: config.hasNoTime ? '' : config.timeRange,
        isOff: shiftId === 'OFF' || Boolean(config.hasNoTime),
      };
    }
    const isSunday = date ? date.getDay() === 0 : false;
    if (isSunday) {
      return {
        name: 'Nghỉ Ca',
        time: 'Chủ nhật',
        isOff: true,
      };
    }
    return {
      name: `Ca Hành Chính${halfSuffix}`,
      time: '7h30 - 16h',
      isOff: false,
    };
  };

  const todayShiftInfo = getShiftDisplay(todayShift, today);
  const tomorrowShiftInfo = getShiftDisplay(tomorrowShift, tomorrow);

  const todayOts = overtimes.filter((o) => o.userId === currentUser.id && o.date === todayStr);
  const tomorrowOts = overtimes.filter((o) => o.userId === currentUser.id && o.date === tomorrowStr);

  const formatShiftOtBadge = (ot: (typeof overtimes)[number]) => {
    if (ot.status === 'APPROVED') {
      return `✓ OT ${ot.startTime}-${ot.endTime || ''} (${ot.calculatedHours ?? 0}h)`;
    }
    if (ot.status === 'PENDING_APPROVAL') {
      return `🕒 OT ${ot.startTime}-${ot.endTime || ''} (Chờ duyệt)`;
    }
    if (hasOvertimeStarted(ot.date, ot.startTime)) {
      return `⏳ Đang OT từ ${ot.startTime}`;
    }
    return `⏱️ OT từ ${ot.startTime}`;
  };

  if (!mounted || authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Đang kiểm tra phiên đăng nhập...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className="min-h-screen">
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        openCreateModal={(isDaily) => {
          setIsCreateDaily(isDaily ?? true);
          setIsCreateOpen(true);
        }}
        onSelectTask={(task) => setReviewTask(task)}
      />

      <main className="w-full px-3 sm:px-6 lg:px-8 xl:px-10 pt-4 sm:pt-6 pb-24 sm:pb-12 space-y-4 sm:space-y-6">
        {showPushPrompt && (
          <PushNotificationCard
            compact
            onDismiss={() => {
              setShowPushPrompt(false);
              try {
                sessionStorage.setItem('rm_push_prompt_dismissed', '1');
              } catch {
                // ignore
              }
            }}
          />
        )}

        {pendingScheduleItem && currentTab !== 'schedule' && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-amber-950">
                {pendingScheduleItem.isRevision
                  ? 'Có đề xuất THAY ĐỔI Lịch Làm Việc đang chờ bạn phê duyệt'
                  : 'Có Lịch Làm Việc tuần mới đang chờ bạn phê duyệt'}
              </p>
              <p className="text-xs text-amber-900">
                Gửi bởi {pendingScheduleItem.submittedByName || 'Điều Phối Viên'} (tuần {pendingScheduleItem.mondayDate}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentTab('schedule')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              Mở Lịch Làm Việc để duyệt
            </button>
          </div>
        )}

        {pendingOvertimeItems.length > 0 && currentTab !== 'schedule' && (
          <div className="bg-purple-50 border border-purple-300 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-purple-950">
                ⏱️ Có {pendingOvertimeItems.length} lượt Tăng Ca (OT) nhân viên đã chốt giờ đang chờ duyệt
              </p>
              <p className="text-xs text-purple-900">
                Nhân sự:{' '}
                {Array.from(new Set(pendingOvertimeItems.map((o) => o.userName)))
                  .slice(0, 4)
                  .join(', ')}
                {new Set(pendingOvertimeItems.map((o) => o.userName)).size > 4 ? '...' : ''}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsHomeOvertimeOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              Mở Tăng Ca để duyệt
            </button>
          </div>
        )}

        {/* Welcome Banner & Role Card - Thiết kế cân đối thẩm mỹ */}
        <div className="relative overflow-hidden bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-xl shadow-blue-600/15 border border-blue-500/25 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          {/* Subtle background glow effect */}
          <div className="absolute -right-12 -bottom-12 w-64 h-64 bg-white/5 rounded-full blur-3xl pointer-events-none" />

          {/* Cột trái: Thông tin chức danh, lời chào và lịch ca */}
          <div className="relative z-10 flex-1 space-y-2.5">
            <div className="inline-flex items-center">
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-950/25 text-white backdrop-blur-md border border-white/25 shadow-xs">
                {currentUser.role === 'ADMIN'
                  ? '🛡️ Quản Trị Viên • Vận Hành Hệ Thống'
                  : currentUser.level === 'LEVEL_1_MANAGER' || currentUser.role === 'MANAGER'
                  ? '⭐ Cấp 1 • Quản Lý'
                  : currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY'
                  ? '📝 Cấp 2 • Nhân Viên Điều Phối'
                  : currentUser.level === 'LEVEL_3_LEAD'
                  ? '🔍 Cấp 3 • Giám Sát'
                  : '🔧 Cấp 4 • Nhân Viên'}
              </span>
            </div>

            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug text-white">
              {currentUser.role === 'ADMIN'
                ? 'Chào Quản Trị Viên, hệ thống đang vận hành ổn định!'
                : canReview && submittedTasks > 0
                ? `Chào ${getPersonalName(currentUser.name, false)}, có ${submittedTasks} báo cáo cần duyệt!`
                : `Chào ${getPersonalName(currentUser.name, false)}, chúc bạn một ngày làm việc hiệu quả!`}
            </h1>

            {/* Dòng ca hôm nay & ca ngày mai hoặc thông báo quyền cho Admin */}
            {currentUser.role === 'ADMIN' ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/20 text-white shadow-xs text-xs">
                <span className="font-semibold text-white/95">
                  &ldquo;Tài khoản này có đầy đủ mọi thẩm quyền cao nhất: thêm/sửa/xoá nhân viên, phân quyền 4 cấp bậc, tạo tổ/đội.&rdquo;
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/25 text-white shadow-xs">
                  <span className="text-white/90 font-medium">📍 Ca hôm nay:</span>
                  <span className={`font-bold ${todayShiftInfo.isOff ? 'text-amber-200' : 'text-emerald-200'}`}>
                    {todayShiftInfo.name}{todayShiftInfo.time ? ` (${todayShiftInfo.time})` : ''}
                  </span>
                  {todayOts.map((ot) => (
                    <span
                      key={ot.id}
                      className="px-2 py-0.5 rounded-lg bg-purple-500/80 text-white font-bold text-[11px] border border-purple-200/60"
                    >
                      {formatShiftOtBadge(ot)}
                    </span>
                  ))}
                </div>

                <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/25 backdrop-blur-md border border-white/20 text-white shadow-xs">
                  <span className="text-white/90 font-medium">🗓️ Ca ngày mai:</span>
                  <span className={`font-bold ${tomorrowShiftInfo.isOff ? 'text-amber-200' : 'text-emerald-200'}`}>
                    {tomorrowShiftInfo.name}{tomorrowShiftInfo.time ? ` (${tomorrowShiftInfo.time})` : ''}
                  </span>
                  {tomorrowOts.map((ot) => (
                    <span
                      key={ot.id}
                      className="px-2 py-0.5 rounded-lg bg-purple-500/80 text-white font-bold text-[11px] border border-purple-200/60"
                    >
                      {formatShiftOtBadge(ot)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Cột phải: Nút Giao Việc nổi bật, cân đối hoàn hảo trên Desktop và Mobile */}
          {canAssign && (
            <div className="relative z-10 flex items-center justify-end md:self-center shrink-0 pt-1 md:pt-0">
              <button
                onClick={() => {
                  setIsCreateDaily(true);
                  setIsCreateOpen(true);
                }}
                className="w-full sm:w-auto min-h-[44px] flex items-center justify-center space-x-2 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950 font-black text-xs sm:text-sm px-5 py-3 sm:px-6 sm:py-3.5 rounded-xl sm:rounded-2xl shadow-xl shadow-amber-500/25 border border-amber-200/90 active:scale-95 transition-all cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 sm:w-5 sm:h-5 text-slate-950 shrink-0" />
                <span className="tracking-wider uppercase font-black text-xs sm:text-sm">Giao việc</span>
              </button>
            </div>
          )}
        </div>

        {/* Bento KPI Summary Metrics */}
        {currentUser.role === 'ADMIN' ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-700 shrink-0">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Tổng nhân sự</p>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight tabular-nums">
                  {users.filter((u) => u.role !== 'ADMIN').length} người
                </h3>
              </div>
            </div>

            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-700 shrink-0">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Tổng tổ / đội</p>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight tabular-nums">{teams.length} tổ</h3>
              </div>
            </div>

            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700 shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Toàn bộ công việc</p>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight tabular-nums">{tasks.length}</h3>
              </div>
            </div>

            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Đã hoàn thành</p>
                <h3 className="text-lg sm:text-xl font-bold text-emerald-700 leading-tight tabular-nums">
                  {visibleTasks.filter((t) => t.status === 'APPROVED').length}
                </h3>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Tag riêng hiển thị Toàn bộ công việc */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="inline-flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-full px-3.5 py-1.5 shadow-2xs text-xs">
                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Toàn bộ công việc:</span>
                  <span className="font-extrabold text-slate-900 tabular-nums">{allTotalTasks}</span>
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-amber-700 font-semibold tabular-nums">{allInProgressTasks} đang làm</span>
                <span className="text-slate-300">•</span>
                <span className="text-rose-700 font-semibold tabular-nums">{allSubmittedTasks} chờ duyệt</span>
                <span className="text-slate-300">•</span>
                <span className="text-emerald-700 font-semibold tabular-nums">{allCompletedTasks} đã xong</span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Thống kê hôm nay ({today.toLocaleDateString('vi-VN')}):
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-700 shrink-0">
                  <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Việc hôm nay</p>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight tabular-nums">{totalTasks}</h3>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700 shrink-0">
                  <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Đang làm</p>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight tabular-nums">{inProgressTasks}</h3>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-700 shrink-0">
                  <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Chờ duyệt</p>
                  <h3 className="text-lg sm:text-xl font-bold text-rose-700 leading-tight tabular-nums">{submittedTasks}</h3>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-sm flex items-center space-x-3 sm:space-x-3.5">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-600 uppercase tracking-wider">Đã xong</p>
                  <h3 className="text-lg sm:text-xl font-bold text-emerald-700 leading-tight tabular-nums">{completedTasks}</h3>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Content Tabs Switcher */}
        {currentTab === 'tasks' ? (
          <DailyTracker
            onOpenReportModal={(t) => setReviewTask(t)}
            onOpenReviewModal={(t) => setReviewTask(t)}
            onEditTask={(t) => {
              setEditingTask(t);
              setIsCreateOpen(true);
            }}
          />
        ) : currentTab === 'planning' ? (
          <PlanningBoard
            onOpenCreateModal={(dateStr?: string) => {
              setIsCreateDaily(true);
              setCreateTaskDueDate(dateStr);
              setIsCreateOpen(true);
            }}
            onOpenReviewModal={(t) => setReviewTask(t)}
            onOpenReportModal={(t) => setReviewTask(t)}
          />
        ) : currentTab === 'events' ? (
          <EventBoard
            onOpenReviewModal={(t) => setReviewTask(t)}
            onOpenCreateEventTask={(prefill) => {
              setEditingTask(null);
              setIsCreateDaily(true);
              setCreateTaskDueDate(prefill.initialDueDate);
              setEventTaskPrefill(prefill);
              setIsCreateOpen(true);
            }}
          />
        ) : currentTab === 'maintenance' && canAssignAnyTask(currentUser) ? (
          <MaintenanceBoard onOpenReviewModal={(t) => setReviewTask(t)} />
        ) : currentTab === 'assets' && canAccessAssetModule(currentUser) ? (
          <AssetBoard
            initialAssetCode={deepLinkAssetCode}
            onConsumeInitialAssetCode={() => setDeepLinkAssetCode(null)}
            onOpenReviewModal={(t) => setReviewTask(t)}
            onOpenCreateAssetTask={(prefill) => {
              setEditingTask(null);
              setEventTaskPrefill(null);
              setIsCreateDaily(true);
              setCreateTaskDueDate(undefined);
              setAssetTaskPrefill(prefill);
              setIsCreateOpen(true);
            }}
          />
        ) : currentTab === 'schedule' ? (
          <ScheduleBoard />
        ) : currentTab === 'chat' ? (
          <ChatCenter onOpenTask={(t) => setReviewTask(t)} />
        ) : (
          <TeamDirectory />
        )}
      </main>

      {/* Modals */}
      <CreateTaskModal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setIsCreateDaily(true);
          setCreateTaskDueDate(undefined);
          setEventTaskPrefill(null);
          setAssetTaskPrefill(null);
          setEditingTask(null);
        }}
        initialIsDaily={isCreateDaily}
        initialDueDate={eventTaskPrefill?.initialDueDate ?? createTaskDueDate}
        initialAssigneeIds={eventTaskPrefill?.initialAssigneeIds}
        initialTitle={eventTaskPrefill?.initialTitle ?? assetTaskPrefill?.initialTitle}
        initialDescription={eventTaskPrefill?.initialDescription ?? assetTaskPrefill?.initialDescription}
        initialEventId={eventTaskPrefill?.eventId}
        initialEventTitle={eventTaskPrefill?.eventTitle}
        initialAssetId={assetTaskPrefill?.assetId}
        initialAssetCode={assetTaskPrefill?.assetCode}
        initialAssetName={assetTaskPrefill?.assetName}
        editingTask={editingTask}
      />
      <SubmitReportModal task={reportTask} isOpen={!!reportTask} onClose={() => setReportTask(null)} />
      <ReviewReportModal
        task={reviewTask}
        isOpen={!!reviewTask}
        onClose={() => setReviewTask(null)}
        onEditTask={(t) => {
          setEditingTask(t);
          setIsCreateOpen(true);
        }}
      />
      <ChangePasswordModal
        isOpen={showPasswordPrompt || mustChangePassword}
        onClose={dismissPasswordPrompt}
        isFirstTimePrompt
        forceChange={mustChangePassword}
      />
      <OvertimeModal
        isOpen={isHomeOvertimeOpen}
        onClose={() => setIsHomeOvertimeOpen(false)}
      />
    </div>
  );
}
