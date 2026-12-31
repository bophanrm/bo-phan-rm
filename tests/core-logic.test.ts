import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcOvertimeHours,
  hasOvertimeStarted,
  getOvertimeEndTimeOptions,
  formatLocalDate,
  calculateShiftTimes,
  validateOvertimeEndTime,
} from '@/utils/shiftHelper';
import { mergeTaskSafely, mergeNotificationsSafely } from '@/utils/taskMergeHelper';
import {
  canAssignToTarget,
  canDeleteTask,
  canSubmitTaskReport,
  isLevel1Manager,
  canManageEvents,
  canManageEventTemplates,
  canDispatchEventTaskAndOt,
  canToggleEventChecklist,
  canToggleEventWorkItem,
  canAccessAssetModule,
  canManageAssets,
} from '@/utils/permissions';
import {
  EVENT_LOCATIONS,
  getEventChecklistStatus,
  getEventDiffDaysVn,
  buildEventDayBeforeMessage,
  buildEventTodayMessage,
  resolveEventOvertimeStaffIds,
} from '@/utils/eventHelper';
import {
  normalizeAssetCode,
  parseWarehouseCodes,
  getDepreciationInfo,
  findAssetByExactQuery,
  summarizeLightingCourse,
  summarizeAssetRepairHistory,
  syncPoleLampStatuses,
  syncPoleLampTypes,
  getGolfCourseMaps,
  getEffectiveBranchList,
  getEffectiveBranchMeta,
  getPoleHoleLabel,
  poleMatchesHoleFilter,
  getLampDisplayLabel,
  formatLightingSubLocation,
  stripVietnameseAccents,
  buildInternalCodeFromName,
} from '@/utils/assetHelper';
import { INITIAL_ASSETS } from '@/data/assetSeedData';
import type { Asset, AssetRepairLog, CalendarEvent, Task, User } from '@/types';

test('calcOvertimeHours rounds down to 0.5h multiples and supports overnight', () => {
  assert.equal(calcOvertimeHours('17:00', '19:45'), 2.5);
  assert.equal(calcOvertimeHours('17:00', '19:29'), 2);
  assert.equal(calcOvertimeHours('21:00', '01:30'), 4.5);
  assert.equal(calcOvertimeHours('17:00', '17:00'), 24);
  assert.equal(calcOvertimeHours('', '19:00'), 0);
});

test('hasOvertimeStarted and getOvertimeEndTimeOptions follow GMT+7 HCMC time', () => {
  // 2026-12-09 16:59+07:00 -> chưa tới 17:00
  const beforeStart = new Date('2026-12-09T16:59:00+07:00');
  assert.equal(hasOvertimeStarted('2026-12-09', '17:00', beforeStart), false);

  // 2026-12-09 17:00+07:00 -> đã bắt đầu
  const atStart = new Date('2026-12-09T17:00:00+07:00');
  assert.equal(hasOvertimeStarted('2026-12-09', '17:00', atStart), true);

  // 2026-12-09 19:20+07:00 -> chỉ hiển thị mốc sau 17:00 đến 19:20
  const duringOt = new Date('2026-12-09T19:20:00+07:00');
  const opts = getOvertimeEndTimeOptions('2026-12-09', '17:00', duringOt);
  assert.ok(opts.length > 0);
  assert.equal(opts[0].value, '17:15');
  assert.equal(opts[opts.length - 1].value, '19:20');
  assert.ok(opts.every((o) => o.value > '17:00'));

  assert.equal(validateOvertimeEndTime('2026-12-09', '17:00', '16:30', duringOt) !== null, true);
  assert.equal(validateOvertimeEndTime('2026-12-09', '17:00', '20:00', duringOt) !== null, true);
  assert.equal(validateOvertimeEndTime('2026-12-09', '17:00', '19:15', duringOt), null);
});

