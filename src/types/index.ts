export type Role = 'ADMIN' | 'MANAGER' | 'SECRETARY' | 'STAFF';

export type StaffLevel =
  | 'LEVEL_1_MANAGER'   // Cấp 1: Quản Lý (Ban Giám Đốc / Trưởng phòng - Toàn quyền điều hành, phân quyền, giao dự án)
  | 'LEVEL_2_SECRETARY' // Cấp 2: Nhân Viên Điều Phối (Lên lịch làm việc cả team, giao việc hằng ngày, đồng nhận báo cáo, xuất file Excel)
  | 'LEVEL_3_LEAD'      // Cấp 3: Giám Sát (Giám sát thi công hiện trường, quản lý tổ đội, nộp báo cáo)
  | 'LEVEL_4_STAFF';    // Cấp 4: Nhân Viên (Kỹ thuật viên / Thực hiện trực tiếp)

export interface UserPermissions {
  canAssignTasks: boolean;       // Giao dự án / việc lớn
  canAssignDailyTasks: boolean;  // Nhân Viên Điều Phối / Quản lý giao việc hằng ngày
  canReviewReports: boolean;     // Duyệt báo cáo nghiệm thu
  canManagePermissions: boolean; // Phân quyền cấp độ nhân sự (chỉ Quản lý)
  canManageSchedule?: boolean;   // Lên lịch làm việc và phân ca cho cả team
}

export type ShiftId = string;

export interface ShiftInfo {
  id: ShiftId;
  name: string;
  timeRange: string;
  startTime?: string; // HH:mm, e.g. "07:30"
  endTime?: string;   // HH:mm, e.g. "16:00"
  badge: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotColor: string;
  shortName: string;
  isSystem?: boolean;
  hasNoTime?: boolean; // Chế độ nghỉ hoặc ca không ghi mốc thời gian
}

export const DEFAULT_SHIFTS: ShiftInfo[] = [
  {
    id: 'HANH_CHINH',
    name: 'Ca Hành Chính',
    timeRange: '7h30 - 16h',
    startTime: '07:30',
    endTime: '16:00',
    badge: 'bg-blue-100 text-blue-950 border-blue-400 font-bold',
    bgClass: 'bg-blue-50/80',
    textClass: 'text-blue-950 font-bold',
    borderClass: 'border-blue-300',
    dotColor: 'bg-blue-600',
    shortName: 'Hành Chính',
    isSystem: true,
  },
  {
    id: 'CA_1',
    name: 'Ca 1',
    timeRange: '6h - 14h',
    startTime: '06:00',
    endTime: '14:00',
    badge: 'bg-amber-100 text-amber-950 border-amber-400 font-bold',
    bgClass: 'bg-amber-50/80',
    textClass: 'text-amber-950 font-bold',
    borderClass: 'border-amber-300',
    dotColor: 'bg-amber-500',
    shortName: 'Ca 1',
    isSystem: true,
  },
  {
    id: 'CA_2',
    name: 'Ca 2',
    timeRange: '14h - 22h',
    startTime: '14:00',
    endTime: '22:00',
    badge: 'bg-indigo-100 text-indigo-950 border-indigo-400 font-bold',
    bgClass: 'bg-indigo-50/80',
    textClass: 'text-indigo-950 font-bold',
    borderClass: 'border-indigo-300',
    dotColor: 'bg-indigo-600',
    shortName: 'Ca 2',
    isSystem: true,
  },
  {
    id: 'CA_3',
    name: 'Ca 3',
    timeRange: '22h - 6h',
    startTime: '22:00',
    endTime: '06:00',
    badge: 'bg-purple-900 text-purple-50 border-purple-950 font-bold shadow-xs',
    bgClass: 'bg-purple-900/15',
    textClass: 'text-purple-950 font-bold',
    borderClass: 'border-purple-300',
    dotColor: 'bg-purple-700',
    shortName: 'Ca 3',
    isSystem: true,
  },
  {
    id: 'OFF',
    name: 'Nghỉ Ca',
    timeRange: 'Nghỉ ca',
    startTime: undefined,
    endTime: undefined,
    badge: 'bg-slate-200 text-slate-800 border-slate-300 font-bold',
    bgClass: 'bg-slate-100/70',
    textClass: 'text-slate-700 font-bold',
    borderClass: 'border-slate-300',
    dotColor: 'bg-slate-500',
    shortName: 'Nghỉ',
    isSystem: true,
    hasNoTime: true,
  },
  {
    id: 'CA_1794034335936',
    name: 'Ca Buggy',
    timeRange: '7h - 15h30',
    startTime: '07:00',
    endTime: '15:30',
    badge: 'bg-rose-100 text-rose-950 border-rose-400 font-bold',
    bgClass: 'bg-rose-50/80',
    textClass: 'text-rose-950 font-bold',
    borderClass: 'border-rose-300',
    dotColor: 'bg-rose-500',
    shortName: 'Buggy',
    isSystem: false,
  },
];

