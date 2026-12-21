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
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  CalendarEvent,
  EVENT_LOCATIONS,
  EventChecklistItem,
  EventChecklistTemplate,
  EventLocation,
  EventStatus,
  Task,
} from '@/types';
import {
  canManageEvents,
  canManageEventTemplates,
  canDispatchEventTaskAndOt,
} from '@/utils/permissions';
import {
  buildChecklistFromTemplate,
  formatVnDateShort,
  getEventDiffDaysVn,
  getVnDateString,
} from '@/utils/eventHelper';
import { getPersonalName } from '@/utils/nameHelper';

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

function createEmptyWorkRow(): EventChecklistItem {
  return {
    id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    assigneeIds: [],
    assigneeNames: [],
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
    saveEvent,
    deleteEvent,
    toggleEventChecklistItem,
    saveEventTemplate,
    deleteEventTemplate,
  } = useApp();

  const canManage = canManageEvents(currentUser);
  const canManageTemplates = canManageEventTemplates(currentUser);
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
  const [evtWorkItems, setEvtWorkItems] = useState<EventChecklistItem[]>([]);
  const [evtDutyStaffIds, setEvtDutyStaffIds] = useState<string[]>([]);
  const [evtHasOvertime, setEvtHasOvertime] = useState(false);
  const [evtOtStartTime, setEvtOtStartTime] = useState('17:00');
  const [evtOtNote, setEvtOtNote] = useState('');

  // Template Manager Modal state (Cấp 1 only)
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EventChecklistTemplate | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplItemsText, setTplItemsText] = useState('');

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
          const itemText = (ev.checklist || [])
            .map((c) => `${c.label} ${(c.assigneeNames || []).join(' ')}`)
            .join(' ');
          const hay = `${ev.title} ${ev.location} ${ev.requirements || ''} ${itemText} ${ev.dutyStaffNames.join(' ')}`.toLowerCase();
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
    setEvtWorkItems([createEmptyWorkRow()]);
    setEvtDutyStaffIds([]);
    setEvtHasOvertime(false);
    setEvtOtStartTime('17:00');
    setEvtOtNote('');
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
    setEvtWorkItems(ev.checklist && ev.checklist.length > 0 ? ev.checklist : [createEmptyWorkRow()]);
    setEvtDutyStaffIds(ev.dutyStaffIds || []);
    setEvtHasOvertime(Boolean(ev.hasOvertime));
    setEvtOtStartTime(ev.overtimeStartTime || ev.endTime || '17:00');
    setEvtOtNote(ev.overtimeNote || '');
    setEventModalOpen(true);
  };

  const handleApplyTemplateToEvent = (templateId: string) => {
    setEvtTemplateId(templateId);
    const tpl = eventTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    const generated = buildChecklistFromTemplate(tpl).map((item) => ({
      ...item,
      assigneeIds: [],
      assigneeNames: [],
    }));
    setEvtWorkItems((prev) => {
      const nonEmpty = prev.filter((c) => c.label.trim() !== '');
      const existingLabels = new Set(nonEmpty.map((c) => c.label.trim().toLowerCase()));
      const merged = [...nonEmpty];
      generated.forEach((item) => {
        if (!existingLabels.has(item.label.trim().toLowerCase())) {
          merged.push(item);
        }
      });
      return merged.length > 0 ? merged : [createEmptyWorkRow()];
    });
  };

  const handleUpdateWorkRowLabel = (rowId: string, label: string) => {
    setEvtWorkItems((prev) => prev.map((r) => (r.id === rowId ? { ...r, label } : r)));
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
      alert('Vui lòng nhập tên sự kiện!');
      return;
    }
    if (!evtDate) {
      alert('Vui lòng chọn ngày diễn ra sự kiện!');
      return;
    }
    if (evtHasOvertime && evtDutyStaffIds.length === 0) {
      alert('Bạn đã bật Tăng ca (OT) — vui lòng chọn ít nhất 1 nhân viên trực sự kiện!');
      return;
    }

    const cleanedItems = evtWorkItems
      .filter((item) => item.label.trim() !== '')
      .map((item) => ({
        ...item,
        label: item.label.trim(),
      }));

    const tplObj = eventTemplates.find((t) => t.id === evtTemplateId);
    saveEvent({
      id: editingEvent?.id,
      title: evtTitle.trim(),
      location: evtLocation,
      eventDate: evtDate,
      startTime: evtStartTime,
      endTime: evtEndTime,
      requirements: '',
      status: evtStatus,
      templateId: evtTemplateId || undefined,
      templateName: tplObj?.name || editingEvent?.templateName,
      checklist: cleanedItems,
      dutyStaffIds: evtDutyStaffIds,
      hasOvertime: canDispatch ? evtHasOvertime : editingEvent?.hasOvertime || false,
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
    const pendingLines = (ev.checklist || [])
      .filter((c) => !c.done)
      .map((c, idx) => {
        const who = c.assigneeNames?.length ? ` (Phụ trách: ${c.assigneeNames.join(', ')})` : '';
        return `${idx + 1}. ${c.label}${who}`;
      })
      .join('\n');
    const descParts = [
      `📍 Địa điểm: ${ev.location} (${formatVnDateShort(ev.eventDate)} ${ev.startTime}-${ev.endTime})`,
      ev.requirements ? `📝 Ghi chú: ${ev.requirements}` : '',
      pendingLines ? `📋 Công việc chuẩn bị:\n${pendingLines}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const checklistAssignees = (ev.checklist || []).flatMap((c) => c.assigneeIds || []);
    const combinedAssignees = Array.from(
      new Set([...(ev.dutyStaffIds || []), ...checklistAssignees])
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

  const handleDispatchSingleWorkItem = (ev: CalendarEvent, item: EventChecklistItem) => {
    onOpenCreateEventTask({
      eventId: ev.id,
      eventTitle: ev.title,
      initialTitle: `[Event: ${ev.title}] ${item.label}`,
      initialDescription: `📍 Địa điểm: ${ev.location} (${formatVnDateShort(ev.eventDate)} ${ev.startTime}-${ev.endTime})\n📋 Hạng mục chuẩn bị sự kiện: ${item.label}`,
      initialDueDate: ev.eventDate,
      initialAssigneeIds: item.assigneeIds && item.assigneeIds.length > 0 ? item.assigneeIds : ev.dutyStaffIds,
    });
  };

  const renderEventCard = (ev: CalendarEvent) => {
    const linkedTasks = tasks.filter((t) => t.eventId === ev.id);
    const linkedOts = overtimes.filter((o) => o.eventId === ev.id);
    const totalChk = ev.checklist?.length || 0;
    const doneChk = (ev.checklist || []).filter((c) => c.done).length;
    const pctChk = totalChk > 0 ? Math.round((doneChk / totalChk) * 100) : 0;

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
                Có tăng ca OT (từ {ev.overtimeStartTime || ev.endTime})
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

        {/* Legacy requirements text fallback (if present from older events) */}
        {ev.requirements && (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-700 whitespace-pre-line">
            {ev.requirements}
          </div>
        )}

        {/* Yêu cầu công việc & Người thực hiện riêng biệt */}
        {totalChk > 0 && (
          <div className="border border-indigo-100 bg-indigo-50/40 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                <ListTodo className="w-3.5 h-3.5 text-indigo-600" />
                Yêu cầu công việc sự kiện {ev.templateName ? `(${ev.templateName})` : ''}
              </span>
              <span className="font-extrabold text-indigo-800 tabular-nums">
                {doneChk}/{totalChk} ({pctChk}%)
              </span>
            </div>
            <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${pctChk}%` }}
              />
            </div>
            <div className="space-y-1.5 pt-1">
              {ev.checklist.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition-colors ${
                    item.done
                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleEventChecklistItem(ev.id, item.id)}
                    className="flex items-start gap-2 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    {item.done ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className={item.done ? 'line-through font-medium' : 'font-bold text-slate-900'}>
                        {item.label}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        {item.assigneeNames && item.assigneeNames.length > 0 ? (
                          <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                            👤 Thực hiện: {item.assigneeNames.join(', ')}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Chưa chỉ định người làm</span>
                        )}
                        {item.done && item.doneByName && (
                          <span className="text-[10px] font-bold text-emerald-700">
                            ✓ {item.doneByName} đã xong
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {canDispatch && ev.status !== 'COMPLETED' && ev.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => handleDispatchSingleWorkItem(ev, item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-[11px] font-bold transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                      title="Giao việc riêng hạng mục này lên bảng Công việc"
                    >
                      <Send className="w-3 h-3" />
                      <span>Giao việc</span>
                    </button>
                  )}
                </div>
              ))}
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
                  const pendingCnt = (ev.checklist || []).filter((c) => !c.done).length;
                  return (
                    <p key={ev.id} className="text-xs font-semibold text-amber-950">
                      • <strong>{ev.title}</strong> — {ev.location} ({ev.startTime}–{ev.endTime}) • Còn{' '}
                      <strong>{pendingCnt}</strong> đầu việc chuẩn bị chưa xong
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900">
                  {editingEvent ? '✏️ Chỉnh Sửa Sự Kiện' : '🗓️ Thêm Lịch Event Mới'}
                </h3>
                <p className="text-xs text-slate-500">
                  Sự kiện diễn ra trong 1 ngày • Nhắc trước 1 ngày (việc chuẩn bị) &amp; sáng ngày diễn ra
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEvent} className="p-5 overflow-y-auto space-y-4 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Tên sự kiện *
                </label>
                <input
                  type="text"
                  required
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  placeholder="VD: Giải Golf Doanh Nhân / Tiệc Gala Dinner..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Địa điểm tổ chức (Cố định) *
                  </label>
                  <select
                    value={evtLocation}
                    onChange={(e) => setEvtLocation(e.target.value as EventLocation)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {EVENT_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        📍 {loc}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Ngày diễn ra *
                  </label>
                  <input
                    type="date"
                    required
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Giờ bắt đầu
                  </label>
                  <input
                    type="time"
                    value={evtStartTime}
                    onChange={(e) => setEvtStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Giờ kết thúc
                  </label>
                  <input
                    type="time"
                    value={evtEndTime}
                    onChange={(e) => setEvtEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold outline-none"
                  />
                </div>
                {editingEvent && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Trạng thái
                    </label>
                    <select
                      value={evtStatus}
                      onChange={(e) => setEvtStatus(e.target.value as EventStatus)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none"
                    >
                      <option value="UPCOMING">Sắp diễn ra</option>
                      <option value="IN_PROGRESS">Đang diễn ra</option>
                      <option value="COMPLETED">Đã hoàn tất</option>
                      <option value="CANCELLED">Đã hủy</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Phần Yêu cầu công việc: Từng ô thêm công việc và người thực hiện riêng biệt */}
              <div className="border border-indigo-200 bg-indigo-50/50 rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-extrabold text-indigo-950 uppercase">
                      Yêu cầu công việc dành cho sự kiện
                    </label>
                    <p className="text-[11px] text-indigo-800">
                      Thêm từng ô công việc và chọn người thực hiện riêng cho từng đầu việc (hoặc chọn Mẫu Checklist có sẵn)
                    </p>
                  </div>
                  <select
                    value={evtTemplateId}
                    onChange={(e) => handleApplyTemplateToEvent(e.target.value)}
                    className="text-xs font-bold bg-white border border-indigo-300 rounded-xl px-3 py-2 text-indigo-900 outline-none shrink-0"
                  >
                    <option value="">-- Chọn mẫu checklist (Cấp 1) --</option>
                    {eventTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        📋 {tpl.name} ({tpl.items.length} việc)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
                  {evtWorkItems.map((row, idx) => (
                    <div
                      key={row.id}
                      className="bg-white border border-indigo-200 rounded-xl p-3 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-800 text-[11px] font-extrabold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => handleUpdateWorkRowLabel(row.id, e.target.value)}
                          placeholder="Nhập tên / yêu cầu công việc..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        {evtWorkItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEvtWorkItems((prev) => prev.filter((x) => x.id !== row.id))
                            }
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="Xóa ô công việc này"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div>
                        <p className="text-[11px] font-bold text-slate-600 mb-1">
                          Người thực hiện công việc {idx + 1}:
                          {row.assigneeNames && row.assigneeNames.length > 0 ? (
                            <span className="text-blue-700 ml-1">({row.assigneeNames.join(', ')})</span>
                          ) : (
                            <span className="text-slate-400 font-normal ml-1">(Chưa chọn)</span>
                          )}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {assignableStaff.map((u) => {
                            const selected = (row.assigneeIds || []).includes(u.id);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => handleToggleWorkRowAssignee(row.id, u.id)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {selected ? '✓ ' : ''}
                                {getPersonalName(u.name, false)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setEvtWorkItems((prev) => [...prev, createEmptyWorkRow()])}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-indigo-400 bg-white hover:bg-indigo-50 text-indigo-800 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm ô công việc mới</span>
                </button>
              </div>

              {/* Nhân viên trực sự kiện */}
              <div className="border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <label className="block text-xs font-extrabold text-slate-800 uppercase">
                  Nhân viên trực sự kiện ({evtDutyStaffIds.length} người đã chọn)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto">
                  {assignableStaff.map((u) => {
                    const checked = evtDutyStaffIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEvtDutyStaffIds((prev) =>
                              prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                            )
                          }
                          className="rounded text-blue-600"
                        />
                        <span className="truncate">{getPersonalName(u.name, false)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Tùy chọn Tăng Ca (OT) liên kết lịch OT — chỉ Cấp 1 & Cấp 2 */}
              {canDispatch ? (
                <div className="border border-purple-200 bg-purple-50/50 rounded-2xl p-3.5 space-y-2.5">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={evtHasOvertime}
                      onChange={(e) => setEvtHasOvertime(e.target.checked)}
                      className="w-4 h-4 rounded text-purple-600"
                    />
                    <span className="text-xs font-extrabold text-purple-950">
                      Có tăng ca (OT) — Tự động lên lịch Tăng Ca cho các nhân viên trực đã chọn
                    </span>
                  </label>

                  {evtHasOvertime && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-purple-900 mb-1">
                          Giờ bắt đầu OT
                        </label>
                        <input
                          type="time"
                          value={evtOtStartTime}
                          onChange={(e) => setEvtOtStartTime(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-semibold outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-purple-900 mb-1">
                          Nội dung / Ghi chú tăng ca OT
                        </label>
                        <input
                          type="text"
                          value={evtOtNote}
                          onChange={(e) => setEvtOtNote(e.target.value)}
                          placeholder={`Mặc định: Trực Event: ${evtTitle || '...'} (${evtLocation})`}
                          className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
                  ℹ️ Phần <strong>giao việc cho Event</strong> và <strong>lên lịch tăng ca (OT)</strong> do Cấp 1 và Cấp 2 thực hiện sau khi Event được tạo.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer"
                >
                  {editingEvent ? 'Lưu thay đổi Event' : 'Lưu & Tạo Event'}
                </button>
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
    </div>
  );
}