test('formatLocalDate and calculateShiftTimes strictly use GMT+7 HCMC', () => {
  // 2026-12-09T18:30:00Z = 2026-12-10 01:30+07:00
  const utcEvening = new Date('2026-12-09T18:30:00.000Z');
  assert.equal(formatLocalDate(utcEvening), '2026-12-10');

  const calc = calculateShiftTimes('HANH_CHINH', utcEvening);
  assert.equal(calc.startDateIso, new Date('2026-12-10T07:30:00+07:00').toISOString());
  assert.equal(calc.dueDateIso, new Date('2026-12-10T16:00:00+07:00').toISOString());
  assert.equal(calc.reminderDateIso, new Date('2026-12-10T15:00:00+07:00').toISOString());
});

test('mergeTaskSafely preserves progressUpdates, reports and APPROVED status', () => {
  const existing: Task = {
    id: 't1',
    title: 'Test',
    description: '',
    isDaily: true,
    assignedTo: ['u4'],
    assignedToNames: ['NV'],
    reviewers: ['u1'],
    reviewerNames: ['QL'],
    priority: 'MEDIUM',
    createdBy: 'u1',
    createdByName: 'QL',
    createdAt: '2026-12-09T01:00:00Z',
    startDate: '2026-12-09T00:30:00Z',
    dueDate: '2026-12-09T09:00:00Z',
    reportDeadline: '2026-12-09T09:00:00Z',
    status: 'APPROVED',
    progressPercent: 100,
    reports: [
      {
        id: 'rep-1',
        taskId: 't1',
        submittedBy: 'u4',
        submittedByName: 'NV',
        summary: 'Xong',
        attachments: [],
        status: 'ACCEPTED',
        submittedAt: '2026-12-09T08:00:00Z',
      },
    ],
    progressUpdates: [
      {
        id: 'prog-1',
        taskId: 't1',
        updatedBy: 'u4',
        updatedByName: 'NV',
        percent: 50,
        note: 'Nua duong',
        updatedAt: '2026-12-09T04:00:00Z',
      },
    ],
  };

  const incoming: Task = {
    ...existing,
    status: 'SUBMITTED',
    progressUpdates: [
      {
        id: 'prog-2',
        taskId: 't1',
        updatedBy: 'u4',
        updatedByName: 'NV',
        percent: 100,
        note: 'Hoan tat',
        updatedAt: '2026-12-09T07:00:00Z',
      },
    ],
  };

  const merged = mergeTaskSafely(existing, incoming);
  assert.equal(merged.status, 'APPROVED');
  assert.equal(merged.progressUpdates?.length, 2);
  assert.equal(merged.progressPercent, 100);
});

test('role permissions enforce 4-level hierarchy', () => {
  const cap1: User = { id: 'u1', name: 'QL', email: 'u1@rm', department: 'RM', role: 'MANAGER', level: 'LEVEL_1_MANAGER', avatar: '' };
  const cap3: User = { id: 'u3', name: 'GS', email: 'u3@rm', department: 'RM', role: 'STAFF', level: 'LEVEL_3_LEAD', avatar: '' };
  const cap4: User = { id: 'u4', name: 'NV', email: 'u4@rm', department: 'RM', role: 'STAFF', level: 'LEVEL_4_STAFF', avatar: '' };

  assert.equal(isLevel1Manager(cap1), true);
  assert.equal(isLevel1Manager(cap3), false);
  assert.equal(canAssignToTarget(cap3, cap3), true);
  assert.equal(canAssignToTarget(cap3, cap4), true);
  assert.equal(canAssignToTarget(cap4, cap4), false);

  const sampleTask = { id: 't1', createdBy: 'u1', isManagementOnly: false } as Task;
  assert.equal(canDeleteTask(cap1, sampleTask), true);
  assert.equal(canDeleteTask(cap4, sampleTask), false);
});