// Chế độ nghỉ nửa ngày dành riêng cho Cấp 2 Điều Phối & Quản lý khi sắp lịch
export const OFF_HALF_INFO: ShiftInfo = {
  id: 'OFF_HALF',
  name: 'Nghỉ Nửa Ngày',
  timeRange: 'Nghỉ 1/2',
  badge: 'bg-amber-100 text-amber-950 border-amber-400 font-bold',
  bgClass: 'bg-amber-50/80',
  textClass: 'text-amber-950 font-bold',
  borderClass: 'border-amber-300',
  dotColor: 'bg-amber-500',
  shortName: 'Nghỉ 1/2',
  isSystem: true,
  hasNoTime: true,
};

export const SHIFTS_CONFIG: Record<string, ShiftInfo> = {
  ...DEFAULT_SHIFTS.reduce((acc, s) => {
    acc[s.id] = s;
    return acc;
  }, {} as Record<string, ShiftInfo>),
  OFF_HALF: OFF_HALF_INFO,
};

export type HalfDayPart = 'FIRST_HALF' | 'SECOND_HALF';

export interface WorkShiftAssignment {
  id: string;
  userId: string;
  userName: string;
  date: string; // YYYY-MM-DD
  shiftId: ShiftId;
  isHalfDay?: boolean; // Nghỉ nửa ngày (vẫn làm ca được chọn nhưng nghỉ 1/2)
  halfDayPart?: HalfDayPart; // FIRST_HALF = Làm nửa đầu + OFF nửa sau; SECOND_HALF = OFF nửa đầu + Làm nửa sau
  note?: string;
  assignedBy?: string;
  updatedAt: string;
}

export type ScheduleApprovalStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED';

export interface WeekScheduleApproval {
  mondayDate: string; // YYYY-MM-DD
  status: ScheduleApprovalStatus;
  submittedBy?: string;
  submittedByName?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  notes?: string;
  isRevision?: boolean; // Đánh dấu đợt điều chỉnh/thay đổi lịch của tuần đang chạy
  pendingShifts?: { userId: string; date: string; shiftId: ShiftId; isHalfDay?: boolean; halfDayPart?: HalfDayPart; note?: string }[];
}

export type OvertimeStatus = 'ASSIGNED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface OvertimeAssignment {
  id: string;
  userId: string;
  userName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string; // HH:mm (nhân viên bổ sung sau khi xong)
  calculatedHours?: number; // Làm tròn xuống theo bội số 30 phút (0.5h)
  reason: string;
  status: OvertimeStatus;
  assignedBy: string;
  assignedByName: string;
  assignedAt: string;
  submittedAt?: string;
  submitNote?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  adjustedByName?: string;
  feedback?: string;
  eventId?: string;
  eventTitle?: string;
}

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface User {
  id: string;
  employeeId?: string; // ID / Mã nhân viên (dùng làm tài khoản đăng nhập khi triển khai chính thức)
  name: string;
  email: string;
  role: Role;
  level?: StaffLevel;
  permissions?: UserPermissions;
  department: string;
  avatar: string;
  phone?: string;
  zaloUserId?: string;
  zaloName?: string;
}

