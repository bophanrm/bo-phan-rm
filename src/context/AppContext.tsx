'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  User,
  Task,
  TaskStatus,
  TaskReport,
  NotificationItem,
  TeamGroup,
  StaffLevel,
  UserPermissions,
  Role,
  WorkShiftAssignment,
  ShiftId,
  ShiftInfo,
  DEFAULT_SHIFTS,
  SHIFTS_CONFIG,
  WeekScheduleApproval,
  ScheduleApprovalStatus,
  TaskExtensionRequest,
  TaskExtensionHistoryItem,
  TaskProgressUpdate,
  ChatMessage,
  ChatChannelType,
  DeletedTaskLog,
  MaintenancePlanItem,
  MaintenanceWeekExecution,
  HalfDayPart,
  OvertimeAssignment,
  CalendarEvent,
  EventChecklistCheckStatus,
  EventChecklistTemplate,
  EventWorkTemplate,
  Attachment,
  Asset,
  AssetBranchConfigItem,
  AssetRepairLog,
  AssetSubComponent,
  LightingLampStatus,
  LightingLampType,
  LightingPole,
} from '@/types';
import { getPersonalName } from '@/utils/nameHelper';
import { calculateShiftTimes, resolveShiftsForAssignees, formatLocalDate, calcOvertimeHours, getVietnamNowParts } from '@/utils/shiftHelper';
import { mergeTaskSafely, offloadTaskAttachments, offloadAttachmentList, mergeNotificationsSafely } from '@/utils/taskMergeHelper';
import {
  canDeleteTask,
  canEditTask,
  isLevel1Manager,
  canManageEvents,
  canManageEventTemplates,
  canManageEventWorkTemplates,
  canDispatchEventTaskAndOt,
  canToggleEventChecklist,
  canToggleEventWorkItem,
  canManageAssets,
  canAddAssetRepairLog,
  canDeleteAssetRepairLog,
} from '@/utils/permissions';
import {
  getEventDiffDaysVn,
  getVnMinutesOfDay,
  formatVnDateShort,
  resolveEventOvertimeStaffIds,
} from '@/utils/eventHelper';
import {
  ASSET_BRANCH_META,
  buildInternalCodeFromName,
  getEffectiveBranchList,
  getEffectiveBranchMeta,
  normalizeAssetCode,
  parseWarehouseCodes,
  syncPoleLampStatuses,
  syncPoleLampTypes,
  formatLightingSubLocation,
} from '@/utils/assetHelper';
import { canUserAccessMessage } from '@/lib/chatPermissions';
import { supabase } from '@/lib/supabase';
import { INITIAL_TEAMS, INITIAL_USERS } from '@/data/seedData';
import { INITIAL_MAINTENANCE_ITEMS } from '@/data/maintenancePlanSeed';
import { DEFAULT_PUMP_STATION_ASSETS, INITIAL_ASSETS } from '@/data/assetSeedData';
import { FREQUENCY_META, getYearWeeks } from '@/utils/maintenanceHelper';
export { INITIAL_TEAMS, INITIAL_USERS };
import {
  registerServiceWorker,
  syncExistingPushSubscription,
  unregisterDevicePushOnLogout,
  setAppIconBadge,
} from '@/lib/pushClient';
import {
  notifyNewTaskToZalo,
  notifyDailyShiftReminderToZalo,
  notifyProjectDeadlineReminderToZalo,
  notifyReportSubmittedToZalo,
  notifyLeadApprovedReportToZalo,
  notifyExtensionRequestToZalo,
  notifyExtensionDecisionToZalo,
  notifyOvertimeAssignedToZalo,
  notifyOvertimeDecisionToZalo,
  notifyScheduleChangedDirectToZalo,
  sendZaloMessage,
  hasSubmittedOrApprovedCompletionReport,
  shouldSkipProjectZaloReminder,
} from '@/utils/zaloHelper';

const INITIAL_TASKS: Task[] = [];

const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export function generateInitialShifts(usersList: User[]): WorkShiftAssignment[] {
  const result: WorkShiftAssignment[] = [];
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0 is Sun, 1 is Mon...
  const distanceToMonday = (dayOfWeek + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - distanceToMonday);
  monday.setHours(0, 0, 0, 0);

  const staffUsers = usersList.filter((u) => u.role !== 'ADMIN');

  // Chỉ tạo lịch phân ca sẵn: các tuần quá khứ (-2, -1) và tuần hiện tại (0)
  // Tuyệt đối không tự động sinh lịch cho tuần sau (tuần sau chỉ có lịch khi điều phối viên lập vào thứ 6)
  for (let weekOffset = -2; weekOffset <= 0; weekOffset++) {
    const weekMonday = new Date(monday);
    weekMonday.setDate(monday.getDate() + weekOffset * 7);

    for (let d = 0; d < 7; d++) {
      const currentDay = new Date(weekMonday);
      currentDay.setDate(weekMonday.getDate() + d);
      const dateStr = formatLocalDate(currentDay);

      staffUsers.forEach((user, idx) => {
        const isSunday = d === 6;
        let shiftId: ShiftId;

        // Cấp 1 (Quản lý) và Cấp 2 (Điều phối) mặc định làm Ca Hành Chính (7h30 - 16h), Chủ Nhật nghỉ
        if (
          user.level === 'LEVEL_1_MANAGER' ||
          user.role === 'MANAGER' ||
          user.level === 'LEVEL_2_SECRETARY' ||
          user.role === 'SECRETARY'
        ) {
          shiftId = isSunday ? 'OFF' : 'HANH_CHINH';
        } else if (isSunday) {
          shiftId = (idx + weekOffset) % 3 === 0 ? 'CA_1' : (idx + weekOffset) % 3 === 1 ? 'CA_2' : 'OFF';
        } else {
          // 4 ca chính quy theo yêu cầu: Ca Hành Chính: 7h30 - 16h, Ca 1: 6h - 14h, Ca 2: 14h - 22h, Ca 3: 22h - 6h
          const shiftIdx = (idx * 2 + d + (weekOffset + 2)) % 4;
          shiftId = shiftIdx === 0 ? 'CA_1' : shiftIdx === 1 ? 'HANH_CHINH' : shiftIdx === 2 ? 'CA_2' : 'CA_3';
        }

        result.push({
          id: `shift-${user.id}-${dateStr}`,
          userId: user.id,
          userName: user.name,
          date: dateStr,
          shiftId,
          note: shiftId === 'CA_3' ? 'Trực đêm giám sát máy chủ & sự cố' : undefined,
          assignedBy: 'user-admin',
          updatedAt: new Date().toISOString(),
        });
      });
    }
  }

  return result;
}

interface AppContextType {
  currentUser: User;
  setCurrentUser: (user: User) => void;
  authLoading: boolean;
  isAuthenticated: boolean;
  mustChangePassword: boolean;
  impersonatedBy: string | null;
  impersonateUser: (targetUserId: string) => Promise<{ success: boolean; error?: string }>;
  stopImpersonation: () => Promise<void>;
  showPasswordPrompt: boolean;
  dismissPasswordPrompt: () => void;
  markPasswordChanged: () => void;
  login: (employeeId: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  users: User[];
  teams: TeamGroup[];
  tasks: Task[];
  deletedTasks: DeletedTaskLog[];
  notifications: NotificationItem[];
  shifts: WorkShiftAssignment[];
  createTask: (task: Omit<Task, 'id' | 'createdAt' | 'status' | 'reports'>) => Task;
  editTask: (taskId: string, updates: Partial<Task>) => void;
  deleteTask: (taskId: string, reason: string) => void;
  delegateTaskToStaff: (taskId: string, staffIds: string[], includeSelf: boolean) => void;
  submitReport: (taskId: string, report: Omit<TaskReport, 'id' | 'submittedAt' | 'status'>) => void;
  updateTaskProgress: (
    taskId: string,
    progressData: {
      percent: number;
      note: string;
      attachments?: any[];
    }
  ) => void;
  reviewReport: (taskId: string, reportId: string, status: 'ACCEPTED' | 'REVISION_NEEDED', feedback?: string) => void;
  extendTaskDeadline: (taskId: string, newDeadlineIso: string, reason?: string, newAssigneeId?: string) => void;
  requestTaskExtension: (taskId: string, requestedNewDeadline: string, reason: string, suggestedAssigneeId?: string) => void;
  approveTaskExtension: (taskId: string, approvedDeadline: string, replacementAssigneeId?: string, feedback?: string) => void;
  rejectTaskExtension: (taskId: string, feedback: string) => void;
  rolloverTaskToTomorrow: (taskId: string) => void;
  toggleDismissOverdue: (taskId: string, reason?: string) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  updateUserPermissions: (
    userId: string,
    role: Role,
    level: StaffLevel,
    permissions: UserPermissions,
    department?: string,
    name?: string,
    phone?: string,
    email?: string
  ) => void;
  saveUser: (userData: Partial<User> & { id?: string }) => void;
  deleteUser: (userId: string) => void;
  saveTeam: (teamData: Omit<TeamGroup, 'id'> & { id?: string }) => void;
  deleteTeam: (teamId: string) => void;
  assignShift: (userId: string, date: string, shiftId: ShiftId, note?: string, isHalfDay?: boolean, halfDayPart?: HalfDayPart) => void;
  bulkAssignShifts: (userIds: string[], dates: string[], shiftId: ShiftId, note?: string) => void;
  saveFullWeekSchedule: (assignments: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[]) => void;
  getShiftForUser: (userId: string, date: string) => WorkShiftAssignment | undefined;
  scheduleApprovals: Record<string, WeekScheduleApproval>;
  getScheduleApproval: (mondayDate: string) => WeekScheduleApproval;
  submitScheduleForApproval: (
    mondayDate: string,
    notes?: string,
    pendingAssignments?: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[],
    isRevision?: boolean
  ) => void;
  approveSchedule: (
    mondayDate: string,
    directRevisionAssignments?: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[]
  ) => void;
  rejectSchedule: (mondayDate: string, feedback?: string) => void;
  unreadCount: number;
  messages: ChatMessage[];
  sendMessage: (data: {
    channelType: ChatChannelType;
    channelId: string;
    recipientId?: string;
    content: string;
    imageUrl?: string;
    taskId?: string;
    taskTitle?: string;
    replyTo?: ChatMessage['replyTo'];
    mentions?: string[];
  }) => void;
  markChannelAsRead: (channelId: string) => void;
  reactMessage: (messageId: string, emoji: string) => void;
  editMessage: (messageId: string, content: string) => void;
  recallMessage: (messageId: string) => void;
  pinMessage: (messageId: string) => void;
  unreadMessagesCount: number;
  shiftsConfig: ShiftInfo[];
  shiftsConfigMap: Record<string, ShiftInfo>;
  saveShiftConfig: (shift: ShiftInfo) => void;
  deleteShiftConfig: (shiftId: string) => void;
  resetShiftsConfig: () => void;
  importBackup: (backupData: any) => boolean;
  syncFromCloud: () => Promise<void>;
  maintenanceItems: MaintenancePlanItem[];
  maintenanceExecutions: MaintenanceWeekExecution[];
  saveMaintenanceItem: (item: Partial<MaintenancePlanItem> & { id?: string }) => void;
  deleteMaintenanceItem: (itemId: string) => void;
  dispatchMaintenanceTask: (params: {
    itemId: string;
    year: number;
    week: number;
    assigneeIds: string[];
    leadId?: string;
    dueDateStr?: string;
  }) => void;
  deferMaintenanceWeek: (params: {
    itemId: string;
    year: number;
    week: number;
    targetWeek: number;
    targetYear: number;
    reason: string;
  }) => void;
  markMaintenanceDone: (params: {
    itemId: string;
    year: number;
    week: number;
    note?: string;
  }) => void;
  overtimes: OvertimeAssignment[];
  assignOvertime: (params: {
    userId: string;
    date: string;
    startTime: string;
    reason: string;
  }) => void;
  submitOvertimeEnd: (params: {
    overtimeId: string;
    startTime?: string;
    endTime: string;
    submitNote?: string;
  }) => void;
  reviewOvertime: (params: {
    overtimeId: string;
    status: 'APPROVED' | 'REJECTED';
    startTime?: string;
    endTime?: string;
    feedback?: string;
  }) => void;
  deleteOvertime: (overtimeId: string) => void;
  events: CalendarEvent[];
  eventTemplates: EventChecklistTemplate[];
  eventWorkTemplates: EventWorkTemplate[];
  saveEvent: (eventData: Partial<CalendarEvent> & { id?: string; title: string; location: CalendarEvent['location']; eventDate: string }) => CalendarEvent | null;
  deleteEvent: (eventId: string) => void;
  toggleEventWorkItem: (eventId: string, itemId: string) => void;
  toggleEventChecklistItem: (eventId: string, itemId: string) => void;
  updateEventChecklistItem: (
    eventId: string,
    itemId: string,
    payload: {
      checkStatus?: EventChecklistCheckStatus;
      note?: string;
      attachments?: Attachment[];
    }
  ) => Promise<void>;
  saveEventTemplate: (tplData: Partial<EventChecklistTemplate> & { id?: string; name: string; items: string[] }) => EventChecklistTemplate | null;
  deleteEventTemplate: (templateId: string) => void;
  saveEventWorkTemplate: (tplData: Partial<EventWorkTemplate> & { id?: string; name: string; items: string[] }) => EventWorkTemplate | null;
  deleteEventWorkTemplate: (templateId: string) => void;
  assets: Asset[];
  assetRepairLogs: AssetRepairLog[];
  saveAsset: (
    assetData: Partial<Asset> & { id?: string; code?: string; name: string; branch: Asset['branch']; location: string }
  ) => Promise<{ ok: boolean; asset?: Asset; error?: string }>;
  bulkImportAssets: (
    incoming: Array<Partial<Asset> & { code: string; name: string; branch: Asset['branch']; location: string }>,
    mode?: 'MERGE' | 'REPLACE'
  ) => { added: number; updated: number; skipped: number };
  deleteAsset: (assetId: string) => void;
  updateAssetLightingPoles: (assetId: string, poles: LightingPole[]) => Promise<void>;
  updateAssetSubComponents: (assetId: string, components: AssetSubComponent[]) => void;
  saveAssetRepairLog: (
    logData: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextOperatingStatus?: Asset['operatingStatus'];
      nextLampStatus?: LightingLampStatus;
      nextLampType?: LightingLampType;
      nextComponentStatus?: Asset['operatingStatus'];
    }
  ) => Promise<AssetRepairLog | null>;
  deleteAssetRepairLog: (logId: string) => void;
  assetBranchConfig: AssetBranchConfigItem[];
  addAssetBranch: (params: {
    name: string;
    prefixHint?: string;
    defaultLocation?: string;
  }) => AssetBranchConfigItem | null;
  renameAssetBranch: (branchId: string, newName: string) => void;
  deleteAssetBranch: (branchId: string) => void;
  addBranchLocation: (branchId: string, locationName: string) => void;
  renameBranchLocation: (branchId: string, oldLocation: string, newLocation: string) => void;
  deleteBranchLocation: (branchId: string, locationName: string) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  TASKS: 'bophanrm_tasks_v5',
  NOTIFS: 'bophanrm_notifs_v5',
  USERS: 'bophanrm_users_v5',
  TEAMS: 'bophanrm_teams_v5',
  SHIFTS: 'bophanrm_shifts_v5',
  APPROVALS: 'bophanrm_schedule_approvals_v5',
  SHIFTS_CONFIG: 'bophanrm_shifts_config',
  MESSAGES: 'bophanrm_messages_v5',
  DELETED_TASKS: 'bophanrm_deleted_tasks_v1',
  MAINT_ITEMS: 'bophanrm_maint_items_v1',
  MAINT_EXECS: 'bophanrm_maint_exec_v1',
  OVERTIMES: 'bophanrm_overtimes_v1',
  EVENTS: 'bophanrm_events_v1',
  EVENT_TEMPLATES: 'bophanrm_event_templates_v1',
  EVENT_WORK_TEMPLATES: 'bophanrm_event_work_templates_v1',
  ASSETS: 'bophanrm_assets_v1',
  ASSET_REPAIR_LOGS: 'bophanrm_asset_repair_logs_v1',
  ASSET_BRANCH_CONFIG: 'bophanrm_asset_branch_config_v1',
  PENDING_TASK_MUTATIONS: 'bophanrm_pending_task_mutations_v1',
};

type PendingTaskMutation =
  | { action: 'upsert'; task: Task; queuedAt: string }
  | { action: 'delete'; taskId: string; queuedAt: string };

function readPendingTaskMutations(): PendingTaskMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PENDING_TASK_MUTATIONS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingTaskMutations(list: PendingTaskMutation[]) {
  if (typeof window === 'undefined') return;
  try {
    if (list.length === 0) {
      localStorage.removeItem(STORAGE_KEYS.PENDING_TASK_MUTATIONS);
    } else {
      localStorage.setItem(STORAGE_KEYS.PENDING_TASK_MUTATIONS, JSON.stringify(list));
    }
  } catch {
    // ignore
  }
}

function enqueuePendingTaskMutation(mut: PendingTaskMutation) {
  const current = readPendingTaskMutations();
  const targetId = mut.action === 'upsert' ? mut.task.id : mut.taskId;
  const filtered = current.filter((m) => (m.action === 'upsert' ? m.task.id : m.taskId) !== targetId);
  writePendingTaskMutations([...filtered, mut]);
}

function removePendingTaskMutationsByIds(targetIds: string[]) {
  if (targetIds.length === 0) return;
  const idSet = new Set(targetIds);
  const current = readPendingTaskMutations();
  const next = current.filter((m) => !idSet.has(m.action === 'upsert' ? m.task.id : m.taskId));
  if (next.length !== current.length) {
    writePendingTaskMutations(next);
  }
}

function applyPendingTaskMutations(
  cloudTasks: Task[],
  inMemoryMutations: PendingTaskMutation[] = []
): Task[] {
  const diskPending = readPendingTaskMutations();
  const combinedMap = new Map<string, PendingTaskMutation>();
  for (const mut of [...diskPending, ...inMemoryMutations]) {
    const id = mut.action === 'upsert' ? mut.task.id : mut.taskId;
    combinedMap.set(id, mut);
  }
  if (combinedMap.size === 0) return cloudTasks;

  let next = [...cloudTasks];
  for (const mut of combinedMap.values()) {
    if (mut.action === 'delete') {
      next = next.filter((t) => t.id !== mut.taskId);
    } else {
      const idx = next.findIndex((t) => t.id === mut.task.id);
      if (idx === -1) next.unshift(mut.task);
      else next[idx] = mergeTaskSafely(next[idx], mut.task);
    }
  }
  return next;
}

const getStoredItem = (newKey: string, legacyKey: string) => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(newKey) || localStorage.getItem(legacyKey);
};

function safeLocalStorageSet(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // Purge legacy taskmaster_* keys to free browser localStorage quota and retry once
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('taskmaster_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(key, value);
      return true;
    } catch (err) {
      console.warn(`localStorage quota exceeded for "${key}", using in-memory & cloud storage:`, err);
      return false;
    }
  }
}