test('mergeNotificationsSafely never drops concurrent cloud notifications and preserves isRead', () => {
  const now = new Date().toISOString();
  const cloud = [
    { id: 'n-ot', userId: '2404', title: 'OT', message: 'OT 12/12', isRead: false, createdAt: now },
    { id: 'n-old', userId: 'u1', title: 'Old', message: 'Old', isRead: false, createdAt: now },
  ];
  const local = [
    { id: 'n-old', userId: 'u1', title: 'Old', message: 'Old', isRead: true, createdAt: now },
    { id: 'n-rem', userId: 'u2', title: 'Remind', message: 'Remind', isRead: false, createdAt: now },
  ];
  const merged = mergeNotificationsSafely(cloud, local);
  assert.equal(merged.length, 3);
  assert.ok(merged.some((n) => n.id === 'n-ot'));
  assert.ok(merged.some((n) => n.id === 'n-rem'));
  assert.equal(merged.find((n) => n.id === 'n-old')?.isRead, true);

  // Không bao giờ cắt mất thông báo chưa đọc ngay cả khi tổng vượt maxItems
  const manyRead = Array.from({ length: 5 }, (_, i) => ({
    id: `r-${i}`,
    userId: 'u1',
    title: 'R',
    message: 'R',
    isRead: true,
    createdAt: new Date(Date.now() + i * 1000).toISOString(),
  }));
  const unreadOld = {
    id: 'unread-old',
    userId: '2404',
    title: 'Unread',
    message: 'Unread',
    isRead: false,
    createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString(),
  };
  const capped = mergeNotificationsSafely([unreadOld], manyRead, 3);
  assert.ok(capped.some((n) => n.id === 'unread-old'));
});

test('canSubmitTaskReport allows Level 3 supervisor to submit even when not in assignedTo', () => {
  const lead623 = { id: 'u-623', name: 'Thịnh', role: 'STAFF', level: 'LEVEL_3_LEAD' } as User;
  const otherLead = { id: 'u-742', name: 'Tài', role: 'STAFF', level: 'LEVEL_3_LEAD' } as User;
  const staff = { id: 'u-staff', name: 'NV', role: 'STAFF', level: 'LEVEL_4_STAFF' } as User;

  const baseTask = {
    id: 't1',
    title: 'Workshop',
    status: 'TODO',
    createdBy: 'u-623',
    assignedTo: ['u-staff'],
    reviewers: ['u-623', 'u-mgr'],
  } as Task;

  // Cấp 3 tạo việc cho nhân viên nhưng không có tên trong assignedTo -> vẫn được nộp báo cáo
  assert.equal(canSubmitTaskReport(lead623, baseTask), true);
  // Nhân viên được giao -> được nộp
  assert.equal(canSubmitTaskReport(staff, baseTask), true);
  // Cấp 3 khác không liên quan -> không được nộp
  assert.equal(canSubmitTaskReport(otherLead, baseTask), false);
  // Cấp 3 được chỉ định làm leadId -> được nộp
  assert.equal(canSubmitTaskReport(otherLead, { ...baseTask, leadId: 'u-742' }), true);
  // Việc riêng Ban Quản Lý (isDirectToStaff / isManagementOnly) -> Cấp 3 không được nộp nếu không nằm trong assignedTo
  assert.equal(canSubmitTaskReport(lead623, { ...baseTask, isDirectToStaff: true }), false);
  assert.equal(canSubmitTaskReport(lead623, { ...baseTask, isManagementOnly: true }), false);
  // Việc đã APPROVED -> không được nộp
  assert.equal(canSubmitTaskReport(lead623, { ...baseTask, status: 'APPROVED' }), false);

  // Việc do Cấp 1/2 giao cho nhân viên thuộc Tổ của Cấp 3 nhưng không gắn leadId/reviewers -> Cấp 3 cùng tổ vẫn được nộp
  const workshopTeam = [{ id: 'team-ws', name: 'Tổ Workshop', memberIds: ['u-623', 'u-staff'] }];
  const mgrTaskForTeam = {
    id: 't2',
    title: 'Việc tổ Workshop',
    status: 'TODO',
    createdBy: 'u-mgr',
    assignedTo: ['u-staff'],
    reviewers: ['u-mgr'],
  } as Task;
  assert.equal(canSubmitTaskReport(lead623, mgrTaskForTeam, workshopTeam), true);
  assert.equal(canSubmitTaskReport(otherLead, mgrTaskForTeam, workshopTeam), false);
});