export interface TeamGroup {
  id: string;
  name: string;
  description?: string;
  leaderId?: string;
  memberIds: string[];
}

export interface Attachment {
  id: string;
  name: string;
  url: string; // data URL or remote URL
  size: number;
  type: string;
}

export interface TaskReport {
  id: string;
  taskId: string;
  submittedBy: string;
  submittedByName: string;
  summary: string;
  notes?: string;
  attachments: Attachment[];
  status: 'PENDING_REVIEW' | 'ACCEPTED' | 'REVISION_NEEDED';
  reportType?: 'PROGRESS' | 'COMPLETION'; // Báo cáo tiến độ (vẫn in progress) hay báo cáo nghiệm thu hoàn thành
  progressPercent?: number; // % tiến độ tại thời điểm báo cáo
  managerFeedback?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  leadReviewedBy?: string;
  leadReviewedByName?: string;
  leadReviewedAt?: string;
  leadFeedback?: string;
  leadStatus?: 'LEAD_ACCEPTED' | 'REVISION_NEEDED';
  submittedAt: string;
  reviewedAt?: string;
}

export interface TaskProgressUpdate {
  id: string;
  taskId: string;
  updatedBy: string;
  updatedByName: string;
  updatedByLevel?: StaffLevel;
  percent: number; // 0 - 100
  note: string;
  attachments?: Attachment[];
  updatedAt: string; // ISO string
}

export interface TaskExtensionRequest {
  id: string;
  taskId: string;
  requestedBy: string;
  requestedByName: string;
  requestedNewDeadline: string; // ISO string
  reason: string;
  suggestedAssigneeId?: string; // Đề xuất người nhận bàn giao (nếu có)
  suggestedAssigneeName?: string;
  requestedAt: string; // ISO string
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string; // ISO string
  feedback?: string; // Ghi chú hoặc lý do duyệt / từ chối
  assignedReplacementId?: string; // Người thay thế được chỉ định chính thức
  assignedReplacementName?: string;
}

export interface TaskExtensionHistoryItem {
  extendedAt: string;
  extendedBy: string;
  extendedByName: string;
  oldDeadline: string;
  newDeadline: string;
  reason?: string;
  reassignedFromNames?: string[];
  reassignedToNames?: string[];
  actionType?: 'EXTEND' | 'REASSIGN' | 'EXTEND_AND_REASSIGN';
}

export interface Task {
  id: string;
  title: string;
  description: string;
  assignedTo: string[]; // danh sách user id của những người cùng làm
  assignedToNames: string[];
  teamName?: string; // Tên tổ/đội nếu giao theo tổ (vd: Tổ Kỹ Thuật 1)
  leadId?: string; // Người chịu trách nhiệm chính (Tổ trưởng)
  leadName?: string;
  reviewers: string[]; // Danh sách người nhận báo cáo (vd: Trưởng phòng + Thư ký)
  reviewerNames: string[];
  createdBy: string;
  createdByName: string;
  status: TaskStatus;
  priority: Priority;
  isDaily?: boolean; // Việc hằng ngày do Thư ký/Trưởng phòng giao
  isManagementOnly?: boolean; // Công việc nội bộ Ban Quản Lý (chỉ Cấp 1 thấy)
  isDirectToStaff?: boolean; // Cấp 1 giao việc riêng không thông qua giám sát (chỉ Cấp 1 và nhân viên được giao thấy, báo cáo thẳng Cấp 1)
  timeSlot?: 'MORNING' | 'AFTERNOON' | 'FULL_DAY'; // Khung giờ thực hiện trong ngày
  startDate: string; // ISO string
  dueDate: string; // ISO string
  reportDeadline: string; // ISO string
  createdAt: string;
  isContractor?: boolean; // Việc giao cho nhà thầu / NCC ngoài thực hiện
  contractorName?: string; // Tên nhà thầu / Nhà cung cấp ngoài
  durationDays?: number; // Số ngày quy định hoàn thành công việc (mặc định 1)
  progressPercent?: number; // Tiến độ hiện tại (0 - 100%)
  progressUpdates?: TaskProgressUpdate[]; // Lịch sử nhật ký tiến độ từng ngày
  reports?: TaskReport[];
  extensionRequest?: TaskExtensionRequest;
  extensionHistory?: TaskExtensionHistoryItem[];
  isDismissedOverdue?: boolean; // Bỏ qua nhắc nhở / thông báo khi quá hạn
  dismissedOverdueAt?: string;
  dismissedOverdueBy?: string;
  dismissedOverdueByName?: string;
  dismissedOverdueReason?: string;
  maintenanceMeta?: {
    itemId: string;
    year: number;
    week: number;
  };
  eventId?: string; // ID sự kiện liên kết (nếu là công việc phục vụ Event)
  eventTitle?: string;
  assetId?: string; // ID tài sản liên kết (nếu là công việc sửa chữa/bảo trì thiết bị)
  assetCode?: string;
  assetName?: string;
}

