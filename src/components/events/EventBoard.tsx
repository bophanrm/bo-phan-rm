'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  MapPin,
  Clock,
  Plus,
  CheckSquare,
  Square,
  Users,
  BellRing,
  Sparkles,
  ListTodo,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Search,
  Send,
  FileCheck2,
  AlertCircle,
  CheckCircle2,
  Timer,
  Check,
  ChevronDown,
  ChevronUp,
  UserPlus,
  CalendarPlus,
  Info,
  Camera,
  Circle,
  ClipboardCheck,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  Attachment,
  CalendarEvent,
  EVENT_LOCATIONS,
  EventChecklistCheckStatus,
  EventChecklistItem,
  EventChecklistTemplate,
  EventLocation,
  EventStatus,
  EventWorkItem,
  EventWorkTemplate,
  Task,
} from '@/types';
import {
  canManageEvents,
  canManageEventTemplates,
  canManageEventWorkTemplates,
  canDispatchEventTaskAndOt,
  canToggleEventChecklist,
  canToggleEventWorkItem,
} from '@/utils/permissions';
import {
  buildChecklistFromTemplate,
  formatVnDateShort,
  getEventChecklistStatus,
  getEventDiffDaysVn,
  getVnDateString,
  mergeWorkItemsWithTemplate,
  resolveEventOvertimeStaffIds,
} from '@/utils/eventHelper';
import { getPersonalName } from '@/utils/nameHelper';
import { compressImage } from '@/lib/imageCompression';

interface EventBoardProps {
  onOpenReviewModal: (task: Task) => void;
  onOpenCreateEventTask: (params: {
    eventId: string;
    eventTitle: string;
    initialTitle: string;
    initialDescription: string;
    initialDueDate: string;
    initialAssigneeIds?: string[];
  }) => void;
}