test('event permissions, locations, and GMT+7 reminders enforce exact rules', () => {
  const cap1 = { id: 'u1', employeeId: '1660', role: 'MANAGER', level: 'LEVEL_1_MANAGER' } as User;
  const cap2 = { id: 'u2', employeeId: '1624', role: 'SECRETARY', level: 'LEVEL_2_SECRETARY' } as User;
  const nv2727 = { id: 'u2727', employeeId: '2727', role: 'STAFF', level: 'LEVEL_4_STAFF' } as User;
  const cap3 = { id: 'u3', employeeId: '623', role: 'STAFF', level: 'LEVEL_3_LEAD' } as User;
  const cap4 = { id: 'u4', employeeId: '2404', role: 'STAFF', level: 'LEVEL_4_STAFF' } as User;

  // Quyền tạo/sửa/xóa Event: Cấp 1, Cấp 2, nhân viên 2727
  assert.equal(canManageEvents(cap1), true);
  assert.equal(canManageEvents(cap2), true);
  assert.equal(canManageEvents(nv2727), true);
  assert.equal(canManageEvents(cap3), false);
  assert.equal(canManageEvents(cap4), false);

  // Quyền tạo mẫu checklist: Chỉ Cấp 1
  assert.equal(canManageEventTemplates(cap1), true);
  assert.equal(canManageEventTemplates(cap2), false);
  assert.equal(canManageEventTemplates(nv2727), false);

  // Quyền giao việc & lên lịch OT cho Event: Chỉ Cấp 1 & Cấp 2
  assert.equal(canDispatchEventTaskAndOt(cap1), true);
  assert.equal(canDispatchEventTaskAndOt(cap2), true);
  assert.equal(canDispatchEventTaskAndOt(nv2727), false);
  assert.equal(canDispatchEventTaskAndOt(cap3), false);

  // 7 địa điểm cố định (đã sửa chính tả Art Gallery)
  assert.deepEqual([...EVENT_LOCATIONS], [
    'Sông Bé Ballroom',
    'Bamboo',
    'Art Gallery',
    'The Library',
    'ArtLib',
    'Eagle Lounge',
    'Sân Vườn',
  ]);

  // Kiểm tra tính ngày nhắc sự kiện theo GMT+7 (0 = hôm nay, 1 = ngày mai)
  const nowVn = new Date('2026-12-21T23:30:00+07:00');
  assert.equal(getEventDiffDaysVn('2026-12-21', nowVn), 0);
  assert.equal(getEventDiffDaysVn('2026-12-22', nowVn), 1);
  assert.equal(getEventDiffDaysVn('2026-12-23', nowVn), 2);

  const sampleEv = {
    id: 'evt-1',
    title: 'Gala Cuối Năm',
    location: 'Art Gallery',
    eventDate: '2026-12-22',
    startTime: '18:00',
    endTime: '22:00',
    requirements: '',
    workItems: [
      { id: 'w1', label: 'Setup 15 bàn tiệc tròn', assigneeIds: ['u3'], assigneeNames: ['Giám Sát'], done: false },
      { id: 'w2', label: 'Bố trí bàn đón khách', assigneeIds: ['u2727'], assigneeNames: ['Hùng'], done: true },
    ],
    status: 'UPCOMING',
    checklist: [
      { id: 'c1', label: 'Kiểm tra máy lạnh 22°C', done: false, note: 'Đã chỉnh nhiệt độ về 22°C' },
      { id: 'c2', label: 'Đã test micro', done: true },
    ],
    dutyStaffIds: ['u2727'],
    dutyStaffNames: ['Hùng'],
    hasOvertime: true,
    overtimeStartTime: '18:00',
    createdBy: 'u1',
    createdByName: 'Vũ',
    createdAt: '2026-12-21T00:00:00Z',
    updatedAt: '2026-12-21T00:00:00Z',
  } as CalendarEvent;

  // Checklist: Nhân viên trực (2727) & Cấp 1/2 được kiểm tra; Cấp 3/4 không trực thì không được tick
  assert.equal(canToggleEventChecklist(nv2727, sampleEv), true);
  assert.equal(canToggleEventChecklist(cap1, sampleEv), true);
  assert.equal(canToggleEventChecklist(cap3, sampleEv), false);
  assert.equal(canToggleEventChecklist(cap4, sampleEv), false);

  // Yêu cầu công việc: Cấp 1/2 và người được phân công ô đó được đánh dấu; người khác thì không
  assert.equal(canToggleEventWorkItem(cap1, sampleEv.workItems![0]), true);
  assert.equal(canToggleEventWorkItem(cap3, sampleEv.workItems![0]), true);
  assert.equal(canToggleEventWorkItem(nv2727, sampleEv.workItems![0]), false);

  assert.equal(getEventChecklistStatus(sampleEv.checklist[0]), 'PENDING');
  assert.equal(getEventChecklistStatus(sampleEv.checklist[1]), 'PASS');

  const beforeMsg = buildEventDayBeforeMessage(sampleEv);
  assert.ok(beforeMsg.includes('Setup 15 bàn tiệc tròn (Phân công: Giám Sát)'));
  assert.ok(!beforeMsg.includes('Bố trí bàn đón khách'));
  assert.ok(!beforeMsg.includes('Kiểm tra máy lạnh 22°C')); // checklist kiểm tra trước 2h nên không đưa vào tin nhắn nhắc
  const todayMsg = buildEventTodayMessage(sampleEv);
  assert.ok(todayMsg.includes('LỊCH EVENT HÔM NAY'));
  assert.ok(todayMsg.includes('Yêu cầu công việc: 1/2'));
  assert.ok(!todayMsg.includes('Checklist trực trước giờ'));
  assert.ok(todayMsg.includes('Art Gallery'));

  // Kiểm tra chọn riêng từng nhân viên OT trong danh sách nhân viên trực
  assert.deepEqual(resolveEventOvertimeStaffIds(['u1', 'u2'], undefined), ['u1', 'u2']);
  assert.deepEqual(resolveEventOvertimeStaffIds(['u1', 'u2'], ['u2']), ['u2']);
  assert.deepEqual(resolveEventOvertimeStaffIds(['u1'], ['u1', 'u2']), ['u1']);
  assert.deepEqual(resolveEventOvertimeStaffIds(['u1', 'u2'], []), []);
});