export interface DeletedTaskLog {
  id: string;
  taskId: string;
  taskTitle: string;
  assignedToNames: string[];
  deletedBy: string;
  deletedByName: string;
  deletedAt: string;
  reason: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  taskId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface DailyPlanItem {
  id: string;
  dayOfWeek: number; // 1 (Mon) - 7 (Sun)
  date: string;
  title: string;
  taskId?: string;
  assignedTo: string;
}

export type ChatChannelType = 'GENERAL' | 'TEAM' | 'DIRECT';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderLevel?: StaffLevel;
  channelType: ChatChannelType;
  channelId: string;
  recipientId?: string;
  content: string;
  imageUrl?: string;
  taskId?: string;
  taskTitle?: string;
  createdAt: string;
  readBy?: string[];
  replyTo?: {
    id: string;
    senderName: string;
    content: string;
    imageUrl?: string;
  };
  reactions?: Record<string, string[]>;
  editedAt?: string;
  isRecalled?: boolean;
  isPinned?: boolean;
  mentions?: string[];
}

export type MaintenanceFrequency =
  | 'TWICE_WEEKLY'
  | 'WEEKLY'
  | 'BIWEEKLY'
  | 'MONTHLY'
  | 'BIMONTHLY'
  | 'QUARTERLY'
  | 'SEMI_ANNUAL'
  | 'ANNUAL'
  | 'BIENNIAL'
  | 'CUSTOM';

export type MaintenanceScheduleMode = 'FIXED' | 'COMPLETION_BASED';

export interface MaintenancePlanItem {
  id: string;
  stt: string;
  groupName: string;
  title: string;
  description?: string;
  quantity?: string;
  frequencyLabel: string;
  frequency: MaintenanceFrequency;
  customIntervalWeeks?: number;
  targetPerWeek?: number;
  scheduleMode: MaintenanceScheduleMode;
  isContractor?: boolean;
  defaultAssigneeIds?: string[];
  defaultLeadId?: string;
  isActive: boolean;
  orderIndex: number;
}

export type MaintenanceCellStatus = 'DONE' | 'IN_PROGRESS' | 'DEFERRED' | 'SKIPPED';

export interface MaintenanceWeekExecution {
  id: string; // `${year}_${itemId}_W${week}`
  year: number;
  itemId: string;
  week: number; // 1..53
  status: MaintenanceCellStatus;
  completedCount?: number;
  taskIds?: string[];
  deferredToWeek?: number;
  deferredToYear?: number;
  deferReason?: string;
  deferCount?: number;
  deferredBy?: string;
  deferredAt?: string;
  completedAt?: string;
  completedBy?: string;
  completedByName?: string;
  note?: string;
}

export const EVENT_LOCATIONS = [
  'Sông Bé Ballroom',
  'Bamboo',
  'Art Gallery',
  'The Library',
  'ArtLib',
  'Eagle Lounge',
  'Sân Vườn',
] as const;