const STATUS_STYLE: Record<EventStatus, { label: string; badge: string }> = {
  UPCOMING: { label: 'Sắp diễn ra', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  IN_PROGRESS: { label: 'Đang diễn ra', badge: 'bg-amber-100 text-amber-900 border-amber-200' },
  COMPLETED: { label: 'Đã hoàn tất', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  CANCELLED: { label: 'Đã hủy', badge: 'bg-slate-200 text-slate-700 border-slate-300' },
};

function createEmptyWorkRow(): EventWorkItem {
  return {
    id: `wrk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    assigneeIds: [],
    assigneeNames: [],
    done: false,
  };
}

function createEmptyChecklistRow(): EventChecklistItem {
  return {
    id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    done: false,
  };
}

export function EventBoard({ onOpenReviewModal, onOpenCreateEventTask }: EventBoardProps) {
  const {
    currentUser,
    users,
    tasks,
    overtimes,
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
  } = useApp();

  const canManage = canManageEvents(currentUser);
  const canManageTemplates = canManageEventTemplates(currentUser);
  const canManageWorkTemplates = canManageEventWorkTemplates(currentUser);
  const canDispatch = canDispatchEventTaskAndOt(currentUser);

  const todayVn = getVnDateString(new Date());
  const [viewMode, setViewMode] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'COMPLETED'>('ACTIVE');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Calendar month state
  const [calYear, setCalYear] = useState<number>(() => Number(todayVn.slice(0, 4)));
  const [calMonth, setCalMonth] = useState<number>(() => Number(todayVn.slice(5, 7)) - 1);
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayVn);

  // Event Form Modal state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtLocation, setEvtLocation] = useState<EventLocation>(EVENT_LOCATIONS[0]);
  const [evtDate, setEvtDate] = useState(todayVn);
  const [evtStartTime, setEvtStartTime] = useState('08:00');
  const [evtEndTime, setEvtEndTime] = useState('17:00');
  const [evtStatus, setEvtStatus] = useState<EventStatus>('UPCOMING');
  const [evtTemplateId, setEvtTemplateId] = useState('');
  const [evtWorkTemplateId, setEvtWorkTemplateId] = useState('');
  const [evtWorkItems, setEvtWorkItems] = useState<EventWorkItem[]>([]);
  const [evtChecklistItems, setEvtChecklistItems] = useState<EventChecklistItem[]>([]);
  const [evtDutyStaffIds, setEvtDutyStaffIds] = useState<string[]>([]);
  const [evtHasOvertime, setEvtHasOvertime] = useState(false);
  const [evtOtStaffIds, setEvtOtStaffIds] = useState<string[]>([]);
  const [evtOtStartTime, setEvtOtStartTime] = useState('17:00');
  const [evtOtNote, setEvtOtNote] = useState('');
  const [expandedWorkRowId, setExpandedWorkRowId] = useState<string | null>(null);
  const [dutySearch, setDutySearch] = useState('');
  const [evtFormError, setEvtFormError] = useState<string | null>(null);

  // Template Manager Modal state (Checklist — Cấp 1 only)
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EventChecklistTemplate | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplItemsText, setTplItemsText] = useState('');

  // Work Requirement Template Manager Modal state (Mẫu Yêu cầu công việc)
  const [workTemplateModalOpen, setWorkTemplateModalOpen] = useState(false);
  const [editingWorkTemplate, setEditingWorkTemplate] = useState<EventWorkTemplate | null>(null);
  const [workTplName, setWorkTplName] = useState('');
  const [workTplDesc, setWorkTplDesc] = useState('');
  const [workTplItemsText, setWorkTplItemsText] = useState('');
  const [workTplError, setWorkTplError] = useState<string | null>(null);

  // Mobile-First Checklist Inspection Sheet state
  const [activeChecklistEventId, setActiveChecklistEventId] = useState<string | null>(null);
  const [chkFilter, setChkFilter] = useState<'ALL' | 'PENDING' | 'PASS'>('ALL');
  const [chkNoteDrafts, setChkNoteDrafts] = useState<Record<string, string>>({});
  const [chkUploadingItemId, setChkUploadingItemId] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const activeChecklistEvent = useMemo(
    () => events.find((ev) => ev.id === activeChecklistEventId) || null,
    [events, activeChecklistEventId]
  );

  const openChecklistSheet = (ev: CalendarEvent) => {
    const drafts: Record<string, string> = {};
    (ev.checklist || []).forEach((c) => {
      drafts[c.id] = c.note || '';
    });
    setChkNoteDrafts(drafts);
    setChkFilter('ALL');
    setActiveChecklistEventId(ev.id);
  };

  const handleChecklistPhotoUpload = async (
    ev: CalendarEvent,
    item: EventChecklistItem,
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    setChkUploadingItemId(item.id);
    try {
      const existingAtts = item.attachments || [];
      const newAtts: Attachment[] = [];
      for (let i = 0; i < Math.min(fileList.length, 3); i++) {
        const file = fileList[i];
        const comp = await compressImage(file, 960, 960, 0.72);
        newAtts.push({
          id: `evtchk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || `checklist-${i + 1}.jpg`,
          url: comp.dataUrl,
          size: comp.compressedSize,
          type: 'image/jpeg',
        });
      }
      await updateEventChecklistItem(ev.id, item.id, {
        attachments: [...existingAtts, ...newAtts],
      });
    } finally {
      setChkUploadingItemId(null);
    }
  };

  const assignableStaff = useMemo(
    () => users.filter((u) => u.role !== 'ADMIN'),
    [users]
  );

  // Banner cảnh báo Event hôm nay & ngày mai
  const todayEvents = useMemo(
    () =>
      events.filter(
        (ev) =>
          ev.status !== 'COMPLETED' &&
          ev.status !== 'CANCELLED' &&
          getEventDiffDaysVn(ev.eventDate) === 0
      ),
    [events]
  );

  const tomorrowEvents = useMemo(
    () =>
      events.filter(
        (ev) =>
          ev.status !== 'COMPLETED' &&
          ev.status !== 'CANCELLED' &&
          getEventDiffDaysVn(ev.eventDate) === 1
      ),
    [events]
  );

  const sortedFilteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...events]
      .filter((ev) => {
        if (statusFilter === 'ACTIVE') {
          if (ev.status === 'COMPLETED' || ev.status === 'CANCELLED') return false;
        } else if (statusFilter === 'COMPLETED') {
          if (ev.status !== 'COMPLETED') return false;
        }
        if (locationFilter !== 'ALL' && ev.location !== locationFilter) return false;
        if (q) {
          const workText = (ev.workItems || [])
            .map((w) => `${w.label} ${(w.assigneeNames || []).join(' ')}`)
            .join(' ');
          const itemText = (ev.checklist || [])
            .map((c) => c.label)
            .join(' ');
          const hay = `${ev.title} ${ev.location} ${ev.requirements || ''} ${workText} ${itemText} ${ev.dutyStaffNames.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diffA = getEventDiffDaysVn(a.eventDate);
        const diffB = getEventDiffDaysVn(b.eventDate);
        if (a.eventDate !== b.eventDate) {
          if (diffA >= 0 && diffB >= 0) return a.eventDate.localeCompare(b.eventDate);
          if (diffA >= 0) return -1;
          if (diffB >= 0) return 1;
          return b.eventDate.localeCompare(a.eventDate);
        }
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [events, statusFilter, locationFilter, searchTerm]);

  const openCreateEventModal = (prefillDate?: string) => {
    setEditingEvent(null);
    setEvtTitle('');
    setEvtLocation(EVENT_LOCATIONS[0]);
    setEvtDate(prefillDate || todayVn);
    setEvtStartTime('08:00');
    setEvtEndTime('17:00');
    setEvtStatus('UPCOMING');
    setEvtTemplateId('');
    setEvtWorkTemplateId('');
    setEvtWorkItems([createEmptyWorkRow()]);
    setEvtChecklistItems([createEmptyChecklistRow()]);
    setEvtDutyStaffIds([]);
    setEvtHasOvertime(false);
    setEvtOtStaffIds([]);
    setEvtOtStartTime('17:00');
    setEvtOtNote('');
    setExpandedWorkRowId(null);
    setDutySearch('');
    setEvtFormError(null);
    setEventModalOpen(true);
  };

  const openEditEventModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setEvtTitle(ev.title);
    setEvtLocation(ev.location);
    setEvtDate(ev.eventDate);
    setEvtStartTime(ev.startTime || '08:00');
    setEvtEndTime(ev.endTime || '17:00');
    setEvtStatus(ev.status || 'UPCOMING');
    setEvtTemplateId(ev.templateId || '');
    setEvtWorkTemplateId(ev.workTemplateId || '');
    setEvtWorkItems(ev.workItems && ev.workItems.length > 0 ? ev.workItems : [createEmptyWorkRow()]);
    setEvtChecklistItems(ev.checklist && ev.checklist.length > 0 ? ev.checklist : [createEmptyChecklistRow()]);
    setEvtDutyStaffIds(ev.dutyStaffIds || []);
    setEvtHasOvertime(Boolean(ev.hasOvertime));
    setEvtOtStaffIds(
      ev.hasOvertime
        ? resolveEventOvertimeStaffIds(ev.dutyStaffIds || [], ev.overtimeStaffIds)
        : []
    );
    setEvtOtStartTime(ev.overtimeStartTime || ev.endTime || '17:00');
    setEvtOtNote(ev.overtimeNote || '');
    setExpandedWorkRowId(null);
    setDutySearch('');
    setEvtFormError(null);
    setEventModalOpen(true);
  };

  const handleApplyTemplateToEvent = (templateId: string) => {
    setEvtTemplateId(templateId);
    const tpl = eventTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    const generated = buildChecklistFromTemplate(tpl);
    setEvtChecklistItems((prev) => {
      const nonEmpty = prev.filter((c) => c.label.trim() !== '');
      const existingLabels = new Set(nonEmpty.map((c) => c.label.trim().toLowerCase()));
      const merged = [...nonEmpty];
      generated.forEach((item) => {
        if (!existingLabels.has(item.label.trim().toLowerCase())) {
          merged.push(item);
        }
      });
      return merged.length > 0 ? merged : [createEmptyChecklistRow()];
    });
  };

  const handleApplyWorkTemplateToEvent = (templateId: string) => {
    setEvtWorkTemplateId(templateId);
    const tpl = eventWorkTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    setEvtWorkItems((prev) => {
      const merged = mergeWorkItemsWithTemplate(prev, tpl);
      return merged.length > 0 ? merged : [createEmptyWorkRow()];
    });
  };

  const handleUpdateWorkRowLabel = (rowId: string, label: string) => {
    setEvtWorkItems((prev) => prev.map((r) => (r.id === rowId ? { ...r, label } : r)));
  };

  const handleUpdateChecklistRowLabel = (rowId: string, label: string) => {
    setEvtChecklistItems((prev) => prev.map((r) => (r.id === rowId ? { ...r, label } : r)));
  };

  const handleToggleWorkRowAssignee = (rowId: string, userId: string) => {
    setEvtWorkItems((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const curr = r.assigneeIds || [];
        const nextIds = curr.includes(userId)
          ? curr.filter((id) => id !== userId)
          : [...curr, userId];
        const nextNames = nextIds.map((uid) => {
          const u = users.find((usr) => usr.id === uid);
          return getPersonalName(u?.name || uid, false);
        });
        return { ...r, assigneeIds: nextIds, assigneeNames: nextNames };
      })
    );
  };

  const handleSubmitEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtTitle.trim()) {
      setEvtFormError('Vui lòng nhập tên sự kiện.');
      return;
    }
    if (!evtDate) {
      setEvtFormError('Vui lòng chọn ngày diễn ra sự kiện.');
      return;
    }
    if (canDispatch && evtHasOvertime && evtDutyStaffIds.length === 0) {
      setEvtFormError('Bạn đã bật Tăng ca (OT) — vui lòng chọn ít nhất 1 nhân viên trực sự kiện.');
      return;
    }
    if (canDispatch && evtHasOvertime && evtOtStaffIds.length === 0) {
      setEvtFormError('Bạn đã bật Tăng ca (OT) — vui lòng chọn ít nhất 1 nhân viên được đăng ký OT.');
      return;
    }
    setEvtFormError(null);

    const cleanedWorkItems = evtWorkItems
      .filter((item) => item.label.trim() !== '')
      .map((item) => ({
        ...item,
        label: item.label.trim(),
      }));

    const cleanedChecklist = evtChecklistItems
      .filter((item) => item.label.trim() !== '')
      .map((item) => ({
        ...item,
        label: item.label.trim(),
      }));

    const tplObj = eventTemplates.find((t) => t.id === evtTemplateId);
    const workTplObj = eventWorkTemplates.find((t) => t.id === evtWorkTemplateId);
    saveEvent({
      id: editingEvent?.id,
      title: evtTitle.trim(),
      location: evtLocation,
      eventDate: evtDate,
      startTime: evtStartTime,
      endTime: evtEndTime,
      requirements: '',
      workTemplateId: evtWorkTemplateId || undefined,
      workTemplateName: workTplObj?.name || editingEvent?.workTemplateName,
      workItems: cleanedWorkItems,
      status: evtStatus,
      templateId: canDispatch ? evtTemplateId || undefined : editingEvent?.templateId,
      templateName: canDispatch
        ? tplObj?.name || editingEvent?.templateName
        : editingEvent?.templateName,
      checklist: canDispatch ? cleanedChecklist : editingEvent?.checklist || [],
      dutyStaffIds: canDispatch ? evtDutyStaffIds : editingEvent?.dutyStaffIds || [],
      hasOvertime: canDispatch ? evtHasOvertime : editingEvent?.hasOvertime || false,
      overtimeStaffIds: canDispatch
        ? evtHasOvertime
          ? evtOtStaffIds
          : []
        : editingEvent?.overtimeStaffIds,
      overtimeStartTime: canDispatch ? evtOtStartTime : editingEvent?.overtimeStartTime,
      overtimeNote: canDispatch ? evtOtNote.trim() : editingEvent?.overtimeNote,
    });
    setEventModalOpen(false);
  };

  const openTemplateForm = (tpl?: EventChecklistTemplate) => {
    if (tpl) {
      setEditingTemplate(tpl);
      setTplName(tpl.name);
      setTplDesc(tpl.description || '');
      setTplItemsText(tpl.items.join('\n'));
    } else {
      setEditingTemplate(null);
      setTplName('');
      setTplDesc('');
      setTplItemsText('');
    }
    setTemplateModalOpen(true);
  };

  const handleSubmitTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = tplItemsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!tplName.trim()) {
      alert('Vui lòng nhập tên mẫu checklist!');
      return;
    }
    if (lines.length === 0) {
      alert('Vui lòng nhập ít nhất 1 đầu việc (mỗi dòng 1 công việc)!');
      return;
    }
    saveEventTemplate({
      id: editingTemplate?.id,
      name: tplName.trim(),
      description: tplDesc.trim(),
      items: lines,
    });
    setEditingTemplate(null);
    setTplName('');
    setTplDesc('');
    setTplItemsText('');
  };

  const openWorkTemplateForm = (
    tpl?: EventWorkTemplate,
    prefillItems?: string[]
  ) => {
    setWorkTplError(null);
    if (tpl) {
      setEditingWorkTemplate(tpl);
      setWorkTplName(tpl.name);
      setWorkTplDesc(tpl.description || '');
      setWorkTplItemsText(tpl.items.join('\n'));
    } else {
      setEditingWorkTemplate(null);
      setWorkTplName('');
      setWorkTplDesc('');
      setWorkTplItemsText(prefillItems && prefillItems.length > 0 ? prefillItems.join('\n') : '');
    }
    setWorkTemplateModalOpen(true);
  };

  const handleSubmitWorkTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = workTplItemsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!workTplName.trim()) {
      setWorkTplError('Vui lòng nhập tên mẫu yêu cầu công việc.');
      return;
    }
    if (lines.length === 0) {
      setWorkTplError('Vui lòng nhập ít nhất 1 yêu cầu công việc (mỗi dòng 1 việc).');
      return;
    }
    setWorkTplError(null);
    const saved = saveEventWorkTemplate({
      id: editingWorkTemplate?.id,
      name: workTplName.trim(),
      description: workTplDesc.trim(),
      items: lines,
    });
    if (saved && eventModalOpen) {
      setEvtWorkTemplateId(saved.id);
    }
    setEditingWorkTemplate(null);
    setWorkTplName('');
    setWorkTplDesc('');
    setWorkTplItemsText('');
  };

  // Calendar Grid cells
  const calendarDays = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { dateStr: string; dayNum: number; inMonth: boolean }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth, -i);
      cells.push({
        dateStr: getVnDateString(d),
        dayNum: d.getDate(),
        inMonth: false,
      });
    }
    for (let dNum = 1; dNum <= daysInMonth; dNum++) {
      const mStr = String(calMonth + 1).padStart(2, '0');
      const dStr = String(dNum).padStart(2, '0');
      cells.push({
        dateStr: `${calYear}-${mStr}-${dStr}`,
        dayNum: dNum,
        inMonth: true,
      });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1];
      const nextDate = new Date(`${last.dateStr}T12:00:00+07:00`);
      nextDate.setDate(nextDate.getDate() + 1);
      cells.push({
        dateStr: getVnDateString(nextDate),
        dayNum: nextDate.getDate(),
        inMonth: false,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    events.forEach((ev) => {
      if (!ev.eventDate) return;
      if (!map[ev.eventDate]) map[ev.eventDate] = [];
      map[ev.eventDate].push(ev);
    });
    return map;
  }, [events]);

  const renderCountdownChip = (ev: CalendarEvent) => {
    if (ev.status === 'COMPLETED' || ev.status === 'CANCELLED') return null;
    const diff = getEventDiffDaysVn(ev.eventDate);
    if (diff === 0) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-600 text-white animate-pulse">
          🔥 Hôm nay
        </span>
      );
    }
    if (diff === 1) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500 text-white">
          ⏰ Ngày mai (Chuẩn bị)
        </span>
      );
    }
    if (diff > 1) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
          Còn {diff} ngày
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
        Đã qua {Math.abs(diff)} ngày
      </span>
    );
  };

  const handleDispatchEventOverall = (ev: CalendarEvent) => {
    const pendingWorkLines = (ev.workItems || [])
      .filter((w) => !w.done)
      .map((w, idx) => {
        const who = w.assigneeNames?.length ? ` (Phân công: ${w.assigneeNames.join(', ')})` : '';
        return `${idx + 1}. ${w.label}${who}`;
      })
      .join('\n');
    const descParts = [
      `📍 Địa điểm: ${ev.location} (${formatVnDateShort(ev.eventDate)} ${ev.startTime}-${ev.endTime})`,
      ev.requirements ? `📝 Ghi chú: ${ev.requirements}` : '',
      pendingWorkLines ? `📌 Yêu cầu công việc chuẩn bị tiệc:\n${pendingWorkLines}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const workAssignees = (ev.workItems || []).flatMap((w) => w.assigneeIds || []);
    const combinedAssignees = Array.from(
      new Set([...workAssignees, ...(ev.dutyStaffIds || [])])
    );

    onOpenCreateEventTask({
      eventId: ev.id,
      eventTitle: ev.title,
      initialTitle: `[Event] ${ev.title} — ${ev.location}`,
      initialDescription: descParts,
      initialDueDate: ev.eventDate,
      initialAssigneeIds: combinedAssignees,
    });
  };

  const handleDispatchSingleWorkItem = (ev: CalendarEvent, item: EventWorkItem) => {
    onOpenCreateEventTask({
      eventId: ev.id,
      eventTitle: ev.title,
      initialTitle: `[Event: ${ev.title}] ${item.label}`,
      initialDescription: `📍 Địa điểm: ${ev.location} (${formatVnDateShort(ev.eventDate)} ${ev.startTime}-${ev.endTime})\n📌 Yêu cầu công việc chuẩn bị tiệc: ${item.label}`,
      initialDueDate: ev.eventDate,
      initialAssigneeIds: item.assigneeIds && item.assigneeIds.length > 0 ? item.assigneeIds : ev.dutyStaffIds,
    });
  };

  const renderEventCard = (ev: CalendarEvent) => {
    const linkedTasks = tasks.filter((t) => t.eventId === ev.id);
    const linkedOts = overtimes.filter((o) => o.eventId === ev.id);
    const workItems = ev.workItems || [];
    const totalWork = workItems.length;
    const doneWork = workItems.filter((w) => w.done).length;
    const totalChk = ev.checklist?.length || 0;
    const doneChk = (ev.checklist || []).filter((c) => getEventChecklistStatus(c) === 'PASS').length;
    const pctChk = totalChk > 0 ? Math.round((doneChk / totalChk) * 100) : 0;
    const canUserCheckChecklist = canToggleEventChecklist(currentUser, ev);

    return (
      <div
        key={ev.id}
        className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3.5 hover:border-blue-300 transition-colors"
      >
        {/* Top badges & actions */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {renderCountdownChip(ev)}
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_STYLE[ev.status].badge}`}>
              {STATUS_STYLE[ev.status].label}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <MapPin className="w-3 h-3" />
              {ev.location}
            </span>
            {ev.hasOvertime && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-900 border border-purple-200">
                <Timer className="w-3 h-3" />
                Có tăng ca OT (từ {ev.overtimeStartTime || ev.endTime}
                {ev.overtimeStaffNames?.length ? ` • ${ev.overtimeStaffNames.join(', ')}` : ''})
              </span>
            )}
          </div>

          {canManage && (
            <div className="flex items-center gap-1.5">
              {ev.status !== 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => saveEvent({ ...ev, status: 'COMPLETED' })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 text-xs font-bold transition-colors cursor-pointer min-h-[36px]"
                  title="Đánh dấu Event đã hoàn tất"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Hoàn tất</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openEditEventModal(ev)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-amber-500 text-slate-700 hover:text-white transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                title="Chỉnh sửa Event"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Xóa sự kiện "${ev.title}"?`)) {
                    deleteEvent(ev.id);
                  }
                }}
                className="p-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                title="Xóa Event"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Title & Time */}
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">{ev.title}</h3>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1 font-medium">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              {formatVnDateShort(ev.eventDate)}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              {ev.startTime} – {ev.endTime}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              Trực: <strong className="text-slate-800">{ev.dutyStaffNames?.length ? ev.dutyStaffNames.join(', ') : 'Chưa phân công'}</strong>
            </span>
          </div>
        </div>

        {/* 1. Yêu cầu công việc (Công việc do Sale yêu cầu chuẩn bị tiệc — Cấp 1 & Cấp 2 phân công / giao việc) */}
        {(totalWork > 0 || ev.requirements) && (
          <div className="border border-blue-200/80 bg-blue-50/40 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-bold text-blue-950 flex items-center gap-1.5">
                <ListTodo className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                Yêu cầu công việc (Sale yêu cầu)
              </span>
              {totalWork > 0 && (
                <span className="font-extrabold text-blue-800 tabular-nums shrink-0">
                  {doneWork}/{totalWork} hoàn thành
                </span>
              )}
            </div>
            {ev.requirements && (
              <div className="bg-white/80 border border-blue-100 rounded-lg p-2.5 text-xs text-slate-700 whitespace-pre-line">
                {ev.requirements}
              </div>
            )}
            {totalWork > 0 && (
              <div className="space-y-1.5 pt-0.5">
                {workItems.map((item) => {
                  const canTickWork = canToggleEventWorkItem(currentUser, item);
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition-colors ${
                        item.done
                          ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-start gap-2 flex-1 min-w-0">
                        {canTickWork ? (
                          <button
                            type="button"
                            onClick={() => toggleEventWorkItem(ev.id, item.id)}
                            className="shrink-0 mt-0.5 cursor-pointer"
                            title="Đánh dấu hoàn thành yêu cầu này"
                          >
                            {item.done ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 hover:text-blue-600" />
                            )}
                          </button>
                        ) : (
                          <span className="shrink-0 mt-0.5 text-slate-400">
                            {item.done ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300" />
                            )}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <span className={item.done ? 'line-through font-medium' : 'font-bold text-slate-900'}>
                            {item.label}
                          </span>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            {item.assigneeNames && item.assigneeNames.length > 0 ? (
                              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                                Phân công: {item.assigneeNames.join(', ')}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                Chờ Cấp 1 / Cấp 2 phân công thực hiện
                              </span>
                            )}
                            {item.done && item.doneByName && (
                              <span className="text-[10px] font-bold text-emerald-700">
                                ✓ {item.doneByName} đã xong
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {canDispatch && ev.status !== 'COMPLETED' && ev.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => handleDispatchSingleWorkItem(ev, item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-[11px] font-bold transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                          title="Giao việc chính thức cho nhân sự thực hiện"
                        >
                          <Send className="w-3 h-3" />
                          <span>Giao việc</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. Checklist kiểm tra trước giờ diễn ra (Do Nhân viên trực sự kiện kiểm tra) */}
        {totalChk > 0 && (
          <div className="border border-emerald-200/80 bg-emerald-50/35 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  Checklist kiểm tra trước giờ sự kiện {ev.templateName ? `(${ev.templateName})` : ''}
                </span>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Kiểm tra trước giờ ~2 tiếng bởi nhân viên trực:{' '}
                  <strong>{ev.dutyStaffNames?.length ? ev.dutyStaffNames.join(', ') : 'Chưa chỉ định nhân viên trực'}</strong>
                </p>
              </div>
              <span className="font-extrabold text-emerald-800 tabular-nums shrink-0">
                Đạt {doneChk}/{totalChk} ({pctChk}%)
              </span>
            </div>

            <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${pctChk}%` }}
              />
            </div>

            {canUserCheckChecklist && ev.status !== 'COMPLETED' && ev.status !== 'CANCELLED' && (
              <button
                type="button"
                onClick={() => openChecklistSheet(ev)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span>
                  Thực hiện Checklist trên điện thoại ({doneChk}/{totalChk} Đạt)
                </span>
              </button>
            )}

            <div className="space-y-1.5 pt-0.5">
              {ev.checklist.map((item) => {
                const st = getEventChecklistStatus(item);
                const isPass = st === 'PASS';

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-2 p-2.5 rounded-xl border text-xs transition-colors ${
                      isPass
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={!canUserCheckChecklist}
                        onClick={() =>
                          canUserCheckChecklist ? openChecklistSheet(ev) : undefined
                        }
                        className={`flex items-start gap-2 text-left flex-1 min-w-0 ${
                          canUserCheckChecklist ? 'cursor-pointer' : 'cursor-default opacity-85'
                        }`}
                      >
                        {isPass ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <span
                            className={
                              isPass
                                ? 'line-through font-medium text-emerald-900'
                                : 'font-semibold text-slate-900'
                            }
                          >
                            {item.label}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {isPass ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                ✓ Đạt{item.doneByName ? ` • ${item.doneByName}` : ''}
                              </span>
                            ) : (
                              !canUserCheckChecklist && (
                                <span className="text-[10px] text-slate-500">Chờ nhân viên trực kiểm tra</span>
                              )
                            )}
                          </div>
                          {item.note && (
                            <p className="mt-1 text-[11px] text-slate-700 bg-white/80 border border-slate-200/80 rounded-lg px-2 py-1">
                              📝 {item.note}
                            </p>
                          )}
                        </div>
                      </button>

                      {canUserCheckChecklist && (
                        <button
                          type="button"
                          onClick={() => toggleEventChecklistItem(ev.id, item.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                            isPass
                              ? 'bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {isPass ? 'Bỏ đạt' : 'Đạt'}
                        </button>
                      )}
                    </div>

                    {item.attachments && item.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pl-6">
                        {item.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => setPreviewPhotoUrl(att.url)}
                            className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 hover:border-blue-500 cursor-pointer shrink-0"
                            title="Xem ảnh kiểm tra"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Linked Tasks & OT */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-600 font-semibold">
              Công việc liên kết ({linkedTasks.length}):
            </span>
            {linkedTasks.length === 0 ? (
              <span className="text-slate-400 italic">Chưa giao việc riêng</span>
            ) : (
              linkedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenReviewModal(t)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                    t.status === 'APPROVED'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : t.status === 'SUBMITTED'
                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  <span>{t.title}</span>
                  <span className="opacity-75">
                    ({t.status === 'APPROVED' ? 'Xong' : t.status === 'SUBMITTED' ? 'Chờ duyệt' : 'Đang làm'})
                  </span>
                </button>
              ))
            )}
            {linkedOts.length > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200">
                OT đã lên lịch: {linkedOts.length} lượt
              </span>
            )}
          </div>

          {canDispatch && ev.status !== 'COMPLETED' && ev.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => handleDispatchEventOverall(ev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer min-h-[40px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Giao việc cho Event</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              Lịch Event &amp; Sự Kiện Bộ Phận
            </h2>
            <p className="text-xs text-slate-600">
              Nhắc tự động trước <strong>1 ngày</strong> (việc cần chuẩn bị) &amp; <strong>sáng ngày diễn ra</strong> (lịch hôm nay)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageWorkTemplates && (
            <button
              type="button"
              onClick={() => openWorkTemplateForm()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold transition-colors cursor-pointer min-h-[44px]"
            >
              <ListTodo className="w-4 h-4" />
              <span>Mẫu Yêu cầu CV ({eventWorkTemplates.length})</span>
            </button>
          )}

          {canManageTemplates && (
            <button
              type="button"
              onClick={() => openTemplateForm()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition-colors cursor-pointer min-h-[44px]"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Mẫu Checklist ({eventTemplates.length})</span>
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => openCreateEventModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm Event Mới</span>
            </button>
          )}
        </div>
      </div>

      {/* Banners cảnh báo Hôm nay & Ngày mai */}
      {(todayEvents.length > 0 || tomorrowEvents.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {todayEvents.length > 0 && (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4 animate-bounce" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-rose-900">
                  🗓️ Lịch Event Diễn Ra Hôm Nay ({todayEvents.length})
                </p>
                {todayEvents.map((ev) => (
                  <p key={ev.id} className="text-xs font-semibold text-rose-950">
                    • <strong>{ev.title}</strong> — {ev.location} ({ev.startTime}–{ev.endTime}) • Trực:{' '}
                    {ev.dutyStaffNames?.join(', ') || 'Chưa phân công'}
                  </p>
                ))}
              </div>
            </div>
          )}

          {tomorrowEvents.length > 0 && (
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  ⏰ Event Ngày Mai — Cần Chuẩn Bị ({tomorrowEvents.length})
                </p>
                {tomorrowEvents.map((ev) => {
                  const pendingWorkCnt = (ev.workItems || []).filter((w) => !w.done).length;
                  const pendingChkCnt = (ev.checklist || []).filter((c) => !c.done).length;
                  return (
                    <p key={ev.id} className="text-xs font-semibold text-amber-950">
                      • <strong>{ev.title}</strong> — {ev.location} ({ev.startTime}–{ev.endTime}) •{' '}
                      <strong>{pendingWorkCnt}</strong> yêu cầu chuẩn bị tiệc •{' '}
                      <strong>{pendingChkCnt}</strong> mục checklist trước giờ
                    </p>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter & View Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'LIST' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Danh sách &amp; Chi tiết
            </button>
            <button
              type="button"
              onClick={() => setViewMode('CALENDAR')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'CALENDAR' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lịch Tháng
            </button>
          </div>

          {viewMode === 'LIST' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 outline-none"
              >
                <option value="ACTIVE">Hôm nay &amp; Sắp tới</option>
                <option value="COMPLETED">Đã hoàn tất</option>
                <option value="ALL">Tất cả sự kiện</option>
              </select>

              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 outline-none"
              >
                <option value="ALL">Tất cả 7 địa điểm</option>
                {EVENT_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {viewMode === 'LIST' && (
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm tên sự kiện, địa điểm..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}
      </div>

      {/* Main Content */}
      {viewMode === 'LIST' ? (
        sortedFilteredEvents.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
            <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Chưa có sự kiện nào phù hợp bộ lọc</p>
            {canManage && (
              <button
                type="button"
                onClick={() => openCreateEventModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo Event đầu tiên</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">{sortedFilteredEvents.map(renderEventCard)}</div>
        )
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
                Tháng {calMonth + 1}/{calYear}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalYear((y) => y - 1);
                      setCalMonth(11);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalYear(Number(todayVn.slice(0, 4)));
                    setCalMonth(Number(todayVn.slice(5, 7)) - 1);
                    setSelectedCalDate(todayVn);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer"
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalYear((y) => y + 1);
                      setCalMonth(0);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-bold text-slate-600 py-2">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {calendarDays.map((cell) => {
                const dayEvts = eventsByDate[cell.dateStr] || [];
                const isToday = cell.dateStr === todayVn;
                const isSelected = cell.dateStr === selectedCalDate;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedCalDate(cell.dateStr)}
                    className={`min-h-[76px] sm:min-h-[96px] p-1.5 border-r border-b border-slate-100 text-left align-top flex flex-col gap-1 transition-colors cursor-pointer ${
                      !cell.inMonth ? 'bg-slate-50/70 text-slate-400' : 'bg-white text-slate-900'
                    } ${isSelected ? 'ring-2 ring-inset ring-blue-500 bg-blue-50/30' : 'hover:bg-slate-50'}`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold tabular-nums ${
                        isToday ? 'bg-blue-600 text-white' : ''
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="space-y-0.5 w-full overflow-hidden">
                      {dayEvts.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`truncate px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            ev.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ev.status === 'CANCELLED'
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {ev.startTime} {ev.title}
                        </div>
                      ))}
                      {dayEvts.length > 2 && (
                        <div className="text-[10px] font-bold text-blue-700 px-1">
                          +{dayEvts.length - 2} sự kiện
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-slate-900">
                Sự kiện ngày {formatVnDateShort(selectedCalDate)} ({(eventsByDate[selectedCalDate] || []).length})
              </h4>
              {canManage && (
                <button
                  type="button"
                  onClick={() => openCreateEventModal(selectedCalDate)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Event ngày này</span>
                </button>
              )}
            </div>
            {(eventsByDate[selectedCalDate] || []).length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                Không có sự kiện nào trong ngày {formatVnDateShort(selectedCalDate)}.
              </div>
            ) : (
              <div className="space-y-3">{(eventsByDate[selectedCalDate] || []).map(renderEventCard)}</div>
            )}
          </div>
        </div>
      )}

      {/* MODAL TẠO / SỬA EVENT */}
      {eventModalOpen && (
        <div
          onClick={() => setEventModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="evt-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
          >
            {/* Header cố định */}
            <div className="px-5 py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  {editingEvent ? (
                    <Pencil className="w-5 h-5" />
                  ) : (
                    <CalendarPlus className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3
                    id="evt-modal-title"
                    className="font-extrabold text-base sm:text-lg text-slate-900 truncate"
                  >
                    {editingEvent ? 'Chỉnh Sửa Sự Kiện' : 'Thêm Lịch Event Mới'}
                  </h3>
                  <p className="text-xs text-slate-600 truncate">
                    Sự kiện trong 1 ngày • Tự động nhắc trước 1 ngày &amp; sáng ngày diễn ra
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại"
                onClick={() => setEventModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEvent} className="flex flex-col flex-1 min-h-0">
              {/* Thân form có thanh cuộn */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 bg-slate-50/70 text-sm">
                {evtFormError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold text-rose-800"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="flex-1">{evtFormError}</span>
                    <button
                      type="button"
                      aria-label="Đóng thông báo lỗi"
                      onClick={() => setEvtFormError(null)}
                      className="text-rose-500 hover:text-rose-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* BƯỚC 1: THÔNG TIN CHÍNH */}
                <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                      Thông tin sự kiện
                    </h4>
                  </div>

                  <div>
                    <label
                      htmlFor="evt-title-input"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Tên sự kiện <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="evt-title-input"
                      type="text"
                      required
                      value={evtTitle}
                      onChange={(e) => {
                        setEvtTitle(e.target.value);
                        if (evtFormError) setEvtFormError(null);
                      }}
                      placeholder="VD: Giải Golf Doanh Nhân / Tiệc Gala Dinner..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-shadow focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>

                  {/* Địa điểm tổ chức dạng Pill chọn nhanh 1 chạm */}
                  <div>
                    <span
                      id="evt-location-label"
                      className="block text-xs font-bold text-slate-700 mb-2"
                    >
                      Địa điểm tổ chức (Cố định) <span className="text-rose-600">*</span>
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby="evt-location-label"
                      className="flex flex-wrap gap-2"
                    >
                      {EVENT_LOCATIONS.map((loc) => {
                        const active = evtLocation === loc;
                        return (
                          <button
                            key={loc}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setEvtLocation(loc)}
                            className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                              active
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                            }`}
                          >
                            <MapPin
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'text-blue-100' : 'text-slate-400'
                              }`}
                            />
                            <span>{loc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ngày & Khung giờ trong 1 ngày */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="evt-date-input"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        Ngày diễn ra <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="evt-date-input"
                        type="date"
                        required
                        value={evtDate}
                        onChange={(e) => {
                          setEvtDate(e.target.value);
                          if (evtFormError) setEvtFormError(null);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="evt-start-time"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        Giờ bắt đầu
                      </label>
                      <input
                        id="evt-start-time"
                        type="time"
                        value={evtStartTime}
                        onChange={(e) => setEvtStartTime(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="evt-end-time"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        Giờ kết thúc
                      </label>
                      <input
                        id="evt-end-time"
                        type="time"
                        value={evtEndTime}
                        onChange={(e) => setEvtEndTime(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {editingEvent && (
                    <div>
                      <label
                        htmlFor="evt-status-select"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        Trạng thái sự kiện
                      </label>
                      <select
                        id="evt-status-select"
                        value={evtStatus}
                        onChange={(e) => setEvtStatus(e.target.value as EventStatus)}
                        className="w-full sm:w-64 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="UPCOMING">Sắp diễn ra</option>
                        <option value="IN_PROGRESS">Đang diễn ra</option>
                        <option value="COMPLETED">Đã hoàn tất</option>
                        <option value="CANCELLED">Đã hủy</option>
                      </select>
                    </div>
                  )}
                </section>

                {/* BƯỚC 2: YÊU CẦU CÔNG VIỆC (DO SALE YÊU CẦU CHUẨN BỊ TIỆC) */}
                <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                            Yêu cầu công việc
                          </h4>
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
                            {evtWorkItems.filter((x) => x.label.trim() !== '').length} việc
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Công việc do Sale yêu cầu thực hiện để chuẩn bị cho buổi tiệc (phân công &amp; giao việc do Cấp 1 và Cấp 2)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label htmlFor="evt-work-template-select" className="sr-only">
                        Áp dụng mẫu yêu cầu công việc có sẵn
                      </label>
                      <select
                        id="evt-work-template-select"
                        value={evtWorkTemplateId}
                        onChange={(e) => handleApplyWorkTemplateToEvent(e.target.value)}
                        className="flex-1 sm:flex-none sm:w-auto min-h-[42px] text-xs font-bold bg-blue-50 border border-blue-200 rounded-xl px-3 py-2 text-blue-900 outline-none cursor-pointer focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">
                          {eventWorkTemplates.length > 0
                            ? '+ Áp dụng mẫu Yêu cầu CV'
                            : 'Chưa có mẫu Yêu cầu CV'}
                        </option>
                        {eventWorkTemplates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name} ({tpl.items.length} việc)
                          </option>
                        ))}
                      </select>
                      {canManageWorkTemplates && (
                        <button
                          type="button"
                          onClick={() => {
                            const currentLabels = evtWorkItems
                              .map((x) => x.label.trim())
                              .filter(Boolean);
                            openWorkTemplateForm(
                              undefined,
                              eventWorkTemplates.length === 0 && currentLabels.length > 0
                                ? currentLabels
                                : undefined
                            );
                          }}
                          title="Quản lý / Tạo mẫu Yêu cầu công việc"
                          className="min-h-[42px] px-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Mẫu</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {evtWorkItems.map((row, idx) => {
                      const isExpanded = expandedWorkRowId === row.id;
                      const assignedIds = row.assigneeIds || [];
                      const assignedNames = row.assigneeNames || [];

                      return (
                        <div
                          key={row.id}
                          className={`rounded-xl border transition-colors p-3 space-y-2.5 ${
                            isExpanded
                              ? 'border-blue-300 bg-blue-50/30'
                              : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-extrabold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>

                            <label htmlFor={`work-row-input-${row.id}`} className="sr-only">
                              Yêu cầu công việc {idx + 1}
                            </label>
                            <input
                              id={`work-row-input-${row.id}`}
                              type="text"
                              value={row.label}
                              onChange={(e) => handleUpdateWorkRowLabel(row.id, e.target.value)}
                              placeholder={`Nhập công việc Sale yêu cầu ${idx + 1} (VD: Setup 10 bàn tiệc / Âm thanh sân khấu...)`}
                              className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            />

                            {canDispatch && (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() =>
                                  setExpandedWorkRowId((curr) => (curr === row.id ? null : row.id))
                                }
                                className={`min-h-[42px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                  isExpanded
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : assignedIds.length > 0
                                      ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden sm:inline">
                                  {assignedIds.length > 0
                                    ? `${assignedIds.length} người`
                                    : 'Phân công'}
                                </span>
                                <span className="sm:hidden">
                                  {assignedIds.length > 0 ? assignedIds.length : '+'}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </button>
                            )}

                            {evtWorkItems.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Xóa yêu cầu ${idx + 1}`}
                                onClick={() => {
                                  if (expandedWorkRowId === row.id) setExpandedWorkRowId(null);
                                  setEvtWorkItems((prev) => prev.filter((x) => x.id !== row.id));
                                }}
                                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {/* Tóm tắt người đã được Cấp 1/2 phân công */}
                          <div className="pl-9 flex flex-wrap items-center gap-1.5">
                            {assignedIds.length > 0 ? (
                              assignedIds.map((uid, uidIdx) => {
                                const name = assignedNames[uidIdx] || uid;
                                return (
                                  <span
                                    key={uid}
                                    className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-bold"
                                  >
                                    <span>{name}</span>
                                    {canDispatch && (
                                      <button
                                        type="button"
                                        aria-label={`Bỏ chọn ${name}`}
                                        onClick={() => handleToggleWorkRowAssignee(row.id, uid)}
                                        className="p-0.5 rounded hover:bg-blue-200/70 text-blue-600 cursor-pointer"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                {canDispatch
                                  ? 'Chưa phân công — bấm "Phân công" để chỉ định người làm'
                                  : 'Cấp 1 & Cấp 2 sẽ phân công người thực hiện sau khi tạo Event'}
                              </span>
                            )}
                          </div>

                          {/* Bảng chọn nhân viên mở rộng theo từng dòng (Progressive Disclosure - chỉ Cấp 1 & 2) */}
                          {canDispatch && isExpanded && (
                            <div className="mt-2 pt-2.5 border-t border-blue-200/80 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold text-blue-900 uppercase">
                                  Phân công nhân sự cho yêu cầu {idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setExpandedWorkRowId(null)}
                                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 px-2 py-1 rounded-lg hover:bg-blue-100 cursor-pointer"
                                >
                                  Thu gọn
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                                {assignableStaff.map((u) => {
                                  const selected = assignedIds.includes(u.id);
                                  return (
                                    <button
                                      key={u.id}
                                      type="button"
                                      onClick={() => handleToggleWorkRowAssignee(row.id, u.id)}
                                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                        selected
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span
                                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                          selected
                                            ? 'bg-white/20 border-white/40 text-white'
                                            : 'border-slate-300 bg-slate-50'
                                        }`}
                                      >
                                        {selected && <Check className="w-3 h-3" />}
                                      </span>
                                      <span className="truncate">{getPersonalName(u.name, false)}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextRow = createEmptyWorkRow();
                        setEvtWorkItems((prev) => [...prev, nextRow]);
                      }}
                      className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-400 text-blue-700 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm yêu cầu công việc mới</span>
                    </button>

                    {canManageWorkTemplates &&
                      evtWorkItems.some((x) => x.label.trim() !== '') && (
                        <button
                          type="button"
                          onClick={() =>
                            openWorkTemplateForm(
                              undefined,
                              evtWorkItems.map((x) => x.label.trim()).filter(Boolean)
                            )
                          }
                          className="min-h-[44px] py-2.5 px-3.5 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <ListTodo className="w-3.5 h-3.5" />
                          <span>Lưu danh sách này làm mẫu</span>
                        </button>
                      )}
                  </div>
                </section>

                {/* BƯỚC 3 & 4: NHÂN SỰ TRỰC, TĂNG CA (OT) & CHECKLIST — CHỈ CẤP 1 & CẤP 2 */}
                {canDispatch ? (
                  <>
                {/* BƯỚC 3: NHÂN SỰ TRỰC & TĂNG CA (OT) */}
                <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                            Nhân viên trực sự kiện
                          </h4>
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
                            {evtDutyStaffIds.length} đã chọn
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-48">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <label htmlFor="evt-duty-search" className="sr-only">
                          Tìm nhân viên trực sự kiện
                        </label>
                        <input
                          id="evt-duty-search"
                          type="text"
                          value={dutySearch}
                          onChange={(e) => setDutySearch(e.target.value)}
                          placeholder="Tìm nhanh nhân viên..."
                          className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      {evtDutyStaffIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEvtDutyStaffIds([])}
                          className="min-h-[38px] px-2.5 rounded-xl text-[11px] font-bold text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          Bỏ chọn
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-0.5">
                    {assignableStaff
                      .filter((u) => {
                        const q = dutySearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          u.name.toLowerCase().includes(q) ||
                          getPersonalName(u.name, false).toLowerCase().includes(q)
                        );
                      })
                      .map((u) => {
                        const checked = evtDutyStaffIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className={`min-h-[42px] flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold shadow-2xs'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (checked) {
                                  setEvtDutyStaffIds((prev) => prev.filter((id) => id !== u.id));
                                  setEvtOtStaffIds((prev) => prev.filter((id) => id !== u.id));
                                } else {
                                  setEvtDutyStaffIds((prev) => [...prev, u.id]);
                                  if (evtHasOvertime) {
                                    setEvtOtStaffIds((prev) =>
                                      prev.includes(u.id) ? prev : [...prev, u.id]
                                    );
                                  }
                                }
                                if (evtFormError) setEvtFormError(null);
                              }}
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                            />
                            <span className="truncate">{getPersonalName(u.name, false)}</span>
                          </label>
                        );
                      })}
                  </div>

                  {/* Tùy chọn Tăng Ca (OT) liên kết lịch OT — chỉ Cấp 1 & Cấp 2 */}
                  <div
                    className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                      evtHasOvertime
                        ? 'border-purple-300 bg-purple-50/70'
                        : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            evtHasOvertime
                              ? 'bg-purple-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-500'
                          }`}
                        >
                          <Timer className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="block text-xs font-extrabold text-slate-900">
                            Đăng ký Tăng ca (OT) cho sự kiện
                          </span>
                          <span className="block text-[11px] text-slate-600">
                            Chọn riêng từng nhân viên trực được tính Tăng ca (mặc định chọn tất cả khi bật)
                          </span>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={evtHasOvertime}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          setEvtHasOvertime(nextChecked);
                          if (nextChecked && evtOtStaffIds.length === 0 && evtDutyStaffIds.length > 0) {
                            setEvtOtStaffIds(evtDutyStaffIds);
                          }
                          if (evtFormError) setEvtFormError(null);
                        }}
                        className="w-5 h-5 rounded text-purple-600 focus:ring-purple-500 shrink-0 cursor-pointer"
                      />
                    </label>

                    {evtHasOvertime && (
                      <div className="space-y-3 pt-2 border-t border-purple-200/70">
                        {/* Chọn riêng từng nhân viên trực có tăng ca */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-purple-900">
                              Nhân viên tăng ca ({evtOtStaffIds.length}/{evtDutyStaffIds.length} người trực)
                            </span>
                            {evtDutyStaffIds.length > 1 && evtOtStaffIds.length < evtDutyStaffIds.length && (
                              <button
                                type="button"
                                onClick={() => setEvtOtStaffIds(evtDutyStaffIds)}
                                className="text-[11px] font-bold text-purple-700 hover:text-purple-900 underline cursor-pointer"
                              >
                                Chọn tất cả
                              </button>
                            )}
                          </div>
                          {evtDutyStaffIds.length === 0 ? (
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                              Vui lòng chọn ít nhất 1 nhân viên trực sự kiện ở danh sách phía trên.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {evtDutyStaffIds.map((uid) => {
                                const staffUser = users.find((usr) => usr.id === uid);
                                const staffName = getPersonalName(staffUser?.name || uid, false);
                                const isOtSelected = evtOtStaffIds.includes(uid);
                                return (
                                  <button
                                    key={uid}
                                    type="button"
                                    onClick={() => {
                                      setEvtOtStaffIds((prev) =>
                                        prev.includes(uid)
                                          ? prev.filter((id) => id !== uid)
                                          : [...prev, uid]
                                      );
                                      if (evtFormError) setEvtFormError(null);
                                    }}
                                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                      isOtSelected
                                        ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                        : 'bg-white text-slate-600 border-purple-200 hover:bg-purple-50'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                                        isOtSelected
                                          ? 'bg-white/20 border-white/40 text-white'
                                          : 'border-slate-300 bg-slate-50'
                                      }`}
                                    >
                                      {isOtSelected && <Check className="w-3 h-3" />}
                                    </span>
                                    <span>{staffName}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label
                              htmlFor="evt-ot-start"
                              className="block text-[11px] font-bold text-purple-900 mb-1"
                            >
                              Giờ bắt đầu OT
                            </label>
                            <input
                              id="evt-ot-start"
                              type="time"
                              value={evtOtStartTime}
                              onChange={(e) => setEvtOtStartTime(e.target.value)}
                              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-purple-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label
                              htmlFor="evt-ot-note"
                              className="block text-[11px] font-bold text-purple-900 mb-1"
                            >
                              Nội dung / Ghi chú tăng ca OT
                            </label>
                            <input
                              id="evt-ot-note"
                              type="text"
                              value={evtOtNote}
                              onChange={(e) => setEvtOtNote(e.target.value)}
                              placeholder={`Mặc định: Trực Event: ${evtTitle || '...'} (${evtLocation})`}
                              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-purple-500"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* BƯỚC 4: CHECKLIST KIỂM TRA TRƯỚC GIỜ DIỄN RA (DO NHÂN VIÊN TRỰC KIỂM TRA) */}
                <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        4
                      </span>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                            Checklist kiểm tra trước giờ diễn ra
                          </h4>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            {evtChecklistItems.filter((x) => x.label.trim() !== '').length} mục
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Dạng kiểm tra mọi việc trước giờ Event — do Nhân viên trực sự kiện thực hiện kiểm tra
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <label htmlFor="evt-template-select" className="sr-only">
                        Áp dụng mẫu checklist có sẵn của Cấp 1
                      </label>
                      <select
                        id="evt-template-select"
                        value={evtTemplateId}
                        onChange={(e) => handleApplyTemplateToEvent(e.target.value)}
                        className="w-full sm:w-auto min-h-[42px] text-xs font-bold bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-emerald-900 outline-none cursor-pointer focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="">+ Áp dụng mẫu Checklist (Cấp 1)</option>
                        {eventTemplates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name} ({tpl.items.length} mục)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {evtChecklistItems.map((chk, idx) => (
                      <div key={chk.id} className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <label htmlFor={`chk-row-input-${chk.id}`} className="sr-only">
                          Mục checklist kiểm tra {idx + 1}
                        </label>
                        <input
                          id={`chk-row-input-${chk.id}`}
                          type="text"
                          value={chk.label}
                          onChange={(e) => handleUpdateChecklistRowLabel(chk.id, e.target.value)}
                          placeholder={`Nhập hạng mục kiểm tra ${idx + 1} (VD: Kiểm tra micro, test điều hòa 22°C...)`}
                          className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                        />
                        {evtChecklistItems.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Xóa mục checklist ${idx + 1}`}
                            onClick={() =>
                              setEvtChecklistItems((prev) => prev.filter((x) => x.id !== chk.id))
                            }
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setEvtChecklistItems((prev) => [...prev, createEmptyChecklistRow()])}
                    className="w-full min-h-[44px] py-2.5 px-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 hover:border-emerald-400 text-emerald-800 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm mục checklist kiểm tra</span>
                  </button>
                </section>
                  </>
                ) : (
                  <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3.5 text-xs text-slate-700 flex items-start gap-2.5 shadow-2xs">
                    <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>
                      Phần <strong>phân công giao việc</strong>, <strong>xếp nhân viên trực / tăng ca (OT)</strong> và{' '}
                      <strong>Checklist kiểm tra trước giờ</strong> sẽ do <strong>Cấp 1 và Cấp 2</strong> thiết lập sau khi Event được tạo.
                    </span>
                  </div>
                )}
              </div>

              {/* Footer dính cố định dưới đáy Modal */}
              <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
                <p className="text-[11px] text-slate-500 hidden sm:block">
                  Địa điểm: <strong className="text-slate-700">{evtLocation}</strong> •{' '}
                  {evtDate ? formatVnDateShort(evtDate) : 'Chưa chọn ngày'}
                </p>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEventModalOpen(false)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingEvent ? 'Lưu thay đổi Event' : 'Lưu & Tạo Event'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL QUẢN LÝ MẪU CHECKLIST (CHỈ CẤP 1) */}
      {templateModalOpen && canManageTemplates && (
        <div
          onClick={() => setTemplateModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900">
                  📋 Quản Lý Mẫu Checklist Sự Kiện (Cấp 1)
                </h3>
                <p className="text-xs text-slate-500">
                  Tạo các bộ đầu việc chuẩn để chọn nhanh khi thêm Event mới
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-sm">
              <form onSubmit={handleSubmitTemplate} className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-4 space-y-3">
                <h4 className="text-xs font-extrabold uppercase text-indigo-950">
                  {editingTemplate ? '✏️ Sửa mẫu checklist' : '+ Tạo mẫu checklist mới'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Tên mẫu (VD: Setup Tiệc Ballroom / Giải Golf)..."
                    className="px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold outline-none"
                  />
                  <input
                    type="text"
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="Mô tả ngắn (tùy chọn)..."
                    className="px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Danh sách công việc chuẩn bị (mỗi dòng 1 việc):
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={tplItemsText}
                    onChange={(e) => setTplItemsText(e.target.value)}
                    placeholder={"Kiểm tra hệ thống máy lạnh khu vực\nKiểm tra hệ thống đèn chiếu sáng & âm thanh\nKiểm tra bàn ghế, nguồn điện dự phòng\nVệ sinh sạch sẽ trước giờ đón khách 60 phút"}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  {editingTemplate && (
                    <button
                      type="button"
                      onClick={() => openTemplateForm()}
                      className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-white cursor-pointer"
                    >
                      Hủy sửa
                    </button>
                  )}
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {editingTemplate ? 'Cập nhật mẫu' : 'Lưu mẫu mới'}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase text-slate-700">
                  Các mẫu đã tạo ({eventTemplates.length})
                </h4>
                {eventTemplates.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4 text-center">
                    Chưa có mẫu checklist nào. Hãy tạo mẫu đầu tiên ở khung phía trên!
                  </p>
                ) : (
                  eventTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <p className="font-bold text-sm text-slate-900">{tpl.name}</p>
                        {tpl.description && <p className="text-xs text-slate-500">{tpl.description}</p>}
                        <ul className="text-xs text-slate-700 list-disc pl-4 space-y-0.5 pt-1">
                          {tpl.items.map((it, i) => (
                            <li key={i}>{it}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openTemplateForm(tpl)}
                          className="p-2 rounded-lg bg-slate-100 hover:bg-amber-500 text-slate-700 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Xóa mẫu checklist "${tpl.name}"?`)) {
                              deleteEventTemplate(tpl.id);
                            }
                          }}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL QUẢN LÝ MẪU YÊU CẦU CÔNG VIỆC SỰ KIỆN */}
      {workTemplateModalOpen && canManageWorkTemplates && (
        <div
          onClick={() => setWorkTemplateModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="work-tpl-modal-title"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <ListTodo className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="work-tpl-modal-title"
                    className="font-extrabold text-base sm:text-lg text-slate-900 truncate"
                  >
                    Quản Lý Mẫu Yêu Cầu Công Việc
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tạo sẵn các bộ yêu cầu công việc chuẩn để chọn nhanh khi tạo sự kiện mới
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng quản lý mẫu yêu cầu công việc"
                onClick={() => setWorkTemplateModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-sm">
              <form
                onSubmit={handleSubmitWorkTemplate}
                className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 space-y-3"
              >
                <h4 className="text-xs font-extrabold uppercase text-blue-950">
                  {editingWorkTemplate
                    ? 'Sửa mẫu yêu cầu công việc'
                    : '+ Tạo mẫu yêu cầu công việc mới'}
                </h4>

                {workTplError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 text-xs font-bold">
                    {workTplError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={workTplName}
                    onChange={(e) => {
                      setWorkTplName(e.target.value);
                      if (workTplError) setWorkTplError(null);
                    }}
                    placeholder="Tên mẫu (VD: Tiệc Gala Ballroom / Giải Golf Outing)..."
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-blue-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="text"
                    value={workTplDesc}
                    onChange={(e) => setWorkTplDesc(e.target.value)}
                    placeholder="Mô tả ngắn (tùy chọn)..."
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-blue-200 bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-blue-950 mb-1">
                    Danh sách yêu cầu công việc chuẩn bị (mỗi dòng 1 việc):
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={workTplItemsText}
                    onChange={(e) => {
                      setWorkTplItemsText(e.target.value);
                      if (workTplError) setWorkTplError(null);
                    }}
                    placeholder={
                      'Setup bàn ghế & sơ đồ sân khấu theo layout Sale\nChuẩn bị hệ thống âm thanh, micro không dây & màn hình LED\nLắp đặt backdrop, standee và bảng chỉ dẫn khu vực tiệc\nBật điều hòa & kiểm tra ánh sáng khu tiệc trước giờ đón khách 60 phút'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  {editingWorkTemplate && (
                    <button
                      type="button"
                      onClick={() => openWorkTemplateForm()}
                      className="min-h-[38px] px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-white cursor-pointer"
                    >
                      Hủy sửa
                    </button>
                  )}
                  <button
                    type="submit"
                    className="min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {editingWorkTemplate ? 'Cập nhật mẫu' : 'Lưu mẫu mới'}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase text-slate-700">
                  Các mẫu đã tạo ({eventWorkTemplates.length})
                </h4>
                {eventWorkTemplates.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4 text-center">
                    Chưa có mẫu yêu cầu công việc nào. Hãy tạo mẫu đầu tiên ở khung phía trên!
                  </p>
                ) : (
                  eventWorkTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-sm text-slate-900">{tpl.name}</p>
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
                            {tpl.items.length} việc
                          </span>
                        </div>
                        {tpl.description && (
                          <p className="text-xs text-slate-500">{tpl.description}</p>
                        )}
                        <ul className="text-xs text-slate-700 list-disc pl-4 space-y-0.5 pt-1">
                          {tpl.items.map((it, i) => (
                            <li key={i}>{it}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {eventModalOpen && (
                          <button
                            type="button"
                            onClick={() => {
                              handleApplyWorkTemplateToEvent(tpl.id);
                              setWorkTemplateModalOpen(false);
                            }}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Dùng mẫu này
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openWorkTemplateForm(tpl)}
                          aria-label={`Sửa mẫu ${tpl.name}`}
                          className="p-2 rounded-lg bg-slate-100 hover:bg-amber-500 text-slate-700 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Xóa mẫu yêu cầu công việc "${tpl.name}"?`)) {
                              deleteEventWorkTemplate(tpl.id);
                              if (evtWorkTemplateId === tpl.id) setEvtWorkTemplateId('');
                            }
                          }}
                          aria-label={`Xóa mẫu ${tpl.name}`}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL / BOTTOM SHEET THỰC HIỆN CHECKLIST TRÊN ĐIỆN THOẠI */}
      {activeChecklistEvent && (() => {
        const items = activeChecklistEvent.checklist || [];
        const total = items.length;
        const passCount = items.filter((c) => getEventChecklistStatus(c) === 'PASS').length;
        const pendingCount = items.filter((c) => getEventChecklistStatus(c) === 'PENDING').length;
        const pct = total > 0 ? Math.round((passCount / total) * 100) : 0;
        const canEditSheet = canToggleEventChecklist(currentUser, activeChecklistEvent);

        const visibleItems = items.filter((c) => {
          const st = getEventChecklistStatus(c);
          if (chkFilter === 'PENDING') return st === 'PENDING';
          if (chkFilter === 'PASS') return st === 'PASS';
          return true;
        });

        return (
          <div
            onClick={() => setActiveChecklistEventId(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="chk-sheet-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] overflow-hidden"
            >
              {/* Sticky Header */}
              <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 bg-white space-y-3 shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3
                        id="chk-sheet-title"
                        className="font-extrabold text-sm sm:text-base text-slate-900 truncate"
                      >
                        Checklist: {activeChecklistEvent.title}
                      </h3>
                      <p className="text-[11px] text-slate-600 truncate">
                        {activeChecklistEvent.location} • Kiểm tra trước giờ ~2 tiếng ({activeChecklistEvent.startTime}–{activeChecklistEvent.endTime})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng bảng checklist"
                    onClick={() => setActiveChecklistEventId(null)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Progress + Stats */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald-800">
                      Đã đạt: {passCount}/{total} ({pct}%)
                    </span>
                    {pendingCount > 0 && (
                      <span className="text-slate-500 text-[11px]">
                        Còn {pendingCount} mục chưa đạt / chưa kiểm
                      </span>
                    )}
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setChkFilter('ALL')}
                    className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      chkFilter === 'ALL'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tất cả ({total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChkFilter('PENDING')}
                    className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      chkFilter === 'PENDING'
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chưa kiểm ({pendingCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChkFilter('PASS')}
                    className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      chkFilter === 'PASS'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Đã đạt ({passCount})
                  </button>
                </div>
              </div>

              {/* Scrollable Inspection Cards */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-slate-50/70">
                {visibleItems.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                    Không có mục nào trong bộ lọc này.
                  </div>
                ) : (
                  visibleItems.map((item) => {
                    const realIdx = items.findIndex((x) => x.id === item.id);
                    const st = getEventChecklistStatus(item);
                    const isPass = st === 'PASS';
                    const draftNote =
                      chkNoteDrafts[item.id] !== undefined ? chkNoteDrafts[item.id] : item.note || '';
                    const isDirtyNote = draftNote.trim() !== (item.note || '').trim();
                    const isUploading = chkUploadingItemId === item.id;
                    const atts = item.attachments || [];

                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors shadow-2xs ${
                          isPass
                            ? 'bg-emerald-50/60 border-emerald-300'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                              isPass
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {realIdx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-extrabold text-slate-900 leading-snug">
                              {item.label}
                            </p>
                            {item.doneByName && isPass && (
                              <p className="text-[11px] font-bold mt-0.5 text-emerald-700">
                                ✓ Đạt • {item.doneByName}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* 2 nút thao tác lớn 1 ngón tay trên điện thoại */}
                        {canEditSheet && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateEventChecklistItem(activeChecklistEvent.id, item.id, {
                                  checkStatus: 'PASS',
                                  note: draftNote.trim(),
                                })
                              }
                              className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                isPass
                                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Đạt</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                updateEventChecklistItem(activeChecklistEvent.id, item.id, {
                                  checkStatus: 'PENDING',
                                  note: draftNote.trim(),
                                })
                              }
                              className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                !isPass
                                  ? 'bg-slate-700 border-slate-700 text-white shadow-2xs'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <Circle className="w-3.5 h-3.5 shrink-0" />
                              <span>Chưa đạt</span>
                            </button>
                          </div>
                        )}

                        {/* Ghi chú nhanh & Chụp ảnh hiện trường */}
                        {canEditSheet && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center gap-2">
                              <div className="relative flex-1">
                                <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={draftNote}
                                  onChange={(e) =>
                                    setChkNoteDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => {
                                    if (isDirtyNote) {
                                      updateEventChecklistItem(activeChecklistEvent.id, item.id, {
                                        note: draftNote.trim(),
                                      });
                                    }
                                  }}
                                  placeholder="Ghi chú kiểm tra / đã xử lý tại hiện trường..."
                                  className="w-full min-h-[42px] pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>
                              {isDirtyNote && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateEventChecklistItem(activeChecklistEvent.id, item.id, {
                                      note: draftNote.trim(),
                                    })
                                  }
                                  className="min-h-[42px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                                >
                                  Lưu
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <label
                                className={`min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  isUploading ? 'opacity-60 pointer-events-none' : ''
                                }`}
                              >
                                {isUploading ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                                ) : (
                                  <Camera className="w-4 h-4 text-emerald-600" />
                                )}
                                <span>{isUploading ? 'Đang tải ảnh...' : 'Chụp / Chọn ảnh'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  multiple
                                  className="hidden"
                                  onChange={(e) => {
                                    handleChecklistPhotoUpload(
                                      activeChecklistEvent,
                                      item,
                                      e.target.files
                                    );
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        )}

                        {atts.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {atts.map((att) => (
                              <div key={att.id} className="relative group">
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhotoUrl(att.url)}
                                  className="w-16 h-16 rounded-xl overflow-hidden border border-slate-300 hover:border-blue-500 cursor-pointer block"
                                >
                                  <img
                                    src={att.url}
                                    alt={att.name}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                                {canEditSheet && (
                                  <button
                                    type="button"
                                    aria-label="Xóa ảnh"
                                    onClick={() =>
                                      updateEventChecklistItem(activeChecklistEvent.id, item.id, {
                                        attachments: atts.filter((a) => a.id !== att.id),
                                      })
                                    }
                                    className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Sticky Bottom Footer */}
              <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
                <div className="text-xs text-slate-600">
                  <strong className="text-emerald-700">{passCount}/{total} Đạt</strong>
                  {pendingCount > 0 && (
                    <span className="text-slate-500 ml-2">• {pendingCount} Chưa đạt</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveChecklistEventId(null)}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold shadow-xs cursor-pointer transition-colors"
                >
                  Hoàn tất &amp; Đóng
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* LIGHTBOX XEM ẢNH PHÓNG TO */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Đóng ảnh"
            onClick={() => setPreviewPhotoUrl(null)}
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewPhotoUrl}
            alt="Ảnh kiểm tra checklist"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