test('asset module enforces role access (ADMIN, Cấp 1-3, NV 2404 & 2727), 88-row seed, multi-code lookup, GMT+7 depreciation & lighting poles', () => {
  const adminUser = { id: 'adm', role: 'ADMIN', level: 'LEVEL_1_MANAGER' } as User;
  const cap1 = { id: 'u1', role: 'MANAGER', level: 'LEVEL_1_MANAGER' } as User;
  const cap2 = { id: 'u2', role: 'SECRETARY', level: 'LEVEL_2_SECRETARY' } as User;
  const cap3 = { id: 'u3', role: 'STAFF', level: 'LEVEL_3_LEAD' } as User;
  const nv2404 = { id: 'u2404', role: 'STAFF', level: 'LEVEL_4_STAFF', employeeId: '2404' } as User;
  const nv2727 = { id: 'u2727', role: 'STAFF', level: 'LEVEL_4_STAFF', employeeId: '2727' } as User;
  const cap4Other = { id: 'u4', role: 'STAFF', level: 'LEVEL_4_STAFF', employeeId: '2780' } as User;

  // Quyền truy cập & sử dụng mục Tài sản: ADMIN, Cấp 1, Cấp 2, Cấp 3, NV 2404 và NV 2727
  assert.equal(canAccessAssetModule(adminUser), true);
  assert.equal(canManageAssets(adminUser), true);
  assert.equal(canAccessAssetModule(cap1), true);
  assert.equal(canManageAssets(cap1), true);
  assert.equal(canAccessAssetModule(cap2), true);
  assert.equal(canManageAssets(cap2), true);
  assert.equal(canAccessAssetModule(cap3), true);
  assert.equal(canManageAssets(cap3), true);
  assert.equal(canAccessAssetModule(nv2404), true);
  assert.equal(canManageAssets(nv2404), true);
  assert.equal(canAccessAssetModule(nv2727), true);
  assert.equal(canManageAssets(nv2727), true);
  assert.equal(canAccessAssetModule(cap4Other), false);
  assert.equal(canManageAssets(cap4Other), false);
  assert.equal(canAccessAssetModule(null), false);

  // Kiểm tra danh mục khởi tạo: 88 thiết bị bảng tem + 2 Trạm bơm tưới (Nam & Bắc) = 90
  assert.equal(INITIAL_ASSETS.length, 90);
  assert.equal(INITIAL_ASSETS[0].code, 'FB001');
  assert.equal(INITIAL_ASSETS[0].name, 'Kho mát');
  assert.equal(INITIAL_ASSETS.find((a) => a.code === 'FB004')?.fixedAssetCode, '130-1171');
  assert.equal(INITIAL_ASSETS.filter((a) => a.branch === 'DRIVING_RANGE').length, 55);
  assert.equal(INITIAL_ASSETS.filter((a) => a.branch === 'GOLF_LIGHTING').length, 3);
  const pumpStations = INITIAL_ASSETS.filter((a) => a.branch === 'UTILITIES');
  assert.equal(pumpStations.length, 2);
  assert.equal(getEffectiveBranchMeta('UTILITIES').shortLabel, 'Trạm bơm');
  assert.equal(pumpStations[0].isNameManaged, true);
  assert.equal(pumpStations[0].subComponents?.length, 4); // Tủ điều khiển + 3 bơm (Trạm Nam)
  assert.equal(pumpStations[1].subComponents?.length, 3); // Tủ điều khiển + 2 bơm (Trạm Bắc)
  assert.equal(findAssetByExactQuery('tram bom tuoi nam', INITIAL_ASSETS)?.asset.id, 'asset-tram-bom-nam');
  assert.equal(stripVietnameseAccents('Trạm Bơm Tưới Bắc'), 'tram bom tuoi bac');
  assert.equal(buildInternalCodeFromName('Trạm Bơm PCCC', new Set(['TRAM-BOM-PCCC'])), 'TRAM-BOM-PCCC-2');

  // Chuẩn hóa mã & tách nhiều phiếu xuất kho PXK
  assert.equal(normalizeAssetCode(' palm  '), 'PALM');
  assert.deepEqual(parseWarehouseCodes('PXK-045, PXK-046, pxk-045\nPXK-047'), [
    'PXK-045',
    'PXK-046',
    'PXK-047',
  ]);

  // Tính khấu hao tự động theo GMT+7
  const refNow = new Date('2026-12-25T10:00:00+07:00');
  assert.equal(getDepreciationInfo('2025-08-31', refNow).state, 'EXPIRED');
  assert.equal(getDepreciationInfo('2027-02-01', refNow).state, 'EXPIRING_SOON');
  assert.equal(getDepreciationInfo('2028-02-02', refNow).state, 'VALID');
  assert.equal(getDepreciationInfo(undefined, refNow).state, 'UNKNOWN');

  // Tra cứu đa chiều: Mã QL, Mã TS, Mã Trụ đèn và Số PXK
  const desertAsset: Asset = {
    ...INITIAL_ASSETS.find((a) => a.code === 'DESERT')!,
    lightingPoles: [
      {
        id: 'p1',
        code: 'D3-T1',
        holeNumber: 3,
        zone: 'Tee-box',
        lampCount: 4,
        lampStatuses: ['OK', 'OK', 'OK', 'OK'],
      },
      {
        id: 'p2',
        code: 'D3-T2',
        holeNumber: 3,
        zone: 'Fairway',
        lampCount: 8,
        lampStatuses: syncPoleLampStatuses(8, ['OK', 'OK', 'OK', 'BROKEN', 'OK', 'DIM']),
      },
    ],
  };
  const testAssets = INITIAL_ASSETS.map((a) => (a.code === 'DESERT' ? desertAsset : a));
  const testLogs: AssetRepairLog[] = [
    {
      id: 'log-1',
      assetId: desertAsset.id,
      assetCode: 'DESERT',
      date: '2026-12-20',
      requestCode: 'YC-102',
      warehouseIssueCodes: ['PXK-045', 'PXK-046'],
      maintenanceType: 'PART_REPLACEMENT',
      issueDescription: 'Cháy bóng #4',
      repairAction: 'Thay bóng LED 1000W',
      cost: 2500000,
      status: 'COMPLETED',
      performedByNames: ['Hùng'],
      poleId: 'p2',
      poleCode: 'D3-T2',
      holeNumber: 3,
      lampNumbers: [4],
      createdBy: 'adm',
      createdByName: 'Admin',
      createdAt: '2026-12-20T09:00:00Z',
      updatedAt: '2026-12-20T09:00:00Z',
    },
  ];

  assert.equal(findAssetByExactQuery('fb004', testAssets, testLogs)?.asset.code, 'FB004');
  assert.equal(findAssetByExactQuery('130-1171', testAssets, testLogs)?.matchedBy, 'FIXED_ASSET_CODE');
  const byPole = findAssetByExactQuery('d3-t2', testAssets, testLogs);
  assert.equal(byPole?.matchedBy, 'POLE_CODE');
  assert.equal(byPole?.matchedPole?.code, 'D3-T2');
  assert.equal(findAssetByExactQuery('pxk-046', testAssets, testLogs)?.matchedBy, 'PXK_CODE');

  const lightingStats = summarizeLightingCourse(desertAsset.lightingPoles);
  assert.equal(lightingStats.totalPoles, 2);
  assert.equal(lightingStats.totalLamps, 12);
  assert.equal(lightingStats.brokenLamps, 1);
  assert.equal(lightingStats.dimLamps, 1);
  assert.equal(lightingStats.polesWithIssues, 1);

  const repairSummary = summarizeAssetRepairHistory(testLogs, refNow);
  assert.equal(repairSummary.totalRepairs, 1);
  assert.equal(repairSummary.totalCost, 2500000);
  assert.equal(repairSummary.openRepairs, 0);
});

