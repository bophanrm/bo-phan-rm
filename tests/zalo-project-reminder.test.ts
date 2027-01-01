import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractProjectTaskIdFromEventKey,
  hasSubmittedOrApprovedCompletionReport,
  shouldSkipProjectZaloReminder,
} from '@/utils/zaloHelper';
import type { Task } from '@/types';

function makeProjectTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'proj-1',
    title: 'Nâng cấp hệ thống đèn sân Palm',
    description: 'Dự án dài hạn',
    assignedTo: ['u3'],
    assignedToNames: ['Tài'],
    reviewers: ['u1'],
    reviewerNames: ['Vũ'],
    createdBy: 'u1',
    createdByName: 'Vũ',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    isDaily: false,
    startDate: '2026-12-20T00:00:00Z',
    dueDate: '2027-01-02T09:00:00Z',
    reportDeadline: '2027-01-02T09:00:00Z',
    createdAt: '2026-12-20T00:00:00Z',
    durationDays: 14,
    progressPercent: 50,
    reports: [],
    ...overrides,
  };
}

test('shouldSkipProjectZaloReminder skips APPROVED, SUBMITTED, and completion-reported long-term projects', () => {
  // 1. Đã duyệt hoàn thành (APPROVED) -> KHÔNG nhắc
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ status: 'APPROVED' })), true);

  // 2. Đã nộp báo cáo nghiệm thu (SUBMITTED) -> KHÔNG nhắc
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ status: 'SUBMITTED' })), true);

  // 3. Có báo cáo hoàn thành đã duyệt (ACCEPTED) dù status chưa kịp đồng bộ -> KHÔNG nhắc
  assert.equal(
    shouldSkipProjectZaloReminder(
      makeProjectTask({
        status: 'IN_PROGRESS',
        reports: [
          {
            id: 'r1',
            taskId: 'proj-1',
            submittedBy: 'u3',
            submittedByName: 'Tài',
            summary: 'Đã hoàn thành dự án',
            attachments: [],
            status: 'ACCEPTED',
            reportType: 'COMPLETION',
            submittedAt: '2027-01-01T01:00:00Z',
          },
        ],
      })
    ),
    true
  );

  // 4. Có báo cáo hoàn thành đang chờ duyệt (PENDING_REVIEW, reportType undefined hoặc COMPLETION) -> KHÔNG nhắc
  assert.equal(
    shouldSkipProjectZaloReminder(
      makeProjectTask({
        status: 'IN_PROGRESS',
        reports: [
          {
            id: 'r2',
            taskId: 'proj-1',
            submittedBy: 'u3',
            submittedByName: 'Tài',
            summary: 'Nộp nghiệm thu',
            attachments: [],
            status: 'PENDING_REVIEW',
            submittedAt: '2027-01-01T01:00:00Z',
          },
        ],
      })
    ),
    true
  );

  // 5. Dự án nội bộ BQL hoặc đã tắt nhắc quá hạn -> KHÔNG nhắc
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ isManagementOnly: true })), true);
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ isDismissedOverdue: true })), true);
  assert.equal(shouldSkipProjectZaloReminder(null), true);
});

test('shouldSkipProjectZaloReminder still reminds active projects with only PROGRESS updates or REVISION_NEEDED', () => {
  // 1. Đang làm, chưa nộp báo cáo hoàn thành -> VẪN nhắc
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ status: 'TODO' })), false);
  assert.equal(shouldSkipProjectZaloReminder(makeProjectTask({ status: 'IN_PROGRESS' })), false);

  // 2. Mới chỉ cập nhật tiến độ (reportType: 'PROGRESS', status: 'ACCEPTED') -> VẪN nhắc trước hạn
  const withProgressOnly = makeProjectTask({
    status: 'IN_PROGRESS',
    reports: [
      {
        id: 'r-prog',
        taskId: 'proj-1',
        submittedBy: 'u3',
        submittedByName: 'Tài',
        summary: 'Hoàn thiện 60%',
        attachments: [],
        status: 'ACCEPTED',
        reportType: 'PROGRESS',
        progressPercent: 60,
        submittedAt: '2026-12-30T08:00:00Z',
      },
    ],
  });
  assert.equal(hasSubmittedOrApprovedCompletionReport(withProgressOnly), false);
  assert.equal(shouldSkipProjectZaloReminder(withProgressOnly), false);

  // 3. Báo cáo bị trả về yêu cầu sửa lại (REJECTED / REVISION_NEEDED) -> VẪN nhắc nộp lại
  const rejectedProject = makeProjectTask({
    status: 'REJECTED',
    reports: [
      {
        id: 'r-rej',
        taskId: 'proj-1',
        submittedBy: 'u3',
        submittedByName: 'Tài',
        summary: 'Nộp lần 1',
        attachments: [],
        status: 'REVISION_NEEDED',
        reportType: 'COMPLETION',
        submittedAt: '2026-12-30T08:00:00Z',
      },
    ],
  });
  assert.equal(shouldSkipProjectZaloReminder(rejectedProject), false);
});

test('extractProjectTaskIdFromEventKey parses taskId accurately including hyphenated IDs', () => {
  assert.equal(
    extractProjectTaskIdFromEventKey('proj-remind-task-1794028-abc-2027-01-01'),
    'task-1794028-abc'
  );
  assert.equal(extractProjectTaskIdFromEventKey('proj-remind-p1-2026-12-31'), 'p1');
  assert.equal(extractProjectTaskIdFromEventKey('shift-remind-CA1-2027-01-01'), null);
  assert.equal(extractProjectTaskIdFromEventKey(undefined), null);
});
