import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageEventWorkTemplates } from '@/utils/permissions';
import {
  buildWorkItemsFromTemplate,
  mergeWorkItemsWithTemplate,
} from '@/utils/eventHelper';
import type { EventWorkItem, EventWorkTemplate, User } from '@/types';

test('canManageEventWorkTemplates allows event managers (Cấp 1, Cấp 2, ADMIN, NV 2727) and denies others', () => {
  const admin = { id: 'adm', role: 'ADMIN', level: 'LEVEL_1_MANAGER' } as User;
  const cap1 = { id: 'u1', role: 'MANAGER', level: 'LEVEL_1_MANAGER' } as User;
  const cap2 = { id: 'u2', role: 'SECRETARY', level: 'LEVEL_2_SECRETARY' } as User;
  const nv2727 = { id: 'u2727', role: 'STAFF', level: 'LEVEL_4_STAFF', employeeId: '2727' } as User;
  const cap3 = { id: 'u3', role: 'STAFF', level: 'LEVEL_3_LEAD' } as User;
  const cap4 = { id: 'u4', role: 'STAFF', level: 'LEVEL_4_STAFF', employeeId: '9999' } as User;

  assert.equal(canManageEventWorkTemplates(admin), true);
  assert.equal(canManageEventWorkTemplates(cap1), true);
  assert.equal(canManageEventWorkTemplates(cap2), true);
  assert.equal(canManageEventWorkTemplates(nv2727), true);
  assert.equal(canManageEventWorkTemplates(cap3), false);
  assert.equal(canManageEventWorkTemplates(cap4), false);
  assert.equal(canManageEventWorkTemplates(null), false);
});

test('buildWorkItemsFromTemplate trims lines, skips blanks, and creates clean EventWorkItems', () => {
  const tpl: EventWorkTemplate = {
    id: 'wtpl-1',
    name: 'Tiệc Ballroom chuẩn',
    description: 'Bộ yêu cầu setup tiệc chuẩn',
    items: ['  Setup 10 bàn tiệc tròn  ', '', '   ', 'Chuẩn bị âm thanh & micro không dây'],
    createdBy: 'u1',
    createdByName: 'Vũ',
    createdAt: '2026-12-29T00:00:00Z',
    updatedAt: '2026-12-29T00:00:00Z',
  };

  const items = buildWorkItemsFromTemplate(tpl);
  assert.equal(items.length, 2);
  assert.equal(items[0].label, 'Setup 10 bàn tiệc tròn');
  assert.equal(items[1].label, 'Chuẩn bị âm thanh & micro không dây');
  assert.equal(items[0].done, false);
  assert.deepEqual(items[0].assigneeIds, []);
  assert.deepEqual(items[0].assigneeNames, []);
  assert.notEqual(items[0].id, items[1].id);
});

test('mergeWorkItemsWithTemplate replaces empty starter row and merges without duplicating existing work items', () => {
  const tplA: EventWorkTemplate = {
    id: 'wtpl-a',
    name: 'Setup Ballroom',
    items: ['Setup 10 bàn tiệc', 'Bố trí sân khấu & backdrop', 'Test âm thanh micro'],
    createdBy: 'u1',
    createdByName: 'Vũ',
    createdAt: '2026-12-29T00:00:00Z',
    updatedAt: '2026-12-29T00:00:00Z',
  };

  // Starting from a single empty row -> replaces it cleanly
  const starter: EventWorkItem[] = [
    { id: 'empty-1', label: '   ', assigneeIds: [], assigneeNames: [], done: false },
  ];
  const afterA = mergeWorkItemsWithTemplate(starter, tplA);
  assert.deepEqual(
    afterA.map((w) => w.label),
    ['Setup 10 bàn tiệc', 'Bố trí sân khấu & backdrop', 'Test âm thanh micro']
  );

  // Preserve assignees & done state on existing rows while merging a second template with overlapping label
  const assignedExisting: EventWorkItem[] = [
    {
      ...afterA[0],
      assigneeIds: ['u3'],
      assigneeNames: ['Giám Sát'],
      done: true,
    },
    afterA[1],
  ];
  const tplB: EventWorkTemplate = {
    id: 'wtpl-b',
    name: 'Giải Golf',
    items: ['setup 10 bàn tiệc', 'Cắm cờ & bảng chỉ dẫn hố 1'],
    createdBy: 'u2',
    createdByName: 'Nguyên',
    createdAt: '2026-12-29T00:00:00Z',
    updatedAt: '2026-12-29T00:00:00Z',
  };

  const afterB = mergeWorkItemsWithTemplate(assignedExisting, tplB);
  assert.deepEqual(
    afterB.map((w) => w.label),
    ['Setup 10 bàn tiệc', 'Bố trí sân khấu & backdrop', 'Cắm cờ & bảng chỉ dẫn hố 1']
  );
  assert.deepEqual(afterB[0].assigneeIds, ['u3']);
  assert.equal(afterB[0].done, true);
});