test('golf lighting maps focus on Holes 7-8-9, shared fairway poles & ground-level lamp matrix labels', () => {
  const palmMaps = getGolfCourseMaps('PALM');
  const desertMaps = getGolfCourseMaps('DESERT');
  const lotusMaps = getGolfCourseMaps('LOTUS');

  assert.deepEqual(palmMaps?.defaultLightingHoles, [7, 8, 9]);
  assert.equal(desertMaps?.courseMapUrl, '/maps/golf/desert-789.png');
  assert.equal(desertMaps?.holeMaps[7], '/maps/golf/D7.png');
  assert.equal(lotusMaps?.holeMaps[9], '/maps/golf/L9.png');
  assert.equal(getGolfCourseMaps('FB001'), null);
  assert.equal(getGolfCourseMaps('HE-THONG-DEN-SAN-PALM')?.courseKey, 'PALM');
  assert.equal(getGolfCourseMaps('TS-01', 'Hệ thống đèn sân Lotus')?.courseKey, 'LOTUS');
  assert.equal(getGolfCourseMaps('TS-02', 'Đèn đêm', 'Sân Desert')?.courseKey, 'DESERT');

  const sharedPole = {
    id: 'p-shared',
    code: 'D7/8-F1',
    holeNumber: 7,
    sharedHoleNumbers: [8],
    zone: 'Giữa 2 Fairway',
    lampCount: 12,
    lampStatuses: syncPoleLampStatuses(12),
    lampTypes: syncPoleLampTypes(12, [
      'LED', 'LED', 'LED', 'LED', 'LED', 'LED',
      'HALOGEN', 'HALOGEN', 'HALOGEN', 'HALOGEN', 'HALOGEN', 'HALOGEN',
    ]),
    lampLayoutMode: 'MATRIX' as const,
    lampFaces: [
      { id: 'f1', label: 'Mặt hướng Hố 7', rows: 2, cols: 3 },
      { id: 'f2', label: 'Mặt hướng Hố 8', rows: 2, cols: 3 },
    ],
  };

  assert.equal(getPoleHoleLabel(sharedPole), 'Hố 7 & 8');
  assert.equal(poleMatchesHoleFilter(sharedPole, 7), true);
  assert.equal(poleMatchesHoleFilter(sharedPole, 8), true);
  assert.equal(poleMatchesHoleFilter(sharedPole, 9), false);

  // Kiểm tra hỗn hợp 6 LED + 6 Halogen trên cùng 1 trụ
  const mixedSummary = summarizeLightingCourse([sharedPole]);
  assert.equal(mixedSummary.totalLamps, 12);
  assert.equal(mixedSummary.ledLamps, 6);
  assert.equal(mixedSummary.halogenLamps, 6);

  // Face 1 (Mặt hướng Hố 7): lamps 1..6 -> lamp 2 = T1-2; Face 2 (Mặt hướng Hố 8): lamps 7..12 -> lamp 10 = T2-1
  assert.equal(getLampDisplayLabel(sharedPole, 2), 'Mặt hướng Hố 7 · T1-2');
  assert.equal(getLampDisplayLabel(sharedPole, 10), 'Mặt hướng Hố 8 · T2-1');
  assert.equal(
    formatLightingSubLocation(7, 'D7/8-F1', [2, 10], sharedPole),
    'Hố 7 & 8 • Trụ D7/8-F1 • Bóng Mặt hướng Hố 7 · T1-2, Mặt hướng Hố 8 · T2-1'
  );

  // Kiểm tra tùy biến đổi tên phân nhánh, thêm phân nhánh mới và vị trí tùy biến
  const customBranchCfg = [
    {
      id: 'FNB',
      label: 'Khu Bếp - Nhà hàng',
      shortLabel: 'Bếp - Nhà hàng',
      locations: ['Bếp Terrace Mới', 'Bar Sân Vườn'],
    },
    {
      id: 'BR_BUGGY',
      label: 'Khu Xe Điện Buggy',
      shortLabel: 'Xe Điện Buggy',
      prefixHint: 'BG01',
      locations: ['Nhà xe Buggy', 'Trạm sạc 1'],
      isCustom: true,
    },
  ];
  const mergedBranches = getEffectiveBranchList(customBranchCfg);
  assert.equal(mergedBranches.length, 9);
  assert.equal(getEffectiveBranchMeta('FNB', customBranchCfg).shortLabel, 'Bếp - Nhà hàng');
  assert.deepEqual(getEffectiveBranchMeta('FNB', customBranchCfg).defaultLocations, [
    'Bếp Terrace Mới',
    'Bar Sân Vườn',
  ]);
  assert.equal(getEffectiveBranchMeta('BR_BUGGY', customBranchCfg).shortLabel, 'Xe Điện Buggy');
  assert.equal(getEffectiveBranchMeta('BR_BUGGY', customBranchCfg).isCustom, true);

  // Kiểm tra xóa (ẩn) phân nhánh mặc định & xóa hết vị trí mặc định không bị hồi sinh
  const deletedDefaultCfg = [
    ...customBranchCfg,
    {
      id: 'AUDIO_EVENT',
      label: 'Âm thanh & Event',
      shortLabel: 'Âm thanh & Event',
      locations: [],
      hidden: true,
    },
    {
      id: 'HVAC',
      label: 'Điện lạnh HVAC',
      shortLabel: 'Điện lạnh HVAC',
      locations: [],
    },
  ];
  const afterDeleteBranches = getEffectiveBranchList(deletedDefaultCfg);
  assert.equal(afterDeleteBranches.some((b) => b.id === 'AUDIO_EVENT'), false);
  assert.equal(getEffectiveBranchMeta('AUDIO_EVENT', deletedDefaultCfg).shortLabel, 'Âm thanh & Event');
  assert.deepEqual(getEffectiveBranchMeta('HVAC', deletedDefaultCfg).defaultLocations, []);
});