function saveTasksToLocalCache(tasksList: Task[]) {
  if (safeLocalStorageSet(STORAGE_KEYS.TASKS, JSON.stringify(tasksList))) {
    return;
  }
  const stripHeavyUrl = (url: string) =>
    url && url.startsWith('data:') && url.length > 32768 ? '' : url;
  const lightweight = tasksList.map((t) => ({
    ...t,
    reports: t.reports?.map((r) => ({
      ...r,
      attachments: r.attachments?.map((a) => ({ ...a, url: stripHeavyUrl(a.url) })),
    })),
    progressUpdates: t.progressUpdates?.map((p) => ({
      ...p,
      attachments: p.attachments?.map((a) => ({ ...a, url: stripHeavyUrl(a.url) })),
    })),
  }));
  safeLocalStorageSet(STORAGE_KEYS.TASKS, JSON.stringify(lightweight));
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<User[]>(INITIAL_USERS);
  const [teams, setTeams] = useState<TeamGroup[]>(INITIAL_TEAMS);
  const [currentUser, setCurrentUser] = useState<User>(INITIAL_USERS[0]);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [hasSyncedFromCloud, setHasSyncedFromCloud] = useState<boolean>(false);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [impersonatedBy, setImpersonatedBy] = useState<string | null>(null);
  const [showPasswordPrompt, setShowPasswordPrompt] = useState<boolean>(false);
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS);
  const [deletedTasks, setDeletedTasks] = useState<DeletedTaskLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [shifts, setShifts] = useState<WorkShiftAssignment[]>([]);
  const [shiftsConfig, setShiftsConfig] = useState<ShiftInfo[]>(DEFAULT_SHIFTS);
  const [scheduleApprovals, setScheduleApprovals] = useState<Record<string, WeekScheduleApproval>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [maintenanceItems, setMaintenanceItems] = useState<MaintenancePlanItem[]>(INITIAL_MAINTENANCE_ITEMS);
  const [maintenanceExecutions, setMaintenanceExecutions] = useState<MaintenanceWeekExecution[]>([]);
  const [overtimes, setOvertimes] = useState<OvertimeAssignment[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [eventTemplates, setEventTemplates] = useState<EventChecklistTemplate[]>([]);
  const [eventWorkTemplates, setEventWorkTemplates] = useState<EventWorkTemplate[]>([]);
  const [assets, setAssets] = useState<Asset[]>(INITIAL_ASSETS);
  const [assetRepairLogs, setAssetRepairLogs] = useState<AssetRepairLog[]>([]);
  const [assetBranchConfig, setAssetBranchConfig] = useState<AssetBranchConfigItem[]>([]);
  const knownNotifIdsRef = useRef<Set<string>>(new Set());

  const refreshSession = async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = await res.json();
      if (data?.authenticated && data.user) {
        setCurrentUser(data.user);
        setIsAuthenticated(true);
        setImpersonatedBy(data.impersonatedBy || null);
        const needsChange = Boolean(data.mustChangePassword) && !data.impersonatedBy;
        setMustChangePassword(needsChange);
        setShowPasswordPrompt(needsChange);
      } else {
        setIsAuthenticated(false);
        setImpersonatedBy(null);
        setMustChangePassword(false);
        setShowPasswordPrompt(false);
      }
    } catch (e) {
      console.warn('Session check failed:', e);
      setIsAuthenticated(false);
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    refreshSession();
  }, []);

  const login = async (employeeId: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId, password }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Đăng nhập thất bại.' };
      }
      setCurrentUser(data.user);
      setIsAuthenticated(true);
      setImpersonatedBy(null);
      const needsChange = Boolean(data.mustChangePassword);
      setMustChangePassword(needsChange);
      setShowPasswordPrompt(needsChange);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi kết nối máy chủ.' };
    }
  };

  const logout = async () => {
    try {
      await unregisterDevicePushOnLogout();
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.warn('Logout error:', e);
    } finally {
      setIsAuthenticated(false);
      setImpersonatedBy(null);
      setMustChangePassword(false);
      setShowPasswordPrompt(false);
    }
  };

  const impersonateUser = async (targetUserId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/auth/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.user) {
        return { success: false, error: data?.error || 'Không thể truy cập hỗ trợ tài khoản này.' };
      }
      setCurrentUser(data.user);
      setImpersonatedBy(data.impersonatedBy || null);
      setMustChangePassword(false);
      setShowPasswordPrompt(false);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi kết nối máy chủ.' };
    }
  };

  const stopImpersonation = async () => {
    try {
      const res = await fetch('/api/auth/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stop: true }),
      });
      const data = await res.json();
      if (res.ok && data?.success && data.user) {
        setCurrentUser(data.user);
        setImpersonatedBy(null);
        setMustChangePassword(false);
        setShowPasswordPrompt(false);
      }
    } catch (e) {
      console.warn('Stop impersonation error:', e);
    }
  };

  // Đăng ký Service Worker và đồng bộ Web Push subscription khi đã đăng nhập
  useEffect(() => {
    registerServiceWorker();
    if (isAuthenticated) {
      syncExistingPushSubscription();
    }
  }, [isAuthenticated, currentUser.id]);

  const dismissPasswordPrompt = () => {
    if (mustChangePassword) return;
    setShowPasswordPrompt(false);
  };

  const markPasswordChanged = () => {
    setMustChangePassword(false);
    setShowPasswordPrompt(false);
  };

  // Tự động đồng bộ thông tin currentUser nếu Quản trị viên cập nhật quyền/tên trên đám mây
  useEffect(() => {
    if (!isAuthenticated || users.length === 0) return;
    const latest = users.find((u) => u.id === currentUser.id);
    if (latest) {
      setCurrentUser((prev) => (JSON.stringify(prev) !== JSON.stringify(latest) ? latest : prev));
    } else {
      // Tài khoản đã bị xóa khỏi hệ thống -> tự động đăng xuất
      logout();
    }
  }, [users, isAuthenticated]);

  // Bảng tra cứu cấu hình ca làm việc
  const shiftsConfigMap: Record<string, ShiftInfo> = useMemo(() => {
    return shiftsConfig.reduce((acc, s) => {
      acc[s.id] = s;
      return acc;
    }, {} as Record<string, ShiftInfo>);
  }, [shiftsConfig]);

  // Helper tính ngày chuẩn theo múi giờ Việt Nam (YYYY-MM-DD)
  const getTodayDateString = (d: Date = new Date()): string => {
    return formatLocalDate(d);
  };

  // Helper tính thứ 2 của tuần theo múi giờ GMT+7 (Asia/Ho_Chi_Minh)
  const getMondayStr = (d: Date = new Date()): string => {
    const vn = getVietnamNowParts(d);
    const [y, m, dayNum] = vn.dateStr.split('-').map(Number);
    const utcNoon = new Date(Date.UTC(y, m - 1, dayNum, 12, 0, 0));
    const day = utcNoon.getUTCDay();
    const diff = (day + 6) % 7;
    utcNoon.setUTCDate(utcNoon.getUTCDate() - diff);
    return utcNoon.toISOString().slice(0, 10);
  };

  // Load from LocalStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      // Dọn dẹp dữ liệu mẫu cũ từ các phiên bản v1, v2, v3, v4
      [
        'taskmaster_tasks_v1', 'taskmaster_tasks_v2', 'taskmaster_tasks_v3', 'taskmaster_tasks_v4',
        'taskmaster_notifs_v1', 'taskmaster_notifs_v2', 'taskmaster_notifs_v3', 'taskmaster_notifs_v4',
        'taskmaster_users_v1', 'taskmaster_users_v2', 'taskmaster_users_v3', 'taskmaster_users_v4',
        'taskmaster_teams_v1', 'taskmaster_teams_v2', 'taskmaster_teams_v3', 'taskmaster_teams_v4',
        'taskmaster_shifts_v1', 'taskmaster_schedule_approvals_v1'
      ].forEach((key) => localStorage.removeItem(key));

      const savedTasks = getStoredItem(STORAGE_KEYS.TASKS, 'taskmaster_tasks_v5');
      const savedNotifs = getStoredItem(STORAGE_KEYS.NOTIFS, 'taskmaster_notifs_v5');
      const savedUsers = getStoredItem(STORAGE_KEYS.USERS, 'taskmaster_users_v5');
      const savedTeams = getStoredItem(STORAGE_KEYS.TEAMS, 'taskmaster_teams_v5');
      const savedShifts = getStoredItem(STORAGE_KEYS.SHIFTS, 'taskmaster_shifts_v5');
      const savedApprovals = getStoredItem(STORAGE_KEYS.APPROVALS, 'taskmaster_schedule_approvals_v5');

      const savedDeletedTasks = localStorage.getItem(STORAGE_KEYS.DELETED_TASKS);
      if (savedDeletedTasks) {
        try {
          setDeletedTasks(JSON.parse(savedDeletedTasks));
        } catch {}
      }

      const savedMaintItems = localStorage.getItem(STORAGE_KEYS.MAINT_ITEMS);
      if (savedMaintItems) {
        try {
          const parsed = JSON.parse(savedMaintItems);
          if (Array.isArray(parsed) && parsed.length > 0) setMaintenanceItems(parsed);
        } catch {}
      }
      const savedMaintExecs = localStorage.getItem(STORAGE_KEYS.MAINT_EXECS);
      if (savedMaintExecs) {
        try {
          const parsed = JSON.parse(savedMaintExecs);
          if (Array.isArray(parsed)) setMaintenanceExecutions(parsed);
        } catch {}
      }
      const savedOvertimes = localStorage.getItem(STORAGE_KEYS.OVERTIMES);
      if (savedOvertimes) {
        try {
          const parsed = JSON.parse(savedOvertimes);
          if (Array.isArray(parsed)) setOvertimes(parsed);
        } catch {}
      }

      if (savedTasks) {
        setTasks(JSON.parse(savedTasks));
      } else {
        setTasks(INITIAL_TASKS);
      }

      if (savedNotifs) {
        const parsedNotifs = JSON.parse(savedNotifs) as NotificationItem[];
        parsedNotifs.forEach((n) => knownNotifIdsRef.current.add(n.id));
        setNotifications(parsedNotifs);
      } else {
        setNotifications(INITIAL_NOTIFICATIONS);
      }

      if (savedUsers) {
        const parsedUsers = JSON.parse(savedUsers) as User[];
        // Tự động nâng cấp nếu người dùng trước đó chỉ tải bản trắng 1 tài khoản user-admin
        if (parsedUsers.length <= 1 && INITIAL_USERS.length > 1) {
          setUsers(INITIAL_USERS);
          safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(INITIAL_USERS));
        } else if (parsedUsers.length > 0) {
          // Chuẩn hóa và đồng bộ các thay đổi chức vụ/phân quyền chính thức từ INITIAL_USERS
          const normalizedUsers = parsedUsers.map((u) => {
            const official = INITIAL_USERS.find((initU) => initU.id === u.id);
            if (official && (u.level !== official.level || u.role !== official.role)) {
              return {
                ...u,
                role: official.role,
                level: official.level,
                permissions: official.permissions,
  };
            }
            if (u.id === 'user-admin' || u.role === 'ADMIN') {
              return {
                ...u,
                name: u.name === 'Quản Lý' ? 'Quản Trị Viên' : u.name,
                role: 'ADMIN' as const,
                level: undefined,
                permissions: {
                  canAssignTasks: false,
                  canAssignDailyTasks: false,
                  canReviewReports: false,
                  canManagePermissions: true,
                  canManageSchedule: false,
                },
  };
            }
            return u;
          });
          setUsers(normalizedUsers);
          safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(normalizedUsers));
        } else {
          setUsers(INITIAL_USERS);
        }
      } else {
        setUsers(INITIAL_USERS);
      }

      if (savedTeams) {
        const parsedTeams = JSON.parse(savedTeams) as TeamGroup[];
        if (parsedTeams.length === 0 && INITIAL_TEAMS.length > 0) {
          setTeams(INITIAL_TEAMS);
          safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(INITIAL_TEAMS));
        } else {
          // Đồng bộ nếu cơ cấu tổ đội chính thức có cập nhật thành viên
          const syncedTeams = parsedTeams.map((pt) => {
            const initT = INITIAL_TEAMS.find((it) => it.id === pt.id);
            if (initT) {
              return {
                ...pt,
                leaderId: initT.leaderId,
                memberIds: initT.memberIds,
  };
            }
            return pt;
          });
          setTeams(syncedTeams);
          safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(syncedTeams));
        }
      } else {
        setTeams(INITIAL_TEAMS);
      }

      if (savedShifts) {
        const parsedShifts = JSON.parse(savedShifts) as WorkShiftAssignment[];
        if (parsedShifts.length <= 5 && INITIAL_USERS.length > 1) {
          const initial = generateInitialShifts(INITIAL_USERS);
          setShifts(initial);
          safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(initial));
        } else {
          setShifts(parsedShifts);
        }
      } else {
        const initial = generateInitialShifts(INITIAL_USERS);
        setShifts(initial);
        safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(initial));
      }

      const savedShiftsConfig = getStoredItem(STORAGE_KEYS.SHIFTS_CONFIG, 'taskmaster_shifts_config');
      if (savedShiftsConfig) {
        try {
          let parsed = JSON.parse(savedShiftsConfig) as ShiftInfo[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            // Tách ca "Nghỉ Nửa Ngày" (OFF_HALF) khỏi danh sách ca chuẩn, chuyển thành quyền chọn riêng cho Cấp 2 khi sắp ca
            let hasThemeUpdate = false;
            if (parsed.some((s) => s.id === 'OFF_HALF')) {
              parsed = parsed.filter((s) => s.id !== 'OFF_HALF');
              hasThemeUpdate = true;
            }

            // Bổ sung Ca Buggy nếu chưa có
            if (!parsed.some((s) => s.id === 'CA_1794034335936')) {
              const buggyShift = DEFAULT_SHIFTS.find((s) => s.id === 'CA_1794034335936');
              if (buggyShift) {
                parsed.push(buggyShift);
                hasThemeUpdate = true;
              }
            }

            // Đồng bộ nâng cấp màu sắc tương phát cao và chế độ không ghi giờ cho các ca hệ thống mặc định
            DEFAULT_SHIFTS.forEach((defShift) => {
              const target = parsed.find((s) => s.id === defShift.id);
              if (target && target.isSystem) {
                // Cập nhật lại màu sắc tương phản cao và phân biệt rõ ràng
                if (
                  target.badge !== defShift.badge ||
                  target.dotColor !== defShift.dotColor ||
                  target.bgClass !== defShift.bgClass ||
                  target.textClass !== defShift.textClass
                ) {
                  target.badge = defShift.badge;
                  target.dotColor = defShift.dotColor;
                  target.bgClass = defShift.bgClass;
                  target.textClass = defShift.textClass;
                  target.borderClass = defShift.borderClass;
                  hasThemeUpdate = true;
                }

                // Cập nhật chế độ nghỉ không ghi thời gian nếu là OFF
                if (defShift.hasNoTime && target.hasNoTime !== true) {
                  target.hasNoTime = true;
                  target.startTime = undefined;
                  target.endTime = undefined;
                  target.timeRange = defShift.timeRange;
                  hasThemeUpdate = true;
                }
              }
            });

            if (hasThemeUpdate) {
              safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(parsed));
            }
            setShiftsConfig(parsed);
          }
        } catch (e) {
          console.error('Error loading shifts config:', e);
        }
      }

      // Schedule approvals initialization
      const currentMonday = getMondayStr(new Date());
      let parsedApprovals: Record<string, WeekScheduleApproval> = {};
      if (savedApprovals) {
        parsedApprovals = JSON.parse(savedApprovals);
      }
      if (!parsedApprovals[currentMonday]) {
        parsedApprovals[currentMonday] = {
          mondayDate: currentMonday,
          status: 'APPROVED',
          approvedBy: 'user-admin',
          approvedByName: 'Quản Lý',
          approvedAt: new Date().toISOString(),
          submittedBy: 'user-admin',
          submittedByName: 'Quản Lý',
          submittedAt: new Date().toISOString(),
  };
        safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(parsedApprovals));
      }
      setScheduleApprovals(parsedApprovals);

      // Load Messages
      const savedMessages = getStoredItem(STORAGE_KEYS.MESSAGES, 'taskmaster_messages_v5');
      if (savedMessages) {
        setMessages(JSON.parse(savedMessages));
      } else {
        const welcomeMsg: ChatMessage = {
          id: 'msg-welcome',
          senderId: 'user-admin',
          senderName: 'Quản Trị Viên',
          senderAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
          channelType: 'GENERAL',
          channelId: 'general',
          content: 'Chào mừng toàn thể nhân sự đến với hệ thống công việc Bộ Phận RM! Chúc mọi người một ngày làm việc an toàn, thuận lợi và hiệu quả.',
          createdAt: new Date().toISOString(),
          readBy: ['user-admin'],
  };
        setMessages([welcomeMsg]);
        safeLocalStorageSet(STORAGE_KEYS.MESSAGES, JSON.stringify([welcomeMsg]));
      }

      const savedEvents = getStoredItem(STORAGE_KEYS.EVENTS, STORAGE_KEYS.EVENTS);
      if (savedEvents) {
        try {
          const parsedEvents = JSON.parse(savedEvents);
          if (Array.isArray(parsedEvents)) setEvents(parsedEvents);
        } catch {
          // ignore
        }
      }
      const savedEventTemplates = getStoredItem(STORAGE_KEYS.EVENT_TEMPLATES, STORAGE_KEYS.EVENT_TEMPLATES);
      if (savedEventTemplates) {
        try {
          const parsedTemplates = JSON.parse(savedEventTemplates);
          if (Array.isArray(parsedTemplates)) setEventTemplates(parsedTemplates);
        } catch {
          // ignore
        }
      }
      const savedEventWorkTemplates = getStoredItem(
        STORAGE_KEYS.EVENT_WORK_TEMPLATES,
        STORAGE_KEYS.EVENT_WORK_TEMPLATES
      );
      if (savedEventWorkTemplates) {
        try {
          const parsedWorkTemplates = JSON.parse(savedEventWorkTemplates);
          if (Array.isArray(parsedWorkTemplates)) setEventWorkTemplates(parsedWorkTemplates);
        } catch {
          // ignore
        }
      }
      const savedAssets = getStoredItem(STORAGE_KEYS.ASSETS, STORAGE_KEYS.ASSETS);
      if (savedAssets) {
        try {
          const parsedAssets = JSON.parse(savedAssets);
          if (Array.isArray(parsedAssets) && parsedAssets.length > 0) {
            let nextList: Asset[] = parsedAssets;
            if (typeof window !== 'undefined' && localStorage.getItem('bophanrm_seeded_pump_stations_v1') !== '1') {
              const missing = DEFAULT_PUMP_STATION_ASSETS.filter(
                (seed) => !nextList.some((a) => a.id === seed.id || normalizeAssetCode(a.code) === seed.code)
              );
              if (missing.length > 0) {
                nextList = [...nextList, ...missing];
                safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(nextList));
              }
              localStorage.setItem('bophanrm_seeded_pump_stations_v1', '1');
            }
            setAssets(nextList);
          }
        } catch {
          // ignore
        }
      }
      const savedAssetLogs = getStoredItem(STORAGE_KEYS.ASSET_REPAIR_LOGS, STORAGE_KEYS.ASSET_REPAIR_LOGS);
      if (savedAssetLogs) {
        try {
          const parsedLogs = JSON.parse(savedAssetLogs);
          if (Array.isArray(parsedLogs)) setAssetRepairLogs(parsedLogs);
        } catch {
          // ignore
        }
      }
      const savedBranchCfg = getStoredItem(
        STORAGE_KEYS.ASSET_BRANCH_CONFIG,
        STORAGE_KEYS.ASSET_BRANCH_CONFIG
      );
      if (savedBranchCfg) {
        try {
          const parsedCfg = JSON.parse(savedBranchCfg);
          if (Array.isArray(parsedCfg)) setAssetBranchConfig(parsedCfg);
        } catch {
          // ignore
        }
      }
    } catch (e) {
      console.error('Error loading saved state:', e);
    }
  }, []);

  // Đồng bộ đám mây Supabase
  const saveToCloud = useCallback(async (key: string, value: any) => {
    try {
      const { error } = await supabase.from('app_sync_store').upsert({
        key,
        value,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        console.warn(`Sync to cloud error for "${key}", retrying:`, error.message);
        const retry = await supabase.from('app_sync_store').upsert({
          key,
          value,
          updated_at: new Date().toISOString(),
        });
        if (retry.error) {
          console.error(`Retry sync to cloud failed for "${key}":`, retry.error.message);
        }
      }
    } catch (err) {
      console.warn('Sync to cloud error (falling back to offline):', err);
    }
  }, []);

  const isFetchingCloudRef = useRef(false);
  const lastUsersSaveAtRef = useRef<number>(0);
  const inMemoryPendingMutationsRef = useRef<Map<string, PendingTaskMutation>>(new Map());

  const persistSingleMutationToCloud = useCallback(
    async (
      payload:
        | { action: 'upsert'; task: Task }
        | { action: 'delete'; taskId: string }
        | { action: 'bulk_upsert'; tasks: Task[] }
    ): Promise<boolean> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch('/api/tasks/upsert', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) return true;
          console.warn(`[tasks/upsert] HTTP ${res.status} (attempt ${attempt + 1})`);
        } catch (err) {
          console.warn(`[tasks/upsert] network error (attempt ${attempt + 1}):`, err);
        }
      }

      // Fallback trực tiếp qua Supabase (khi session cookie hết hạn 401 hoặc body > giới hạn proxy)
      try {
        const { data: row, error: fetchErr } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'tasks')
          .maybeSingle();
        if (fetchErr) {
          console.error('[tasks fallback] fetch error:', fetchErr.message);
          return false;
        }
        const currentTasks: Task[] = Array.isArray(row?.value) ? row.value : [];
        let nextTasks = [...currentTasks];

        if (payload.action === 'delete') {
          nextTasks = nextTasks.filter((t) => t.id !== payload.taskId);
        } else if (payload.action === 'bulk_upsert') {
          for (const rawTask of payload.tasks) {
            const incomingTask = await offloadTaskAttachments(rawTask, supabase);
            const idx = nextTasks.findIndex((t) => t.id === incomingTask.id);
            if (idx === -1) nextTasks.unshift(incomingTask);
            else nextTasks[idx] = mergeTaskSafely(nextTasks[idx], incomingTask);
          }
        } else {
          const incomingTask = await offloadTaskAttachments(payload.task, supabase);
          const idx = nextTasks.findIndex((t) => t.id === incomingTask.id);
          if (idx === -1) nextTasks.unshift(incomingTask);
          else nextTasks[idx] = mergeTaskSafely(nextTasks[idx], incomingTask);
        }

        const { error: saveErr } = await supabase.from('app_sync_store').upsert({
          key: 'tasks',
          value: nextTasks,
          updated_at: new Date().toISOString(),
        });
        if (saveErr) {
          console.error('[tasks fallback] upsert error:', saveErr.message);
          return false;
        }
        return true;
      } catch (err) {
        console.error('[tasks fallback] exception:', err);
        return false;
      }
    },
    []
  );

  const flushPendingTaskMutations = useCallback(async () => {
    const diskPending = readPendingTaskMutations();
    const combined = new Map<string, PendingTaskMutation>();
    for (const mut of [...diskPending, ...inMemoryPendingMutationsRef.current.values()]) {
      const id = mut.action === 'upsert' ? mut.task.id : mut.taskId;
      combined.set(id, mut);
    }
    if (combined.size === 0) return;

    const remaining: PendingTaskMutation[] = [];
    for (const [id, mut] of combined.entries()) {
      const ok = await persistSingleMutationToCloud(
        mut.action === 'upsert'
          ? { action: 'upsert', task: mut.task }
          : { action: 'delete', taskId: mut.taskId }
      );
      if (ok) {
        inMemoryPendingMutationsRef.current.delete(id);
      } else {
        remaining.push(mut);
      }
    }
    writePendingTaskMutations(remaining);
  }, [persistSingleMutationToCloud]);

  const cloudUpdatedAtRef = useRef<Record<string, string>>({});

  const syncFromCloud = useCallback(async () => {
    if (isFetchingCloudRef.current) return;
    isFetchingCloudRef.current = true;
    try {
      await flushPendingTaskMutations();
      const syncKeys = [
        'users',
        'teams',
        'shifts',
        'tasks',
        'notifications',
        'shifts_config',
        'schedule_approvals',
        'messages',
        'deleted_tasks',
        'maintenance_items',
        'maintenance_executions',
        'overtimes',
        'events',
        'event_checklist_templates',
        'event_work_templates',
        'assets',
        'asset_repair_logs',
        'asset_branch_config',
      ];

      // Bước 1: Chỉ kiểm tra mốc thời gian updated_at (~vài trăm byte)
      const { data: metaRows, error: metaError } = await supabase
        .from('app_sync_store')
        .select('key, updated_at')
        .in('key', syncKeys);

      if (metaError) {
        console.warn('Could not fetch from Supabase (bảng có thể chưa tạo):', metaError.message);
        return;
      }

      if (!metaRows || metaRows.length === 0) {
        // Gieo mầm dữ liệu chuẩn lần đầu tiên lên đám mây
        await saveToCloud('users', INITIAL_USERS);
        await saveToCloud('teams', INITIAL_TEAMS);
        await saveToCloud('shifts', generateInitialShifts(INITIAL_USERS));
        await saveToCloud('shifts_config', DEFAULT_SHIFTS);
        await saveToCloud('notifications', INITIAL_NOTIFICATIONS);
        return;
      }

      const changedKeys = metaRows
        .filter((r) => !r.updated_at || cloudUpdatedAtRef.current[r.key] !== r.updated_at)
        .map((r) => r.key);

      if (changedKeys.length === 0) {
        return;
      }

      // Bước 2: Chỉ tải dữ liệu của những mục thực sự có thay đổi
      const { data, error } = await supabase
        .from('app_sync_store')
        .select('key, value, updated_at')
        .in('key', changedKeys);

      if (error) {
        console.warn('Could not fetch changed keys from Supabase:', error.message);
        return;
      }
      if (data && data.length > 0) {
        data.forEach((row) => {
          if (row.updated_at) {
            cloudUpdatedAtRef.current[row.key] = row.updated_at;
          }
          if (row.key === 'users' && Array.isArray(row.value) && row.value.length > 0) {
            if (Date.now() - lastUsersSaveAtRef.current >= 4000) {
              setUsers(row.value);
              safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(row.value));
            }
          } else if (row.key === 'teams' && Array.isArray(row.value)) {
            setTeams(row.value);
            safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(row.value));
          } else if (row.key === 'shifts' && Array.isArray(row.value) && row.value.length > 0) {
            setShifts(row.value);
            safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(row.value));
          } else if (row.key === 'tasks' && Array.isArray(row.value)) {
            const mergedCloud = applyPendingTaskMutations(
              row.value,
              Array.from(inMemoryPendingMutationsRef.current.values())
            );
            setTasks(mergedCloud);
            saveTasksToLocalCache(mergedCloud);
            setHasSyncedFromCloud(true);
          } else if (row.key === 'notifications' && Array.isArray(row.value)) {
            const mergedNotifs = mergeNotificationsSafely(
              row.value,
              Array.from(inMemoryPendingNotifsRef.current.values())
            );
            mergedNotifs.forEach((n: NotificationItem) => knownNotifIdsRef.current.add(n.id));
            setNotifications(mergedNotifs);
            safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(mergedNotifs));
          } else if (row.key === 'shifts_config' && Array.isArray(row.value)) {
            setShiftsConfig(row.value);
            safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(row.value));
          } else if (row.key === 'schedule_approvals' && row.value) {
            setScheduleApprovals(row.value);
            safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(row.value));
          } else if (row.key === 'messages' && Array.isArray(row.value)) {
            setMessages(row.value);
          } else if (row.key === 'deleted_tasks' && Array.isArray(row.value)) {
            setDeletedTasks(row.value);
            safeLocalStorageSet(STORAGE_KEYS.DELETED_TASKS, JSON.stringify(row.value));
          } else if (row.key === 'maintenance_items' && Array.isArray(row.value) && row.value.length > 0) {
            setMaintenanceItems(row.value);
            safeLocalStorageSet(STORAGE_KEYS.MAINT_ITEMS, JSON.stringify(row.value));
          } else if (row.key === 'maintenance_executions' && Array.isArray(row.value)) {
            setMaintenanceExecutions(row.value);
            safeLocalStorageSet(STORAGE_KEYS.MAINT_EXECS, JSON.stringify(row.value));
          } else if (row.key === 'overtimes' && Array.isArray(row.value)) {
            setOvertimes(row.value);
            safeLocalStorageSet(STORAGE_KEYS.OVERTIMES, JSON.stringify(row.value));
          } else if (row.key === 'events' && Array.isArray(row.value)) {
            setEvents(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENTS, JSON.stringify(row.value));
          } else if (row.key === 'event_checklist_templates' && Array.isArray(row.value)) {
            setEventTemplates(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENT_TEMPLATES, JSON.stringify(row.value));
          } else if (row.key === 'event_work_templates' && Array.isArray(row.value)) {
            setEventWorkTemplates(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENT_WORK_TEMPLATES, JSON.stringify(row.value));
          } else if (row.key === 'assets' && Array.isArray(row.value) && row.value.length > 0) {
            let cloudAssets: Asset[] = row.value;
            if (typeof window !== 'undefined' && localStorage.getItem('bophanrm_seeded_pump_stations_v2') !== '1') {
              const missing = DEFAULT_PUMP_STATION_ASSETS.filter(
                (seed) =>
                  !cloudAssets.some((a) => a.id === seed.id || normalizeAssetCode(a.code) === seed.code)
              );
              if (missing.length > 0) {
                cloudAssets = [...cloudAssets, ...missing];
                saveToCloud('assets', cloudAssets);
              }
              localStorage.setItem('bophanrm_seeded_pump_stations_v2', '1');
            }
            setAssets(cloudAssets);
            safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(cloudAssets));
          } else if (row.key === 'asset_repair_logs' && Array.isArray(row.value)) {
            setAssetRepairLogs(row.value);
            safeLocalStorageSet(STORAGE_KEYS.ASSET_REPAIR_LOGS, JSON.stringify(row.value));
          } else if (row.key === 'asset_branch_config' && Array.isArray(row.value)) {
            setAssetBranchConfig(row.value);
            safeLocalStorageSet(STORAGE_KEYS.ASSET_BRANCH_CONFIG, JSON.stringify(row.value));
          }
        });
      }
    } catch (err) {
      console.warn('Supabase initial fetch exception:', err);
    } finally {
      isFetchingCloudRef.current = false;
    }
  }, [saveToCloud, flushPendingTaskMutations]);

  // Tự động kết nối và lắng nghe dữ liệu thời gian thực từ Supabase
  useEffect(() => {
    syncFromCloud();

    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible') {
        syncFromCloud();
      }
  };
    const handleWindowRefresh = () => {
      syncFromCloud();
  };

    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    window.addEventListener('focus', handleWindowRefresh);
    window.addEventListener('pageshow', handleWindowRefresh);
    window.addEventListener('online', handleWindowRefresh);

    // Polling dự phòng mỗi 60 giây khi ứng dụng đang mở (đã có WebSocket Realtime đẩy tức thì, giảm tải Supabase)
    const syncInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncFromCloud();
      }
    }, 60000);

    const channel = supabase
      .channel('bophanrm-realtime-sync')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_sync_store',
        },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.key) return;
          if (row.updated_at) {
            cloudUpdatedAtRef.current[row.key] = row.updated_at;
          }
          if (row.key === 'users' && Array.isArray(row.value)) {
            if (Date.now() - lastUsersSaveAtRef.current >= 4000) {
              setUsers(row.value);
              safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(row.value));
            }
          } else if (row.key === 'teams' && Array.isArray(row.value)) {
            setTeams(row.value);
            safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(row.value));
          } else if (row.key === 'shifts' && Array.isArray(row.value)) {
            setShifts(row.value);
            safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(row.value));
          } else if (row.key === 'tasks' && Array.isArray(row.value)) {
            const mergedCloud = applyPendingTaskMutations(
              row.value,
              Array.from(inMemoryPendingMutationsRef.current.values())
            );
            setTasks(mergedCloud);
            saveTasksToLocalCache(mergedCloud);
            setHasSyncedFromCloud(true);
          } else if (row.key === 'notifications' && Array.isArray(row.value)) {
            const mergedNotifs = mergeNotificationsSafely(
              row.value,
              Array.from(inMemoryPendingNotifsRef.current.values())
            );
            mergedNotifs.forEach((n: NotificationItem) => knownNotifIdsRef.current.add(n.id));
            setNotifications(mergedNotifs);
            safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(mergedNotifs));
          } else if (row.key === 'shifts_config' && Array.isArray(row.value)) {
            setShiftsConfig(row.value);
            safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(row.value));
          } else if (row.key === 'schedule_approvals' && row.value) {
            setScheduleApprovals(row.value);
            safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(row.value));
          } else if (row.key === 'messages' && Array.isArray(row.value)) {
            setMessages(row.value);
          } else if (row.key === 'deleted_tasks' && Array.isArray(row.value)) {
            setDeletedTasks(row.value);
            safeLocalStorageSet(STORAGE_KEYS.DELETED_TASKS, JSON.stringify(row.value));
          } else if (row.key === 'maintenance_items' && Array.isArray(row.value) && row.value.length > 0) {
            setMaintenanceItems(row.value);
            safeLocalStorageSet(STORAGE_KEYS.MAINT_ITEMS, JSON.stringify(row.value));
          } else if (row.key === 'maintenance_executions' && Array.isArray(row.value)) {
            setMaintenanceExecutions(row.value);
            safeLocalStorageSet(STORAGE_KEYS.MAINT_EXECS, JSON.stringify(row.value));
          } else if (row.key === 'overtimes' && Array.isArray(row.value)) {
            setOvertimes(row.value);
            safeLocalStorageSet(STORAGE_KEYS.OVERTIMES, JSON.stringify(row.value));
          } else if (row.key === 'events' && Array.isArray(row.value)) {
            setEvents(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENTS, JSON.stringify(row.value));
          } else if (row.key === 'event_checklist_templates' && Array.isArray(row.value)) {
            setEventTemplates(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENT_TEMPLATES, JSON.stringify(row.value));
          } else if (row.key === 'event_work_templates' && Array.isArray(row.value)) {
            setEventWorkTemplates(row.value);
            safeLocalStorageSet(STORAGE_KEYS.EVENT_WORK_TEMPLATES, JSON.stringify(row.value));
          } else if (row.key === 'assets' && Array.isArray(row.value) && row.value.length > 0) {
            let cloudAssets: Asset[] = row.value;
            if (typeof window !== 'undefined' && localStorage.getItem('bophanrm_seeded_pump_stations_v2') !== '1') {
              const missing = DEFAULT_PUMP_STATION_ASSETS.filter(
                (seed) =>
                  !cloudAssets.some((a) => a.id === seed.id || normalizeAssetCode(a.code) === seed.code)
              );
              if (missing.length > 0) {
                cloudAssets = [...cloudAssets, ...missing];
                saveToCloud('assets', cloudAssets);
              }
              localStorage.setItem('bophanrm_seeded_pump_stations_v2', '1');
            }
            setAssets(cloudAssets);
            safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(cloudAssets));
          } else if (row.key === 'asset_repair_logs' && Array.isArray(row.value)) {
            setAssetRepairLogs(row.value);
            safeLocalStorageSet(STORAGE_KEYS.ASSET_REPAIR_LOGS, JSON.stringify(row.value));
          } else if (row.key === 'asset_branch_config' && Array.isArray(row.value)) {
            setAssetBranchConfig(row.value);
            safeLocalStorageSet(STORAGE_KEYS.ASSET_BRANCH_CONFIG, JSON.stringify(row.value));
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          syncFromCloud();
        }
      });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      window.removeEventListener('focus', handleWindowRefresh);
      window.removeEventListener('pageshow', handleWindowRefresh);
      window.removeEventListener('online', handleWindowRefresh);
      clearInterval(syncInterval);
      supabase.removeChannel(channel);
  };
  }, [syncFromCloud]);

  const syncTaskMutationToCloud = async (
    payload:
      | { action: 'upsert'; task: Task }
      | { action: 'delete'; taskId: string }
      | { action: 'bulk_upsert'; tasks: Task[] }
  ) => {
    // Đăng ký ngay vào bộ nhớ RAM + localStorage TRƯỚC khi gửi mạng
    // để polling 15s hoặc realtime không thể ghi đè mất dữ liệu trong lúc đang đồng bộ
    const nowIso = new Date().toISOString();
    const targetIds: string[] = [];
    if (payload.action === 'upsert') {
      const mut: PendingTaskMutation = { action: 'upsert', task: payload.task, queuedAt: nowIso };
      inMemoryPendingMutationsRef.current.set(payload.task.id, mut);
      enqueuePendingTaskMutation(mut);
      targetIds.push(payload.task.id);
    } else if (payload.action === 'delete') {
      const mut: PendingTaskMutation = { action: 'delete', taskId: payload.taskId, queuedAt: nowIso };
      inMemoryPendingMutationsRef.current.set(payload.taskId, mut);
      enqueuePendingTaskMutation(mut);
      targetIds.push(payload.taskId);
    } else if (payload.action === 'bulk_upsert') {
      payload.tasks.forEach((t) => {
        const mut: PendingTaskMutation = { action: 'upsert', task: t, queuedAt: nowIso };
        inMemoryPendingMutationsRef.current.set(t.id, mut);
        enqueuePendingTaskMutation(mut);
        targetIds.push(t.id);
      });
    }

    const ok = await persistSingleMutationToCloud(payload);
    if (ok) {
      targetIds.forEach((id) => inMemoryPendingMutationsRef.current.delete(id));
      removePendingTaskMutationsByIds(targetIds);
    }
  };

  const updateTasks = (
    newTasks: Task[],
    mutation?: { upsertId?: string; deleteId?: string; bulkUpsertIds?: string[] }
  ) => {
    setTasks(newTasks);
    saveTasksToLocalCache(newTasks);
    if (mutation?.upsertId) {
      const target = newTasks.find((t) => t.id === mutation.upsertId);
      if (target) {
        syncTaskMutationToCloud({ action: 'upsert', task: target });
        return;
      }
    }
    if (mutation?.bulkUpsertIds && mutation.bulkUpsertIds.length > 0) {
      const targets = newTasks.filter((t) => mutation.bulkUpsertIds!.includes(t.id));
      if (targets.length > 0) {
        syncTaskMutationToCloud({ action: 'bulk_upsert', tasks: targets });
        return;
      }
    }
    if (mutation?.deleteId) {
      syncTaskMutationToCloud({ action: 'delete', taskId: mutation.deleteId });
      return;
    }
    saveToCloud('tasks', newTasks);
  };

  const dispatchNewNotificationsPush = (newNotifs: NotificationItem[]) => {
    const nowMs = Date.now();
    const freshItems = newNotifs.filter((n) => {
      if (n.isRead || knownNotifIdsRef.current.has(n.id)) return false;
      const createdMs = new Date(n.createdAt).getTime();
      return !Number.isNaN(createdMs) && nowMs - createdMs < 120000;
    });

    newNotifs.forEach((n) => knownNotifIdsRef.current.add(n.id));

    if (freshItems.length > 0 && isAuthenticated) {
      fetch('/api/push/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notifications: freshItems }),
      }).catch(() => {});
    }
  };

  const inMemoryPendingNotifsRef = useRef<Map<string, NotificationItem>>(new Map());
  const notifSaveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const saveNotificationsSafelyToCloud = useCallback((localList: NotificationItem[]) => {
    localList.forEach((n) => {
      if (n?.id) inMemoryPendingNotifsRef.current.set(n.id, n);
    });
    const sentIds = localList.map((n) => n.id).filter(Boolean);

    notifSaveQueueRef.current = notifSaveQueueRef.current
      .then(async () => {
        try {
          const res = await fetch('/api/notifications/upsert', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ notifications: localList }),
          });
          if (res.ok) {
            sentIds.forEach((id) => inMemoryPendingNotifsRef.current.delete(id));
            return;
          }
        } catch {
          // fallback below
        }

        try {
          const { data: row } = await supabase
            .from('app_sync_store')
            .select('value')
            .eq('key', 'notifications')
            .maybeSingle();
          const cloudList: NotificationItem[] = Array.isArray(row?.value) ? row.value : [];
          const merged = mergeNotificationsSafely(cloudList, localList);
          await saveToCloud('notifications', merged);
          sentIds.forEach((id) => inMemoryPendingNotifsRef.current.delete(id));
        } catch {
          // keep in memory for next flush
        }
      })
      .catch(() => {});
  }, [saveToCloud]);

  const pruneOldNotifications = (list: NotificationItem[]): NotificationItem[] => {
    return mergeNotificationsSafely([], list);
  };

  const updateNotifications = (newNotifs: NotificationItem[]) => {
    const existingIds = new Set(notifications.map((n) => n.id));
    const delta = newNotifs.filter((n) => !existingIds.has(n.id));
    const pruned = pruneOldNotifications(newNotifs);
    dispatchNewNotificationsPush(pruned);
    setNotifications(pruned);
    safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(pruned));
    saveNotificationsSafelyToCloud(delta.length > 0 ? delta : pruned);
  };

  const updateUsers = (newUsers: User[]) => {
    lastUsersSaveAtRef.current = Date.now();
    setUsers(newUsers);
    safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(newUsers));
    saveToCloud('users', newUsers);
  };

  const updateTeams = (newTeams: TeamGroup[]) => {
    setTeams(newTeams);
    safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(newTeams));
    saveToCloud('teams', newTeams);
  };

  // Cơ chế Thông Báo Đẩy (Web Push Notifications):
  // Tuân thủ nghiêm ngặt quy tắc: "CHỈ THẤY THÔNG BÁO LIÊN QUAN ĐẾN MÌNH, KHÔNG THẤY CỦA NGƯỜI KHÁC HOẶC TỔ KHÁC".
  // Chỉ hiển thị thông báo trên thiết bị khi bản ghi thông báo có userId === currentUser.id.
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const isInitialNotifsLoadRef = useRef(true);

  // Hiển thị thông báo qua Service Worker / Trình duyệt khi ứng dụng đang mở
  useEffect(() => {
    if (!isAuthenticated) return;
    if (isInitialNotifsLoadRef.current) {
      notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
      isInitialNotifsLoadRef.current = false;
      return;
    }

    // Lọc các thông báo MỚI được gửi ĐÍCH DANH cho currentUser
    const myNewNotifs = notifications.filter(
      (n) => n.userId === currentUser.id && !n.isRead && !seenNotifIdsRef.current.has(n.id)
    );

    if (myNewNotifs.length > 0) {
      myNewNotifs.forEach(async (n) => {
        seenNotifIdsRef.current.add(n.id);
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            if ('serviceWorker' in navigator) {
              const reg = await navigator.serviceWorker.getRegistration('/');
              if (reg && typeof reg.showNotification === 'function') {
                await reg.showNotification(n.title, {
                  body: n.message,
                  icon: '/icon-192.png',
                  badge: '/favicon.png',
                  tag: n.id,
                  data: { url: n.taskId ? `/?taskId=${encodeURIComponent(n.taskId)}` : '/', taskId: n.taskId || null },
                });
                return;
              }
            }
            new Notification(n.title, {
              body: n.message,
              icon: '/icon-192.png',
              tag: n.id,
            });
          } catch (e) {
            console.error('Error triggering foreground notification:', e);
          }
        }
      });
    }
  }, [notifications, currentUser.id, isAuthenticated]);

  // Cơ chế nhắc nhở hoàn thành công việc Daily:
  // Căn cứ vào ca làm việc thực tế của từng nhân viên (Ca 1, Ca 2, Ca 3, Hành chính, Buggy...)
  // Hệ thống sẽ gửi nhắc nhở trước khi người đó hết ca trực 60 phút (thay vì cố định 15h00).
  useEffect(() => {
    // Chỉ kiểm tra nhắc việc sau khi đã đăng nhập và đồng bộ xong dữ liệu mới nhất từ Supabase
    // (tránh dùng dữ liệu cache cũ trong localStorage khiến việc đã nộp/đã duyệt vẫn bị nhắc nhầm)
    if (!isAuthenticated || !hasSyncedFromCloud) return;

    const checkDailyTaskReminders = () => {
      const now = new Date();
      const todayStr = getTodayDateString(now);

      // Tự động đánh dấu đã đọc các thông báo nhắc hết ca cũ của những công việc đã nộp, đã duyệt, hoặc đã bị xóa
      const allTaskIds = new Set(tasks.map((t) => t.id));
      const completedOrSubmittedTaskIds = new Set(
        tasks
          .filter(
            (t) =>
              t.status === 'APPROVED' ||
              t.status === 'SUBMITTED' ||
              (!t.durationDays && t.reports?.some((r) => r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW')) ||
              (t.reports?.some(
                (r) =>
                  r.submittedAt &&
                  getTodayDateString(new Date(r.submittedAt)) === todayStr &&
                  (r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW')
              ) ?? false)
          )
          .map((t) => t.id)
      );
      setNotifications((prev) => {
        const changedItems: NotificationItem[] = [];
        const next = prev.map((n) => {
          if (
            !n.isRead &&
            n.id.startsWith('remind-daily-') &&
            n.taskId &&
            (completedOrSubmittedTaskIds.has(n.taskId) || !allTaskIds.has(n.taskId))
          ) {
            const readItem = { ...n, isRead: true };
            changedItems.push(readItem);
            return readItem;
          }
          return n;
        });
        if (changedItems.length === 0) return prev;
        safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(next));
        saveNotificationsSafelyToCloud(changedItems);
        return next;
      });

      // 1. Nhắc nhở dự án dài hạn (Chưa nộp báo cáo hoàn thành, chưa duyệt hoàn thành và gần đến hạn trong vòng 1-3 ngày) - gửi riêng 1-1
      tasks.forEach((t) => {
        if (!t.isDaily && !shouldSkipProjectZaloReminder(t)) {
          const dueTimestamp = new Date(t.reportDeadline || t.dueDate).getTime();
          const diffDays = Math.ceil((dueTimestamp - now.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays >= 0 && diffDays <= 2) {
            const projectZaloKey = `zalo-project-remind-${t.id}-${todayStr}`;
            if (!localStorage.getItem(projectZaloKey)) {
              safeLocalStorageSet(projectZaloKey, 'sent');
              notifyProjectDeadlineReminderToZalo(t, users, diffDays);
            }
          }
        }
      });

      // 2. Nhắc nhở công việc Daily trước khi hết ca 60 phút
      // Gom nhóm theo ca trực để gửi thông báo Zalo chuẩn xác theo từng ca
      const shiftReminderGroups: Record<
        string,
        {
          shiftInfo: ShiftInfo;
          reminderTimeText: string;
          endTimeText: string;
          tasksWithAssignees: { task: Task; assignees: User[] }[];
        }
      > = {};

      const pendingReminderNotifs: NotificationItem[] = [];

      tasks.forEach((t) => {
        if (!t.isDaily) return;
        // Bỏ qua nếu đã hoàn thành (APPROVED) hoặc đã nộp báo cáo hoàn thành (SUBMITTED / ACCEPTED / PENDING_REVIEW)
        if (hasSubmittedOrApprovedCompletionReport(t)) return;
        if (t.isDismissedOverdue) return;

        const isMultiDay = Boolean(t.durationDays && t.durationDays > 1);
        if (isMultiDay) {
          // Công việc dài ngày: vẫn nhắc tiến độ hằng ngày trong khoảng thời gian thực hiện nếu hôm nay chưa báo cáo
          const startStr = formatLocalDate(new Date(t.startDate || t.createdAt));
          const endStr = formatLocalDate(new Date(t.reportDeadline || t.dueDate));
          const isActiveToday = (todayStr >= startStr && todayStr <= endStr) || todayStr > endStr;
          if (!isActiveToday) return;

          const hasReportedToday =
            (t.reports && t.reports.some((r) => r.submittedAt && getTodayDateString(new Date(r.submittedAt)) === todayStr && (r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW'))) ||
            (t.progressUpdates && t.progressUpdates.some((pu) => pu.updatedAt && getTodayDateString(new Date(pu.updatedAt)) === todayStr));
          if (hasReportedToday) return;
        } else {
          // Công việc 1 ngày: đã có báo cáo hoàn thành (ACCEPTED hoặc PENDING_REVIEW) thì KHÔNG nhắc nộp báo cáo nữa
          if (t.reports && t.reports.some((r) => r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW')) return;
          const taskDate = new Date(t.reportDeadline || t.dueDate || t.createdAt);
          const taskDateStr = getTodayDateString(taskDate);
          if (taskDateStr !== todayStr) return;
        }

        // Duyệt từng nhân sự được giao việc
        t.assignedTo.forEach((assigneeId) => {
          const userObj = users.find((u) => u.id === assigneeId);

          // Tra cứu ca làm việc thực tế của nhân viên này hôm nay
          const userShift = shifts.find((s) => s.userId === assigneeId && s.date === todayStr);
          const shiftId = userShift?.shiftId || 'HANH_CHINH';

          // Nếu nhân viên đang nghỉ ca thì không nhắc việc
          if (shiftId === 'OFF' || shiftId === 'OFF_HALF') return;

          // Tính toán mốc giờ ca trực & giờ nhắc nhở (trước hết ca 60 phút, có hỗ trợ nghỉ 1/2 ca đầu hoặc sau)
          const halfPart = userShift?.halfDayPart || (userShift?.isHalfDay ? 'FIRST_HALF' : undefined);
          const shiftCalc = calculateShiftTimes(shiftId, now, shiftsConfigMap, halfPart);
          const reminderDate = new Date(shiftCalc.reminderDateIso);
          const deadlineDate = new Date(shiftCalc.dueDateIso);

          // Điều kiện nhắc: Đã đến giờ nhắc (>= reminderDate) và trong phạm vi ca làm việc (không quá 6 tiếng sau khi ca hết)
          const isDueForReminder =
            now >= reminderDate && now.getTime() - deadlineDate.getTime() <= 6 * 3600 * 1000;

          if (isDueForReminder) {
            // A. Gom thông báo trong App cho nhân viên (cá nhân hóa theo ca) để lưu 1 lần duy nhất
            const notifKey = `remind-daily-${t.id}-${assigneeId}-${todayStr}`;
            if (!pendingReminderNotifs.some((n) => n.id === notifKey)) {
              pendingReminderNotifs.push({
                id: notifKey,
                userId: assigneeId,
                title: `⏰ [Nhắc Nhở] Sắp hết ca làm việc (${shiftCalc.formattedDeadlineText}) - Vui lòng nộp báo cáo!`,
                message: `Đã đến ${shiftCalc.formattedReminderText} (còn 60 phút nữa kết thúc ca trực ${shiftCalc.formattedDeadlineText} - ${shiftCalc.shiftInfo.name}). Bạn có công việc "${t.title}" chưa gửi báo cáo hoàn thành. Vui lòng cập nhật ngay!`,
                taskId: t.id,
                isRead: false,
                createdAt: now.toISOString(),
              });
            }

            // B. Gom nhóm vào ca để gửi tin Zalo riêng từng nhân viên
            if (!t.isManagementOnly) {
              if (!shiftReminderGroups[shiftId]) {
                shiftReminderGroups[shiftId] = {
                  shiftInfo: shiftCalc.shiftInfo,
                  reminderTimeText: shiftCalc.formattedReminderText,
                  endTimeText: shiftCalc.formattedDeadlineText,
                  tasksWithAssignees: [],
  };
              }
              const group = shiftReminderGroups[shiftId];
              let existing = group.tasksWithAssignees.find((item) => item.task.id === t.id);
              if (!existing) {
                existing = { task: t, assignees: [] };
                group.tasksWithAssignees.push(existing);
              }
              if (userObj && !existing.assignees.some((u) => u.id === userObj.id)) {
                existing.assignees.push(userObj);
              }
            }
          }
        });
      });

      // 3. Tự động bắn thông báo nhắc việc theo từng ca vào Nhóm Zalo (Mỗi ca chỉ gửi 1 lần duy nhất trong ngày)
      Object.entries(shiftReminderGroups).forEach(([shiftId, group]) => {
        if (group.tasksWithAssignees.length === 0) return;

        const shiftZaloKey = `zalo-shift-remind-${shiftId}-${todayStr}`;
        if (!localStorage.getItem(shiftZaloKey)) {
          safeLocalStorageSet(shiftZaloKey, 'sent');
          notifyDailyShiftReminderToZalo(
            group.tasksWithAssignees,
            users,
            {
              id: shiftId,
              name: group.shiftInfo.name,
              timeRange: group.shiftInfo.timeRange,
              reminderTime: group.reminderTimeText,
              endTime: group.endTimeText,
            }
          );
        }
      });

      if (pendingReminderNotifs.length > 0) {
        setNotifications((prev) => {
          const fresh = pendingReminderNotifs.filter((n) => !prev.some((p) => p.id === n.id));
          if (fresh.length === 0) return prev;
          const updated = mergeNotificationsSafely(prev, fresh);
          dispatchNewNotificationsPush(fresh);
          safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(updated));
          saveNotificationsSafelyToCloud(fresh);
          return updated;
        });
      }
  };

    checkDailyTaskReminders();
    const interval = setInterval(checkDailyTaskReminders, 30000);
    return () => clearInterval(interval);
  }, [tasks, users, shifts, shiftsConfigMap, isAuthenticated, hasSyncedFromCloud]);

  const updateShifts = (newShifts: WorkShiftAssignment[]) => {
    setShifts(newShifts);
    safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(newShifts));
    saveToCloud('shifts', newShifts);
  };

  const assignShift = (userId: string, date: string, shiftId: ShiftId, note?: string, isHalfDay?: boolean, halfDayPart?: HalfDayPart) => {
    const userObj = users.find((u) => u.id === userId);
    setShifts((prev) => {
      const filtered = prev.filter((s) => !(s.userId === userId && s.date === date));
      const finalHalf = shiftId === 'OFF' ? false : Boolean(isHalfDay || halfDayPart);
      const newShift: WorkShiftAssignment = {
        id: `shift-${userId}-${date}`,
        userId,
        userName: userObj ? userObj.name : userId,
        date,
        shiftId,
        isHalfDay: finalHalf,
        halfDayPart: finalHalf ? (halfDayPart || 'FIRST_HALF') : undefined,
        note,
        assignedBy: currentUser.id,
        updatedAt: new Date().toISOString(),
  };
      const updated = [...filtered, newShift];
      safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(updated));
      saveToCloud('shifts', updated);
      return updated;
    });
  };

  const bulkAssignShifts = (userIds: string[], dates: string[], shiftId: ShiftId, note?: string) => {
    setShifts((prev) => {
      let updated = [...prev];
      userIds.forEach((uId) => {
        const userObj = users.find((u) => u.id === uId);
        dates.forEach((d) => {
          updated = updated.filter((s) => !(s.userId === uId && s.date === d));
          updated.push({
            id: `shift-${uId}-${d}`,
            userId: uId,
            userName: userObj ? userObj.name : uId,
            date: d,
            shiftId,
            note,
            assignedBy: currentUser.id,
            updatedAt: new Date().toISOString(),
          });
        });
      });
      safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(updated));
      saveToCloud('shifts', updated);
      return updated;
    });
  };

  const saveFullWeekSchedule = (assignments: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[]) => {
    setShifts((prev) => {
      let updated = [...prev];
      const keysToRemove = new Set(assignments.map((a) => `${a.userId}_${a.date}`));
      updated = updated.filter((s) => !keysToRemove.has(`${s.userId}_${s.date}`));

      assignments.forEach((a) => {
        const userObj = users.find((u) => u.id === a.userId);
        const finalHalf = a.shiftId === 'OFF' ? false : Boolean(a.isHalfDay || a.halfDayPart);
        updated.push({
          id: `shift-${a.userId}-${a.date}`,
          userId: a.userId,
          userName: userObj ? userObj.name : a.userId,
          date: a.date,
          shiftId: a.shiftId,
          isHalfDay: finalHalf,
          halfDayPart: finalHalf ? (a.halfDayPart || 'FIRST_HALF') : undefined,
          note: a.note,
          assignedBy: currentUser.id,
          updatedAt: new Date().toISOString(),
        });
      });

      safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(updated));
      saveToCloud('shifts', updated);
      return updated;
    });
  };

  const getShiftForUser = (userId: string, date: string): WorkShiftAssignment | undefined => {
    return shifts.find((s) => s.userId === userId && s.date === date);
  };

  const saveShiftConfig = (shift: ShiftInfo) => {
    setShiftsConfig((prev) => {
      const idx = prev.findIndex((s) => s.id === shift.id);
      let updated: ShiftInfo[];
      if (idx >= 0) {
        updated = [...prev];
        updated[idx] = { ...updated[idx], ...shift };
      } else {
        updated = [...prev, shift];
      }
      safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(updated));
      saveToCloud('shifts_config', updated);
      return updated;
    });
  };

  const deleteShiftConfig = (shiftId: string) => {
    setShiftsConfig((prev) => {
      const updated = prev.filter((s) => s.id !== shiftId);
      safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(updated));
      saveToCloud('shifts_config', updated);
      return updated;
    });
  };

  const resetShiftsConfig = () => {
    setShiftsConfig(DEFAULT_SHIFTS);
    safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(DEFAULT_SHIFTS));
    saveToCloud('shifts_config', DEFAULT_SHIFTS);
  };

  const getScheduleApproval = (mondayDate: string): WeekScheduleApproval => {
    const existing = scheduleApprovals[mondayDate];
    if (existing) {
      if (existing.status === 'APPROVED') return existing;

      // Cơ chế Auto-Publish tối Chủ Nhật:
      // Chỉ áp dụng cho lịch tuần mới được gửi TRƯỚC 18:00 Chủ Nhật (KHÔNG áp dụng cho đợt điều chỉnh/sửa lịch giữa tuần isRevision)
      if (!existing.isRevision) {
        try {
          const monDate = new Date(`${mondayDate}T00:00:00`);
          const sunBeforeMon = new Date(monDate);
          sunBeforeMon.setDate(monDate.getDate() - 1);
          sunBeforeMon.setHours(18, 0, 0, 0);

          const submittedAfterCutoff = existing.submittedAt
            ? new Date(existing.submittedAt) >= sunBeforeMon
            : false;

          const now = new Date();
          if (
            !submittedAfterCutoff &&
            now >= sunBeforeMon &&
            (existing.status === 'PENDING_APPROVAL' || existing.status === 'DRAFT')
          ) {
            return {
              ...existing,
              status: 'APPROVED',
              approvedBy: 'system-auto-publish',
              approvedByName: 'Hệ Thống (Tự động kích hoạt tối CN)',
              approvedAt: sunBeforeMon.toISOString(),
              notes: 'Tạm thời áp dụng bản dự thảo vào 18:00 Chủ Nhật để đảm bảo ca trực sáng Thứ Hai (Chờ Quản Lý xác nhận chính thức).',
  };
          }
        } catch (e) {
          console.error('Error checking auto-publish:', e);
        }
      }

      return existing;
    }

    return {
      mondayDate,
      status: 'DRAFT',
  };
  };

  const submitScheduleForApproval = (
    mondayDate: string,
    notes?: string,
    pendingAssignments?: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[],
    isRevision?: boolean
  ) => {
    const existing = scheduleApprovals[mondayDate];
    const finalIsRevision = isRevision !== undefined ? isRevision : (existing?.status === 'APPROVED' || !!existing?.isRevision);

    const updated: Record<string, WeekScheduleApproval> = {
      ...scheduleApprovals,
      [mondayDate]: {
        mondayDate,
        status: 'PENDING_APPROVAL',
        submittedBy: currentUser.id,
        submittedByName: getPersonalName(currentUser.name, false),
        submittedAt: new Date().toISOString(),
        notes,
        isRevision: finalIsRevision,
        pendingShifts: pendingAssignments || existing?.pendingShifts,
      },
  };
    setScheduleApprovals(updated);
    safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(updated));
    saveToCloud('schedule_approvals', updated);

    // Gửi thông báo nhắc nhở đẩy đến Ban Quản Lý (Cấp 1) - Quản trị viên không duyệt lịch
    const managerUsers = users.filter((u) => u.role !== 'ADMIN' && (u.level === 'LEVEL_1_MANAGER' || u.role === 'MANAGER'));
    const managerNotifs: NotificationItem[] = managerUsers.map((m, idx) => ({
      id: `notif-sched-pending-${Date.now()}-${idx}`,
      userId: m.id,
      title: finalIsRevision ? '📋 Yêu Cầu Duyệt THAY ĐỔI Lịch Làm Việc Tuần Hiện Tại' : '📋 Lịch Làm Việc Tuần Mới Chờ Phê Duyệt',
      message: finalIsRevision
        ? `${getPersonalName(currentUser.name, false)} vừa gửi đề xuất điều chỉnh ca làm việc tuần này (${mondayDate}). Vui lòng kiểm tra và phê duyệt để áp dụng lịch mới.`
        : `${getPersonalName(currentUser.name, false)} vừa hoàn tất sắp xếp ca và gửi phê duyệt Lịch Làm Việc tuần tới (${mondayDate}). Vui lòng kiểm tra và phê duyệt để công bố ca trực cho cả team.`,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));
    updateNotifications([...managerNotifs, ...notifications]);
  };

  const approveSchedule = (
    mondayDate: string,
    directRevisionAssignments?: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[]
  ) => {
    const existing = scheduleApprovals[mondayDate] || { mondayDate, status: 'DRAFT' };
    const managerName = getPersonalName(currentUser.name, false);
    const isRevision = Boolean(directRevisionAssignments) || !!existing.isRevision;
    const pendingShiftsToApply = directRevisionAssignments || existing.pendingShifts;

    // 1. Nếu có pendingShifts (đợt sửa lịch đang chờ duyệt hoặc Cấp 1 sửa trực tiếp), áp dụng chính thức vào shifts & ghi nhận các nhân sự có lịch thay đổi!
    let updatedShifts = [...shifts];
    const changedByUserMap: Record<
      string,
      { userId: string; userName: string; changes: { date: string; oldLabel: string; newLabel: string }[] }
    > = {};

    const formatShiftChoiceLabel = (sId: ShiftId, isHalf?: boolean, part?: HalfDayPart) => {
      const conf = shiftsConfigMap[sId] || SHIFTS_CONFIG[sId];
      const baseName = conf?.shortName || conf?.name || sId;
      if (sId === 'OFF' || !isHalf) return baseName;
      return `${baseName} (${part === 'SECOND_HALF' ? 'OFF Sáng' : 'OFF Chiều'})`;
    };

    if (pendingShiftsToApply && pendingShiftsToApply.length > 0) {
      const keysToRemove = new Set(pendingShiftsToApply.map((a) => `${a.userId}_${a.date}`));
      updatedShifts = updatedShifts.filter((s) => !keysToRemove.has(`${s.userId}_${s.date}`));

      pendingShiftsToApply.forEach((a) => {
        const userObj = users.find((u) => u.id === a.userId);
        const finalHalf = a.shiftId === 'OFF' ? false : Boolean(a.isHalfDay || a.halfDayPart);
        const finalPart = finalHalf ? (a.halfDayPart || 'FIRST_HALF') : undefined;

        const prevShift = shifts.find((s) => s.userId === a.userId && s.date === a.date);
        const prevShiftId: ShiftId = prevShift ? prevShift.shiftId : 'HANH_CHINH';
        const prevHalf = Boolean(prevShift?.isHalfDay);
        const prevPart = prevHalf ? (prevShift?.halfDayPart || 'FIRST_HALF') : undefined;

        if (prevShiftId !== a.shiftId || prevHalf !== finalHalf || prevPart !== finalPart) {
          if (!changedByUserMap[a.userId]) {
            changedByUserMap[a.userId] = {
              userId: a.userId,
              userName: userObj ? getPersonalName(userObj.name, false) : a.userId,
              changes: [],
            };
          }
          changedByUserMap[a.userId].changes.push({
            date: a.date,
            oldLabel: formatShiftChoiceLabel(prevShiftId, prevHalf, prevPart),
            newLabel: formatShiftChoiceLabel(a.shiftId, finalHalf, finalPart),
          });
        }

        updatedShifts.push({
          id: `shift-${a.userId}-${a.date}`,
          userId: a.userId,
          userName: userObj ? userObj.name : a.userId,
          date: a.date,
          shiftId: a.shiftId,
          isHalfDay: finalHalf,
          halfDayPart: finalPart,
          note: a.note,
          assignedBy: directRevisionAssignments ? currentUser.id : (existing.submittedBy || currentUser.id),
          updatedAt: new Date().toISOString(),
        });
      });

      setShifts(updatedShifts);
      safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(updatedShifts));
      saveToCloud('shifts', updatedShifts);
    }

    const updated: Record<string, WeekScheduleApproval> = {
      ...scheduleApprovals,
      [mondayDate]: {
        ...existing,
        status: 'APPROVED',
        approvedBy: currentUser.id,
        approvedByName: managerName,
        approvedAt: new Date().toISOString(),
        isRevision: false,
        pendingShifts: undefined, // Đã áp dụng xong
      },
  };
    setScheduleApprovals(updated);
    safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(updated));
    saveToCloud('schedule_approvals', updated);

    // 2. Tự động quét và đồng bộ các công việc dài ngày có hạn chót trong tuần mới được duyệt
    const weekStartDate = new Date(mondayDate);
    const weekEndDate = new Date(weekStartDate);
    weekEndDate.setDate(weekEndDate.getDate() + 6);
    const mondayStr = mondayDate;
    const sundayStr = formatLocalDate(weekEndDate);

    const offAlertNotifs: NotificationItem[] = [];
    const syncedTasks = tasks.map((t) => {
      if (t.status === 'APPROVED') return t;
      const targetDeadline = t.reportDeadline || t.dueDate;
      if (!targetDeadline) return t;
      const taskDeadlineDateStr = targetDeadline.split('T')[0];

      // Nếu hạn của task nằm trong tuần vừa được duyệt lịch
      if (taskDeadlineDateStr >= mondayStr && taskDeadlineDateStr <= sundayStr) {
        if (!t.assignedTo || t.assignedTo.length === 0) return t;
        const resolution = resolveShiftsForAssignees(
          t.assignedTo,
          new Date(taskDeadlineDateStr),
          (uid, dStr) => updatedShifts.find((s) => s.userId === uid && s.date === dStr),
          shiftsConfigMap
        );

        if (resolution.hasAnyScheduledShift) {
          if (resolution.allOff) {
            // TÌNH HUỐNG: Toàn bộ nhân sự phụ trách đều có lịch NGHỈ CA vào ngày hạn chót
            const namesText =
              t.assignedToNames && t.assignedToNames.length > 0
                ? t.assignedToNames.map((n) => getPersonalName(n)).join(', ')
                : 'phụ trách';
            const alertMsg = `Nhân sự (${namesText}) có lịch Nghỉ Ca vào ngày hạn chót (${new Date(taskDeadlineDateStr).toLocaleDateString('vi-VN')}) của công việc "${t.title}". Đề xuất: (1) Gia hạn sang ca trực kế tiếp hoặc (2) Thay đổi hạn chót cho công việc đó.`;

            // Gửi cho người tạo việc
            if (t.createdBy) {
              offAlertNotifs.push({
                id: `notif-off-${t.id}-${Date.now()}-creator`,
                userId: t.createdBy,
                title: '⚠️ Nhân sự nghỉ ca vào ngày hạn chót',
                message: alertMsg,
                taskId: t.id,
                isRead: false,
                createdAt: new Date().toISOString(),
              });
            }
            // Gửi cho Quản lý / Người duyệt lịch nếu không phải là người tạo
            if (currentUser.id !== t.createdBy) {
              offAlertNotifs.push({
                id: `notif-off-${t.id}-${Date.now()}-mgr`,
                userId: currentUser.id,
                title: '⚠️ Nhân sự nghỉ ca vào ngày hạn chót',
                message: alertMsg,
                taskId: t.id,
                isRead: false,
                createdAt: new Date().toISOString(),
              });
            }
          } else if (resolution.latestEndCalc) {
            const isWholeTeamDailyTask = Boolean(
              t.isDaily &&
                !t.isContractor &&
                t.teamName &&
                teams.some(
                  (tm) =>
                    tm.name === t.teamName &&
                    tm.memberIds.length > 1 &&
                    tm.memberIds.every((id) => t.assignedTo.includes(id))
                )
            );
            if (isWholeTeamDailyTask) {
              const adminCalc = calculateShiftTimes('HANH_CHINH', new Date(taskDeadlineDateStr), shiftsConfigMap);
              return {
                ...t,
                dueDate: adminCalc.dueDateIso,
                reportDeadline: adminCalc.reportDeadlineIso,
  };
            }
            // Tự động đồng bộ giờ hết ca chuẩn xác theo ca kết thúc muộn nhất trong các nhân sự được giao
            return {
              ...t,
              dueDate: resolution.latestEndCalc.dueDateIso,
              reportDeadline: resolution.latestEndCalc.reportDeadlineIso,
  };
          }
        }
      }
      return t;
    });

    const changedTaskIds = syncedTasks
      .filter((st, idx) => st !== tasks[idx])
      .map((st) => st.id);
    if (changedTaskIds.length > 0) {
      updateTasks(syncedTasks, { bulkUpsertIds: changedTaskIds });
    }

    // 3. Gửi thông báo đến TẤT CẢ nhân viên trong công ty (mọi cấp bậc)
    const nowTimestamp = Date.now();
    const broadcastNotifs: NotificationItem[] = users.map((u, idx) => ({
      id: `notif-sched-approved-${mondayDate}-${u.id}-${nowTimestamp + idx}`,
      userId: u.id,
      title: isRevision ? '🔄 Lịch Làm Việc Tuần Này Đã Thay Đổi' : '📋 Lịch Làm Việc',
      message: isRevision
        ? `Lịch làm việc tuần hiện tại (${mondayDate}) vừa được Cấp Quản Lý (${managerName}) phê duyệt điều chỉnh. Vui lòng kiểm tra lại ca trực mới của bạn!`
        : 'Lịch làm việc mới đã được cập nhật, vui lòng kiểm tra ca trực của bạn.',
      isRead: false,
      createdAt: new Date().toISOString(),
    }));

    // Loại bỏ thông báo yêu cầu duyệt cũ trên tất cả các tài khoản Cấp 1 khác để không hiển thị lại
    const cleanedNotifications = notifications.filter(
      (n) => !n.id.startsWith('notif-sched-pending-')
    );

    updateNotifications([...offAlertNotifs, ...broadcastNotifs, ...cleanedNotifications]);

    // 4. Thông báo Zalo khi duyệt lịch:
    // - Nếu là thay đổi lịch tuần đang chạy (isRevision): KHÔNG gửi nhóm chung, chỉ gửi Zalo 1-1 cho nhân viên có lịch thay đổi
    // - Nếu là duyệt lịch tuần mới: gửi tin nhắn thông báo vào nhóm Zalo chung
    if (isRevision) {
      const userChanges = Object.values(changedByUserMap);
      if (userChanges.length > 0) {
        notifyScheduleChangedDirectToZalo({
          mondayDate,
          managerName,
          userChanges,
        }).catch((err) => console.log('[Zalo] Direct schedule revision notice skipped/failed:', err));
      }
    } else {
      const [y, m, d] = mondayDate.split('-');
      sendZaloMessage(
        `📅 [BỘ PHẬN RM - LỊCH LÀM VIỆC TUẦN MỚI]\n\nLịch làm việc tuần mới (từ Thứ 2 ngày ${d}/${m}/${y}) đã được Ban Quản Lý (${managerName}) phê duyệt chính thức.\n\n👉 Các thành viên vui lòng mở hệ thống để xem ca trực của mình:\nhttps://bo-phan-rm.vercel.app`,
        undefined,
        'TEST'
      ).catch((err) => console.log('[Zalo] New week schedule group notice skipped/failed:', err));
    }
  };

  const rejectSchedule = (mondayDate: string, feedback?: string) => {
    const existing = scheduleApprovals[mondayDate] || { mondayDate, status: 'DRAFT' };
    const managerName = getPersonalName(currentUser.name, false);
    const isRevision = !!existing.isRevision;

    const updated: Record<string, WeekScheduleApproval> = {
      ...scheduleApprovals,
      [mondayDate]: {
        ...existing,
        // Nếu là tuần đã từng được duyệt (APPROVED), khi từ chối thay đổi thì trạng thái trở lại APPROVED (giữ lịch cũ)
        status: isRevision ? 'APPROVED' : 'DRAFT',
        isRevision: false,
        pendingShifts: undefined, // Hủy bỏ bản nháp thay đổi
        notes: feedback || 'Cấp Quản Lý yêu cầu giữ nguyên hoặc điều chỉnh lại.',
      },
  };
    setScheduleApprovals(updated);
    safeLocalStorageSet(STORAGE_KEYS.APPROVALS, JSON.stringify(updated));
    saveToCloud('schedule_approvals', updated);

    const targetUserIds = existing.submittedBy
      ? [existing.submittedBy]
      : users.filter((u) => u.level === 'LEVEL_2_SECRETARY' || u.role === 'SECRETARY').map((u) => u.id);

    const rejectNotifs: NotificationItem[] = targetUserIds.map((uId, idx) => ({
      id: `notif-sched-reject-${Date.now()}-${idx}`,
      userId: uId,
      title: isRevision ? '↩ Từ Chối Thay Đổi Lịch Làm Việc' : '↩ Yêu Cầu Chỉnh Sửa Lịch Làm Việc',
      message: isRevision
        ? `Cấp Quản Lý (${managerName}) không phê duyệt đề xuất thay đổi lịch tuần ${mondayDate}: "${feedback || 'Giữ nguyên phân ca hiện hành'}"`
        : `Cấp Quản Lý (${managerName}) yêu cầu điều chỉnh lại lịch làm việc tuần ${mondayDate}: "${feedback || 'Cần sắp xếp lại ca'}"`,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));
    // Loại bỏ thông báo yêu cầu duyệt cũ trên tất cả các tài khoản Cấp 1 khác
    const cleanedNotifications = notifications.filter(
      (n) => !n.id.startsWith('notif-sched-pending-')
    );
    updateNotifications([...rejectNotifs, ...cleanedNotifications]);
  };

  // Ban điều hành sắp xếp, tạo mới, chỉnh sửa tổ
  const saveTeam = (teamData: Omit<TeamGroup, 'id'> & { id?: string }) => {
    let newTeams: TeamGroup[];
    if (teamData.id) {
      newTeams = teams.map((t) =>
        t.id === teamData.id
          ? {
              ...t,
              name: teamData.name.trim(),
              description: teamData.description?.trim(),
              leaderId: teamData.leaderId,
              memberIds: teamData.memberIds,
            }
          : t
      );
    } else {
      const newTeam: TeamGroup = {
        id: `team-${Date.now()}`,
        name: teamData.name.trim(),
        description: teamData.description?.trim(),
        leaderId: teamData.leaderId,
        memberIds: teamData.memberIds,
  };
      newTeams = [...teams, newTeam];
    }
    updateTeams(newTeams);
  };

  // Xóa tổ
  const deleteTeam = (teamId: string) => {
    const newTeams = teams.filter((t) => t.id !== teamId);
    updateTeams(newTeams);
  };

  // Lưu nhân sự (Tạo mới hoặc chỉnh sửa tự nhập thông tin, cập nhật danh sách)
  const saveUser = (userData: Partial<User> & { id?: string }) => {
    let updatedUsers: User[];
    let targetId = userData.id;

    if (userData.id) {
      updatedUsers = users.map((u) => {
        if (u.id === userData.id) {
          return {
            ...u,
            ...userData,
            employeeId: userData.employeeId !== undefined ? userData.employeeId.trim() : u.employeeId,
            name: userData.name?.trim() || u.name,
            email: userData.email?.trim() || u.email,
            phone: userData.phone?.trim() || u.phone,
            department: userData.department?.trim() || u.department,
            role: userData.role || u.role,
            level: userData.level || u.level,
            permissions: userData.permissions || u.permissions,
            zaloUserId: userData.zaloUserId !== undefined ? userData.zaloUserId : u.zaloUserId,
            zaloName: userData.zaloName !== undefined ? userData.zaloName : u.zaloName,
  };
        }
        return u;
      });
    } else {
      targetId = `user-${Date.now()}`;
      const newUser: User = {
        id: targetId,
        employeeId: userData.employeeId?.trim() || '',
        name: userData.name?.trim() || 'Nhân viên mới',
        email: userData.email?.trim() || '',
        phone: userData.phone?.trim() || '',
        zaloUserId: userData.zaloUserId || undefined,
        zaloName: userData.zaloName || undefined,
        role: userData.role || 'STAFF',
        level: userData.level || 'LEVEL_4_STAFF',
        permissions: userData.permissions || {
          canAssignTasks: false,
          canAssignDailyTasks: false,
          canReviewReports: false,
          canManagePermissions: false,
        },
        department: userData.department?.trim() || '',
        avatar: userData.avatar || `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&auto=format&fit=crop&q=80`,
  };
      updatedUsers = [...users, newUser];
    }

    updateUsers(updatedUsers);

    if (currentUser.id === targetId) {
      const updatedCurrent = updatedUsers.find((u) => u.id === targetId);
      if (updatedCurrent) setCurrentUser(updatedCurrent);
    }
  };

  // Xóa nhân sự khỏi danh sách
  const deleteUser = (userId: string) => {
    if (userId === 'user-admin' || users.length <= 1) {
      alert('Không thể xóa tài khoản Quản Lý gốc hoặc tài khoản duy nhất còn lại.');
      return;
    }
    const updatedUsers = users.filter((u) => u.id !== userId);
    updateUsers(updatedUsers);
    const updatedTeams = teams.map((tm) => ({
      ...tm,
      memberIds: tm.memberIds.filter((id) => id !== userId),
      leaderId: tm.leaderId === userId ? tm.memberIds.find((id) => id !== userId) : tm.leaderId,
    }));
    updateTeams(updatedTeams);
  };

  // Trưởng phòng phân quyền cho từng cấp độ nhân viên
  const updateUserPermissions = (
    userId: string,
    role: Role,
    level: StaffLevel,
    permissions: UserPermissions,
    department?: string,
    name?: string,
    phone?: string,
    email?: string
  ) => {
    saveUser({
      id: userId,
      role,
      level,
      permissions,
      department,
      name,
      phone,
      email,
    });

    const targetUser = users.find((u) => u.id === userId);
    if (targetUser) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}-perm`,
        userId,
        title: 'Cập nhật phân quyền chức vụ',
        message: `Lãnh đạo vừa cập nhật thông tin và phân quyền làm việc của bạn thành công.`,
        isRead: false,
        createdAt: new Date().toISOString(),
  };
      updateNotifications([notif, ...notifications]);
    }
  };

  // Create new task (hỗ trợ giao cho 1 tổ hoặc nhiều người cùng làm, chỉ định người nhận báo cáo)
  const createTask = (taskData: Omit<Task, 'id' | 'createdAt' | 'status' | 'reports'>) => {
    const newTask: Task = {
      ...taskData,
      id: `task-${Date.now()}`,
      status: 'TODO',
      createdAt: new Date().toISOString(),
      reports: [],
  };

    const newTasks = [newTask, ...tasks];
    updateTasks(newTasks, { upsertId: newTask.id });

    // Bắn thông báo đến ĐÚNG các nhân viên được phân công làm việc
    // Bảo vệ việc mật: Nếu là việc nội bộ BQL (isManagementOnly) thì không gửi thông báo cho Cấp 2, 3, 4
    const validAssignees = taskData.isManagementOnly
      ? taskData.assignedTo.filter((mId) => {
          const u = users.find((user) => user.id === mId);
          return u?.level === 'LEVEL_1_MANAGER' || u?.role === 'MANAGER';
        })
      : taskData.assignedTo;

    const createdNotifs: NotificationItem[] = validAssignees.map((memberId, idx) => ({
      id: `notif-${Date.now()}-${idx}`,
      userId: memberId,
      title: taskData.isDirectToStaff
        ? '🔒 Ban Quản Lý (Cấp 1) giao việc riêng cho bạn'
        : taskData.teamName
        ? `Việc mới giao cho [${taskData.teamName}]!`
        : 'Bạn có công việc mới được giao!',
      message: taskData.isDirectToStaff
        ? `${getPersonalName(currentUser.name)} vừa giao việc riêng trực tiếp: "${taskData.title}". Báo cáo hoàn thành sẽ nộp trực tiếp cho Cấp 1 phê duyệt.`
        : `${getPersonalName(currentUser.name)} vừa giao việc: "${taskData.title}". Hạn nộp báo cáo: ${new Date(
            taskData.reportDeadline
          ).toLocaleDateString('vi-VN')}.`,
      taskId: newTask.id,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));

    // Điểm 1 (Cách A): Nếu người giao là Cấp 2 (Điều Phối), gửi thêm thông báo cho các Tổ trưởng (Cấp 3 Lead) phụ trách của tổ đó
    // Lưu ý: Không gửi nếu là việc nội bộ BQL hoặc việc riêng trực tiếp (isDirectToStaff)
    const leadNotifs: NotificationItem[] = [];
    if (!taskData.isManagementOnly && !taskData.isDirectToStaff && (currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY')) {
      taskData.reviewers?.forEach((reviewerId, idx) => {
        const reviewerUser = users.find((u) => u.id === reviewerId);
        if (reviewerUser?.level === 'LEVEL_3_LEAD' && !taskData.assignedTo.includes(reviewerId)) {
          leadNotifs.push({
            id: `notif-${Date.now()}-lead-${reviewerId}-${idx}`,
            userId: reviewerId,
            title: `[Điều Phối] Giao việc cho thành viên tổ bạn`,
            message: `Nhân Viên Điều Phối vừa giao việc: "${taskData.title}" cho thành viên tổ bạn. Bạn có quyền theo dõi và duyệt sơ bộ.`,
            taskId: newTask.id,
            isRead: false,
            createdAt: new Date().toISOString(),
          });
        }
      });
    }

    updateNotifications([...leadNotifs, ...createdNotifs, ...notifications]);

    // Tự động bắn thông báo công việc mới vào Nhóm Zalo chung (nếu bot đã kết nối)
    notifyNewTaskToZalo(newTask, users, currentUser);
    return newTask;
  };

  const updateMaintenanceItemsState = (nextItems: MaintenancePlanItem[]) => {
    setMaintenanceItems(nextItems);
    safeLocalStorageSet(STORAGE_KEYS.MAINT_ITEMS, JSON.stringify(nextItems));
    saveToCloud('maintenance_items', nextItems);
  };

  const updateMaintenanceExecutionsState = (nextExecs: MaintenanceWeekExecution[]) => {
    setMaintenanceExecutions(nextExecs);
    safeLocalStorageSet(STORAGE_KEYS.MAINT_EXECS, JSON.stringify(nextExecs));
    saveToCloud('maintenance_executions', nextExecs);
  };

  const saveMaintenanceItem = (itemData: Partial<MaintenancePlanItem> & { id?: string }) => {
    const freq = itemData.frequency || 'MONTHLY';
    const meta = FREQUENCY_META[freq];
    const resolvedTargetPerWeek = itemData.targetPerWeek ?? meta.targetPerWeek;
    const resolvedLabel =
      itemData.frequencyLabel ||
      (freq === 'CUSTOM'
        ? itemData.customIntervalWeeks && itemData.customIntervalWeeks > 1
          ? `${itemData.customIntervalWeeks} tuần/lần`
          : resolvedTargetPerWeek > 1
          ? `${resolvedTargetPerWeek} lần/tuần`
          : meta.label
        : meta.label);

    if (itemData.id) {
      const next = maintenanceItems.map((it) =>
        it.id === itemData.id
          ? {
              ...it,
              ...itemData,
              frequency: freq,
              frequencyLabel: resolvedLabel,
              targetPerWeek: resolvedTargetPerWeek,
              customIntervalWeeks: freq === 'CUSTOM' ? itemData.customIntervalWeeks || 4 : undefined,
            }
          : it
      );
      updateMaintenanceItemsState(next);
    } else {
      const newItem: MaintenancePlanItem = {
        id: `maint-${Date.now()}`,
        stt: itemData.stt || String(maintenanceItems.length + 1),
        groupName: itemData.groupName || 'Hạng mục bổ sung',
        title: itemData.title || 'Công việc bảo trì mới',
        description: itemData.description,
        quantity: itemData.quantity,
        frequency: freq,
        frequencyLabel: resolvedLabel,
        customIntervalWeeks: freq === 'CUSTOM' ? itemData.customIntervalWeeks || 4 : undefined,
        targetPerWeek: resolvedTargetPerWeek,
        scheduleMode: itemData.scheduleMode || 'FIXED',
        isContractor: itemData.isContractor,
        defaultAssigneeIds: itemData.defaultAssigneeIds,
        defaultLeadId: itemData.defaultLeadId,
        isActive: true,
        orderIndex: maintenanceItems.length,
  };
      updateMaintenanceItemsState([...maintenanceItems, newItem]);
    }
  };

  const deleteMaintenanceItem = (itemId: string) => {
    updateMaintenanceItemsState(maintenanceItems.filter((it) => it.id !== itemId));
  };

  const dispatchMaintenanceTask = (params: {
    itemId: string;
    year: number;
    week: number;
    assigneeIds: string[];
    leadId?: string;
    dueDateStr?: string;
  }) => {
    const item = maintenanceItems.find((it) => it.id === params.itemId);
    if (!item) return;

    const weekInfo = getYearWeeks(params.year).find((w) => w.week === params.week);
    const targetDateStr = params.dueDateStr || weekInfo?.endDateStr || formatLocalDate(new Date());
    const startDateStr = weekInfo?.startDateStr || formatLocalDate(new Date());

    const assignedNames = params.assigneeIds.map((uid) => {
      const u = users.find((usr) => usr.id === uid);
      return u ? getPersonalName(u.name, false) : uid;
    });

    const leadUser = params.leadId ? users.find((u) => u.id === params.leadId) : undefined;
    const defaultReviewerIds = users
      .filter(
        (u) =>
          u.role !== 'ADMIN' &&
          (u.level === 'LEVEL_1_MANAGER' ||
            u.level === 'LEVEL_2_SECRETARY' ||
            u.role === 'MANAGER' ||
            u.role === 'SECRETARY')
      )
      .map((u) => u.id);
    if (params.leadId && !defaultReviewerIds.includes(params.leadId) && !params.assigneeIds.includes(params.leadId)) {
      defaultReviewerIds.push(params.leadId);
    }
    const reviewerNames = defaultReviewerIds.map((uid) => {
      const u = users.find((usr) => usr.id === uid);
      return u ? getPersonalName(u.name, false) : uid;
    });

    const createdTask = createTask({
      title: `[Bảo trì ${item.stt} • T${params.week}/${params.year}] ${item.title}`,
      description: [
        `Hạng mục bảo trì định kỳ (${item.frequencyLabel})`,
        item.description ? `Nội dung kiểm tra: ${item.description}` : '',
        item.isContractor ? 'Lưu ý: Hạng mục hợp đồng nhà thầu chuyên môn.' : '',
      ]
        .filter(Boolean)
        .join('\n'),
      assignedTo: params.assigneeIds,
      assignedToNames: assignedNames,
      teamName: item.groupName,
      leadId: params.leadId,
      leadName: leadUser ? getPersonalName(leadUser.name, false) : undefined,
      reviewers: defaultReviewerIds,
      reviewerNames,
      createdBy: currentUser.id,
      createdByName: getPersonalName(currentUser.name, false),
      priority: 'MEDIUM',
      isDaily: true,
      isContractor: item.isContractor,
      contractorName: item.isContractor ? 'Công ty chuyên môn' : undefined,
      durationDays: 1,
      progressPercent: 0,
      progressUpdates: [],
      timeSlot: 'FULL_DAY',
      startDate: `${startDateStr}T07:30:00`,
      dueDate: `${targetDateStr}T16:00:00`,
      reportDeadline: `${targetDateStr}T16:30:00`,
      maintenanceMeta: {
        itemId: item.id,
        year: params.year,
        week: params.week,
      },
    });

    const execId = `${params.year}_${item.id}_W${params.week}`;
    const existing = maintenanceExecutions.find((e) => e.id === execId);
    const nextTaskIds = Array.from(new Set([...(existing?.taskIds || []), createdTask.id]));
    const nextExec: MaintenanceWeekExecution = {
      id: execId,
      year: params.year,
      itemId: item.id,
      week: params.week,
      status: 'IN_PROGRESS',
      completedCount: existing?.completedCount || 0,
      taskIds: nextTaskIds,
      deferCount: existing?.deferCount || 0,
  };

    const nextExecs = existing
      ? maintenanceExecutions.map((e) => (e.id === execId ? nextExec : e))
      : [...maintenanceExecutions, nextExec];
    updateMaintenanceExecutionsState(nextExecs);
  };

  const deferMaintenanceWeek = (params: {
    itemId: string;
    year: number;
    week: number;
    targetWeek: number;
    targetYear: number;
    reason: string;
  }) => {
    const execId = `${params.year}_${params.itemId}_W${params.week}`;
    const existing = maintenanceExecutions.find((e) => e.id === execId);
    const nextExec: MaintenanceWeekExecution = {
      id: execId,
      year: params.year,
      itemId: params.itemId,
      week: params.week,
      status: 'DEFERRED',
      completedCount: existing?.completedCount || 0,
      taskIds: existing?.taskIds || [],
      deferredToWeek: params.targetWeek,
      deferredToYear: params.targetYear,
      deferReason: params.reason.trim() || 'Dời lịch do quá tải công việc phát sinh',
      deferCount: (existing?.deferCount || 0) + 1,
      deferredBy: getPersonalName(currentUser.name, false),
      deferredAt: new Date().toISOString(),
  };
    const nextExecs = existing
      ? maintenanceExecutions.map((e) => (e.id === execId ? nextExec : e))
      : [...maintenanceExecutions, nextExec];
    updateMaintenanceExecutionsState(nextExecs);
  };

  const markMaintenanceDone = (params: {
    itemId: string;
    year: number;
    week: number;
    note?: string;
  }) => {
    // Công việc bảo trì định kỳ năm bắt buộc phải có Cấp 1 duyệt mới được đánh dấu hoàn thành
    if (!isLevel1Manager(currentUser) && currentUser.role !== 'ADMIN') {
      return;
    }
    const item = maintenanceItems.find((it) => it.id === params.itemId);
    const targetCount = item?.targetPerWeek || 1;
    const execId = `${params.year}_${params.itemId}_W${params.week}`;
    const existing = maintenanceExecutions.find((e) => e.id === execId);
    const nextCompletedCount = Math.min(targetCount, (existing?.completedCount || 0) + 1);
    const isFullyDone = nextCompletedCount >= targetCount;

    const nextExec: MaintenanceWeekExecution = {
      id: execId,
      year: params.year,
      itemId: params.itemId,
      week: params.week,
      status: isFullyDone ? 'DONE' : 'IN_PROGRESS',
      completedCount: nextCompletedCount,
      taskIds: existing?.taskIds || [],
      completedAt: new Date().toISOString(),
      completedBy: currentUser.id,
      completedByName: getPersonalName(currentUser.name, false),
      note: params.note?.trim() || existing?.note,
  };

    const nextExecs = existing
      ? maintenanceExecutions.map((e) => (e.id === execId ? nextExec : e))
      : [...maintenanceExecutions, nextExec];
    updateMaintenanceExecutionsState(nextExecs);
  };

  // Sửa thông tin công việc đã giao (Dành cho các cấp có chức năng giao việc & Admin)
  const editTask = (taskId: string, updates: Partial<Task>) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;
    if (!canEditTask(currentUser, targetTask)) return;

    const updatedTasks = tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            ...updates,
            id: t.id,
            createdAt: t.createdAt,
            createdBy: t.createdBy,
            createdByName: t.createdByName,
          }
        : t
    );
    updateTasks(updatedTasks, { upsertId: taskId });

    const editedByName = getPersonalName(currentUser.name, false);
    const nextTitle = updates.title || targetTask.title;
    const recipientIds = Array.from(
      new Set([...(updates.assignedTo || targetTask.assignedTo || [])])
    ).filter((uid) => uid && uid !== currentUser.id);

    if (recipientIds.length > 0) {
      const editNotifs: NotificationItem[] = recipientIds.map((uid, idx) => ({
        id: `notif-edit-${Date.now()}-${idx}`,
        userId: uid,
        title: '✏️ Công việc vừa được cập nhật',
        message: `${editedByName} đã chỉnh sửa thông tin công việc "${nextTitle}".`,
        taskId: targetTask.id,
        isRead: false,
        createdAt: new Date().toISOString(),
      }));
      updateNotifications([...editNotifs, ...notifications]);
    }
  };

  // Xóa công việc đã giao (Dành cho các cấp có tính năng giao việc & Admin) + ghi nhận ai xóa và lý do
  const deleteTask = (taskId: string, reason: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;
    if (!canDeleteTask(currentUser, targetTask)) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) return;

    const deletedByName = getPersonalName(currentUser.name, false);
    const logEntry: DeletedTaskLog = {
      id: `del-${Date.now()}`,
      taskId: targetTask.id,
      taskTitle: targetTask.title,
      assignedToNames: targetTask.assignedToNames || [],
      deletedBy: currentUser.id,
      deletedByName,
      deletedAt: new Date().toISOString(),
      reason: trimmedReason,
  };

    const nextDeletedLogs = [logEntry, ...deletedTasks].slice(0, 100);
    setDeletedTasks(nextDeletedLogs);
    safeLocalStorageSet(STORAGE_KEYS.DELETED_TASKS, JSON.stringify(nextDeletedLogs));
    saveToCloud('deleted_tasks', nextDeletedLogs);

    const remainingTasks = tasks.filter((t) => t.id !== taskId);
    updateTasks(remainingTasks, { deleteId: taskId });

    const remainingNotifs = notifications.filter((n) => n.taskId !== taskId);
    const recipientIds = Array.from(
      new Set([targetTask.createdBy, ...(targetTask.assignedTo || []), ...(targetTask.reviewers || [])])
    ).filter((uid) => uid && uid !== currentUser.id);

    const deleteNotifs: NotificationItem[] = recipientIds.map((uid, idx) => ({
      id: `notif-del-${Date.now()}-${idx}`,
      userId: uid,
      title: '🗑️ Công việc đã bị xóa',
      message: `${deletedByName} đã xóa công việc "${targetTask.title}". Lý do: ${trimmedReason}`,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));

    updateNotifications([...deleteNotifs, ...remainingNotifs]);
  };

  // Cấp 3 (Giám Sát) điều phối công việc cho Cấp 4 tiếp nhận hoặc tự mình cùng làm với Cấp 4
  const delegateTaskToStaff = (taskId: string, staffIds: string[], includeSelf: boolean) => {
    if (currentUser.level !== 'LEVEL_3_LEAD') return;
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask || targetTask.status === 'APPROVED') return;
    if (targetTask.isDirectToStaff || targetTask.isManagementOnly) return;
    if (staffIds.length === 0 && !includeSelf) return;

    const nextAssignedTo = Array.from(
      new Set([...(includeSelf ? [currentUser.id] : []), ...staffIds])
    );
    const nextAssignedToNames = nextAssignedTo.map((id) => {
      const u = users.find((user) => user.id === id);
      return u ? getPersonalName(u.name, false) : id;
    });

    const nextReviewers = Array.from(
      new Set([...(targetTask.reviewers || []), currentUser.id])
    );
    const nextReviewerNames = nextReviewers.map((id) => {
      const u = users.find((user) => user.id === id);
      return u ? getPersonalName(u.name, false) : id;
    });

    // Cập nhật lại hạn chót theo ca của nhân sự được điều phối (nếu là Daily và không phải việc cả tổ)
    let nextDueDate = targetTask.dueDate;
    let nextReportDeadline = targetTask.reportDeadline;
    if (targetTask.isDaily && targetTask.dueDate) {
      const deadlineDate = new Date(targetTask.dueDate);
      const resolution = resolveShiftsForAssignees(nextAssignedTo, deadlineDate, getShiftForUser, shiftsConfigMap);
      if (resolution.latestEndCalc) {
        nextDueDate = resolution.latestEndCalc.dueDateIso;
        nextReportDeadline = resolution.latestEndCalc.reportDeadlineIso;
      }
    }

    const updatedTasks = tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            assignedTo: nextAssignedTo,
            assignedToNames: nextAssignedToNames,
            leadId: currentUser.id,
            leadName: getPersonalName(currentUser.name, false),
            reviewers: nextReviewers,
            reviewerNames: nextReviewerNames,
            dueDate: nextDueDate,
            reportDeadline: nextReportDeadline,
          }
        : t
    );
    updateTasks(updatedTasks, { upsertId: taskId });

    const staffRecipients = nextAssignedTo.filter((id) => id !== currentUser.id);
    const delegateNotifs: NotificationItem[] = staffRecipients.map((uid, idx) => ({
      id: `notif-delegate-${Date.now()}-${idx}`,
      userId: uid,
      title: '📋 Giám sát điều phối công việc mới cho bạn',
      message: `${getPersonalName(currentUser.name)} đã điều phối bạn tiếp nhận thực hiện công việc "${targetTask.title}".`,
      taskId: targetTask.id,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));
    if (delegateNotifs.length > 0) {
      updateNotifications([...delegateNotifs, ...notifications]);
    }
  };

  // Cập nhật nhanh tiến độ công việc (Dành cho Cấp 1, Cấp 2, Giám sát hoặc Người được giao)
  const updateTaskProgress = (
    taskId: string,
    progressData: {
      percent: number;
      note: string;
      attachments?: any[];
    }
  ) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    const percent = Math.min(100, Math.max(0, progressData.percent));
    const nowIso = new Date().toISOString();
    const isLeadAutoSubmit = currentUser.level === 'LEVEL_3_LEAD' && percent === 100 && targetTask.status !== 'APPROVED';
    const updateItem: TaskProgressUpdate = {
      id: `prog-${Date.now()}`,
      taskId,
      updatedBy: currentUser.id,
      updatedByName: getPersonalName(currentUser.name, false),
      updatedByLevel: currentUser.level,
      percent,
      note: progressData.note,
      attachments: progressData.attachments || [],
      updatedAt: nowIso,
    };

    const autoLeadReport: TaskReport | null = isLeadAutoSubmit
      ? {
          id: `rep-${Date.now()}`,
          taskId,
          submittedBy: currentUser.id,
          submittedByName: getPersonalName(currentUser.name, true),
          summary: progressData.note || 'Đã hoàn thành 100% công việc',
          attachments: progressData.attachments || [],
          reportType: 'COMPLETION',
          progressPercent: 100,
          status: 'PENDING_REVIEW',
          submittedAt: nowIso,
          leadStatus: 'LEAD_ACCEPTED',
          leadReviewedBy: currentUser.id,
          leadReviewedByName: getPersonalName(currentUser.name, true),
          leadReviewedAt: nowIso,
          leadFeedback: 'Cấp 3 cập nhật hoàn thành 100% & xác nhận sơ duyệt',
        }
      : null;

    const newTasks = tasks.map((t) => {
      if (t.id === taskId) {
        return {
          ...t,
          status: isLeadAutoSubmit
            ? ('SUBMITTED' as const)
            : t.status === 'TODO'
            ? ('IN_PROGRESS' as const)
            : t.status,
          progressPercent: percent,
          progressUpdates: [...(t.progressUpdates || []), updateItem],
          reports: autoLeadReport ? [...(t.reports || []), autoLeadReport] : t.reports,
        };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    // Gửi thông báo đến người giao việc và reviewers (nếu không phải chính người đó cập nhật)
    const fallbackApproverIds = isLeadAutoSubmit
      ? users
          .filter(
            (u) =>
              u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY'
          )
          .map((u) => u.id)
      : [];

    const notifyUserIds = Array.from(
      new Set([targetTask.createdBy, ...(targetTask.reviewers || []), ...fallbackApproverIds])
    ).filter((uid) => uid !== currentUser.id);

    if (notifyUserIds.length > 0) {
      const progNotifs: NotificationItem[] = notifyUserIds.map((uid, idx) => ({
        id: `notif-${Date.now()}-prog-${idx}`,
        userId: uid,
        title: isLeadAutoSubmit
          ? 'Cấp 3 đã sơ duyệt — Chờ Cấp 1 & Cấp 2 duyệt'
          : 'Cập nhật tiến độ công việc',
        message: isLeadAutoSubmit
          ? `${getPersonalName(currentUser.name, false)} (Cấp 3) đã cập nhật hoàn thành 100% & ghi nhận sơ duyệt cho việc "${targetTask.title}". Vui lòng kiểm tra nghiệm thu.`
          : `${getPersonalName(currentUser.name, false)} đã cập nhật tiến độ (${percent}%) cho việc "${targetTask.title}": ${progressData.note || 'Không có ghi chú'}.`,
        taskId: targetTask.id,
        isRead: false,
        createdAt: nowIso,
      }));
      updateNotifications([...progNotifs, ...notifications]);
    }
  };

  // Submit report (Hỗ trợ cả báo cáo tiến độ hôm nay hoặc báo cáo hoàn thành nghiệm thu)
  const submitReport = (taskId: string, reportData: Omit<TaskReport, 'id' | 'submittedAt' | 'status'>) => {
    const isProgressReport = reportData.reportType === 'PROGRESS';
    const percent = reportData.progressPercent !== undefined ? Math.min(100, Math.max(0, reportData.progressPercent)) : 100;

    const isLeadSubmitter = currentUser.level === 'LEVEL_3_LEAD';
    const newReport: TaskReport = {
      ...reportData,
      id: `rep-${Date.now()}`,
      status: isProgressReport ? 'ACCEPTED' : 'PENDING_REVIEW',
      submittedAt: new Date().toISOString(),
      ...(isLeadSubmitter && !isProgressReport
        ? {
            leadStatus: 'LEAD_ACCEPTED' as const,
            leadReviewedBy: currentUser.id,
            leadReviewedByName: getPersonalName(currentUser.name, true),
            leadReviewedAt: new Date().toISOString(),
            leadFeedback: 'Cấp 3 đã thực hiện & xác nhận sơ duyệt',
          }
        : {}),
    };

    const targetTask = tasks.find((t) => t.id === taskId);
    const newTasks = tasks.map((t) => {
      if (t.id === taskId) {
        const currentUpdates = t.progressUpdates || [];
        const newProgressUpdate: TaskProgressUpdate = {
          id: `prog-${Date.now()}`,
          taskId,
          updatedBy: currentUser.id,
          updatedByName: getPersonalName(currentUser.name, false),
          updatedByLevel: currentUser.level,
          percent: isProgressReport ? percent : 100,
          note: reportData.summary + (reportData.notes ? ` - ${reportData.notes}` : ''),
          attachments: isProgressReport ? (reportData.attachments || []) : [],
          updatedAt: new Date().toISOString(),
  };

        return {
          ...t,
          status: isProgressReport ? (t.status === 'TODO' ? ('IN_PROGRESS' as const) : t.status) : ('SUBMITTED' as const),
          progressPercent: isProgressReport ? percent : 100,
          progressUpdates: [...currentUpdates, newProgressUpdate],
          reports: [...(t.reports || []), newReport],
  };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    if (!isProgressReport && targetTask) {
      const prevReport =
        targetTask.reports && targetTask.reports.length > 0
          ? targetTask.reports[targetTask.reports.length - 1]
          : undefined;
      notifyReportSubmittedToZalo({
        task: targetTask,
        report: newReport,
        users,
        submitter: currentUser,
        previousReportStatus: prevReport?.status,
      });
    }

    // Gửi thông báo đến CẢ Trưởng phòng và Thư ký (tất cả reviewers trong task, trừ chính người nộp)
    if (targetTask) {
      const fallbackApproverIds = users
        .filter(
          (u) =>
            u.level === 'LEVEL_1_MANAGER' ||
            u.level === 'LEVEL_2_SECRETARY' ||
            u.role === 'MANAGER' ||
            u.role === 'SECRETARY'
        )
        .map((u) => u.id);
      const notifyReviewerIds = Array.from(
        new Set([...(targetTask.reviewers || []), ...(isLeadSubmitter ? fallbackApproverIds : [])])
      ).filter((uid) => uid !== currentUser.id);

      if (notifyReviewerIds.length > 0) {
        const reviewerNotifs: NotificationItem[] = notifyReviewerIds.map((reviewerId, idx) => {
          const reviewerObj = users.find((u) => u.id === reviewerId);
          const isSecretary = reviewerObj?.role === 'SECRETARY' || reviewerObj?.level === 'LEVEL_2_SECRETARY';

          return {
            id: `notif-${Date.now()}-rev-${idx}`,
            userId: reviewerId,
            title: isProgressReport
              ? 'Cập nhật tiến độ công việc hôm nay'
              : isLeadSubmitter
              ? 'Cấp 3 đã sơ duyệt — Chờ Cấp 1 & Cấp 2 duyệt'
              : isSecretary
              ? 'Báo cáo mới gửi đến (Nhân Viên Điều Phối đồng nhận)'
              : 'Báo cáo mới cần duyệt',
            message: isProgressReport
              ? `${getPersonalName(currentUser.name, false)} đã cập nhật tiến độ (${percent}%) cho việc "${targetTask.title}".`
              : isLeadSubmitter
              ? `${getPersonalName(currentUser.name, false)} (Cấp 3) đã nộp kết quả & ghi nhận sơ duyệt cho việc "${targetTask.title}". Vui lòng kiểm tra nghiệm thu.`
              : `${getPersonalName(currentUser.name, false)} đã nộp báo cáo kèm kết quả cho việc "${targetTask.title}".`,
            taskId: targetTask.id,
            isRead: false,
            createdAt: new Date().toISOString(),
          };
        });

        updateNotifications([...reviewerNotifs, ...notifications]);
      }
    }
  };

  // Review report (Thẩm quyền phân tầng: Cấp 3 duyệt sơ bộ hiện trường, Cấp 1 & 2 nghiệm thu hoàn tất. Chống xung đột: Yêu cầu sửa đổi có quyền ưu tiên cao nhất)
  const reviewReport = (taskId: string, reportId: string, status: 'ACCEPTED' | 'REVISION_NEEDED', feedback?: string) => {
    let assignedMembers: string[] = [];
    let taskTitle = '';
    let taskReviewers: string[] = [];
    let taskCreatedBy = '';
    let isPreliminaryLeadApproval = false;
    const isLeadReviewer = currentUser.level === 'LEVEL_3_LEAD';

    const newTasks = tasks.map((t) => {
      if (t.id === taskId) {
        assignedMembers = t.assignedTo;
        taskTitle = t.title;
        taskReviewers = t.reviewers || [];
        taskCreatedBy = t.createdBy || '';

        // Điểm 1 (Rủi ro 1: Chống xung đột duyệt):
        // Nếu báo cáo hiện tại đang ở trạng thái REVISION_NEEDED, không cho phép ai bấm duyệt đè khi nhân viên chưa nộp báo cáo mới
        const currentRep = (t.reports || []).find((r) => r.id === reportId);
        if (status === 'ACCEPTED' && currentRep?.status === 'REVISION_NEEDED') {
          return t;
        }

        // Cơ chế duyệt:
        // - Công việc bảo trì định kỳ năm (t.maintenanceMeta): BẮT BUỘC phải có Cấp 1 duyệt mới hoàn thành (APPROVED).
        //   Nếu Cấp 2 hoặc Cấp 3 bấm ACCEPTED -> chỉ là duyệt sơ bộ, giữ SUBMITTED chờ Cấp 1 nghiệm thu cuối.
        // - Các công việc khác: Cấp 3 duyệt sơ bộ việc do Cấp 1/2 giao -> giữ SUBMITTED chờ Cấp 1/2 chốt.
        const isMaintRequiresLevel1 = Boolean(t.maintenanceMeta) && !isLevel1Manager(currentUser);
        const isLeadPreliminary = isLeadReviewer || isMaintRequiresLevel1;
        if (isLeadPreliminary && status === 'ACCEPTED') {
          isPreliminaryLeadApproval = true;
        }

        const updatedReports = (t.reports || []).map((r) => {
          if (r.id === reportId) {
            if (isLeadPreliminary) {
              // Cấp 3 (Giám sát) duyệt sơ bộ hiện trường -> giữ nguyên r.status ('PENDING_REVIEW') nếu ACCEPTED để chờ Cấp 1/2 chốt
              return {
                ...r,
                status: status === 'REVISION_NEEDED' ? ('REVISION_NEEDED' as const) : r.status,
                leadStatus: status === 'ACCEPTED' ? ('LEAD_ACCEPTED' as const) : ('REVISION_NEEDED' as const),
                leadFeedback: feedback,
                leadReviewedBy: currentUser.id,
                leadReviewedByName: getPersonalName(currentUser.name, true),
                leadReviewedAt: new Date().toISOString(),
                managerFeedback: status === 'REVISION_NEEDED' ? feedback : r.managerFeedback,
  };
            } else {
              // Cấp 1, Cấp 2 hoặc chính người tạo việc nghiệm thu hoàn tất
              return {
                ...r,
                status,
                managerFeedback: feedback,
                reviewedBy: currentUser.id,
                reviewedByName: getPersonalName(currentUser.name, true),
                reviewedAt: new Date().toISOString(),
  };
            }
          }
          return r;
        });

        // Xác định trạng thái của Task (Hướng A):
        // - Nếu bất kỳ ai bấm REVISION_NEEDED -> Khóa task về REJECTED ngay lập tức
        // - Nếu Cấp 3 duyệt sơ bộ việc do Cấp 1/2 giao -> Giữ nguyên SUBMITTED chờ Cấp 1/2 nghiệm thu cuối
        // - Nếu Cấp 1/Cấp 2/người tạo việc bấm ACCEPTED -> Chuyển sang APPROVED
        let nextTaskStatus: TaskStatus = t.status;
        if (status === 'REVISION_NEEDED') {
          nextTaskStatus = 'REJECTED';
        } else if (status === 'ACCEPTED') {
          nextTaskStatus = isLeadPreliminary ? 'SUBMITTED' : 'APPROVED';
        }

        return {
          ...t,
          status: nextTaskStatus,
          reports: updatedReports,
  };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    // Tự động cập nhật dấu "Đã làm" trên Bảng Bảo Trì Năm CHỈ KHI Cấp 1 duyệt hoàn tất công việc bảo trì
    const approvedMaintTask = newTasks.find((t) => t.id === taskId);
    if (
      status === 'ACCEPTED' &&
      !isPreliminaryLeadApproval &&
      isLevel1Manager(currentUser) &&
      approvedMaintTask?.maintenanceMeta
    ) {
      const { itemId, year, week } = approvedMaintTask.maintenanceMeta;
      markMaintenanceDone({
        itemId,
        year,
        week,
        note: `Hoàn tất qua Cấp 1 nghiệm thu công việc #${approvedMaintTask.id}`,
      });
    }

    const nowIso = new Date().toISOString();
    const nowTs = Date.now();
    const isApproved = status === 'ACCEPTED';

    if (isPreliminaryLeadApproval) {
      const approvedTask = newTasks.find((t) => t.id === taskId);
      const approvedReport = approvedTask?.reports?.find((r) => r.id === reportId);
      if (approvedTask && approvedReport) {
        notifyLeadApprovedReportToZalo({
          task: approvedTask,
          report: approvedReport,
          users,
          leadUser: currentUser,
          feedback,
        });
      }

      // 1. Báo nhân viên biết Giám sát đã duyệt sơ bộ hiện trường
      const memberNotifs: NotificationItem[] = assignedMembers.map((memberId, idx) => ({
        id: `notif-${nowTs}-lead-ok-${idx}`,
        userId: memberId,
        title: 'Giám sát đã duyệt hiện trường ✓',
        message: `${getPersonalName(currentUser.name)} (Giám Sát Hiện Trường) đã duyệt sơ bộ việc "${taskTitle}". Đang chờ Ban Quản Lý / Điều Phối nghiệm thu cuối.`,
        taskId,
        isRead: false,
        createdAt: nowIso,
      }));

      // 2. Báo Cấp 1 / Cấp 2 / người tạo việc vào nghiệm thu hoàn tất
      const finalReviewerIds = Array.from(new Set([taskCreatedBy, ...taskReviewers])).filter(
        (uid) => uid && uid !== currentUser.id && !assignedMembers.includes(uid)
      );
      const upperNotifs: NotificationItem[] = finalReviewerIds.map((uid, idx) => ({
        id: `notif-${nowTs}-lead-final-${idx}`,
        userId: uid,
        title: '📋 Giám sát đã duyệt sơ bộ — Chờ nghiệm thu cuối',
        message: `${getPersonalName(currentUser.name)} (Giám Sát Hiện Trường) đã duyệt hiện trường công việc "${taskTitle}". Vui lòng kiểm tra và phê duyệt nghiệm thu hoàn tất.`,
        taskId,
        isRead: false,
        createdAt: nowIso,
      }));

      updateNotifications([...memberNotifs, ...upperNotifs, ...notifications]);
    } else {
      // Bắn thông báo kết quả duyệt cuối (hoặc yêu cầu sửa) về cho TẤT CẢ các thành viên thực hiện
      const feedbackNotifs: NotificationItem[] = assignedMembers.map((memberId, idx) => ({
        id: `notif-${nowTs}-fb-${idx}`,
        userId: memberId,
        title: isApproved ? 'Báo cáo đã được DUYỆT ĐẠT ✓' : 'Báo cáo CẦN CHỈNH SỬA LẠI ⚠️',
        message: isApproved
          ? `${getPersonalName(currentUser.name)} (${currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY' ? 'Nhân Viên Điều Phối' : currentUser.level === 'LEVEL_3_LEAD' ? 'Giám Sát' : 'Trưởng phòng'}) đã duyệt việc "${taskTitle}".`
          : `${getPersonalName(currentUser.name)} yêu cầu sửa lại việc "${taskTitle}". Ý kiến: ${feedback || 'Vui lòng kiểm tra lại.'}`,
        taskId,
        isRead: false,
        createdAt: nowIso,
      }));

      updateNotifications([...feedbackNotifs, ...notifications]);
    }
  };

  // Chủ động thay đổi thời gian hoàn thành / Gia hạn & Chuyển giao công việc
  const extendTaskDeadline = (
    taskId: string,
    newDeadlineIso: string,
    reason?: string,
    newAssigneeId?: string
  ) => {
    let oldAssignedMembers: string[] = [];
    let taskTitle = '';
    let targetNewUser: User | undefined;

    if (newAssigneeId) {
      targetNewUser = users.find((u) => u.id === newAssigneeId);
    }

    const newTasks = tasks.map((t) => {
      if (t.id === taskId) {
        oldAssignedMembers = t.assignedTo;
        taskTitle = t.title;
        const oldDeadline = t.reportDeadline || t.dueDate;

        const isReassigned = !!(targetNewUser && !t.assignedTo.includes(targetNewUser.id));
        const updatedAssignedTo = isReassigned ? [targetNewUser!.id] : t.assignedTo;
        const updatedAssignedToNames = isReassigned ? [targetNewUser!.name] : t.assignedToNames;

        const actionType: 'EXTEND' | 'REASSIGN' | 'EXTEND_AND_REASSIGN' = isReassigned
          ? oldDeadline !== newDeadlineIso
            ? 'EXTEND_AND_REASSIGN'
            : 'REASSIGN'
          : 'EXTEND';

        const newExt: TaskExtensionHistoryItem = {
          extendedAt: new Date().toISOString(),
          extendedBy: currentUser.id,
          extendedByName: getPersonalName(currentUser.name, true),
          oldDeadline,
          newDeadline: newDeadlineIso,
          reason,
          reassignedFromNames: isReassigned ? t.assignedToNames : undefined,
          reassignedToNames: isReassigned ? updatedAssignedToNames : undefined,
          actionType,
  };

        // Nếu là công việc nhiều ngày, cập nhật lại số ngày tương ứng với hạn mới
        let updatedDurationDays = t.durationDays;
        if (t.durationDays && t.durationDays > 1) {
          const sDate = new Date(t.startDate || t.createdAt);
          const eDate = new Date(newDeadlineIso);
          if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
            const diffTime = eDate.getTime() - sDate.getTime();
            const calcDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            if (calcDays >= 1) {
              updatedDurationDays = calcDays;
            }
          }
        }

        return {
          ...t,
          dueDate: newDeadlineIso,
          reportDeadline: newDeadlineIso,
          durationDays: updatedDurationDays,
          assignedTo: updatedAssignedTo,
          assignedToNames: updatedAssignedToNames,
          // Đóng pending extensionRequest nếu có
          extensionRequest:
            t.extensionRequest?.status === 'PENDING'
              ? {
                  ...t.extensionRequest,
                  status: 'APPROVED' as const,
                  reviewedBy: currentUser.id,
                  reviewedByName: getPersonalName(currentUser.name, true),
                  reviewedAt: new Date().toISOString(),
                  feedback: reason || 'Đã phê duyệt gia hạn',
                  assignedReplacementId: targetNewUser?.id,
                  assignedReplacementName: targetNewUser?.name,
                }
              : t.extensionRequest,
          // Nếu task trước đó bị REJECTED hoặc quá hạn thì đưa về TODO để làm tiếp
          status: t.status === 'REJECTED' ? ('TODO' as const) : t.status,
          extensionHistory: [...(t.extensionHistory || []), newExt],
  };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    const formattedNewDeadline = new Date(newDeadlineIso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const notifs: NotificationItem[] = [];

    // Thông báo cho nhân sự cũ
    oldAssignedMembers.forEach((mId, idx) => {
      notifs.push({
        id: `notif-${Date.now()}-ext-${idx}`,
        userId: mId,
        title: targetNewUser ? '🔄 Điều phối / Chuyển giao công việc' : '🔄 Gia hạn thời gian hoàn thành',
        message: targetNewUser
          ? `${getPersonalName(currentUser.name, true)} đã chuyển giao công việc "${taskTitle}" cho ${getPersonalName(targetNewUser.name)}. Hạn mới: ${formattedNewDeadline}.${reason ? ` Lý do: ${reason}` : ''}`
          : `${getPersonalName(currentUser.name, true)} vừa gia hạn công việc "${taskTitle}". Hạn mới: ${formattedNewDeadline}.${reason ? ` Lý do: ${reason}` : ''}`,
        taskId,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    });

    // Nếu chuyển giao cho nhân sự mới
    if (targetNewUser && !oldAssignedMembers.includes(targetNewUser.id)) {
      notifs.push({
        id: `notif-${Date.now()}-newassignee`,
        userId: targetNewUser.id,
        title: '📋 Tiếp nhận công việc bàn giao',
        message: `${getPersonalName(currentUser.name, true)} vừa bàn giao công việc "${taskTitle}" cho bạn. Hạn nộp báo cáo: ${formattedNewDeadline}.${reason ? ` Ghi chú: ${reason}` : ''}`,
        taskId,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }

    updateNotifications([...notifs, ...notifications]);
  };

  // Cấp 4 (Nhân viên) gửi yêu cầu xin gia hạn & đề xuất bàn giao
  const requestTaskExtension = (
    taskId: string,
    requestedNewDeadline: string,
    reason: string,
    suggestedAssigneeId?: string
  ) => {
    let taskTitle = '';
    let creatorId = '';
    let leadId = '';
    let suggestedUser: User | undefined;

    if (suggestedAssigneeId) {
      suggestedUser = users.find((u) => u.id === suggestedAssigneeId);
    }

    const newTasks = tasks.map((t) => {
      if (t.id === taskId) {
        taskTitle = t.title;
        creatorId = t.createdBy;
        leadId = t.leadId || '';

        const newReq: TaskExtensionRequest = {
          id: `req-ext-${Date.now()}`,
          taskId,
          requestedBy: currentUser.id,
          requestedByName: getPersonalName(currentUser.name, true),
          requestedNewDeadline,
          reason,
          suggestedAssigneeId,
          suggestedAssigneeName: suggestedUser ? getPersonalName(suggestedUser.name, true) : undefined,
          requestedAt: new Date().toISOString(),
          status: 'PENDING',
  };

        return {
          ...t,
          extensionRequest: newReq,
  };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    const formattedReqDeadline = new Date(requestedNewDeadline).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    // Người nhận thông báo: Người trực tiếp tạo task, Cấp 1, Cấp 2, và Lead phụ trách
    const recipientIds = new Set<string>();
    if (creatorId && creatorId !== currentUser.id) recipientIds.add(creatorId);
    if (leadId && leadId !== currentUser.id) recipientIds.add(leadId);
    users
      .filter((u) => u.role !== 'ADMIN' && (u.level === 'LEVEL_1_MANAGER' || u.level === 'LEVEL_2_SECRETARY' || u.role === 'MANAGER' || u.role === 'SECRETARY'))
      .forEach((u) => recipientIds.add(u.id));
    recipientIds.delete(currentUser.id);

    const notifs: NotificationItem[] = Array.from(recipientIds).map((recId, idx) => ({
      id: `notif-${Date.now()}-reqext-${idx}`,
      userId: recId,
      title: '⏳ Yêu cầu xin gia hạn / bàn giao công việc',
      message: `${getPersonalName(currentUser.name, true)} xin gia hạn việc "${taskTitle}" đến ${formattedReqDeadline}.${suggestedUser ? ` Đề xuất bàn giao cho: ${getPersonalName(suggestedUser.name)}.` : ''} Lý do: ${reason}`,
      taskId,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));

    updateNotifications([...notifs, ...notifications]);

    const updatedTaskForExt = newTasks.find((t) => t.id === taskId);
    if (updatedTaskForExt?.extensionRequest) {
      notifyExtensionRequestToZalo({
        task: updatedTaskForExt,
        extRequest: updatedTaskForExt.extensionRequest,
        users,
        requester: currentUser,
      });
    }
  };

  // Cấp trên / Người giao việc phê duyệt yêu cầu gia hạn và có thể chỉ định người thay thế
  const approveTaskExtension = (
    taskId: string,
    approvedDeadline: string,
    replacementAssigneeId?: string,
    feedback?: string
  ) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    extendTaskDeadline(
      taskId,
      approvedDeadline,
      feedback || 'Đã phê duyệt yêu cầu xin gia hạn',
      replacementAssigneeId
    );
    if (targetTask?.extensionRequest) {
      notifyExtensionDecisionToZalo({
        task: targetTask,
        extRequest: { ...targetTask.extensionRequest, requestedNewDeadline: approvedDeadline },
        approved: true,
        reviewerName: getPersonalName(currentUser.name, false),
        reason: feedback,
      });
    }
  };

  // Từ chối yêu cầu gia hạn
  const rejectTaskExtension = (taskId: string, feedback: string) => {
    let requesterId = '';
    let taskTitle = '';

    const newTasks = tasks.map((t) => {
      if (t.id === taskId && t.extensionRequest) {
        requesterId = t.extensionRequest.requestedBy;
        taskTitle = t.title;

        return {
          ...t,
          extensionRequest: {
            ...t.extensionRequest,
            status: 'REJECTED' as const,
            reviewedBy: currentUser.id,
            reviewedByName: getPersonalName(currentUser.name, true),
            reviewedAt: new Date().toISOString(),
            feedback,
          },
  };
      }
      return t;
    });

    updateTasks(newTasks, { upsertId: taskId });

    if (requesterId) {
      const notif: NotificationItem = {
        id: `notif-${Date.now()}-rejext`,
        userId: requesterId,
        title: '❌ Yêu cầu gia hạn không được chấp thuận',
        message: `${getPersonalName(currentUser.name, true)} đã từ chối yêu cầu gia hạn công việc "${taskTitle}". Lý do: ${feedback || 'Vui lòng hoàn thành theo tiến độ hiện tại.'}`,
        taskId,
        isRead: false,
        createdAt: new Date().toISOString(),
  };
      updateNotifications([notif, ...notifications]);
    }

    const rejectedTask = newTasks.find((t) => t.id === taskId);
    if (rejectedTask?.extensionRequest) {
      notifyExtensionDecisionToZalo({
        task: rejectedTask,
        extRequest: rejectedTask.extensionRequest,
        approved: false,
        reviewerName: getPersonalName(currentUser.name, false),
        reason: feedback,
      });
    }
  };

  // Gia hạn nhanh sang ca làm việc ngày mai
  const rolloverTaskToTomorrow = (taskId: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = formatLocalDate(tomorrow);

    const firstAssignee = targetTask.assignedTo[0];
    const tomorrowShift = firstAssignee ? getShiftForUser(firstAssignee, tomorrowStr) : undefined;
    const shiftCalc = calculateShiftTimes(tomorrowShift?.shiftId || 'HANH_CHINH', tomorrow);

    extendTaskDeadline(
      taskId,
      shiftCalc.reportDeadlineIso,
      `Chuyển tiếp sang ca trực ngày mai (${shiftCalc.formattedShiftText})`
    );
  };

  const toggleDismissOverdue = (taskId: string, reason?: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    // Quy định: chỉ cho phép bỏ qua nếu công việc quá hạn >= 30 ngày (hoặc đang bật lại thông báo)
    if (!targetTask.isDismissedOverdue) {
      const deadline = targetTask.reportDeadline ? new Date(targetTask.reportDeadline) : (targetTask.dueDate ? new Date(targetTask.dueDate) : null);
      if (deadline && !isNaN(deadline.getTime())) {
        const overdueDays = Math.floor((Date.now() - deadline.getTime()) / (24 * 3600 * 1000));
        if (overdueDays < 30) {
          alert(`Chỉ được phép bỏ qua thông báo khi công việc đã quá hạn từ 30 ngày trở lên (hiện tại mới quá hạn ${Math.max(0, overdueDays)} ngày).`);
          return;
        }
      }
    }

    let newStatus = false;
    let taskTitle = '';
    const updatedTasks = tasks.map((t) => {
      if (t.id === taskId) {
        newStatus = !t.isDismissedOverdue;
        taskTitle = t.title;
        return {
          ...t,
          isDismissedOverdue: newStatus,
          dismissedOverdueAt: newStatus ? new Date().toISOString() : undefined,
          dismissedOverdueBy: newStatus ? currentUser.id : undefined,
          dismissedOverdueByName: newStatus ? getPersonalName(currentUser.name, true) : undefined,
          dismissedOverdueReason: newStatus ? reason || 'Chủ động bỏ qua nhắc nhở quá hạn' : undefined,
  };
      }
      return t;
    });

    updateTasks(updatedTasks, { upsertId: taskId });

    const notif: NotificationItem = {
      id: `notif-dismiss-${taskId}-${Date.now()}`,
      userId: currentUser.id,
      title: newStatus ? '🔕 Đã tắt nhắc nhở công việc' : '🔔 Đã bật lại nhắc nhở công việc',
      message: newStatus
        ? `Công việc "${taskTitle}" đã được tắt nhắc nhở quá hạn để tránh làm phiền.`
        : `Công việc "${taskTitle}" đã được bật lại cơ chế thông báo nhắc nhở.`,
      taskId,
      isRead: false,
      createdAt: new Date().toISOString(),
  };
    updateNotifications([notif, ...notifications]);
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === id);
      const updated = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(updated));
      if (target) saveNotificationsSafelyToCloud([{ ...target, isRead: true }]);
      return updated;
    });
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => {
      const changed = prev
        .filter((n) => !n.isRead && (n.userId === currentUser.id || !n.userId))
        .map((n) => ({ ...n, isRead: true }));
      const updated = prev.map((n) =>
        n.userId === currentUser.id || !n.userId ? { ...n, isRead: true } : n
      );
      safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(updated));
      if (changed.length > 0) saveNotificationsSafelyToCloud(changed);
      return updated;
    });
  };

  const unreadCount = notifications.filter(
    (n) => (n.userId === currentUser.id || !n.userId) && !n.isRead
  ).length;

  // Đồng bộ chấm đỏ số lượng thông báo lên biểu tượng App ngoài màn hình chính điện thoại
  useEffect(() => {
    setAppIconBadge(isAuthenticated ? unreadCount : 0);
  }, [unreadCount, isAuthenticated]);

  const sendMessage = (data: {
    channelType: ChatChannelType;
    channelId: string;
    recipientId?: string;
    content: string;
    imageUrl?: string;
    taskId?: string;
    taskTitle?: string;
    replyTo?: ChatMessage['replyTo'];
    mentions?: string[];
  }) => {
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: currentUser.id,
      senderName: getPersonalName(currentUser.name, false),
      senderAvatar: currentUser.avatar,
      senderLevel: currentUser.level,
      channelType: data.channelType,
      channelId: data.channelId,
      recipientId: data.channelType === 'DIRECT' ? data.recipientId : undefined,
      content: data.content.trim(),
      imageUrl: data.imageUrl,
      taskId: data.taskId,
      taskTitle: data.taskTitle,
      replyTo: data.replyTo,
      mentions: data.mentions && data.mentions.length > 0 ? data.mentions : undefined,
      createdAt: new Date().toISOString(),
      readBy: [currentUser.id],
    };

    setMessages((prev) => {
      const updated = [...prev, newMsg];
      const authorized = updated.filter((m) => canUserAccessMessage(currentUser, m, teams));
      safeLocalStorageSet(STORAGE_KEYS.MESSAGES, JSON.stringify(authorized));
      return updated;
    });

    fetch('/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: newMsg.id,
        channelType: newMsg.channelType,
        channelId: newMsg.channelId,
        recipientId: newMsg.recipientId,
        content: newMsg.content,
        imageUrl: newMsg.imageUrl,
        taskId: newMsg.taskId,
        taskTitle: newMsg.taskTitle,
        replyTo: newMsg.replyTo,
        mentions: newMsg.mentions,
      }),
    }).catch((err) => console.warn('[Chat] POST /api/chat/messages failed:', err));
  };

  const markChannelAsRead = (channelId: string) => {
    let changed = false;
    setMessages((prev) => {
      const updated = prev.map((m) => {
        if (m.channelId === channelId && !m.readBy?.includes(currentUser.id)) {
          changed = true;
          return {
            ...m,
            readBy: [...(m.readBy || []), currentUser.id],
          };
        }
        return m;
      });
      if (changed) {
        const authorized = updated.filter((m) => canUserAccessMessage(currentUser, m, teams));
        safeLocalStorageSet(STORAGE_KEYS.MESSAGES, JSON.stringify(authorized));
        return updated;
      }
      return prev;
    });

    if (changed) {
      fetch('/api/chat/messages', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_read', channelId }),
      }).catch(() => {});
    }
  };

  const reactMessage = (messageId: string, emoji: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const reactions = { ...(m.reactions || {}) };
        const usersSet = new Set(reactions[emoji] || []);
        if (usersSet.has(currentUser.id)) usersSet.delete(currentUser.id);
        else usersSet.add(currentUser.id);
        if (usersSet.size === 0) delete reactions[emoji];
        else reactions[emoji] = Array.from(usersSet);
        return { ...m, reactions };
      })
    );
    fetch('/api/chat/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'react', messageId, emoji }),
    }).catch(() => {});
  };

  const editMessage = (messageId: string, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.senderId === currentUser.id && !m.isRecalled
          ? { ...m, content: trimmed, editedAt: new Date().toISOString() }
          : m
      )
    );
    fetch('/api/chat/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'edit', messageId, content: trimmed }),
    }).catch(() => {});
  };

  const recallMessage = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && (m.senderId === currentUser.id || currentUser.role === 'ADMIN')
          ? { ...m, isRecalled: true, content: '', imageUrl: undefined, taskId: undefined, taskTitle: undefined, isPinned: false }
          : m
      )
    );
    fetch('/api/chat/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'recall', messageId }),
    }).catch(() => {});
  };

  const pinMessage = (messageId: string) => {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isPinned: !m.isPinned } : m)));
    fetch('/api/chat/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'pin', messageId }),
    }).catch(() => {});
  };

  const visibleMessages = useMemo(
    () => messages.filter((m) => canUserAccessMessage(currentUser, m, teams)),
    [messages, currentUser, teams]
  );

  useEffect(() => {
    if (isAuthenticated && visibleMessages.length > 0) {
      safeLocalStorageSet(STORAGE_KEYS.MESSAGES, JSON.stringify(visibleMessages));
    }
  }, [visibleMessages, isAuthenticated]);

  const unreadMessagesCount = visibleMessages.filter((m) => {
    if (m.senderId === currentUser.id) return false;
    if (m.readBy?.includes(currentUser.id)) return false;
    if (m.channelType === 'DIRECT') return m.recipientId === currentUser.id;
    if (m.channelType === 'TEAM') {
      const team = teams.find((t) => t.id === m.channelId);
      if (!team) return false;
      const isMember = team.memberIds.includes(currentUser.id);
      const isLeadership =
        currentUser.level === 'LEVEL_1_MANAGER' ||
        currentUser.role === 'ADMIN' ||
        currentUser.role === 'MANAGER' ||
        currentUser.level === 'LEVEL_2_SECRETARY';
      return isMember || isLeadership;
    }
    return true; // GENERAL
  }).length;

  const importBackup = (backupData: any): boolean => {
    try {
      if (!backupData || typeof backupData !== 'object') return false;
      if (Array.isArray(backupData.users) && backupData.users.length > 0) {
        setUsers(backupData.users);
        safeLocalStorageSet(STORAGE_KEYS.USERS, JSON.stringify(backupData.users));
        saveToCloud('users', backupData.users);
      }
      if (Array.isArray(backupData.teams)) {
        setTeams(backupData.teams);
        safeLocalStorageSet(STORAGE_KEYS.TEAMS, JSON.stringify(backupData.teams));
        saveToCloud('teams', backupData.teams);
      }
      if (Array.isArray(backupData.tasks)) {
        setTasks(backupData.tasks);
        saveTasksToLocalCache(backupData.tasks);
        saveToCloud('tasks', backupData.tasks);
      }
      if (Array.isArray(backupData.notifications)) {
        setNotifications(backupData.notifications);
        safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(backupData.notifications));
        saveToCloud('notifications', backupData.notifications);
      }
      if (Array.isArray(backupData.shifts) && backupData.shifts.length > 0) {
        setShifts(backupData.shifts);
        safeLocalStorageSet(STORAGE_KEYS.SHIFTS, JSON.stringify(backupData.shifts));
        saveToCloud('shifts', backupData.shifts);
      }
      if (Array.isArray(backupData.shiftsConfig) && backupData.shiftsConfig.length > 0) {
        setShiftsConfig(backupData.shiftsConfig);
        safeLocalStorageSet(STORAGE_KEYS.SHIFTS_CONFIG, JSON.stringify(backupData.shiftsConfig));
        saveToCloud('shifts_config', backupData.shiftsConfig);
      }
      return true;
    } catch (e) {
      console.error('Import backup failed:', e);
      return false;
    }
  };

  // ==========================================================
  // TĂNG CA LINH HOẠT (OT): Sắp xếp -> Nhân viên chốt giờ -> Cấp 1/2 duyệt & chỉnh giờ
  // ==========================================================
  const updateOvertimesState = (nextOvertimes: OvertimeAssignment[]) => {
    setOvertimes(nextOvertimes);
    safeLocalStorageSet(STORAGE_KEYS.OVERTIMES, JSON.stringify(nextOvertimes));
    saveToCloud('overtimes', nextOvertimes);
  };

  const assignOvertime = (params: {
    userId: string;
    date: string;
    startTime: string;
    reason: string;
  }) => {
    const canAssignOt =
      currentUser.role === 'ADMIN' ||
      currentUser.level === 'LEVEL_1_MANAGER' ||
      currentUser.level === 'LEVEL_2_SECRETARY' ||
      currentUser.role === 'MANAGER' ||
      currentUser.role === 'SECRETARY';
    if (!canAssignOt) return;

    const targetUser = users.find((u) => u.id === params.userId);
    if (!targetUser) return;

    const newOt: OvertimeAssignment = {
      id: `ot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: targetUser.id,
      userName: getPersonalName(targetUser.name, false),
      date: params.date,
      startTime: params.startTime,
      reason: params.reason.trim() || 'Tăng ca theo yêu cầu công việc',
      status: 'ASSIGNED',
      assignedBy: currentUser.id,
      assignedByName: getPersonalName(currentUser.name, false),
      assignedAt: new Date().toISOString(),
    };

    updateOvertimesState([newOt, ...overtimes]);

    if (targetUser.id !== currentUser.id) {
      const [y, m, d] = params.date.split('-');
      const notif: NotificationItem = {
        id: `notif-ot-assign-${Date.now()}`,
        userId: targetUser.id,
        title: '🕒 Bạn có lịch Tăng Ca mới',
        message: `${newOt.assignedByName} sắp xếp bạn tăng ca ngày ${d}/${m}/${y} từ ${params.startTime}. Nội dung: ${newOt.reason}`,
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      updateNotifications([notif, ...notifications]);
      notifyOvertimeAssignedToZalo(newOt);
    }
  };

  const submitOvertimeEnd = (params: {
    overtimeId: string;
    startTime?: string;
    endTime: string;
    submitNote?: string;
  }) => {
    const targetOt = overtimes.find((o) => o.id === params.overtimeId);
    if (!targetOt) return;

    const finalStart = params.startTime || targetOt.startTime;
    const hours = calcOvertimeHours(finalStart, params.endTime);

    const updatedOt: OvertimeAssignment = {
      ...targetOt,
      startTime: finalStart,
      endTime: params.endTime,
      calculatedHours: hours,
      submitNote: params.submitNote?.trim() || targetOt.submitNote,
      submittedAt: new Date().toISOString(),
      status: 'PENDING_APPROVAL',
    };

    updateOvertimesState(overtimes.map((o) => (o.id === params.overtimeId ? updatedOt : o)));

    // Gửi thông báo cho Cấp 1 & Cấp 2 vào duyệt chốt giờ OT
    const approverIds = users
      .filter(
        (u) =>
          u.id !== currentUser.id &&
          u.role !== 'ADMIN' &&
          (u.level === 'LEVEL_1_MANAGER' ||
            u.level === 'LEVEL_2_SECRETARY' ||
            u.role === 'MANAGER' ||
            u.role === 'SECRETARY')
      )
      .map((u) => u.id);

    if (approverIds.length > 0) {
      const [y, m, d] = updatedOt.date.split('-');
      const notifs: NotificationItem[] = approverIds.map((uid, idx) => ({
        id: `notif-ot-sub-${Date.now()}-${idx}`,
        userId: uid,
        title: '⏱️ Chờ duyệt chốt giờ Tăng Ca',
        message: `${updatedOt.userName} đã báo kết thúc tăng ca ngày ${d}/${m}/${y} (${finalStart} - ${params.endTime} = ${hours}h).`,
        isRead: false,
        createdAt: new Date().toISOString(),
      }));
      updateNotifications([...notifs, ...notifications]);
    }
  };

  const reviewOvertime = (params: {
    overtimeId: string;
    status: 'APPROVED' | 'REJECTED';
    startTime?: string;
    endTime?: string;
    feedback?: string;
  }) => {
    const targetOt = overtimes.find((o) => o.id === params.overtimeId);
    if (!targetOt) return;
    // Chỉ cho phép duyệt khi nhân viên được chỉ định đã báo cáo giờ tăng ca (PENDING_APPROVAL)
    if (targetOt.status !== 'PENDING_APPROVAL' || !targetOt.endTime) return;

    const finalStart = params.startTime || targetOt.startTime;
    const finalEnd = params.endTime || targetOt.endTime;
    const hours = finalEnd ? calcOvertimeHours(finalStart, finalEnd) : targetOt.calculatedHours || 0;
    const isAdjusted =
      (params.startTime && params.startTime !== targetOt.startTime) ||
      (params.endTime && params.endTime !== targetOt.endTime);

    const reviewerName = getPersonalName(currentUser.name, false);
    const updatedOt: OvertimeAssignment = {
      ...targetOt,
      startTime: finalStart,
      endTime: finalEnd,
      calculatedHours: hours,
      status: params.status,
      approvedBy: currentUser.id,
      approvedByName: reviewerName,
      approvedAt: new Date().toISOString(),
      adjustedByName: isAdjusted ? reviewerName : targetOt.adjustedByName,
      feedback: params.feedback?.trim() || targetOt.feedback,
    };

    updateOvertimesState(overtimes.map((o) => (o.id === params.overtimeId ? updatedOt : o)));

    if (updatedOt.userId !== currentUser.id) {
      const [y, m, d] = updatedOt.date.split('-');
      const notif: NotificationItem = {
        id: `notif-ot-rev-${Date.now()}`,
        userId: updatedOt.userId,
        title: params.status === 'APPROVED' ? '✅ Đã duyệt giờ Tăng Ca' : '❌ Từ chối giờ Tăng Ca',
        message:
          params.status === 'APPROVED'
            ? `${reviewerName} đã duyệt ${hours}h tăng ca ngày ${d}/${m}/${y} (${finalStart} - ${finalEnd}).`
            : `${reviewerName} yêu cầu kiểm tra lại tăng ca ngày ${d}/${m}/${y}. Lý do: ${params.feedback || 'Chưa hợp lệ'}`,
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      updateNotifications([notif, ...notifications]);
      notifyOvertimeDecisionToZalo(updatedOt);
    }
  };

  const deleteOvertime = (overtimeId: string) => {
    updateOvertimesState(overtimes.filter((o) => o.id !== overtimeId));
  };

  // ==========================================================
  // LỊCH EVENT (SỰ KIỆN) & MẪU CHECKLIST SỰ KIỆN
  // ==========================================================
  const updateEventsState = (nextEvents: CalendarEvent[]) => {
    setEvents(nextEvents);
    safeLocalStorageSet(STORAGE_KEYS.EVENTS, JSON.stringify(nextEvents));
    saveToCloud('events', nextEvents);
  };

  const updateEventTemplatesState = (nextTemplates: EventChecklistTemplate[]) => {
    setEventTemplates(nextTemplates);
    safeLocalStorageSet(STORAGE_KEYS.EVENT_TEMPLATES, JSON.stringify(nextTemplates));
    saveToCloud('event_checklist_templates', nextTemplates);
  };

  const updateEventWorkTemplatesState = (nextTemplates: EventWorkTemplate[]) => {
    setEventWorkTemplates(nextTemplates);
    safeLocalStorageSet(STORAGE_KEYS.EVENT_WORK_TEMPLATES, JSON.stringify(nextTemplates));
    saveToCloud('event_work_templates', nextTemplates);
  };

  const saveEvent = (
    eventData: Partial<CalendarEvent> & {
      id?: string;
      title: string;
      location: CalendarEvent['location'];
      eventDate: string;
    }
  ): CalendarEvent | null => {
    if (!canManageEvents(currentUser)) return null;

    const nowIso = new Date().toISOString();
    const existing = eventData.id ? events.find((e) => e.id === eventData.id) : undefined;
    const canScheduleOt = canDispatchEventTaskAndOt(currentUser);

    const dutyStaffIds = canScheduleOt
      ? Array.isArray(eventData.dutyStaffIds)
        ? eventData.dutyStaffIds
        : existing?.dutyStaffIds || []
      : existing?.dutyStaffIds || [];
    const dutyStaffNames = dutyStaffIds.map((uid) => {
      const u = users.find((usr) => usr.id === uid);
      return getPersonalName(u?.name || uid, false);
    });

    // Nhân viên 2727 không có quyền lên lịch OT -> giữ nguyên cấu hình OT cũ nếu đang sửa, hoặc mặc định false khi tạo mới
    const nextHasOvertime = canScheduleOt
      ? Boolean(eventData.hasOvertime)
      : existing?.hasOvertime || false;
    const rawOtStaffIds = canScheduleOt
      ? eventData.overtimeStaffIds !== undefined
        ? eventData.overtimeStaffIds
        : existing?.overtimeStaffIds
      : existing?.overtimeStaffIds;
    const overtimeStaffIds = nextHasOvertime
      ? resolveEventOvertimeStaffIds(dutyStaffIds, rawOtStaffIds)
      : [];
    const overtimeStaffNames = overtimeStaffIds.map((uid) => {
      const u = users.find((usr) => usr.id === uid);
      return getPersonalName(u?.name || uid, false);
    });
    const nextOtStartTime = canScheduleOt
      ? eventData.overtimeStartTime || eventData.endTime || existing?.overtimeStartTime || '17:00'
      : existing?.overtimeStartTime;
    const nextOtNote = canScheduleOt
      ? eventData.overtimeNote
      : existing?.overtimeNote;

    const normalizedWorkItems = (
      Array.isArray(eventData.workItems) ? eventData.workItems : existing?.workItems || []
    )
      .filter((w) => w.label?.trim())
      .map((w) => {
        const existingWork = existing?.workItems?.find((ew) => ew.id === w.id);
        // Chỉ Cấp 1 & Cấp 2 được phân công người thực hiện trên Yêu cầu công việc
        const rawIds = canScheduleOt
          ? Array.isArray(w.assigneeIds)
            ? w.assigneeIds
            : []
          : existingWork?.assigneeIds || [];
        const aNames = rawIds.map((uid) => {
          const u = users.find((usr) => usr.id === uid);
          return getPersonalName(u?.name || uid, false);
        });
        return {
          ...w,
          label: w.label.trim(),
          assigneeIds: rawIds,
          assigneeNames: aNames,
        };
      });

    const normalizedChecklist = (
      canScheduleOt
        ? Array.isArray(eventData.checklist)
          ? eventData.checklist
          : existing?.checklist || []
        : existing?.checklist || []
    )
      .filter((c) => c.label?.trim())
      .map((c) => ({
        ...c,
        label: c.label.trim(),
      }));

    const nextEvent: CalendarEvent = {
      id: existing?.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: eventData.title.trim(),
      location: eventData.location,
      eventDate: eventData.eventDate,
      startTime: eventData.startTime || existing?.startTime || '08:00',
      endTime: eventData.endTime || existing?.endTime || '17:00',
      requirements: (eventData.requirements ?? existing?.requirements ?? '').trim(),
      workTemplateId: eventData.workTemplateId ?? existing?.workTemplateId,
      workTemplateName: eventData.workTemplateName ?? existing?.workTemplateName,
      workItems: normalizedWorkItems,
      status: eventData.status || existing?.status || 'UPCOMING',
      templateId: canScheduleOt
        ? eventData.templateId ?? existing?.templateId
        : existing?.templateId,
      templateName: canScheduleOt
        ? eventData.templateName ?? existing?.templateName
        : existing?.templateName,
      checklist: normalizedChecklist,
      dutyStaffIds,
      dutyStaffNames,
      hasOvertime: nextHasOvertime,
      overtimeStaffIds: nextHasOvertime ? overtimeStaffIds : [],
      overtimeStaffNames: nextHasOvertime ? overtimeStaffNames : [],
      overtimeStartTime: nextHasOvertime ? nextOtStartTime : undefined,
      overtimeNote: nextHasOvertime ? nextOtNote : undefined,
      createdBy: existing?.createdBy || currentUser.id,
      createdByName: existing?.createdByName || getPersonalName(currentUser.name, false),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextEvents = existing
      ? events.map((e) => (e.id === existing.id ? nextEvent : e))
      : [nextEvent, ...events];
    updateEventsState(nextEvents);

    // Liên kết lịch Tăng Ca (OT) khi Cấp 1 / Cấp 2 bật tăng ca cho nhân viên trực Event
    if (canScheduleOt) {
      let nextOvertimes = [...overtimes];
      let otChanged = false;
      const newlyAssignedOts: OvertimeAssignment[] = [];
      const otStart = nextEvent.overtimeStartTime || nextEvent.endTime || '17:00';
      const otReason =
        nextEvent.overtimeNote?.trim() ||
        `Trực Event: ${nextEvent.title} (${nextEvent.location})`;

      const targetOtStaffIds = nextEvent.overtimeStaffIds || nextEvent.dutyStaffIds;
      if (nextEvent.hasOvertime && targetOtStaffIds.length > 0) {
        const otSet = new Set(targetOtStaffIds);
        // Xóa các OT đang ở trạng thái ASSIGNED của những nhân sự không còn được chọn OT trong Event này
        const beforeLen = nextOvertimes.length;
        nextOvertimes = nextOvertimes.filter(
          (o) =>
            !(
              o.eventId === nextEvent.id &&
              o.status === 'ASSIGNED' &&
              (!otSet.has(o.userId) || o.date !== nextEvent.eventDate)
            )
        );
        if (nextOvertimes.length !== beforeLen) otChanged = true;

        for (const uid of targetOtStaffIds) {
          const alreadyExists = nextOvertimes.some(
            (o) =>
              o.eventId === nextEvent.id &&
              o.userId === uid &&
              o.date === nextEvent.eventDate
          );
          if (!alreadyExists) {
            const targetUser = users.find((u) => u.id === uid);
            if (!targetUser) continue;
            const newOt: OvertimeAssignment = {
              id: `ot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              userId: targetUser.id,
              userName: getPersonalName(targetUser.name, false),
              date: nextEvent.eventDate,
              startTime: otStart,
              reason: otReason,
              status: 'ASSIGNED',
              assignedBy: currentUser.id,
              assignedByName: getPersonalName(currentUser.name, false),
              assignedAt: nowIso,
              eventId: nextEvent.id,
              eventTitle: nextEvent.title,
            };
            nextOvertimes = [newOt, ...nextOvertimes];
            newlyAssignedOts.push(newOt);
            otChanged = true;
          }
        }
      } else {
        // Nếu tắt tăng ca cho Event -> dọn các OT đang ASSIGNED (chưa nộp/duyệt) thuộc Event này
        const beforeLen = nextOvertimes.length;
        nextOvertimes = nextOvertimes.filter(
          (o) => !(o.eventId === nextEvent.id && o.status === 'ASSIGNED')
        );
        if (nextOvertimes.length !== beforeLen) otChanged = true;
      }

      if (otChanged) {
        updateOvertimesState(nextOvertimes);
      }

      if (newlyAssignedOts.length > 0) {
        const [y, m, d] = nextEvent.eventDate.split('-');
        const otNotifs: NotificationItem[] = newlyAssignedOts
          .filter((ot) => ot.userId !== currentUser.id)
          .map((ot, idx) => ({
            id: `notif-ot-evt-${Date.now()}-${idx}`,
            userId: ot.userId,
            title: '🕒 Lịch Tăng Ca trực Event mới',
            message: `${ot.assignedByName} đã lên lịch tăng ca trực Event "${nextEvent.title}" tại ${nextEvent.location} ngày ${d}/${m}/${y} từ ${ot.startTime}.`,
            isRead: false,
            createdAt: nowIso,
          }));
        if (otNotifs.length > 0) {
          updateNotifications([...otNotifs, ...notifications]);
        }
        newlyAssignedOts.forEach((ot) => {
          if (ot.userId !== currentUser.id) {
            notifyOvertimeAssignedToZalo(ot);
          }
        });
      }
    }

    return nextEvent;
  };

  const deleteEvent = (eventId: string) => {
    if (!canManageEvents(currentUser)) return;
    updateEventsState(events.filter((e) => e.id !== eventId));
    if (canDispatchEventTaskAndOt(currentUser)) {
      const remainingOts = overtimes.filter(
        (o) => !(o.eventId === eventId && o.status === 'ASSIGNED')
      );
      if (remainingOts.length !== overtimes.length) {
        updateOvertimesState(remainingOts);
      }
    }
  };

  const toggleEventWorkItem = (eventId: string, itemId: string) => {
    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);
    let changed = false;
    const nextEvents = events.map((ev) => {
      if (ev.id !== eventId) return ev;
      const nextWorkItems = (ev.workItems || []).map((w) => {
        if (w.id !== itemId) return w;
        if (!canToggleEventWorkItem(currentUser, w)) return w;
        changed = true;
        const nextDone = !w.done;
        return {
          ...w,
          done: nextDone,
          doneBy: nextDone ? currentUser.id : undefined,
          doneByName: nextDone ? actorName : undefined,
          doneAt: nextDone ? nowIso : undefined,
        };
      });
      return {
        ...ev,
        workItems: nextWorkItems,
        updatedAt: nowIso,
      };
    });
    if (changed) updateEventsState(nextEvents);
  };

  const toggleEventChecklistItem = (eventId: string, itemId: string) => {
    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);
    let changed = false;
    const nextEvents = events.map((ev) => {
      if (ev.id !== eventId) return ev;
      if (!canToggleEventChecklist(currentUser, ev)) return ev;
      const nextChecklist = (ev.checklist || []).map((c) => {
        if (c.id !== itemId) return c;
        changed = true;
        const nextDone = !c.done;
        return {
          ...c,
          done: nextDone,
          checkStatus: (nextDone ? 'PASS' : 'PENDING') as EventChecklistCheckStatus,
          doneBy: nextDone ? currentUser.id : undefined,
          doneByName: nextDone ? actorName : undefined,
          doneAt: nextDone ? nowIso : undefined,
        };
      });
      return {
        ...ev,
        checklist: nextChecklist,
        updatedAt: nowIso,
      };
    });
    if (changed) updateEventsState(nextEvents);
  };

  const updateEventChecklistItem = async (
    eventId: string,
    itemId: string,
    payload: {
      checkStatus?: EventChecklistCheckStatus;
      note?: string;
      attachments?: Attachment[];
    }
  ) => {
    const existingEv = events.find((e) => e.id === eventId);
    if (!existingEv || !canToggleEventChecklist(currentUser, existingEv)) return;

    const cleanAttachments =
      payload.attachments !== undefined
        ? (await offloadAttachmentList(payload.attachments, supabase, eventId)) || []
        : undefined;

    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);
    let nextSnapshot: CalendarEvent[] | null = null;

    setEvents((prev) => {
      const targetEv = prev.find((e) => e.id === eventId);
      if (!targetEv || !canToggleEventChecklist(currentUser, targetEv)) return prev;
      const next = prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        const nextChecklist = (ev.checklist || []).map((c) => {
          if (c.id !== itemId) return c;
          const nextStatus: EventChecklistCheckStatus =
            payload.checkStatus ??
            c.checkStatus ??
            (c.done ? 'PASS' : 'PENDING');
          const nextDone = nextStatus === 'PASS';
          return {
            ...c,
            checkStatus: nextStatus,
            done: nextDone,
            note: payload.note !== undefined ? payload.note : c.note,
            attachments: cleanAttachments !== undefined ? cleanAttachments : c.attachments,
            doneBy: nextStatus === 'PENDING' ? undefined : currentUser.id,
            doneByName: nextStatus === 'PENDING' ? undefined : actorName,
            doneAt: nextStatus === 'PENDING' ? undefined : nowIso,
          };
        });
        return {
          ...ev,
          checklist: nextChecklist,
          updatedAt: nowIso,
        };
      });
      nextSnapshot = next;
      return next;
    });

    if (nextSnapshot) {
      safeLocalStorageSet(STORAGE_KEYS.EVENTS, JSON.stringify(nextSnapshot));
      saveToCloud('events', nextSnapshot);
    }
  };

  const saveEventTemplate = (
    tplData: Partial<EventChecklistTemplate> & {
      id?: string;
      name: string;
      items: string[];
    }
  ): EventChecklistTemplate | null => {
    if (!canManageEventTemplates(currentUser)) return null;
    const nowIso = new Date().toISOString();
    const existing = tplData.id
      ? eventTemplates.find((t) => t.id === tplData.id)
      : undefined;
    const cleanedItems = (tplData.items || [])
      .map((s) => s.trim())
      .filter(Boolean);

    const nextTpl: EventChecklistTemplate = {
      id: existing?.id || `evtpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: tplData.name.trim(),
      description: tplData.description?.trim() || undefined,
      items: cleanedItems,
      createdBy: existing?.createdBy || currentUser.id,
      createdByName: existing?.createdByName || getPersonalName(currentUser.name, false),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextTemplates = existing
      ? eventTemplates.map((t) => (t.id === existing.id ? nextTpl : t))
      : [nextTpl, ...eventTemplates];
    updateEventTemplatesState(nextTemplates);
    return nextTpl;
  };

  const deleteEventTemplate = (templateId: string) => {
    if (!canManageEventTemplates(currentUser)) return;
    updateEventTemplatesState(eventTemplates.filter((t) => t.id !== templateId));
  };

  const saveEventWorkTemplate = (
    tplData: Partial<EventWorkTemplate> & {
      id?: string;
      name: string;
      items: string[];
    }
  ): EventWorkTemplate | null => {
    if (!canManageEventWorkTemplates(currentUser)) return null;
    const nowIso = new Date().toISOString();
    const existing = tplData.id
      ? eventWorkTemplates.find((t) => t.id === tplData.id)
      : undefined;
    const cleanedItems = (tplData.items || [])
      .map((s) => s.trim())
      .filter(Boolean);

    const nextTpl: EventWorkTemplate = {
      id: existing?.id || `evwtpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: tplData.name.trim(),
      description: tplData.description?.trim() || undefined,
      items: cleanedItems,
      createdBy: existing?.createdBy || currentUser.id,
      createdByName: existing?.createdByName || getPersonalName(currentUser.name, false),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextTemplates = existing
      ? eventWorkTemplates.map((t) => (t.id === existing.id ? nextTpl : t))
      : [nextTpl, ...eventWorkTemplates];
    updateEventWorkTemplatesState(nextTemplates);
    return nextTpl;
  };

  const deleteEventWorkTemplate = (templateId: string) => {
    if (!canManageEventWorkTemplates(currentUser)) return;
    updateEventWorkTemplatesState(eventWorkTemplates.filter((t) => t.id !== templateId));
  };

  // Nhắc nhở Lịch Event trong App (chỉ chạy sau khi đồng bộ xong từ Supabase):
  // Đúng 2 mốc: trước 1 ngày (nhắc chuẩn bị) và sáng ngày diễn ra từ 07:20 (lịch Event hôm nay)
  useEffect(() => {
    if (!isAuthenticated || !hasSyncedFromCloud || events.length === 0) return;

    const checkEventRemindersInApp = () => {
      const now = new Date();
      const todayStr = getTodayDateString(now);
      const vnMinutes = getVnMinutesOfDay(now);
      const pendingEventNotifs: NotificationItem[] = [];

      const eventWatcherIds = users
        .filter(
          (u) =>
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY' ||
              (u.employeeId || '').trim().toUpperCase() === '2727')
        )
        .map((u) => u.id);

      events.forEach((ev) => {
        if (ev.status === 'COMPLETED' || ev.status === 'CANCELLED') return;
        const diffDays = getEventDiffDaysVn(ev.eventDate, now);
        if (diffDays !== 1 && diffDays !== 0) return;
        if (diffDays === 0 && vnMinutes < 7 * 60 + 20) return;

        const workAssigneeIds = (ev.workItems || []).flatMap((w) => w.assigneeIds || []);
        const itemAssigneeIds = (ev.checklist || []).flatMap((c) => c.assigneeIds || []);
        const targetUserIds = Array.from(
          new Set([...(ev.dutyStaffIds || []), ...workAssigneeIds, ...itemAssigneeIds, ...eventWatcherIds])
        );

        targetUserIds.forEach((uid) => {
          const isDayBefore = diffDays === 1;
          const notifId = isDayBefore
            ? `remind-event-before-${ev.id}-${uid}-${todayStr}`
            : `remind-event-today-${ev.id}-${uid}-${todayStr}`;

          if (pendingEventNotifs.some((n) => n.id === notifId)) return;

          const pendingWork = (ev.workItems || []).filter((w) => !w.done);
          const checkSummary =
            pendingWork.length > 0
              ? `Yêu cầu chuẩn bị (${pendingWork.length}): ${pendingWork
                  .slice(0, 2)
                  .map((w) => w.label)
                  .join('; ')}${pendingWork.length > 2 ? '...' : ''}.`
              : ev.requirements || 'Kiểm tra công tác chuẩn bị sự kiện.';

          pendingEventNotifs.push({
            id: notifId,
            userId: uid,
            title: isDayBefore
              ? `📣 [Chuẩn bị Event ngày mai] ${ev.title}`
              : `🗓️ [Lịch Event hôm nay] ${ev.title}`,
            message: isDayBefore
              ? `Ngày mai ${formatVnDateShort(ev.eventDate)} (${ev.startTime}-${ev.endTime}) tại ${ev.location}. ${checkSummary}`
              : `Hôm nay ${formatVnDateShort(ev.eventDate)} (${ev.startTime}-${ev.endTime}) tại ${ev.location}. Trực: ${ev.dutyStaffNames?.join(', ') || 'Chưa phân công'}.`,
            isRead: false,
            createdAt: now.toISOString(),
          });
        });
      });

      if (pendingEventNotifs.length > 0) {
        setNotifications((prev) => {
          const fresh = pendingEventNotifs.filter((n) => !prev.some((p) => p.id === n.id));
          if (fresh.length === 0) return prev;
          const updated = mergeNotificationsSafely(prev, fresh);
          dispatchNewNotificationsPush(fresh);
          safeLocalStorageSet(STORAGE_KEYS.NOTIFS, JSON.stringify(updated));
          saveNotificationsSafelyToCloud(fresh);
          return updated;
        });
      }
    };

    checkEventRemindersInApp();
    const timer = setInterval(checkEventRemindersInApp, 60000);
    return () => clearInterval(timer);
  }, [events, users, isAuthenticated, hasSyncedFromCloud]);

  // =================== QUẢN LÝ TÀI SẢN & NHẬT KÝ SỬA CHỮA ===================
  const updateAssetsState = (nextAssets: Asset[]) => {
    setAssets(nextAssets);
    safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(nextAssets));
    saveToCloud('assets', nextAssets);
  };

  const updateAssetRepairLogsState = (nextLogs: AssetRepairLog[]) => {
    setAssetRepairLogs(nextLogs);
    safeLocalStorageSet(STORAGE_KEYS.ASSET_REPAIR_LOGS, JSON.stringify(nextLogs));
    saveToCloud('asset_repair_logs', nextLogs);
  };

  const saveAsset = async (
    assetData: Partial<Asset> & {
      id?: string;
      code?: string;
      name: string;
      branch: Asset['branch'];
      location: string;
    }
  ): Promise<{ ok: boolean; asset?: Asset; error?: string }> => {
    if (!canManageAssets(currentUser)) {
      return { ok: false, error: 'Bạn không có quyền quản lý tài sản.' };
    }
    const cleanName = (assetData.name || '').trim();
    if (!cleanName) {
      return { ok: false, error: 'Vui lòng nhập Tên thiết bị / Hệ thống.' };
    }

    const existing = assetData.id ? assets.find((a) => a.id === assetData.id) : undefined;
    const rawCode = normalizeAssetCode(assetData.code);
    const isNameManaged = Boolean(assetData.isNameManaged || !rawCode);
    const otherCodes = new Set(
      assets
        .filter((a) => a.id !== existing?.id)
        .map((a) => normalizeAssetCode(a.code))
    );
    const cleanCode = isNameManaged
      ? existing?.isNameManaged && existing.code
        ? existing.code
        : buildInternalCodeFromName(cleanName, otherCodes)
      : rawCode;

    if (!isNameManaged) {
      const duplicate = assets.find(
        (a) => normalizeAssetCode(a.code) === cleanCode && a.id !== existing?.id
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Mã quản lý "${cleanCode}" đã tồn tại (${duplicate.name}). Vui lòng chọn mã khác.`,
        };
      }
    }

    let finalPhotoUrl = assetData.photoUrl ?? existing?.photoUrl;
    if (finalPhotoUrl && finalPhotoUrl.startsWith('data:')) {
      const offloaded = await offloadAttachmentList(
        [
          {
            id: `assetphoto-${cleanCode.toLowerCase()}-${Date.now()}`,
            name: `${cleanCode}.jpg`,
            url: finalPhotoUrl,
            size: finalPhotoUrl.length,
            type: 'image/jpeg',
          },
        ],
        supabase,
        `asset-${cleanCode.toLowerCase()}`
      );
      if (offloaded?.[0]?.url) {
        finalPhotoUrl = offloaded[0].url;
      }
    }

    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);
    const cleanFixedCode = assetData.fixedAssetCode?.trim()
      ? normalizeAssetCode(assetData.fixedAssetCode)
      : undefined;

    const normalizedPoles =
      assetData.lightingPoles !== undefined
        ? assetData.lightingPoles.map((p) => ({
            ...p,
            code: normalizeAssetCode(p.code),
            lampStatuses: syncPoleLampStatuses(p.lampCount, p.lampStatuses),
          }))
        : existing?.lightingPoles;

    const nextAsset: Asset = {
      id: existing?.id || `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: cleanCode,
      isNameManaged,
      isSystem: assetData.isSystem ?? existing?.isSystem ?? Boolean(assetData.subComponents && assetData.subComponents.length > 0),
      fixedAssetCode: cleanFixedCode,
      name: cleanName,
      branch: assetData.branch,
      location: (assetData.location || '').trim() || 'Chưa phân bổ',
      brand: assetData.brand?.trim() || undefined,
      model: assetData.model?.trim() || undefined,
      serialNumber: assetData.serialNumber?.trim() || undefined,
      powerWatt: assetData.powerWatt?.trim() || undefined,
      specs: assetData.specs?.trim() || undefined,
      customSpecs: assetData.customSpecs ?? existing?.customSpecs,
      operatingStatus: assetData.operatingStatus || existing?.operatingStatus || 'NORMAL',
      startDate: assetData.startDate?.trim() || undefined,
      depreciationEndDate: assetData.depreciationEndDate?.trim() || undefined,
      disposalStatus: assetData.disposalStatus || existing?.disposalStatus || 'ACTIVE',
      disposalDate: assetData.disposalDate?.trim() || undefined,
      disposalNote: assetData.disposalNote?.trim() || undefined,
      photoUrl: finalPhotoUrl,
      parentAssetId: assetData.parentAssetId ?? existing?.parentAssetId,
      lightingPoles: normalizedPoles,
      subComponents: assetData.subComponents ?? existing?.subComponents,
      createdBy: existing?.createdBy || currentUser.id,
      createdByName: existing?.createdByName || actorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    let nextSnapshot: Asset[] = [];
    setAssets((prev) => {
      const next = existing
        ? prev.map((a) => (a.id === existing.id ? nextAsset : a))
        : [nextAsset, ...prev];
      nextSnapshot = next;
      return next;
    });
    safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(nextSnapshot));
    saveToCloud('assets', nextSnapshot);

    // Nếu đổi mã thiết bị thì cập nhật denormalized assetCode trên repairLogs
    if (existing && existing.code !== cleanCode) {
      const updatedLogs = assetRepairLogs.map((l) =>
        l.assetId === existing.id ? { ...l, assetCode: cleanCode } : l
      );
      updateAssetRepairLogsState(updatedLogs);
    }

    return { ok: true, asset: nextAsset };
  };

  const bulkImportAssets = (
    incoming: Array<
      Partial<Asset> & { code: string; name: string; branch: Asset['branch']; location: string }
    >,
    mode: 'MERGE' | 'REPLACE' = 'MERGE'
  ) => {
    if (!canManageAssets(currentUser)) return { added: 0, updated: 0, skipped: incoming.length };
    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);

    let added = 0;
    let updated = 0;
    let skipped = 0;

    const baseList: Asset[] = mode === 'REPLACE' ? [] : [...assets];
    const byCode = new Map<string, number>();
    baseList.forEach((a, idx) => byCode.set(normalizeAssetCode(a.code), idx));

    for (const raw of incoming) {
      const cleanCode = normalizeAssetCode(raw.code);
      const cleanName = (raw.name || '').trim();
      if (!cleanCode || !cleanName) {
        skipped++;
        continue;
      }

      const existingIdx = byCode.get(cleanCode);
      if (existingIdx !== undefined) {
        const prev = baseList[existingIdx];
        baseList[existingIdx] = {
          ...prev,
          name: cleanName,
          branch: raw.branch || prev.branch,
          location: (raw.location || '').trim() || prev.location,
          brand: raw.brand?.trim() || prev.brand,
          model: raw.model?.trim() || prev.model,
          serialNumber: raw.serialNumber?.trim() || prev.serialNumber,
          fixedAssetCode: raw.fixedAssetCode?.trim()
            ? normalizeAssetCode(raw.fixedAssetCode)
            : prev.fixedAssetCode,
          powerWatt: raw.powerWatt?.trim() || prev.powerWatt,
          specs: raw.specs?.trim() || prev.specs,
          customSpecs: raw.customSpecs ? { ...(prev.customSpecs || {}), ...raw.customSpecs } : prev.customSpecs,
          startDate: raw.startDate?.trim() || prev.startDate,
          depreciationEndDate: raw.depreciationEndDate?.trim() || prev.depreciationEndDate,
          disposalStatus: raw.disposalStatus || prev.disposalStatus,
          disposalDate: raw.disposalDate?.trim() || prev.disposalDate,
          disposalNote: raw.disposalNote?.trim() || prev.disposalNote,
          operatingStatus: raw.operatingStatus || prev.operatingStatus,
          updatedAt: nowIso,
        };
        updated++;
      } else {
        const created: Asset = {
          id: `asset-${cleanCode.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          code: cleanCode,
          fixedAssetCode: raw.fixedAssetCode?.trim()
            ? normalizeAssetCode(raw.fixedAssetCode)
            : undefined,
          name: cleanName,
          branch: raw.branch || 'OTHER',
          location: (raw.location || '').trim() || 'Chưa phân bổ',
          brand: raw.brand?.trim() || undefined,
          model: raw.model?.trim() || undefined,
          serialNumber: raw.serialNumber?.trim() || undefined,
          powerWatt: raw.powerWatt?.trim() || undefined,
          specs: raw.specs?.trim() || undefined,
          customSpecs: raw.customSpecs,
          operatingStatus: raw.operatingStatus || 'NORMAL',
          startDate: raw.startDate?.trim() || undefined,
          depreciationEndDate: raw.depreciationEndDate?.trim() || undefined,
          disposalStatus: raw.disposalStatus || 'ACTIVE',
          disposalDate: raw.disposalDate?.trim() || undefined,
          disposalNote: raw.disposalNote?.trim() || undefined,
          lightingPoles: raw.branch === 'GOLF_LIGHTING' ? raw.lightingPoles || [] : undefined,
          createdBy: currentUser.id,
          createdByName: actorName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        baseList.push(created);
        byCode.set(cleanCode, baseList.length - 1);
        added++;
      }
    }

    updateAssetsState(baseList);
    return { added, updated, skipped };
  };

  const deleteAsset = (assetId: string) => {
    if (!canManageAssets(currentUser)) return;
    updateAssetsState(assets.filter((a) => a.id !== assetId));
    const remainingLogs = assetRepairLogs.filter((l) => l.assetId !== assetId);
    if (remainingLogs.length !== assetRepairLogs.length) {
      updateAssetRepairLogsState(remainingLogs);
    }
  };

  const updateAssetLightingPoles = async (assetId: string, poles: LightingPole[]) => {
    if (!canManageAssets(currentUser) && !canAddAssetRepairLog(currentUser)) return;
    const nowIso = new Date().toISOString();
    const normalizedPoles: LightingPole[] = [];
    for (const p of poles) {
      let cleanHeadPhotoUrl = p.headPhotoUrl;
      if (cleanHeadPhotoUrl && cleanHeadPhotoUrl.startsWith('data:')) {
        const offloaded = await offloadAttachmentList(
          [
            {
              id: `pole-head-${p.id || Date.now()}`,
              name: `pole-${normalizeAssetCode(p.code)}.jpg`,
              url: cleanHeadPhotoUrl,
              size: cleanHeadPhotoUrl.length,
              type: 'image/jpeg',
            },
          ],
          supabase,
          `pole-${assetId}`
        );
        if (offloaded?.[0]?.url) {
          cleanHeadPhotoUrl = offloaded[0].url;
        }
      }
      normalizedPoles.push({
        ...p,
        code: normalizeAssetCode(p.code),
        lampStatuses: syncPoleLampStatuses(p.lampCount, p.lampStatuses),
        lampTypes: syncPoleLampTypes(p.lampCount, p.lampTypes, p.lampSpecs),
        headPhotoUrl: cleanHeadPhotoUrl,
      });
    }
    const nextAssets = assets.map((a) =>
      a.id === assetId
        ? {
            ...a,
            lightingPoles: normalizedPoles,
            updatedAt: nowIso,
          }
        : a
    );
    updateAssetsState(nextAssets);
  };

  const updateAssetSubComponents = (assetId: string, components: AssetSubComponent[]) => {
    if (!canManageAssets(currentUser) && !canAddAssetRepairLog(currentUser)) return;
    const nowIso = new Date().toISOString();
    const cleanComps = components
      .filter((c) => c.name?.trim())
      .map((c) => ({
        ...c,
        name: c.name.trim(),
        category: c.category?.trim() || undefined,
        specs: c.specs?.trim() || undefined,
        note: c.note?.trim() || undefined,
        status: c.status || 'NORMAL',
      }));
    const nextAssets = assets.map((a) =>
      a.id === assetId
        ? {
            ...a,
            subComponents: cleanComps,
            updatedAt: nowIso,
          }
        : a
    );
    updateAssetsState(nextAssets);
  };

  const saveAssetRepairLog = async (
    logData: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextOperatingStatus?: Asset['operatingStatus'];
      nextLampStatus?: LightingLampStatus;
      nextLampType?: LightingLampType;
      nextComponentStatus?: Asset['operatingStatus'];
    }
  ): Promise<AssetRepairLog | null> => {
    if (!canAddAssetRepairLog(currentUser)) return null;
    const targetAsset = assets.find((a) => a.id === logData.assetId);
    if (!targetAsset) return null;

    const cleanAttachments =
      logData.attachments !== undefined
        ? (await offloadAttachmentList(logData.attachments, supabase, `repair-${targetAsset.id}`)) || []
        : undefined;

    const nowIso = new Date().toISOString();
    const actorName = getPersonalName(currentUser.name, false);
    const existing = logData.id ? assetRepairLogs.find((l) => l.id === logData.id) : undefined;

    const parsedPxk = parseWarehouseCodes(logData.warehouseIssueCodes ?? existing?.warehouseIssueCodes);
    const pIds = logData.performedByIds ?? existing?.performedByIds ?? [];
    const pNames =
      logData.performedByNames && logData.performedByNames.length > 0
        ? logData.performedByNames
        : pIds.map((uid) => {
            const u = users.find((usr) => usr.id === uid);
            return getPersonalName(u?.name || uid, false);
          });

    const autoSubLoc =
      logData.subLocation?.trim() ||
      (logData.poleCode || logData.holeNumber !== undefined
        ? formatLightingSubLocation(logData.holeNumber, logData.poleCode, logData.lampNumbers)
        : existing?.subLocation);

    const nextLog: AssetRepairLog = {
      id: existing?.id || `rlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: targetAsset.id,
      assetCode: targetAsset.code,
      date: logData.date,
      requestCode: logData.requestCode?.trim() || undefined,
      warehouseIssueCodes: parsedPxk,
      maintenanceType: logData.maintenanceType || existing?.maintenanceType || 'REPAIR',
      issueDescription: logData.issueDescription.trim(),
      repairAction: logData.repairAction.trim(),
      cost: Math.max(0, Number(logData.cost ?? existing?.cost ?? 0) || 0),
      status: logData.status || existing?.status || 'COMPLETED',
      warrantyUntil: logData.warrantyUntil?.trim() || undefined,
      performedByIds: pIds,
      performedByNames: pNames,
      externalUnit: logData.externalUnit?.trim() || undefined,
      subLocation: autoSubLoc || undefined,
      poleId: logData.poleId ?? existing?.poleId,
      poleCode: logData.poleCode ?? existing?.poleCode,
      holeNumber: logData.holeNumber ?? existing?.holeNumber,
      lampNumbers: logData.lampNumbers ?? existing?.lampNumbers,
      componentId: 'componentId' in logData ? logData.componentId : existing?.componentId,
      componentName: 'componentName' in logData ? logData.componentName : existing?.componentName,
      attachments: cleanAttachments !== undefined ? cleanAttachments : existing?.attachments || [],
      linkedTaskId: logData.linkedTaskId ?? existing?.linkedTaskId,
      createdBy: existing?.createdBy || currentUser.id,
      createdByName: existing?.createdByName || actorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    let nextLogsSnapshot: AssetRepairLog[] = [];
    setAssetRepairLogs((prev) => {
      const next = existing
        ? prev.map((l) => (l.id === existing.id ? nextLog : l))
        : [nextLog, ...prev];
      nextLogsSnapshot = next;
      return next;
    });
    safeLocalStorageSet(STORAGE_KEYS.ASSET_REPAIR_LOGS, JSON.stringify(nextLogsSnapshot));
    saveToCloud('asset_repair_logs', nextLogsSnapshot);

    // Tự động cập nhật trạng thái thiết bị hoặc cập nhật tình trạng / loại bóng đèn
    const targetLampStatus: LightingLampStatus | undefined =
      logData.nextLampStatus || (nextLog.status === 'COMPLETED' ? 'OK' : undefined);
    const targetLampType: LightingLampType | undefined = logData.nextLampType;
    const shouldUpdateLamps = Boolean(
      targetAsset.branch === 'GOLF_LIGHTING' &&
        nextLog.poleId &&
        nextLog.lampNumbers &&
        nextLog.lampNumbers.length > 0 &&
        (targetLampStatus || targetLampType)
    );
    const targetComponentStatus =
      logData.nextComponentStatus || (nextLog.status === 'COMPLETED' ? 'NORMAL' : undefined);
    const shouldUpdateComponent = Boolean(nextLog.componentId && targetComponentStatus);
    const shouldUpdateStatus = Boolean(logData.nextOperatingStatus);

    if (shouldUpdateLamps || shouldUpdateComponent || shouldUpdateStatus) {
      let nextAssetsSnapshot: Asset[] = [];
      setAssets((prev) => {
        const next = prev.map((a) => {
          if (a.id !== targetAsset.id) return a;
          const nextPoles =
            shouldUpdateLamps && (targetLampStatus || targetLampType)
              ? (a.lightingPoles || []).map((pole) => {
                  if (pole.id !== nextLog.poleId) return pole;
                  const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
                  const types = syncPoleLampTypes(pole.lampCount, pole.lampTypes, pole.lampSpecs);
                  for (const lampNo of nextLog.lampNumbers || []) {
                    if (lampNo >= 1 && lampNo <= statuses.length) {
                      if (targetLampStatus) statuses[lampNo - 1] = targetLampStatus;
                      if (targetLampType) types[lampNo - 1] = targetLampType;
                    }
                  }
                  return { ...pole, lampStatuses: statuses, lampTypes: types };
                })
              : a.lightingPoles;
          const nextComponents =
            shouldUpdateComponent && targetComponentStatus && a.subComponents
              ? a.subComponents.map((comp) =>
                  comp.id === nextLog.componentId
                    ? { ...comp, status: targetComponentStatus }
                    : comp
                )
              : a.subComponents;
          return {
            ...a,
            operatingStatus: logData.nextOperatingStatus || a.operatingStatus,
            lightingPoles: nextPoles,
            subComponents: nextComponents,
            updatedAt: nowIso,
          };
        });
        nextAssetsSnapshot = next;
        return next;
      });
      safeLocalStorageSet(STORAGE_KEYS.ASSETS, JSON.stringify(nextAssetsSnapshot));
      saveToCloud('assets', nextAssetsSnapshot);
    }

    return nextLog;
  };

  const deleteAssetRepairLog = (logId: string) => {
    if (!canDeleteAssetRepairLog(currentUser)) return;
    updateAssetRepairLogsState(assetRepairLogs.filter((l) => l.id !== logId));
  };

  const updateAssetBranchConfigState = (nextConfig: AssetBranchConfigItem[]) => {
    setAssetBranchConfig(nextConfig);
    safeLocalStorageSet(STORAGE_KEYS.ASSET_BRANCH_CONFIG, JSON.stringify(nextConfig));
    saveToCloud('asset_branch_config', nextConfig);
  };

  const upsertBranchConfigEntry = (
    branchId: string,
    updater: (entry: AssetBranchConfigItem) => AssetBranchConfigItem
  ) => {
    const existing = assetBranchConfig.find((c) => c.id === branchId);
    const meta = getEffectiveBranchMeta(branchId, assetBranchConfig);
    const baseEntry: AssetBranchConfigItem = existing || {
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      prefixHint: meta.prefixHint,
      locations: [...meta.defaultLocations],
      showAccountingByDefault: meta.showAccountingByDefault,
      isCustom: meta.isCustom,
    };
    const updated = updater(baseEntry);
    const next = existing
      ? assetBranchConfig.map((c) => (c.id === branchId ? updated : c))
      : [...assetBranchConfig, updated];
    updateAssetBranchConfigState(next);
  };

  const addAssetBranch = (params: {
    name: string;
    prefixHint?: string;
    defaultLocation?: string;
  }): AssetBranchConfigItem | null => {
    if (!canManageAssets(currentUser)) return null;
    const cleanName = params.name.trim();
    if (!cleanName) return null;
    const newItem: AssetBranchConfigItem = {
      id: `BR_${Date.now().toString(36).toUpperCase()}`,
      label: cleanName,
      shortLabel: cleanName,
      prefixHint: params.prefixHint?.trim().toUpperCase() || 'TS001',
      locations: params.defaultLocation?.trim() ? [params.defaultLocation.trim()] : [cleanName],
      showAccountingByDefault: true,
      isCustom: true,
    };
    updateAssetBranchConfigState([...assetBranchConfig, newItem]);
    return newItem;
  };

  const renameAssetBranch = (branchId: string, newName: string) => {
    if (!canManageAssets(currentUser)) return;
    const cleanName = newName.trim();
    if (!cleanName) return;
    upsertBranchConfigEntry(branchId, (entry) => ({
      ...entry,
      label: cleanName,
      shortLabel: cleanName,
    }));
  };

  const deleteAssetBranch = (branchId: string) => {
    if (!canManageAssets(currentUser)) return;
    const visibleBranches = getEffectiveBranchList(assetBranchConfig);
    if (visibleBranches.length <= 1) return;
    if (branchId in ASSET_BRANCH_META) {
      upsertBranchConfigEntry(branchId, (entry) => ({
        ...entry,
        hidden: true,
      }));
      return;
    }
    updateAssetBranchConfigState(assetBranchConfig.filter((c) => c.id !== branchId));
  };

  const addBranchLocation = (branchId: string, locationName: string) => {
    if (!canManageAssets(currentUser)) return;
    const cleanLoc = locationName.trim();
    if (!cleanLoc) return;
    upsertBranchConfigEntry(branchId, (entry) => {
      const exists = entry.locations.some(
        (loc) => loc.toLowerCase() === cleanLoc.toLowerCase()
      );
      if (exists) return entry;
      return { ...entry, locations: [...entry.locations, cleanLoc] };
    });
  };

  const renameBranchLocation = (branchId: string, oldLocation: string, newLocation: string) => {
    if (!canManageAssets(currentUser)) return;
    const cleanOld = oldLocation.trim();
    const cleanNew = newLocation.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    upsertBranchConfigEntry(branchId, (entry) => {
      const nextLocs = entry.locations.map((loc) => (loc === cleanOld ? cleanNew : loc));
      // Dedup nếu trùng tên mới
      const uniqueLocs: string[] = [];
      const seen = new Set<string>();
      for (const l of nextLocs) {
        const key = l.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          uniqueLocs.push(l);
        }
      }
      return { ...entry, locations: uniqueLocs };
    });

    // Đồng bộ tên vị trí mới cho các thiết bị thuộc nhánh này đang mang tên cũ
    const hasAffectedAssets = assets.some(
      (a) => a.branch === branchId && a.location.trim() === cleanOld
    );
    if (hasAffectedAssets) {
      const nowIso = new Date().toISOString();
      updateAssetsState(
        assets.map((a) =>
          a.branch === branchId && a.location.trim() === cleanOld
            ? { ...a, location: cleanNew, updatedAt: nowIso }
            : a
        )
      );
    }
  };

  const deleteBranchLocation = (branchId: string, locationName: string) => {
    if (!canManageAssets(currentUser)) return;
    const cleanLoc = locationName.trim();
    if (!cleanLoc) return;
    upsertBranchConfigEntry(branchId, (entry) => ({
      ...entry,
      locations: entry.locations.filter((loc) => loc !== cleanLoc),
    }));
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        authLoading,
        isAuthenticated,
        mustChangePassword,
        impersonatedBy,
        impersonateUser,
        stopImpersonation,
        showPasswordPrompt,
        dismissPasswordPrompt,
        markPasswordChanged,
        login,
        logout,
        refreshSession,
        users,
        teams,
        tasks,
        deletedTasks,
        notifications,
        shifts,
        createTask,
        editTask,
        deleteTask,
        delegateTaskToStaff,
        submitReport,
        updateTaskProgress,
        reviewReport,
        extendTaskDeadline,
        requestTaskExtension,
        approveTaskExtension,
        rejectTaskExtension,
        rolloverTaskToTomorrow,
        toggleDismissOverdue,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        updateUserPermissions,
        saveUser,
        deleteUser,
        saveTeam,
        deleteTeam,
        assignShift,
        bulkAssignShifts,
        saveFullWeekSchedule,
        getShiftForUser,
        scheduleApprovals,
        getScheduleApproval,
        submitScheduleForApproval,
        approveSchedule,
        rejectSchedule,
        unreadCount,
        messages: visibleMessages,
        sendMessage,
        markChannelAsRead,
        reactMessage,
        editMessage,
        recallMessage,
        pinMessage,
        unreadMessagesCount,
        shiftsConfig,
        shiftsConfigMap,
        saveShiftConfig,
        deleteShiftConfig,
        resetShiftsConfig,
        importBackup,
        syncFromCloud,
        maintenanceItems,
        maintenanceExecutions,
        saveMaintenanceItem,
        deleteMaintenanceItem,
        dispatchMaintenanceTask,
        deferMaintenanceWeek,
        markMaintenanceDone,
        overtimes,
        assignOvertime,
        submitOvertimeEnd,
        reviewOvertime,
        deleteOvertime,
        events,
        eventTemplates,
        eventWorkTemplates,
        saveEvent,
        deleteEvent,
        toggleEventWorkItem,
        toggleEventChecklistItem,
        updateEventChecklistItem,
        saveEventTemplate,
        deleteEventTemplate,
        saveEventWorkTemplate,
        deleteEventWorkTemplate,
        assets,
        assetRepairLogs,
        saveAsset,
        bulkImportAssets,
        deleteAsset,
        updateAssetLightingPoles,
        updateAssetSubComponents,
        saveAssetRepairLog,
        deleteAssetRepairLog,
        assetBranchConfig,
        addAssetBranch,
        renameAssetBranch,
        deleteAssetBranch,
        addBranchLocation,
        renameBranchLocation,
        deleteBranchLocation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
