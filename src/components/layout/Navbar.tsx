'use client';

import React, { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { Task } from '@/types';
import {
  Bell,
  Shield,
  Calendar,
  CheckSquare,
  DownloadCloud,
  Users,
  UserCheck,
  ChevronDown,
  X,
  Plus,
  Sun,
  Clock,
  MessageSquare,
  Lock,
  LogOut,
  Phone,
  FolderKanban,
  Wrench,
  Sparkles,
  Package,
} from 'lucide-react';
import { NotificationDrawer } from '../notifications/NotificationDrawer';
import { BackupDrawer } from '../backup/BackupDrawer';
import { ZaloBotModal } from '../zalo/ZaloBotModal';
import { ChangePasswordModal } from '../auth/ChangePasswordModal';
import { PushNotificationCard } from '../notifications/PushNotificationCard';
import { getPersonalName } from '@/utils/nameHelper';
import { canAssignProject as checkCanAssignProject, canAssignAnyTask, canViewTask, canAccessAssetModule } from '@/utils/permissions';
import { getEventDiffDaysVn } from '@/utils/eventHelper';

interface NavbarProps {
  currentTab: 'tasks' | 'planning' | 'events' | 'maintenance' | 'assets' | 'schedule' | 'teams' | 'chat';
  setCurrentTab: (tab: 'tasks' | 'planning' | 'events' | 'maintenance' | 'assets' | 'schedule' | 'teams' | 'chat') => void;
  openCreateModal: (isDaily?: boolean) => void;
  onSelectTask?: (task: Task) => void;
}

export function Navbar({ currentTab, setCurrentTab, openCreateModal, onSelectTask }: NavbarProps) {
  const { currentUser, logout, mustChangePassword, impersonatedBy, stopImpersonation, users, teams, tasks, events, unreadCount, unreadMessagesCount } = useApp();
  const upcomingEventBadgeCount = events.filter((ev) => {
    if (ev.status === 'COMPLETED' || ev.status === 'CANCELLED') return false;
    const diff = getEventDiffDaysVn(ev.eventDate);
    return diff === 0 || diff === 1;
  }).length;
  const [showNotifs, setShowNotifs] = useState(false);
  const [showBackup, setShowBackup] = useState(false);

  // Tự động mở lại bảng Sao lưu Google Drive sau khi Google OAuth redirect về
  useEffect(() => {
    if (currentUser.role !== 'ADMIN' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('drive_connected') === 'true' || params.get('drive_error')) {
      setShowBackup(true);
    }
  }, [currentUser.role]);
  const [showZaloBot, setShowZaloBot] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  const userTeam = teams.find((t) => t.memberIds.includes(currentUser.id));

  const canAssign = canAssignAnyTask(currentUser);

  // Đếm chính xác số công việc đang thực hiện / chưa hoàn thành (status !== 'APPROVED') mà user được xem
  const todayTasksCount = tasks.filter(
    (t) => canViewTask(currentUser, t, users, teams) && t.status !== 'APPROVED'
  ).length;

  return (
    <>
      {impersonatedBy && (
        <div className="bg-amber-400 text-amber-950 border-b border-amber-500 px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs font-bold z-50 relative">
          <div className="flex items-center space-x-2 min-w-0">
            <span>🛡️</span>
            <span className="truncate">
              Đang truy cập hỗ trợ: <strong>{getPersonalName(currentUser.name, false)}</strong>
              {currentUser.employeeId ? ` (${currentUser.employeeId})` : ''} — Mật khẩu cá nhân được giữ nguyên
            </span>
          </div>
          <button
            type="button"
            onClick={stopImpersonation}
            className="shrink-0 bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 rounded-lg text-xs font-extrabold transition-colors cursor-pointer"
          >
            Quay lại Admin
          </button>
        </div>
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="w-full px-3 sm:px-6 lg:px-8 xl:px-10 h-14 sm:h-16 flex items-center justify-between">
          {/* Brand with Original Logo */}
          <div className="flex items-center space-x-2.5 shrink-0 select-none">
            <img
              src="/logo.png"
              alt="Logo Bộ Phận RM Song Be Golf Resort"
              className="h-10 sm:h-11 w-auto object-contain shrink-0"
            />
            <div className="flex flex-col justify-center min-w-0">
              <span className="font-extrabold text-slate-900 tracking-tight text-base sm:text-lg leading-tight whitespace-nowrap">
                Bộ Phận RM
              </span>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-none whitespace-nowrap mt-0.5">
                Hệ thống công việc
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs (Hidden on mobile) */}
          <nav className="hidden md:flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setCurrentTab('tasks')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === 'tasks' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="w-4 h-4 text-blue-600" />
              <span>Tất cả công việc</span>
              {todayTasksCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-blue-100 text-blue-800">
                  {todayTasksCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setCurrentTab('planning')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === 'planning' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Kế hoạch</span>
            </button>
            <button
              onClick={() => setCurrentTab('events')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === 'events' ? 'bg-white text-indigo-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>Sự kiện</span>
              {upcomingEventBadgeCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-800">
                  {upcomingEventBadgeCount}
                </span>
              )}
            </button>
            {canAssignAnyTask(currentUser) && (
              <button
                onClick={() => setCurrentTab('maintenance')}
                className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  currentTab === 'maintenance' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wrench className="w-4 h-4" />
                <span>Bảo trì năm</span>
              </button>
            )}
            {canAccessAssetModule(currentUser) && (
              <button
                onClick={() => setCurrentTab('assets')}
                className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  currentTab === 'assets' ? 'bg-white text-emerald-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Package className="w-4 h-4 text-emerald-600" />
                <span>Tài sản</span>
              </button>
            )}
            <button
              onClick={() => setCurrentTab('schedule')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === 'schedule' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Lịch Làm Việc</span>
            </button>
            <button
              onClick={() => setCurrentTab('chat')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all relative ${
                currentTab === 'chat' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Tin nhắn</span>
              {unreadMessagesCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center ml-0.5">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setCurrentTab('teams')}
              className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === 'teams' ? 'bg-white text-blue-600 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Danh sách nhân viên</span>
            </button>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center space-x-1 sm:space-x-2">
            {/* Notification Bell (Cả Mobile & Desktop) */}
            <button
              onClick={() => setShowNotifs(true)}
              className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 relative transition-colors"
              aria-label="Thông báo"
            >
              <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center animate-pulse">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Nút Cấu hình Zalo Bot - CHỈ hiển thị trên tài khoản Quản trị viên (ADMIN) */}
            {currentUser.role === 'ADMIN' && (
              <button
                onClick={() => setShowZaloBot(true)}
                title="Cấu hình Bot Zalo tự động nhắc việc (Chỉ Quản trị viên)"
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-blue-50 text-[#0068FF] hover:bg-blue-100 flex items-center space-x-1.5 font-bold text-xs transition-all border border-blue-200"
              >
                <span className="w-4 h-4 rounded-md bg-[#0068FF] text-white flex items-center justify-center font-black text-[10px]">
                  Z
                </span>
                <span className="hidden sm:inline text-xs font-bold">Bot Zalo</span>
              </button>
            )}

            {/* Nút sao lưu thủ công - CHỈ hiển thị trên tài khoản Quản trị viên (ADMIN) */}
            {currentUser.role === 'ADMIN' && (
              <button
                onClick={() => setShowBackup(true)}
                title="Sao lưu dự phòng & Quản lý dữ liệu hệ thống (Chỉ Quản trị viên)"
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-blue-600 relative transition-colors"
              >
                <DownloadCloud className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600" />
              </button>
            )}

            {/* User Account Pill / Button */}
            <button
              onClick={() => setShowUserModal(true)}
              className="flex items-center space-x-1.5 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 min-h-[38px] rounded-xl transition-all cursor-pointer border border-slate-200/70"
            >
              <span className="text-xs font-bold text-slate-900 truncate max-w-[160px] sm:max-w-[220px] flex items-center">
                {currentUser.employeeId && (
                  <span className="font-mono text-slate-600 mr-1.5 text-[11px] font-bold">[{currentUser.employeeId}]</span>
                )}
                <span>{getPersonalName(currentUser.name)}</span>
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (iOS/Android Native Feel - 5 Tabs) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-lg">
        <button
          onClick={() => setCurrentTab('tasks')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-h-[46px] transition-all relative ${
            currentTab === 'tasks' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CheckSquare className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight">Công việc</span>
          {todayTasksCount > 0 && (
            <span className="absolute top-0 right-3 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
              {todayTasksCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setCurrentTab('planning')}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 py-1 min-h-[46px] transition-all ${
            currentTab === 'planning' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calendar className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] leading-tight truncate">Kế hoạch</span>
        </button>

        <button
          onClick={() => setCurrentTab('events')}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 py-1 min-h-[46px] transition-all relative ${
            currentTab === 'events' ? 'text-indigo-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sparkles className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] leading-tight truncate">Sự kiện</span>
          {upcomingEventBadgeCount > 0 && (
            <span className="absolute top-0 right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
              {upcomingEventBadgeCount}
            </span>
          )}
        </button>

        {canAssignAnyTask(currentUser) && (
          <button
            onClick={() => setCurrentTab('maintenance')}
            className={`flex flex-col items-center justify-center flex-1 py-1 min-h-[46px] transition-all ${
              currentTab === 'maintenance' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wrench className="w-5 h-5 mb-0.5" />
            <span className="text-[11px] leading-tight">Bảo trì</span>
          </button>
        )}

        {canAccessAssetModule(currentUser) && (
          <button
            onClick={() => setCurrentTab('assets')}
            className={`flex flex-col items-center justify-center flex-1 min-w-0 py-1 min-h-[46px] transition-all ${
              currentTab === 'assets' ? 'text-emerald-700 font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] leading-tight truncate">Tài sản</span>
          </button>
        )}

        <button
          onClick={() => setCurrentTab('schedule')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-h-[46px] transition-all ${
            currentTab === 'schedule' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Clock className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight">Lịch ca</span>
        </button>

        <button
          onClick={() => setCurrentTab('chat')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-h-[46px] transition-all relative ${
            currentTab === 'chat' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight">Tin nhắn</span>
          {unreadMessagesCount > 0 && (
            <span className="absolute top-0 right-3 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
              {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setCurrentTab('teams')}
          className={`flex flex-col items-center justify-center flex-1 py-1 min-h-[46px] transition-all ${
            currentTab === 'teams' ? 'text-blue-700 font-bold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight">Nhân viên</span>
        </button>
      </div>

      {/* Account Menu Modal / Bottom Sheet */}
      {showUserModal && (
        <div
          onClick={() => setShowUserModal(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Tài Khoản Cá Nhân</h3>
                <p className="text-xs text-slate-500">Thông tin đăng nhập và bảo mật tài khoản</p>
              </div>
              <button
                onClick={() => setShowUserModal(false)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Profile Card */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    <h4 className="font-extrabold text-base text-slate-900">{currentUser.name}</h4>
                    {currentUser.employeeId && (
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-800">
                        ID: {currentUser.employeeId}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                      currentUser.role === 'ADMIN'
                        ? 'bg-indigo-950 text-indigo-100 border-indigo-800'
                        : currentUser.level === 'LEVEL_1_MANAGER' || currentUser.role === 'MANAGER'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY'
                        ? 'bg-blue-100 text-blue-800 border-blue-300'
                        : currentUser.level === 'LEVEL_3_LEAD'
                        ? 'bg-purple-100 text-purple-800 border-purple-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {currentUser.role === 'ADMIN'
                      ? 'Quản Trị Viên'
                      : currentUser.level === 'LEVEL_1_MANAGER' || currentUser.role === 'MANAGER'
                      ? 'Cấp 1 • Quản Lý'
                      : currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY'
                      ? 'Cấp 2 • Nhân Viên Điều Phối'
                      : currentUser.level === 'LEVEL_3_LEAD'
                      ? 'Cấp 3 • Giám Sát'
                      : 'Cấp 4 • Nhân Viên'}
                  </span>
                </div>
              </div>

              {(userTeam || currentUser.phone) && (
                <div className="pt-2 border-t border-slate-200/70 flex flex-wrap gap-3 text-xs text-slate-600">
                  {userTeam && (
                    <span className="inline-flex items-center space-x-1.5 font-semibold">
                      <FolderKanban className="w-3.5 h-3.5 text-blue-600" />
                      <span>{userTeam.name}</span>
                    </span>
                  )}
                  {currentUser.phone && (
                    <span className="inline-flex items-center space-x-1.5 font-medium">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{currentUser.phone}</span>
                    </span>
                  )}
                </div>
              )}

              {mustChangePassword && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                  Bạn đang dùng mật khẩu mặc định <code className="font-mono font-bold">123456</code>. Vui lòng đổi mật khẩu riêng để bảo mật.
                </div>
              )}
            </div>

            {/* Mobile Push Notification Control */}
            <PushNotificationCard />

            {/* Account Actions */}
            <div className="space-y-2 pt-1">
              {!impersonatedBy && (
              <button
                onClick={() => {
                  setShowUserModal(false);
                  setShowChangePassword(true);
                }}
                className="w-full min-h-[46px] flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-left transition-all cursor-pointer"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">Đổi mật khẩu</p>
                    <p className="text-[11px] text-slate-500">Cập nhật mật khẩu đăng nhập riêng của bạn</p>
                  </div>
                </div>
              </button>
              )}

              <button
                onClick={async () => {
                  setShowUserModal(false);
                  await logout();
                }}
                className="w-full min-h-[46px] flex items-center justify-between px-4 py-3 rounded-xl border border-rose-200 bg-rose-50/60 hover:bg-rose-100/80 text-left transition-all cursor-pointer"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                    <LogOut className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-rose-700">Đăng xuất tài khoản</p>
                    <p className="text-[11px] text-rose-600/80">Thoát phiên làm việc hiện tại trên thiết bị này</p>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        isFirstTimePrompt={mustChangePassword}
      />

      {/* Notification Drawer */}
      <NotificationDrawer
        isOpen={showNotifs}
        onClose={() => setShowNotifs(false)}
        onSelectTask={onSelectTask}
        onNavigateTab={setCurrentTab}
      />

      {/* Backup Drawer */}
      <BackupDrawer isOpen={showBackup} onClose={() => setShowBackup(false)} />

      {/* Zalo Bot Modal */}
      <ZaloBotModal isOpen={showZaloBot} onClose={() => setShowZaloBot(false)} />
    </>
  );
}