export type EventLocation = (typeof EVENT_LOCATIONS)[number];

export type EventStatus = 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface EventWorkItem {
  id: string;
  label: string;
  assigneeIds?: string[]; // Phân công thực hiện bởi Cấp 1 & Cấp 2
  assigneeNames?: string[];
  done: boolean;
  doneBy?: string;
  doneByName?: string;
  doneAt?: string;
}

export type EventChecklistCheckStatus = 'PENDING' | 'PASS';

export interface EventChecklistItem {
  id: string;
  label: string;
  assigneeIds?: string[]; // Giữ tương thích ngược nếu dữ liệu cũ có
  assigneeNames?: string[];
  done: boolean; // true khi checkStatus === 'PASS'
  checkStatus?: EventChecklistCheckStatus; // 'PENDING' | 'PASS' (Chưa đạt / Đạt)
  note?: string; // Ghi chú kiểm tra hiện trường trên điện thoại
  attachments?: Attachment[]; // Ảnh chụp hiện trường (đã nén & tách lưu trữ)
  doneBy?: string;
  doneByName?: string;
  doneAt?: string;
}

export interface EventChecklistTemplate {
  id: string;
  name: string;
  description?: string;
  items: string[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventWorkTemplate {
  id: string;
  name: string;
  description?: string;
  items: string[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  location: EventLocation;
  eventDate: string; // YYYY-MM-DD (GMT+7) — sự kiện diễn ra trong 1 ngày
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  requirements?: string; // Ghi chú yêu cầu bổ sung (nếu có)
  workTemplateId?: string; // Mẫu yêu cầu công việc đã chọn nhanh (nếu có)
  workTemplateName?: string;
  workItems?: EventWorkItem[]; // Yêu cầu công việc do Sale yêu cầu chuẩn bị tiệc (Cấp 1 & 2 phân công/giao việc)
  priority?: Priority;
  status: EventStatus;
  templateId?: string;
  templateName?: string;
  checklist: EventChecklistItem[]; // Checklist kiểm tra trước giờ diễn ra (Nhân viên trực kiểm tra)
  dutyStaffIds: string[]; // Nhân viên trực sự kiện
  dutyStaffNames: string[];
  hasOvertime: boolean; // Tùy chọn có tăng ca (OT) hay không
  overtimeStaffIds?: string[]; // Danh sách nhân viên được đăng ký OT (tập con của dutyStaffIds)
  overtimeStaffNames?: string[];
  overtimeStartTime?: string; // Giờ bắt đầu OT dự kiến (HH:mm)
  overtimeNote?: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type DefaultAssetBranch =
  | 'FNB'
  | 'DRIVING_RANGE'
  | 'GOLF_LIGHTING'
  | 'HVAC'
  | 'UTILITIES'
  | 'POWER'
  | 'AUDIO_EVENT'
  | 'OTHER';

export type AssetBranch = DefaultAssetBranch | (string & {});

export interface AssetBranchConfigItem {
  id: string; // VD: 'FNB', 'DRIVING_RANGE' hoặc mã tùy chỉnh 'CUSTOM_...'
  label: string;
  shortLabel: string;
  prefixHint?: string;
  locations: string[]; // Danh sách vị trí lắp đặt tùy biến cho phân nhánh này
  showAccountingByDefault?: boolean;
  isCustom?: boolean;
  hidden?: boolean; // Đánh dấu đã xóa/ẩn với các phân nhánh mặc định
}

export type AssetOperatingStatus = 'NORMAL' | 'UNDER_REPAIR' | 'BROKEN' | 'STOPPED';

export type AssetDisposalStatus = 'ACTIVE' | 'PENDING_DISPOSAL' | 'DISPOSED';

export type LightingLampStatus = 'OK' | 'BROKEN' | 'DIM';

export type LightingLampType = 'LED' | 'HALOGEN';

export type LightingLampLayoutMode = 'MATRIX' | 'PHOTO' | 'GRID';

export interface LightingLampFace {
  id: string;
  label: string; // VD: "Mặt hướng Hố 7", "Mặt chiếu Green Hố 7", "Mặt chiếu Tee Hố 8"
  rows: number; // Số tầng (1..6), đọc từ Tầng trên -> Tầng dưới
  cols: number; // Số bóng mặc định mỗi tầng (1..12), giữ tương thích ngược
  tierCols?: number[]; // Tùy chọn: số bóng riêng cho từng tầng [Tầng 1, Tầng 2, ...] (VD: [4, 3, 2])
}

export interface LightingLampPhotoPin {
  lampNo: number; // 1-based index tương ứng lampStatuses[lampNo - 1]
  x: number; // 0..100 (%) chiều ngang ảnh chụp đầu trụ
  y: number; // 0..100 (%) chiều dọc ảnh chụp đầu trụ
}

export interface LightingPole {
  id: string;
  code: string; // VD: D7/8-F1, P7/8-GT1, P9-G1
  holeNumber: number; // Mặc định 7, 8, 9 (0 = Khu chung / Đường xe điện)
  sharedHoleNumbers?: number[]; // Các hố chiếu chung nếu trụ nằm giữa 2 Fairway hoặc giữa Green & Tee (VD: [8] cho trụ giữa Hố 7 & 8)
  zone: string; // VD: Tee-box, Fairway Trái, Fairway Phải, Giữa 2 Fairway, Giữa Green & Tee, Green
  landmark?: string; // Mốc nhận diện thực địa (VD: Cạnh bunker trái, gần đường buggy)
  lampCount: number; // Số lượng bóng đèn thực tế trên trụ (1..36)
  lampSpecs?: string; // VD: LED 1000W / Halogen 1000W (tụ + tăng phô)
  cabinetName?: string; // VD: Tủ điện Hố 7 - CB2
  lampStatuses: LightingLampStatus[]; // Độ dài = lampCount (vị trí bóng #1..#N)
  lampTypes?: LightingLampType[]; // Độ dài = lampCount: từng bóng có thể là 'LED' hoặc 'HALOGEN' (tụ + tăng phô) trên cùng 1 trụ
  courseMapPin?: { x: number; y: number }; // Vị trí ghim trên bản đồ tổng thể Hố 7-8-9 (0..100%)
  holeMapPin?: { x: number; y: number }; // Vị trí ghim trên bản đồ chi tiết riêng Hố chính 7/8/9 (0..100%)
  holeMapPins?: Record<number, { x: number; y: number }>; // Tọa độ ghim đồng bộ cho từng hố (hỗ trợ trụ chung giữa 2 hố)
  gpsLat?: number; // Tọa độ GPS thực địa (tùy chọn lấy tại chân trụ)
  gpsLng?: number;
  lampLayoutMode?: LightingLampLayoutMode; // MATRIX (Tầng x Cột 1-2 mặt) | PHOTO (chấm bóng trên ảnh đầu trụ) | GRID
  lampFaces?: LightingLampFace[]; // Cấu trúc các mặt giàn đèn (khi dùng MATRIX)
  headPhotoUrl?: string; // Ảnh chụp zoom đầu trụ từ dưới đất (đã nén & offload)
  lampPhotoPins?: LightingLampPhotoPin[]; // Vị trí chấm bóng trực tiếp trên ảnh đầu trụ
  note?: string;
}

export interface AssetSubComponent {
  id: string;
  name: string; // VD: "Tủ điều khiển", "Bơm số 1", "Bơm số 2"
  category?: string; // VD: "Tủ điều khiển", "Máy bơm", "Biến tần", "Đường ống / Van", "Khác"
  specs?: string; // Thông số riêng (VD: "Grundfos 15kW - 3 Pha")
  status: AssetOperatingStatus;
  note?: string;
}

export interface Asset {
  id: string;
  code: string; // Mã số quản lý thiết bị (chuẩn hóa UPPERCASE; nếu isNameManaged=true thì là mã định danh nội bộ ẩn)
  isNameManaged?: boolean; // true = Quản lý bằng Tên (không dán tem mã số, vd Trạm Bơm Tưới Nam)
  isSystem?: boolean; // true = Tài sản dạng Hệ thống gồm nhiều thiết bị con bên trong
  fixedAssetCode?: string; // Mã tài sản cố định kế toán (VD: 130-1171, TTBRT268)
  name: string;
  branch: AssetBranch;
  location: string; // Khu vực / Vị trí lắp đặt
  brand?: string; // Hãng / Thương hiệu
  model?: string; // Mã sản phẩm (Model)
  serialNumber?: string;
  powerWatt?: string; // Điện năng tiêu thụ (W) — hỗ trợ cả số đơn & dải "801 - 885"
  specs?: string; // Ghi chú / Thông số kỹ thuật bổ sung
  customSpecs?: Record<string, string>; // Trường thông số động theo từng phân nhánh
  operatingStatus: AssetOperatingStatus;
  startDate?: string; // Ngày bắt đầu sử dụng (YYYY-MM-DD)
  depreciationEndDate?: string; // Ngày kết thúc khấu hao (YYYY-MM-DD)
  disposalStatus: AssetDisposalStatus;
  disposalDate?: string; // Ngày thanh lý (YYYY-MM-DD)
  disposalNote?: string; // Số QĐ / Ghi chú thanh lý
  photoUrl?: string; // Ảnh đại diện thiết bị (đã nén & offload)
  parentAssetId?: string; // Liên kết hệ thống cha (tùy chọn mở rộng)
  lightingPoles?: LightingPole[]; // Dành cho nhánh GOLF_LIGHTING: quản lý từng Hố → Trụ → Bóng
  subComponents?: AssetSubComponent[]; // Các cụm / thiết bị con bên trong hệ thống (vd Trạm bơm -> Tủ điều khiển + Bơm 1,2,3)
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type AssetRepairType =
  | 'REPAIR'
  | 'PREVENTIVE'
  | 'PART_REPLACEMENT'
  | 'WARRANTY'
  | 'CONTRACTOR';

export type AssetRepairStatus = 'COMPLETED' | 'IN_PROGRESS' | 'WAITING_PARTS';

export interface AssetRepairLog {
  id: string;
  assetId: string;
  assetCode: string; // Denormalized để tra nhanh
  date: string; // YYYY-MM-DD (GMT+7)
  requestCode?: string; // Mã phiếu yêu cầu (Bộ phận / Kỹ thuật)
  warehouseIssueCodes: string[]; // Các số Phiếu Xuất Vật Tư Kế toán (PXK-045, PXK-046...)
  maintenanceType: AssetRepairType;
  issueDescription: string; // Mô tả sự cố / Hư hỏng
  repairAction: string; // Nội dung xử lý / Linh kiện thay thế
  cost: number; // Chi phí sửa chữa (VNĐ)
  status: AssetRepairStatus;
  warrantyUntil?: string; // Hạn bảo hành sau sửa chữa (YYYY-MM-DD)
  performedByIds?: string[];
  performedByNames: string[];
  externalUnit?: string; // Đơn vị / Nhà thầu ngoài (nếu có)
  subLocation?: string; // Vị trí chi tiết (VD: "Hố 3 • Trụ D3-T2 • Bóng #4, #6" hoặc bộ phận hư)
  poleId?: string; // Liên kết trụ đèn cụ thể (nếu là hệ thống đèn sân)
  poleCode?: string;
  holeNumber?: number;
  lampNumbers?: number[]; // Danh sách vị trí bóng đã sửa (1-based)
  componentId?: string; // Liên kết thiết bị con bên trong hệ thống/trạm (vd Bơm số 1, Tủ điều khiển)
  componentName?: string;
  attachments?: Attachment[];
  linkedTaskId?: string; // Liên kết công việc từ bảng Công việc
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}
