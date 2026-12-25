'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  X,
  Calendar,
  Clock,
  Users,
  UserCheck,
  PlusCircle,
  CheckSquare,
  Layers,
  Shield,
  BellRing,
  ShieldCheck,
  Star,
  AlertTriangle,
  AlertCircle,
  Building2,
  Plus,
  Minus,
} from 'lucide-react';
import { Priority, StaffLevel, Task, User } from '@/types';
import { canAssignProject as checkCanAssignProject, canAssignToTarget, STAFF_LEVEL_LABELS, getLevelRank, isLevel1Manager } from '@/utils/permissions';
import { getPersonalName } from '@/utils/nameHelper';
import { calculateShiftTimes, resolveShiftsForAssignees, formatLocalDate } from '@/utils/shiftHelper';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialIsDaily?: boolean;
  initialAssigneeId?: string;
  initialAssigneeIds?: string[];
  initialDueDate?: string;
  initialTitle?: string;
  initialDescription?: string;
  initialEventId?: string;
  initialEventTitle?: string;
  initialAssetId?: string;
  initialAssetCode?: string;
  initialAssetName?: string;
  editingTask?: Task | null;
}

function toLocalDateTimeInput(isoStr?: string): string {
  const d = isoStr ? new Date(isoStr) : new Date();
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateTaskModal({
  isOpen,
  onClose,
  initialIsDaily,
  initialAssigneeId,
  initialAssigneeIds,
  initialDueDate,
  initialTitle,
  initialDescription,
  initialEventId,
  initialEventTitle,
  initialAssetId,
  initialAssetCode,
  initialAssetName,
  editingTask,
}: CreateTaskModalProps) {
  const { currentUser, users, teams, createTask, editTask, getShiftForUser, shiftsConfigMap } = useApp();

  // Chỉ có Anh Xa và Anh Vũ mới có quyền giao dự án & công việc dài hạn
  const canAssignProject = checkCanAssignProject(currentUser);
  const isLevel1 = isLevel1Manager(currentUser);

  const [isDaily, setIsDaily] = useState<boolean>(!canAssignProject || (initialIsDaily ?? true));
  const [isContractor, setIsContractor] = useState<boolean>(false);
  const [contractorName, setContractorName] = useState<string>('');
  const [contractorSupervisorId, setContractorSupervisorId] = useState<string>(currentUser.id);
  const [durationDays, setDurationDays] = useState<number | string>(1);
  const [isManagementOnly, setIsManagementOnly] = useState<boolean>(false);
  const [isDirectToStaff, setIsDirectToStaff] = useState<boolean>(false);
  const [splitByAssignee, setSplitByAssignee] = useState<boolean>(false);

  // Tài khoản Cấp 3 chỉ giao việc cho từng người (không giao theo Tổ/Đội)
  // và có thể tự giao việc cho chính mình hoặc làm cùng người khác
  const isLevel3Lead = currentUser.level === 'LEVEL_3_LEAD';

  // Danh sách nhân sự mà currentUser có quyền giao việc theo phân tầng cấp bậc
  const assignableUsers = users.filter(
    (u) =>
      (isLevel3Lead || u.id !== currentUser.id) &&
      canAssignToTarget(currentUser, u, isDirectToStaff)
  );

  // Nhóm danh sách nhân sự theo phân tầng cấp bậc (Cấp 1 có thể giao việc cho nhau)
  const groupsConfig: { level: StaffLevel; title: string; badgeColor: string }[] = [
    {
      level: 'LEVEL_1_MANAGER',
      title: 'Cấp 1 • Ban Lãnh Đạo & Quản Lý',
      badgeColor: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    },
    {
      level: 'LEVEL_2_SECRETARY',
      title: 'Cấp 2 • Điều Phối',
      badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
    },
    {
      level: 'LEVEL_3_LEAD',
      title: 'Cấp 3 • Giám Sát',
      badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
    },
    {
      level: 'LEVEL_4_STAFF',
      title: 'Cấp 4 • Nhân Viên',
      badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    },
  ];

  const groupedAssignableUsers = groupsConfig
    .map((cfg) => ({
      ...cfg,
      members: assignableUsers.filter((u) => {
        if (cfg.level === 'LEVEL_1_MANAGER') {
          return (
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.role === 'MANAGER' ||
              u.id === 'user-tong-truong-xa' ||
              u.id === 'user-nguyen-tran-hoang-vu')
          );
        }
        if (cfg.level === 'LEVEL_2_SECRETARY') {
          return u.level === 'LEVEL_2_SECRETARY' || (u.role === 'SECRETARY' && !u.level);
        }
        if (cfg.level === 'LEVEL_3_LEAD') {
          return u.level === 'LEVEL_3_LEAD';
        }
        if (cfg.level === 'LEVEL_4_STAFF') {
          return (
            u.level === 'LEVEL_4_STAFF' ||
            (u.role === 'STAFF' && !u.level && u.level !== 'LEVEL_3_LEAD')
          );
        }
        return false;
      }),
    }))
    .filter((g) => g.members.length > 0);

  const [dailyDate, setDailyDate] = useState<string>(
    initialDueDate ? initialDueDate.slice(0, 10) : formatLocalDate(new Date())
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  // Mode: Assign to Predefined Team vs Custom Multi-select Members
  const [assignMode, setAssignMode] = useState<'TEAM' | 'CUSTOM'>(
    initialAssigneeId || teams.length === 0 || isLevel3Lead ? 'CUSTOM' : 'TEAM'
  );
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id || '');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() => {
    if (initialAssigneeId) return [initialAssigneeId];
    // Không tự động tick chọn nhân viên, để người giao việc tự chọn
    return [];
  });
  const [leadId, setLeadId] = useState<string>(() => {
    if (initialAssigneeId) return initialAssigneeId;
    if (teams.length > 0 && teams[0]) {
      const t = teams[0];
      const members = t.memberIds.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[];
      const supervisors = members.filter((m) => m.level === 'LEVEL_3_LEAD');
      if (supervisors.length > 1) return ''; // Nếu có từ 2 giám sát -> Bắt buộc hỏi chọn
      if (supervisors.length === 1) return supervisors[0].id;
      if (t.leaderId) {
        const leader = members.find((m) => m.id === t.leaderId);
        if (leader) return leader.id;
      }
      return '';
    }
    return '';
  });

  // Reviewers: Mặc định báo cáo gửi đồng thời cho Quản lý (Cấp 1) và Điều phối (Cấp 2)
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

  const [priority, setPriority] = useState<Priority>('HIGH');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 16));
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 3600000 * 24).toISOString().slice(0, 16)
  );
  const [reportDeadline, setReportDeadline] = useState(
    new Date(Date.now() + 3600000 * 26).toISOString().slice(0, 16)
  );

  React.useEffect(() => {
    if (!isOpen) return;

    if (editingTask) {
      setIsDaily(canAssignProject ? Boolean(editingTask.isDaily) : true);
      setTitle(editingTask.title || '');
      setDescription(editingTask.description || '');
      setPriority(editingTask.priority || 'HIGH');
      setDurationDays(editingTask.durationDays || 1);
      setIsManagementOnly(Boolean(editingTask.isManagementOnly));
      setIsDirectToStaff(Boolean(editingTask.isDirectToStaff));
      setIsContractor(Boolean(editingTask.isContractor));
      setContractorName(editingTask.contractorName || '');
      setSplitByAssignee(false);
      setAssignMode('CUSTOM');
      setSelectedMemberIds(editingTask.assignedTo || []);
      setLeadId(editingTask.leadId || '');

      const baseStart = editingTask.startDate || editingTask.dueDate;
      if (baseStart) {
        setDailyDate(formatLocalDate(new Date(baseStart)));
      }
      if (editingTask.startDate) setStartDate(toLocalDateTimeInput(editingTask.startDate));
      if (editingTask.dueDate) setDueDate(toLocalDateTimeInput(editingTask.dueDate));
      if (editingTask.reportDeadline) setReportDeadline(toLocalDateTimeInput(editingTask.reportDeadline));
      return;
    }

    setTitle(initialTitle || '');
    setDescription(initialDescription || '');
    setPriority('HIGH');
    setDurationDays(1);
    setIsManagementOnly(false);
    setIsDirectToStaff(false);
    setIsContractor(false);
    setContractorName('');
    setSplitByAssignee(false);

    if (!canAssignProject) {
      setIsDaily(true);
    } else if (initialIsDaily !== undefined) {
      setIsDaily(initialIsDaily);
    }
    if (initialAssigneeIds && initialAssigneeIds.length > 0) {
      setAssignMode('CUSTOM');
      setSelectedMemberIds(initialAssigneeIds);
      const firstLead =
        initialAssigneeIds.find((id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD') ||
        initialAssigneeIds[0];
      setLeadId(firstLead || '');
    } else if (initialAssigneeId) {
      setAssignMode('CUSTOM');
      setSelectedMemberIds([initialAssigneeId]);
      setLeadId(initialAssigneeId);
    } else {
      if (isLevel3Lead) setAssignMode('CUSTOM');
      setSelectedMemberIds([]);
    }
    if (initialDueDate) {
      setDailyDate(initialDueDate.slice(0, 10));
      setStartDate(`${initialDueDate}T08:00`);
      setDueDate(`${initialDueDate}T17:00`);
      setReportDeadline(`${initialDueDate}T18:00`);
    } else {
      setDailyDate(formatLocalDate(new Date()));
    }
  }, [isOpen, editingTask, initialIsDaily, initialAssigneeId, initialAssigneeIds, initialDueDate, initialTitle, initialDescription, canAssignProject]);

  if (!isOpen) return null;

  // Change team selection
  const handleTeamChange = (teamId: string) => {
    setSelectedTeamId(teamId);
    // Không tự động tick chọn nhân viên để người giao việc tự chọn
    setSelectedMemberIds([]);

    const team = teams.find((t) => t.id === teamId);
    if (team) {
      // Quy tắc phân công người giám sát hiện trường:
      // 1. Nếu tổ có từ 2 Giám Sát trở lên -> Để trống ('') để hiển thị thông báo hỏi chọn ai làm Giám Sát Hiện Trường
      // 2. Nếu tổ có đúng 1 Giám Sát (Cấp 3 • LEVEL_3_LEAD) -> Mặc định là Giám Sát đó
      // 3. Nếu tổ không có Giám Sát -> Mặc định là Tổ Trưởng (team.leaderId)
      // 4. Nếu tổ không có cả Giám Sát lẫn Tổ Trưởng -> Để trống ('') để hiển thị thông báo yêu cầu chọn
      const members = team.memberIds.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[];
      const supervisors = members.filter((m) => m.level === 'LEVEL_3_LEAD');
      if (supervisors.length > 1) {
        setLeadId('');
      } else if (supervisors.length === 1) {
        setLeadId(supervisors[0].id);
      } else if (team.leaderId) {
        const leader = members.find((m) => m.id === team.leaderId);
        if (leader) {
          setLeadId(leader.id);
        } else {
          setLeadId('');
        }
      } else {
        setLeadId('');
      }
    }
  };

  // Tự động ưu tiên Cấp 3 (Giám sát) làm Giám sát hiện trường nếu có 1 Cấp 3;
  // Nếu có từ 2 Cấp 3 trở lên -> xóa chọn tự động ('') để bắt buộc người giao phải chỉ định rõ
  const syncDefaultLeadForMembers = (memberIds: string[], currentLeadId: string) => {
    const prevLeadsCount = selectedMemberIds.filter(
      (id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD'
    ).length;
    const selectedLeads = memberIds.filter((id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD');

    if (selectedLeads.length > 1) {
      if (prevLeadsCount <= 1 || !selectedLeads.includes(currentLeadId)) {
        setLeadId('');
      }
      return;
    }

    if (selectedLeads.length === 1) {
      if (currentLeadId !== selectedLeads[0]) {
        setLeadId(selectedLeads[0]);
      }
      return;
    }

    if (assignMode === 'CUSTOM' && !memberIds.includes(currentLeadId)) {
      setLeadId(memberIds[0] || '');
    }
  };

  // Toggle member checkbox in custom / team mode
  const handleToggleMember = (userId: string) => {
    const updated = selectedMemberIds.includes(userId)
      ? selectedMemberIds.filter((id) => id !== userId)
      : [...selectedMemberIds, userId];
    setSelectedMemberIds(updated);
    syncDefaultLeadForMembers(updated, leadId);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      alert('Vui lòng nhập đầy đủ tiêu đề và nội dung công việc.');
      return;
    }

    if (isContractor) {
      if (!contractorName.trim()) {
        alert('⚠️ Vui lòng nhập Tên Nhà Thầu / Nhà Cung Cấp ngoài thực hiện!');
        return;
      }
      if (!contractorSupervisorId) {
        alert('⚠️ Vui lòng chỉ định một Nhân sự nội bộ phụ trách theo dõi tiến độ nhà thầu!');
        return;
      }
    } else {
      if (selectedMemberIds.length === 0) {
        alert('⚠️ Bạn chưa chọn nhân viên thực hiện! Vui lòng tick chọn ít nhất 1 nhân viên trước khi giao việc.');
        return;
      }

      const selectedLeadMembers = selectedMemberIds.filter(
        (id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD'
      );

      // Nếu có từ 2 nhân viên Cấp 3 trở lên tham gia việc (và không tách việc riêng / không giao trực tiếp bỏ qua giám sát) -> bắt buộc chỉ định 1 Cấp 3 làm Giám sát hiện trường
      if (!isDirectToStaff && !splitByAssignee && selectedLeadMembers.length > 1 && !selectedLeadMembers.includes(leadId)) {
        alert(
          `⚠️ Công việc đang có ${selectedLeadMembers.length} nhân viên Cấp 3 (Giám Sát) cùng tham gia.\n\nVui lòng chỉ định rõ 1 nhân viên Cấp 3 làm Giám Sát Hiện Trường trước khi giao việc!`
        );
        return;
      }

      // Nếu giao theo tổ nhưng chưa chọn giám sát hiện trường (và không phải việc riêng bỏ qua giám sát):
      if (assignMode === 'TEAM' && !leadId && !isDirectToStaff) {
        const currentTeam = teams.find((t) => t.id === selectedTeamId);
        const members = currentTeam
          ? (currentTeam.memberIds.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[])
          : [];
        const supervisors = members.filter((m) => m.level === 'LEVEL_3_LEAD');

        if (supervisors.length > 1) {
          alert(
            `⚠️ Tổ "${currentTeam?.name || 'được chọn'}" hiện có ${supervisors.length} Giám Sát Ca.\n\nVui lòng chọn 1 Giám Sát làm Giám Sát Hiện Trường trước khi tiếp tục giao việc!`
          );
        } else {
          alert(
            `⚠️ Tổ "${currentTeam?.name || 'được chọn'}" hiện chưa có Giám Sát và chưa bổ nhiệm Tổ Trưởng.\n\nVui lòng chỉ định một người làm Giám Sát Hiện Trường trước khi giao việc!`
          );
        }
        return;
      }
    }

    const effectiveMemberIds = isContractor ? [contractorSupervisorId] : selectedMemberIds;

    const assignedNames = effectiveMemberIds.map((id) => {
      const u = users.find((user) => user.id === id);
      return u ? getPersonalName(u.name, false) : id;
    });

    // Mặc định luôn báo cáo đồng thời cho Cấp 1 & Cấp 2 (nếu là việc nội bộ Ban Quản Lý hoặc việc riêng thì chỉ Cấp 1) - Quản trị viên không duyệt
    const level1UserIds = users
      .filter((u) => u.role !== 'ADMIN' && (u.level === 'LEVEL_1_MANAGER' || u.role === 'MANAGER'))
      .map((u) => u.id);
    const level2UserIds = users
      .filter((u) => u.level === 'LEVEL_2_SECRETARY' || u.role === 'SECRETARY')
      .map((u) => u.id);

    let finalReviewerIds: string[] = [];

    if (isDirectToStaff) {
      // Cơ chế mới: Giao việc riêng trực tiếp cho nhân viên không thông qua giám sát
      // Báo cáo gửi THẲNG cho Ban Quản Lý (Cấp 1) phê duyệt
      finalReviewerIds = level1UserIds.length > 0 ? [...level1UserIds] : [currentUser.id];
      if (!finalReviewerIds.includes(currentUser.id)) {
        finalReviewerIds.unshift(currentUser.id);
      }
    } else if (isManagementOnly) {
      finalReviewerIds = [...level1UserIds];
      if (finalReviewerIds.length === 0) {
        finalReviewerIds = [currentUser.id];
      }
    } else {
      finalReviewerIds = Array.from(new Set([...level1UserIds, ...level2UserIds]));
      if (finalReviewerIds.length === 0) {
        finalReviewerIds = [currentUser.id];
      }
    }

    // Chỉ bổ sung Giám sát (Cấp 3) vào danh sách nhận báo cáo nếu KHÔNG PHẢI việc riêng trực tiếp (isDirectToStaff)
    if (!isDirectToStaff && !isManagementOnly) {
      // Điểm 1 (Cách A): Nếu Cấp 2 (Điều Phối) giao việc cho Cấp 4, tự động bổ sung Tổ Trưởng (Cấp 3) của tổ đó vào danh sách đồng nhận & duyệt sơ bộ
      if (currentUser.level === 'LEVEL_2_SECRETARY' || currentUser.role === 'SECRETARY') {
        effectiveMemberIds.forEach((mId) => {
          const memberTeam = teams.find((tm) => tm.memberIds.includes(mId));
          if (memberTeam) {
            const lead = users.find((u) => u.id === memberTeam.leaderId || (u.level === 'LEVEL_3_LEAD' && memberTeam.memberIds.includes(u.id)));
            if (lead && !finalReviewerIds.includes(lead.id)) {
              finalReviewerIds.push(lead.id);
            }
          }
        });
      }

      // Nếu người giao việc là Cấp 3 (Tổ trưởng / Giám sát), tự động đưa chính mình lên đầu danh sách nhận báo cáo (nếu mình không phải người làm)
      if (currentUser.level === 'LEVEL_3_LEAD') {
        if (!finalReviewerIds.includes(currentUser.id) && !effectiveMemberIds.includes(currentUser.id)) {
          finalReviewerIds.unshift(currentUser.id);
        }
      }

      const defaultLeadFromMembers =
        effectiveMemberIds.find((id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD') ||
        effectiveMemberIds[0];
      const effectiveLeadId = isContractor ? contractorSupervisorId : (leadId || defaultLeadFromMembers);
      const leadUser = users.find((u) => u.id === effectiveLeadId);

      // Nếu chỉ định Cấp 3 khác làm Giám sát hiện trường (effectiveLeadId), bổ sung người đó vào danh sách nhận báo cáo & duyệt sơ bộ
      if (effectiveLeadId && !finalReviewerIds.includes(effectiveLeadId) && !effectiveMemberIds.includes(effectiveLeadId)) {
        finalReviewerIds.push(effectiveLeadId);
      }
    }

    const reviewerNames = finalReviewerIds.map((id) => {
      const u = users.find((user) => user.id === id);
      return u ? getPersonalName(u.name, false) : id;
    });

    const chosenTeam = assignMode === 'TEAM' && !isContractor ? teams.find((t) => t.id === selectedTeamId) : undefined;
    const chosenTeamAssignableCount = chosenTeam
      ? chosenTeam.memberIds.filter((id) => assignableUsers.some((u) => u.id === id)).length
      : 0;
    const isWholeTeamDaily =
      isDaily &&
      !isContractor &&
      !splitByAssignee &&
      assignMode === 'TEAM' &&
      chosenTeamAssignableCount > 1 &&
      effectiveMemberIds.length === chosenTeamAssignableCount;

    const actualDurationDays = Math.max(1, parseInt(String(durationDays), 10) || 1);

    const computeTaskWindowForAssignees = (memberIds: string[], forceAdminShift = false) => {
      if (!isDaily) {
        return {
          startDate: new Date(startDate).toISOString(),
          dueDate: new Date(dueDate).toISOString(),
          reportDeadline: new Date(reportDeadline).toISOString(),
        };
      }

      const baseDate = dailyDate ? new Date(dailyDate) : new Date();
      const finishDate = new Date(baseDate);
      if (actualDurationDays > 1) {
        finishDate.setDate(finishDate.getDate() + (actualDurationDays - 1));
      }

      // Nếu giao việc hằng ngày cho cả tổ -> mặc định hạn chót theo Ca Hành Chính
      if (forceAdminShift) {
        const adminStart = calculateShiftTimes('HANH_CHINH', baseDate, shiftsConfigMap);
        const adminFinish = calculateShiftTimes('HANH_CHINH', finishDate, shiftsConfigMap);
        return {
          startDate: adminStart.startDateIso,
          dueDate: adminFinish.dueDateIso,
          reportDeadline: adminFinish.reportDeadlineIso,
        };
      }

      const startResolution = resolveShiftsForAssignees(memberIds, baseDate, getShiftForUser, shiftsConfigMap);
      const computedStart = startResolution.earliestStartCalc
        ? startResolution.earliestStartCalc.startDateIso
        : calculateShiftTimes('HANH_CHINH', baseDate, shiftsConfigMap).startDateIso;

      const finishResolution =
        actualDurationDays > 1
          ? resolveShiftsForAssignees(memberIds, finishDate, getShiftForUser, shiftsConfigMap)
          : startResolution;

      if (finishResolution.latestEndCalc) {
        return {
          startDate: computedStart,
          dueDate: finishResolution.latestEndCalc.dueDateIso,
          reportDeadline: finishResolution.latestEndCalc.reportDeadlineIso,
        };
      }

      const defaultCutoff = new Date(finishDate);
      defaultCutoff.setHours(16, 0, 0, 0);
      return {
        startDate: computedStart,
        dueDate: defaultCutoff.toISOString(),
        reportDeadline: defaultCutoff.toISOString(),
      };
    };

    const shouldSplitTasks = !editingTask && !isContractor && effectiveMemberIds.length > 1 && splitByAssignee;

    if (shouldSplitTasks) {
      effectiveMemberIds.forEach((memberId) => {
        const memberUser = users.find((u) => u.id === memberId);
        const memberDisplayName = getPersonalName(memberUser?.name || memberId, false);
        const windowTimes = computeTaskWindowForAssignees([memberId]);
        const effectiveLeadForMember = !isDirectToStaff ? memberId : undefined;

        createTask({
          title: title.trim(),
          description: description.trim(),
          assignedTo: [memberId],
          assignedToNames: [memberDisplayName],
          teamName: chosenTeam?.name,
          leadId: effectiveLeadForMember,
          leadName: effectiveLeadForMember ? memberDisplayName : undefined,
          reviewers: finalReviewerIds,
          reviewerNames,
          createdBy: currentUser.id,
          createdByName: getPersonalName(currentUser.name, false),
          priority,
          isDaily,
          isManagementOnly: canAssignProject ? isManagementOnly : false,
          isDirectToStaff: isLevel1 ? isDirectToStaff : false,
          durationDays: actualDurationDays,
          progressPercent: 0,
          progressUpdates: [],
          timeSlot: isDaily ? 'FULL_DAY' : undefined,
          startDate: windowTimes.startDate,
          dueDate: windowTimes.dueDate,
          reportDeadline: windowTimes.reportDeadline,
          ...(initialEventId ? { eventId: initialEventId, eventTitle: initialEventTitle } : {}),
          ...(initialAssetId ? { assetId: initialAssetId, assetCode: initialAssetCode, assetName: initialAssetName } : {}),
        });
      });
    } else {
      const windowTimes = computeTaskWindowForAssignees(effectiveMemberIds, isWholeTeamDaily);
      const defaultLeadFromMembers =
        effectiveMemberIds.find((id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD') ||
        effectiveMemberIds[0];
      const effectiveLead = isContractor
        ? contractorSupervisorId
        : !isDirectToStaff
        ? leadId || defaultLeadFromMembers
        : undefined;
      const leadUserObj = effectiveLead ? users.find((u) => u.id === effectiveLead) : undefined;

      const payload = {
        title: title.trim(),
        description: description.trim(),
        assignedTo: effectiveMemberIds,
        assignedToNames: assignedNames,
        teamName: isContractor
          ? `🏗️ [Nhà Thầu] ${contractorName.trim()}`
          : chosenTeam?.name || (effectiveMemberIds.length > 1 ? `Nhóm phối hợp (${effectiveMemberIds.length} người)` : undefined),
        leadId: effectiveLead,
        leadName: effectiveLead ? getPersonalName(leadUserObj?.name || assignedNames[0], false) : undefined,
        reviewers: finalReviewerIds,
        reviewerNames,
        priority,
        isDaily,
        isManagementOnly: canAssignProject ? isManagementOnly : false,
        isDirectToStaff: isLevel1 ? isDirectToStaff : false,
        isContractor: isContractor || undefined,
        contractorName: isContractor ? contractorName.trim() : undefined,
        durationDays: actualDurationDays,
        timeSlot: isDaily ? ('FULL_DAY' as const) : undefined,
        startDate: windowTimes.startDate,
        dueDate: windowTimes.dueDate,
        reportDeadline: windowTimes.reportDeadline,
      };

      if (editingTask) {
        editTask(editingTask.id, payload);
      } else {
        createTask({
          ...payload,
          createdBy: currentUser.id,
          createdByName: getPersonalName(currentUser.name, false),
          progressPercent: 0,
          progressUpdates: [],
          ...(initialEventId ? { eventId: initialEventId, eventTitle: initialEventTitle } : {}),
          ...(initialAssetId ? { assetId: initialAssetId, assetCode: initialAssetCode, assetName: initialAssetName } : {}),
        });
      }
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs animate-fade-in">
      <div className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="font-bold text-slate-900 text-lg">
                {editingTask
                  ? '✏️ Chỉnh Sửa Công Việc'
                  : isDaily
                  ? '☀️ Giao Việc Hằng Ngày'
                  : '📋 Giao Việc Kế Hoạch / Dự Án'}
              </h3>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                currentUser.level ? STAFF_LEVEL_LABELS[currentUser.level]?.badgeColor : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}>
                {currentUser.level ? STAFF_LEVEL_LABELS[currentUser.level]?.title : currentUser.role}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isDaily
                ? 'Công việc cần hoàn thành trong ngày hôm nay • Đồng nhận báo cáo Trưởng phòng & Nhân Viên Điều Phối'
                : 'Giao cho 1 tổ hoặc nhiều người cùng làm • Báo cáo gửi đồng thời'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Task Type Switcher (Chỉ hiển thị cho người có quyền giao dự án: Anh Vũ & Anh Xa) */}
          {canAssignProject && (
            <>
              <div className="bg-slate-100 p-1 rounded-xl flex items-center">
                <button
                  type="button"
                  onClick={() => setIsDaily(true)}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                    isDaily ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>☀️ Việc Trong Ngày (Daily)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDaily(false)}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                    !isDaily ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>📋 Dự Án / Kế Hoạch Dài Hạn</span>
                </button>
              </div>

              {/* Chức năng mới: Cấp 1 giao việc riêng không qua giám sát */}
              <div className="space-y-1.5">
                <label className={`flex items-center space-x-2.5 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                  isDirectToStaff
                    ? 'bg-purple-50/90 border-purple-300 text-purple-950 shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-purple-50/50'
                }`}>
                  <input
                    type="checkbox"
                    checked={isDirectToStaff}
                    onChange={(e) => {
                      setIsDirectToStaff(e.target.checked);
                      if (e.target.checked) {
                        setIsManagementOnly(false);
                      }
                    }}
                    className="w-4 h-4 text-purple-600 rounded border-purple-300 focus:ring-purple-500 cursor-pointer"
                  />
                  <div className="flex items-center space-x-1.5">
                    <UserCheck className="w-4 h-4 text-purple-600 shrink-0" />
                    <span>Giao việc riêng cho nhân viên (Không qua Giám sát & Báo cáo thẳng Cấp 1)</span>
                  </div>
                </label>
                {isDirectToStaff && (
                  <p className="text-[11px] text-purple-900 bg-purple-50/90 p-2.5 rounded-lg border border-purple-200 leading-relaxed font-medium">
                    🔒 <strong>Bảo mật việc riêng:</strong> Chỉ có nhân viên được chọn và Ban Quản Lý (Cấp 1) mới nhìn thấy công việc này. Giám sát ca, Tổ trưởng và Điều phối hoàn toàn không thấy. Nhân viên sẽ gửi báo cáo trực tiếp cho Cấp 1 phê duyệt. Không gửi thông báo ra nhóm Zalo chung.
                  </p>
                )}
              </div>

              {/* Điểm 4: Tùy chọn việc nội bộ Ban Quản Lý (Bảo mật - chỉ Cấp 1 xem) */}
              <div className="space-y-1.5">
                <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs font-semibold text-indigo-950 cursor-pointer transition-all hover:bg-indigo-100/70">
                  <input
                    type="checkbox"
                    checked={isManagementOnly}
                    onChange={(e) => {
                      setIsManagementOnly(e.target.checked);
                      if (e.target.checked) {
                        setIsDirectToStaff(false);
                      }
                    }}
                    className="w-4 h-4 text-indigo-600 rounded border-indigo-300 focus:ring-indigo-500 cursor-pointer"
                  />
                  <div className="flex items-center space-x-1.5">
                    <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Công việc nội bộ Ban Quản Lý (Bảo mật - chỉ Cấp 1 xem & duyệt)</span>
                  </div>
                </label>
                {isManagementOnly && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200 leading-relaxed font-medium">
                    ⚠️ <strong>Lưu ý:</strong> Khi bật tùy chọn này, công việc chỉ xuất hiện trên tài khoản Cấp 1 (Ban Quản Lý). Nhân sự Cấp 2, 3, 4 được giao việc sẽ <u>hoàn toàn không nhìn thấy</u> để đảm bảo tính tuyệt mật.
                  </p>
                )}
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Tiêu đề công việc <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Thi công lắp đặt camera an ninh và đường truyền mạng cơ sở 2"
              className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-blue-500 outline-none font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Nội dung & Yêu cầu cụ thể <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả chi tiết phân công, dụng cụ mang theo, hình ảnh/biên bản cần chụp để nộp báo cáo..."
              className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-blue-500 outline-none leading-relaxed"
            />
          </div>

          {/* Switcher Đơn vị thực hiện: Nội Bộ vs Nhà Thầu Ngoài */}
          <div className="bg-slate-100 p-1 rounded-xl flex items-center">
            <button
              type="button"
              onClick={() => setIsContractor(false)}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                !isContractor ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>🏢 Nhân Sự Nội Bộ</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsContractor(true);
                setIsDirectToStaff(false);
                setIsManagementOnly(false);
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                isContractor ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>🏗️ Nhà Thầu / NCC Ngoài</span>
            </button>
          </div>

          {/* Section 1: Phân công người thực hiện */}
          {isContractor ? (
            /* KHUNG GIAO VIỆC CHO NHÀ THẦU / NCC NGOÀI */
            <div className="bg-amber-50/80 border-2 border-amber-300/90 rounded-2xl p-4 space-y-3.5 shadow-xs animate-fade-in">
              <div className="flex items-center space-x-2 text-amber-950">
                <Building2 className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  Thông Tin Nhà Thầu & Người Theo Dõi Tiến Độ
                </span>
              </div>

              {/* Tên nhà thầu */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                  Tên Nhà Thầu / Nhà Cung Cấp Ngoài <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={contractorName}
                  onChange={(e) => setContractorName(e.target.value)}
                  placeholder="VD: Công ty TNHH Bơm & Van Nam Sài Gòn, Nhà Thầu Sơn Hải..."
                  className="w-full text-xs font-semibold bg-white border border-amber-300 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-amber-500 outline-none text-slate-900"
                />
              </div>

              {/* Nhân sự nội bộ phụ trách theo dõi (Tất cả cấp bậc: Cấp 1, Cấp 2, Cấp 3, Cấp 4) */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Nhân sự nội bộ phụ trách theo dõi & nghiệm thu <span className="text-rose-500">*</span></span>
                  <span className="text-[10px] text-amber-800 font-normal">Cấp 1 & Cấp 2 có thể chỉ định chéo</span>
                </label>
                <select
                  value={contractorSupervisorId}
                  onChange={(e) => setContractorSupervisorId(e.target.value)}
                  className="w-full text-xs font-bold bg-white border border-amber-300 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-amber-500 outline-none text-slate-900"
                >
                  <optgroup label="Ban Quản Lý & Điều Phối (Cấp 1 & Cấp 2)">
                    {users
                      .filter((u) => u.level === 'LEVEL_1_MANAGER' || u.level === 'LEVEL_2_SECRETARY' || u.role === 'MANAGER' || u.role === 'SECRETARY')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          👑 {getPersonalName(u.name, false)} ({u.level === 'LEVEL_1_MANAGER' ? 'Quản Lý' : 'Điều Phối'}) {u.id === currentUser.id ? '• [Chính tôi]' : ''}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Giám Sát Hiện Trường (Cấp 3)">
                    {users
                      .filter((u) => u.level === 'LEVEL_3_LEAD')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          ⭐ {getPersonalName(u.name, false)} [Giám Sát] {u.id === currentUser.id ? '• [Chính tôi]' : ''}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Kỹ Thuật Viên / Nhân Viên (Cấp 4)">
                    {users
                      .filter((u) => !u.level || u.level === 'LEVEL_4_STAFF')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          👤 {getPersonalName(u.name, false)} [Nhân Viên] {u.id === currentUser.id ? '• [Chính tôi]' : ''}
                        </option>
                      ))}
                  </optgroup>
                </select>
                <p className="text-[11px] text-amber-900 mt-1.5 leading-relaxed">
                  💡 <strong>Quy trình theo dõi:</strong> Nhân sự được chọn sẽ trực tiếp kiểm tra tại hiện trường và nộp báo cáo tiến độ/nghiệm thu thay cho nhà thầu. Ban Quản Lý (Cấp 1 & Cấp 2) cũng có thể <strong>cập nhật nhanh tiến độ bất cứ lúc nào</strong>.
                </p>
              </div>
            </div>
          ) : (
            /* Section 1: Assign to Team or Multiple People */
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center space-x-1.5">
                <Users className="w-4 h-4 text-blue-600" />
                <span>Phân công người thực hiện</span>
              </label>

              {/* Mode switch: By Team vs Custom selection (Cấp 3 chỉ giao cho từng người) */}
              {teams.length > 0 && !isLevel3Lead && (
                <div className="flex items-center space-x-1 bg-slate-200/80 p-0.5 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAssignMode('TEAM');
                      handleTeamChange(selectedTeamId || teams[0]?.id || '');
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      assignMode === 'TEAM' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Theo Tổ / Đội
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignMode('CUSTOM')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      assignMode === 'CUSTOM' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Chọn từng người
                  </button>
                </div>
              )}
            </div>

            {assignMode === 'TEAM' ? (() => {
              const currentTeam = teams.find((t) => t.id === selectedTeamId);
              const teamMembers = currentTeam
                ? (currentTeam.memberIds
                    .map((id) => users.find((u) => u.id === id))
                    .filter((u): u is User => Boolean(u && canAssignToTarget(currentUser, u, isDirectToStaff))))
                : [];
              return (
                <div className="space-y-3">
                  <select
                    value={selectedTeamId}
                    onChange={(e) => handleTeamChange(e.target.value)}
                    className="w-full text-xs font-semibold bg-white border border-slate-300 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        📁 {t.name} ({t.memberIds.length} thành viên)
                      </option>
                    ))}
                  </select>

                  {/* Danh sách thành viên trong tổ để người giao tự tick chọn */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                      <span className="text-[11px] font-bold text-slate-700">
                        Chọn nhân viên thực hiện ({selectedMemberIds.length}/{teamMembers.length} đã chọn):
                      </span>
                      <div className="flex items-center space-x-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            const allValid = teamMembers.map((m) => m.id);
                            setSelectedMemberIds(allValid);
                            syncDefaultLeadForMembers(allValid, leadId);
                          }}
                          className="text-blue-600 hover:underline font-bold cursor-pointer"
                        >
                          Chọn tất cả
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedMemberIds([])}
                          className="text-slate-500 hover:underline font-medium cursor-pointer"
                        >
                          Bỏ chọn
                        </button>
                      </div>
                    </div>

                    {teamMembers.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-2 text-center">Tổ chưa có thành viên nào.</p>
                    ) : (
                      <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                        {teamMembers.map((staff) => {
                          const isChecked = selectedMemberIds.includes(staff.id);
                          const levelInfo = staff.level ? STAFF_LEVEL_LABELS[staff.level] : null;
                          return (
                            <label
                              key={staff.id}
                              className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-blue-50/80 border-blue-300 text-blue-900 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleMember(staff.id)}
                                  className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                                />
                                <span>
                                  {getPersonalName(staff.name, false)}
                                  {staff.id === currentUser.id && (
                                    <span className="ml-1 text-[10px] font-bold text-purple-700">(Tôi)</span>
                                  )}
                                </span>
                              </div>
                              <div className="flex items-center space-x-1.5">
                                {levelInfo && (
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${levelInfo.badgeColor}`}
                                  >
                                    {levelInfo.short}
                                  </span>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {selectedMemberIds.length === 0 && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-center space-x-2">
                      <span className="text-base">⚠️</span>
                      <span>Chưa có nhân viên nào được chọn. Vui lòng tick chọn người thực hiện trước khi giao việc.</span>
                    </div>
                  )}
                </div>
              );
            })() : (
              <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
                {groupedAssignableUsers.length === 0 ? (
                  <p className="text-xs text-slate-500 italic p-3 text-center bg-white rounded-xl border border-dashed border-slate-200">
                    Bạn hiện không có cấp dưới để phân công công việc.
                  </p>
                ) : (
                  groupedAssignableUsers.map((group) => (
                    <div key={group.level} className="space-y-1.5">
                      <div className="flex items-center space-x-1.5 px-1 pt-1">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${group.badgeColor}`}
                        >
                          {group.title}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          ({group.members.length} nhân sự)
                        </span>
                      </div>
                      <div className="space-y-1">
                        {group.members.map((staff) => {
                          const isChecked = selectedMemberIds.includes(staff.id);
                          const levelInfo = staff.level ? STAFF_LEVEL_LABELS[staff.level] : null;
                          return (
                            <label
                              key={staff.id}
                              className={`flex items-center justify-between p-2 rounded-xl border text-xs cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-blue-50/70 border-blue-300 text-blue-900 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleMember(staff.id)}
                                  className="rounded text-blue-600 focus:ring-blue-500"
                                />
                                <span>
                                  {getPersonalName(staff.name, false)}
                                  {staff.id === currentUser.id && (
                                    <span className="ml-1 text-[10px] font-bold text-purple-700">(Tôi)</span>
                                  )}
                                </span>
                              </div>
                              <div className="flex items-center space-x-1.5">
                                {levelInfo && (
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${levelInfo.badgeColor}`}
                                  >
                                    {levelInfo.short}
                                  </span>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}

                {selectedMemberIds.length === 0 && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-center space-x-2">
                    <span className="text-base">⚠️</span>
                    <span>Chưa có nhân viên nào được chọn. Vui lòng tick chọn ít nhất 1 người thực hiện.</span>
                  </div>
                )}
              </div>
            )}

            {/* Chọn Giám Sát Hiện Trường / Đầu Mối Chính */}
            {selectedMemberIds.length > 0 && (
              isDirectToStaff ? (
                <div className="pt-2.5 border-t border-slate-200">
                  <div className="bg-purple-50/80 border border-purple-200 rounded-xl p-3 flex items-center space-x-2.5 text-xs text-purple-950">
                    <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0" />
                    <div>
                      <p className="font-bold">Không qua Giám sát hiện trường (Trực tiếp Cấp 1)</p>
                      <p className="text-[11px] text-purple-800">
                        Nhân viên sẽ nhận nhiệm vụ và gửi báo cáo nghiệm thu trực tiếp cho Ban Quản Lý (Cấp 1) phê duyệt.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (() => {
              const currentTeam = assignMode === 'TEAM' ? teams.find((t) => t.id === selectedTeamId) : null;
              const currentTeamMembers = currentTeam
                ? (currentTeam.memberIds.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[])
                : [];
              const teamSupervisors = currentTeamMembers.filter((m) => m.level === 'LEVEL_3_LEAD');
              const hasMultipleSupervisors = assignMode === 'TEAM' && teamSupervisors.length > 1;
              const currentTeamSupervisor = teamSupervisors.length === 1 ? teamSupervisors[0] : null;
              const currentTeamLeader = currentTeam?.leaderId
                ? currentTeamMembers.find((m) => m.id === currentTeam.leaderId)
                : null;
              const isMissingSupervisorAndLeader = assignMode === 'TEAM' && teamSupervisors.length === 0 && !currentTeamLeader;

              return (
                <div className="pt-2.5 border-t border-slate-200 space-y-2 text-xs">
                  {assignMode === 'TEAM' ? (
                    hasMultipleSupervisors ? (
                      /* TRƯỜNG HỢP: TỔ CÓ TỪ 2 GIÁM SÁT TRỞ LÊN -> BẬT THÔNG BÁO HỎI CHỌN AI LÀM GIÁM SÁT HIỆN TRƯỜNG */
                      <div className="bg-purple-50/90 border-2 border-purple-300 rounded-2xl p-3.5 space-y-2.5 shadow-xs animate-fade-in">
                        <div className="flex items-start space-x-2 text-purple-950">
                          <ShieldCheck className="w-4 h-4 text-purple-700 shrink-0 mt-0.5" />
                          <div>
                            <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                              <p className="font-extrabold text-xs text-purple-950">
                                Tổ {currentTeam?.name} hiện có {teamSupervisors.length} Giám Sát Ca
                              </p>
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-200 text-purple-900">
                                {teamSupervisors.length} Giám Sát
                              </span>
                            </div>
                            <p className="text-[11px] text-purple-800 leading-relaxed mt-0.5">
                              Vui lòng chọn 1 trong {teamSupervisors.length} Giám Sát để làm <strong>Giám sát hiện trường</strong> trực tiếp đôn đốc công việc này:
                            </p>
                          </div>
                        </div>

                        <div>
                          <select
                            required
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            className={`w-full bg-white border-2 rounded-xl px-3 py-2 text-xs font-bold transition-all outline-none ${
                              !leadId
                                ? 'border-purple-400 text-purple-900 ring-2 ring-purple-200'
                                : 'border-purple-600 text-purple-950 ring-1 ring-purple-600'
                            }`}
                          >
                            <option value="">
                              -- ⚠️ HÃY CHỌN 1 GIÁM SÁT HIỆN TRƯỜNG TRONG {teamSupervisors.length} GIÁM SÁT --
                            </option>
                            <optgroup label={`Các Giám Sát Ca (Cấp 3) Trong ${currentTeam?.name || 'Tổ'}`}>
                              {teamSupervisors.map((s) => (
                                <option key={s.id} value={s.id}>
                                  ⭐ {getPersonalName(s.name, true)} {s.employeeId ? `[${s.employeeId}]` : ''}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Hoặc Chỉ Định Thành Viên Khác Trong Tổ">
                              {currentTeamMembers
                                .filter((m) => m.level !== 'LEVEL_3_LEAD')
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    👤 {getPersonalName(m.name, true)} {m.employeeId ? `[${m.employeeId}]` : ''}
                                  </option>
                                ))}
                            </optgroup>
                          </select>
                          {!leadId && (
                            <p className="text-[11px] font-bold text-purple-700 mt-1 flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5 text-purple-600" />
                              <span>Vui lòng chọn 1 Giám Sát trước khi tiếp tục giao việc!</span>
                            </p>
                          )}
                        </div>
                      </div>
                    ) : isMissingSupervisorAndLeader ? (
                      /* TRƯỜNG HỢP 3: TỔ KHÔNG CÓ CẢ GIÁM SÁT LẪN TỔ TRƯỞNG -> HIỂN THỊ THÔNG BÁO HỎI CHỌN */
                      <div className="bg-amber-50/90 border-2 border-amber-300 rounded-2xl p-3.5 space-y-2.5 shadow-xs animate-fade-in">
                        <div className="flex items-start space-x-2 text-amber-950">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-extrabold text-xs text-amber-950">
                              Tổ {currentTeam?.name} chưa có Giám Sát & chưa bổ nhiệm Tổ Trưởng!
                            </p>
                            <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                              Hệ thống yêu cầu chỉ định 1 nhân sự làm <strong>Giám sát hiện trường</strong> để chỉ đạo & đôn đốc công việc này:
                            </p>
                          </div>
                        </div>

                        <div>
                          <select
                            required
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            className={`w-full bg-white border-2 rounded-xl px-3 py-2 text-xs font-bold transition-all outline-none ${
                              !leadId
                                ? 'border-amber-400 text-amber-900 ring-2 ring-amber-200'
                                : 'border-blue-500 text-blue-900 ring-1 ring-blue-500'
                            }`}
                          >
                            <option value="">
                              -- ⚠️ BẮT BUỘC: HÃY CHỌN NGƯỜI LÀM GIÁM SÁT HIỆN TRƯỜNG --
                            </option>
                            <optgroup label={`Nhân Sự Trong ${currentTeam?.name || 'Tổ'}`}>
                              {currentTeamMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  👤 {getPersonalName(m.name, true)} {m.employeeId ? `[${m.employeeId}]` : ''}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Hoặc Cử Giám Sát Ca (Cấp 3) Khác">
                              {users
                                .filter((u) => u.level === 'LEVEL_3_LEAD')
                                .map((u) => (
                                  <option key={u.id} value={u.id}>
                                    ⭐ {getPersonalName(u.name, true)} [Giám Sát Ca]
                                  </option>
                                ))}
                            </optgroup>
                          </select>
                          {!leadId && (
                            <p className="text-[11px] font-bold text-rose-600 mt-1 flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Vui lòng chọn người phụ trách hiện trường trước khi tiếp tục giao việc!</span>
                            </p>
                          )}
                        </div>
                      </div>
                    ) : currentTeamSupervisor ? (
                      /* TRƯỜNG HỢP 1: TỔ CÓ 1 GIÁM SÁT -> MẶC ĐỊNH LÀ GIÁM SÁT (TINH GỌN, SANG TRỌNG) */
                      <div className="bg-purple-50/60 border border-purple-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 border border-purple-200/80">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-900 whitespace-nowrap">
                                Giám sát hiện trường:
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200 whitespace-nowrap">
                                Cấp 3 • Giám Sát
                              </span>
                            </div>
                            <p className="text-[11px] text-purple-900/80 mt-0.5 truncate font-medium">
                              Mặc định: <strong className="text-purple-950 font-bold">{getPersonalName(currentTeamSupervisor.name, true)}</strong>
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 w-full sm:w-auto">
                          <select
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            className="w-full sm:w-auto bg-white border border-purple-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:ring-2 focus:ring-purple-500 outline-none shadow-2xs cursor-pointer"
                          >
                            <option value={currentTeamSupervisor.id}>
                              ⭐ {getPersonalName(currentTeamSupervisor.name, true)} (Giám Sát)
                            </option>
                            <optgroup label="Đổi sang thành viên khác trong tổ">
                              {currentTeamMembers
                                .filter((m) => m.id !== currentTeamSupervisor.id)
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    👤 {getPersonalName(m.name, true)}
                                  </option>
                                ))}
                            </optgroup>
                          </select>
                        </div>
                      </div>
                    ) : (
                      /* TRƯỜNG HỢP 2: TỔ KHÔNG CÓ GIÁM SÁT, NHƯNG CÓ TỔ TRƯỞNG (TINH GỌN, SANG TRỌNG) */
                      <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200/80">
                            <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-900 whitespace-nowrap">
                                Giám sát hiện trường:
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                                Tổ Trưởng
                              </span>
                            </div>
                            <p className="text-[11px] text-amber-900/80 mt-0.5 truncate font-medium">
                              Mặc định: <strong className="text-amber-950 font-bold">{getPersonalName(currentTeamLeader?.name, true)}</strong>
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 w-full sm:w-auto">
                          <select
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            className="w-full sm:w-auto bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-950 focus:ring-2 focus:ring-amber-500 outline-none shadow-2xs cursor-pointer"
                          >
                            {currentTeamLeader && (
                              <option value={currentTeamLeader.id}>
                                ⭐ {getPersonalName(currentTeamLeader.name, true)} (Tổ Trưởng)
                              </option>
                            )}
                            <optgroup label="Đổi sang thành viên khác trong tổ">
                              {currentTeamMembers
                                .filter((m) => m.id !== currentTeamLeader?.id)
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    👤 {getPersonalName(m.name, true)}
                                  </option>
                                ))}
                            </optgroup>
                            <optgroup label="Cử Giám Sát Ca (Cấp 3) Khác">
                              {users
                                .filter((u) => u.level === 'LEVEL_3_LEAD')
                                .map((u) => (
                                  <option key={u.id} value={u.id}>
                                    🛡️ {getPersonalName(u.name, true)}
                                  </option>
                                ))}
                            </optgroup>
                          </select>
                        </div>
                      </div>
                    )
                  ) : (
                    /* GIAO THEO CUSTOM SELECTION (TÙY CHỌN NHIỀU NHÂN SỰ) */
                    (() => {
                      const selectedLeads = selectedMemberIds.filter(
                        (id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD'
                      );
                      const hasMultipleLeads = selectedLeads.length > 1 && !splitByAssignee;

                      return (
                        <div
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
                            hasMultipleLeads ? 'bg-amber-50/90 border border-amber-300 rounded-xl p-2.5' : ''
                          }`}
                        >
                          <div className="flex items-center space-x-1.5 flex-wrap">
                            <span className={`font-bold ${hasMultipleLeads ? 'text-amber-950' : 'text-slate-700'}`}>
                              Giám sát hiện trường / Đầu mối chính:
                            </span>
                            {hasMultipleLeads ? (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                                Bắt buộc chọn 1 Cấp 3
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">(Tùy chọn)</span>
                            )}
                          </div>
                          <select
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            className={`bg-white border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 ${
                              hasMultipleLeads
                                ? 'border-amber-400 text-amber-950 focus:ring-amber-500'
                                : 'border-slate-300 text-slate-800 focus:ring-blue-500'
                            }`}
                          >
                            <option value="">
                              {(() => {
                                if (hasMultipleLeads) {
                                  return '-- Bắt buộc chọn Giám Sát Hiện Trường --';
                                }
                                const autoLeadId =
                                  selectedMemberIds.find((id) => users.find((u) => u.id === id)?.level === 'LEVEL_3_LEAD') ||
                                  selectedMemberIds[0];
                                const autoLeadUser = users.find((u) => u.id === autoLeadId);
                                if (!autoLeadId) return '-- Tự động --';
                                return `-- Mặc định (${getPersonalName(autoLeadUser?.name, false)}${
                                  autoLeadUser?.level === 'LEVEL_3_LEAD' ? ' • Giám Sát' : ''
                                }) --`;
                              })()}
                            </option>
                            <optgroup label="Cấp 3 • Giám Sát Hiện Trường">
                              {users
                                .filter((u) => u.level === 'LEVEL_3_LEAD')
                                .map((u) => (
                                  <option key={u.id} value={u.id}>
                                    ⭐ {getPersonalName(u.name, false)}
                                    {selectedLeads.includes(u.id) ? ' (Tham gia)' : ''}
                                  </option>
                                ))}
                            </optgroup>
                            {selectedMemberIds.length > 1 && !hasMultipleLeads && (
                              <optgroup label="Nhân Sự Trong Nhóm Được Giao">
                                {selectedMemberIds
                                  .filter((id) => {
                                    const u = users.find((user) => user.id === id);
                                    return u?.level !== 'LEVEL_3_LEAD';
                                  })
                                  .map((id) => {
                                    const u = users.find((user) => user.id === id);
                                    return (
                                      <option key={id} value={id}>
                                        👤 {getPersonalName(u?.name, false)}
                                      </option>
                                    );
                                  })}
                              </optgroup>
                            )}
                          </select>
                        </div>
                      );
                    })()
                  )}
                </div>
              );
            })()
          )}

          {/* Tùy chọn tách thành việc riêng theo từng người khi giao từ 2 nhân sự trở lên */}
          {!isContractor && selectedMemberIds.length > 1 && (() => {
            const previewTeam = assignMode === 'TEAM' ? teams.find((t) => t.id === selectedTeamId) : undefined;
            const previewTeamCount = previewTeam
              ? previewTeam.memberIds.filter((id) => assignableUsers.some((u) => u.id === id)).length
              : 0;
            const isPreviewWholeTeam =
              isDaily && assignMode === 'TEAM' && previewTeamCount > 1 && selectedMemberIds.length === previewTeamCount;
            return (
            <label className="flex items-start justify-between gap-3 bg-indigo-50/70 hover:bg-indigo-50 border border-indigo-200 rounded-xl p-3 cursor-pointer transition-colors">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-indigo-950">
                  Tách thành việc riêng theo từng người ({selectedMemberIds.length} việc độc lập)
                </p>
                <p className="text-[11px] text-indigo-800/85 mt-0.5 leading-snug">
                  {splitByAssignee
                    ? 'Đang bật: Mỗi người nhận 1 thẻ công việc riêng với hạn chót và báo cáo theo đúng ca của người đó.'
                    : isPreviewWholeTeam
                    ? 'Đang tắt (Mặc định): Giao chung cho cả tổ, hạn chót mặc định theo Ca Hành Chính.'
                    : 'Đang tắt (Mặc định): Tạo 1 việc chung, hạn chót tự động lấy theo ca kết thúc muộn nhất và nhắc riêng từng ca.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={splitByAssignee}
                onChange={(e) => setSplitByAssignee(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
              />
            </label>
            );
          })()}
          </div>
        )}

          {/* Priority & Deadlines (Đối chiếu trực tiếp với ca trực của người được giao) */}
          {(() => {
            const effectivePreviewIds = isContractor
              ? [contractorSupervisorId]
              : selectedMemberIds.length > 0
              ? selectedMemberIds
              : [];
            const primaryAssigneeId = effectivePreviewIds[0];
            const primaryAssigneeUser = users.find((u) => u.id === primaryAssigneeId);
            const targetDateStr = dailyDate || formatLocalDate(new Date());

            if (isDaily) {
              const baseDateObj = new Date(targetDateStr);
              const finishDateObj = new Date(baseDateObj);
              const actualDays = Math.max(1, parseInt(String(durationDays), 10) || 1);
              finishDateObj.setDate(finishDateObj.getDate() + (actualDays - 1));

              const startDateFormatted = new Intl.DateTimeFormat('vi-VN', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
              }).format(baseDateObj);

              const finishDateFormatted = new Intl.DateTimeFormat('vi-VN', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              }).format(finishDateObj);

              const previewTeamObj = assignMode === 'TEAM' && !isContractor ? teams.find((t) => t.id === selectedTeamId) : undefined;
              const previewTeamAssignableCount = previewTeamObj
                ? previewTeamObj.memberIds.filter((id) => assignableUsers.some((u) => u.id === id)).length
                : 0;
              const isWholeTeamPreview =
                !isContractor &&
                assignMode === 'TEAM' &&
                !splitByAssignee &&
                previewTeamAssignableCount > 1 &&
                effectivePreviewIds.length === previewTeamAssignableCount;

              const startResolution = resolveShiftsForAssignees(
                effectivePreviewIds,
                baseDateObj,
                getShiftForUser,
                shiftsConfigMap
              );
              const adminStartCalc = isWholeTeamPreview
                ? calculateShiftTimes('HANH_CHINH', baseDateObj, shiftsConfigMap)
                : null;
              const hasStartShift = isWholeTeamPreview ? true : startResolution.hasAnyScheduledShift;
              const isStartOff = isWholeTeamPreview ? false : startResolution.allOff;
              const startShiftCalc = isWholeTeamPreview ? adminStartCalc : startResolution.earliestStartCalc;

              const finishResolution = resolveShiftsForAssignees(
                effectivePreviewIds,
                finishDateObj,
                getShiftForUser,
                shiftsConfigMap
              );
              const adminFinishCalc = isWholeTeamPreview
                ? calculateShiftTimes('HANH_CHINH', finishDateObj, shiftsConfigMap)
                : null;
              const hasFinishShift = isWholeTeamPreview ? true : finishResolution.hasAnyScheduledShift;
              const isFinishOff = isWholeTeamPreview ? false : finishResolution.allOff;
              const finishShiftCalc = isWholeTeamPreview ? adminFinishCalc : finishResolution.latestEndCalc;
              const isMultiAssignee = !isContractor && effectivePreviewIds.length > 1;
              const isSplittingNow = isMultiAssignee && splitByAssignee;

              return (
                <div className="bg-slate-50/90 border border-blue-200/80 rounded-2xl p-4 space-y-3.5 shadow-xs">
                  {/* Tiêu đề & Badge tóm tắt */}
                  <div className="flex items-center justify-between gap-2 border-b border-blue-100/80 pb-2.5">
                    <span className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center space-x-1.5">
                      <Clock className="w-4 h-4 text-blue-600" />
                      <span>Thời Gian & Hạn Hoàn Thành</span>
                    </span>
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-blue-600 text-white shadow-xs shrink-0">
                      {actualDays > 1 ? `Kế hoạch ${actualDays} ngày` : 'Trong ngày (1 ca)'}
                    </span>
                  </div>

                  {/* Khối cấu hình: 2 ô cân xứng tuyệt đối */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Cột 1: Ngày bắt đầu */}
                    <div className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
                      <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-1">
                        Ngày bắt đầu:
                      </label>
                      <input
                        type="date"
                        value={dailyDate}
                        onChange={(e) => setDailyDate(e.target.value)}
                        className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-300 text-xs font-bold px-3 py-2 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      />
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Khởi hành:</span>
                        <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                          {startDateFormatted}
                        </span>
                      </div>
                    </div>

                    {/* Cột 2: Số ngày thực hiện */}
                    <div className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-2xs flex flex-col justify-between">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                          Số ngày thực hiện:
                        </label>
                        <span className="text-[10px] font-bold text-slate-500">
                          Tối đa 30 ngày
                        </span>
                      </div>

                      {/* Bộ Stepper Tăng/Giảm (+ / -) trải rộng đều */}
                      <div className="flex items-center justify-center gap-2 bg-slate-50 border border-slate-200 rounded-lg py-1 px-2">
                        <button
                          type="button"
                          onClick={() => setDurationDays(Math.max(1, actualDays - 1))}
                          disabled={actualDays <= 1}
                          className="w-8 h-8 rounded-lg flex items-center justify-center bg-white text-slate-700 hover:bg-slate-200 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs border border-slate-200 transition-all"
                          title="Giảm 1 ngày"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>

                        <input
                          type="number"
                          min="1"
                          max="30"
                          value={durationDays}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setDurationDays('');
                            } else {
                              const n = parseInt(val, 10);
                              if (!isNaN(n)) setDurationDays(Math.min(30, Math.max(1, n)));
                            }
                          }}
                          onBlur={() => {
                            if (!durationDays || parseInt(String(durationDays), 10) < 1) {
                              setDurationDays(1);
                            }
                          }}
                          className="w-16 bg-white border border-slate-300 rounded-lg text-base font-black text-center text-blue-900 focus:outline-none py-0.5 shadow-2xs"
                        />

                        <button
                          type="button"
                          onClick={() => setDurationDays(Math.min(30, actualDays + 1))}
                          disabled={actualDays >= 30}
                          className="w-8 h-8 rounded-lg flex items-center justify-center bg-white text-slate-700 hover:bg-slate-200 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs border border-slate-200 transition-all"
                          title="Tăng 1 ngày"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>

                        <span className="text-xs font-bold text-slate-700 ml-1">ngày</span>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Kế hoạch:</span>
                        <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                          {actualDays > 1 ? `${actualDays} ngày liên tục` : 'Trong ngày (1 ca)'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Hàng chọn nhanh số ngày (Full Width trải đều) */}
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold text-slate-500 mr-1 shrink-0">Chọn nhanh:</span>
                    {[1, 2, 3, 4, 5, 6, 7, 10, 15, 30].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setDurationDays(days)}
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition-all active:scale-95 cursor-pointer ${
                          actualDays === days
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {days === 1 ? '1 ngày' : `${days} ngày`}
                      </button>
                    ))}
                  </div>

                  {/* Thẻ Hạn Chót Hoàn Thành - Nổi bật, rộng rãi, thông minh */}
                  <div
                    className={`rounded-xl p-3.5 border-2 shadow-xs space-y-2 ${
                      isFinishOff
                        ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                        : hasFinishShift
                        ? 'bg-gradient-to-r from-blue-50 via-indigo-50/80 to-blue-50 border-blue-200'
                        : 'bg-gradient-to-r from-slate-50 via-sky-50/70 to-indigo-50/70 border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider flex items-center space-x-1">
                        <span>🏁 HẠN CHÓT HOÀN TẤT CÔNG VIỆC</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs ${
                          isFinishOff
                            ? 'bg-amber-200 text-amber-900 border border-amber-300'
                            : isSplittingNow
                            ? 'bg-indigo-600 text-white'
                            : finishShiftCalc
                            ? 'bg-blue-600 text-white'
                            : 'bg-purple-600 text-white'
                        }`}
                      >
                        {isFinishOff
                          ? '⚠️ Nhân sự nghỉ ca'
                          : isSplittingNow
                          ? `Tách riêng ${effectivePreviewIds.length} người theo từng ca`
                          : isWholeTeamPreview && finishShiftCalc
                          ? `Theo ${finishShiftCalc.shiftInfo.name} (Giao cả tổ)`
                          : finishShiftCalc
                          ? `Theo ${finishShiftCalc.shiftInfo.name}${isMultiAssignee ? ' (ca muộn nhất)' : ''}`
                          : '⏳ Chờ điều phối xếp ca (Thứ 6)'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                        {finishDateFormatted} &ndash;{' '}
                        <span className="text-blue-700">
                          {isSplittingNow
                            ? 'Theo ca riêng từng người'
                            : finishShiftCalc
                            ? finishShiftCalc.formattedDeadlineText
                            : '16:00 (Mốc tiêu chuẩn)'}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600 bg-white/90 px-2.5 py-1 rounded-lg border border-slate-200">
                        {actualDays > 1 ? `Kế hoạch ${actualDays} ngày (Khởi hành: ${startDateFormatted})` : 'Toàn thời gian ca làm việc'}
                      </div>
                    </div>

                    {isMultiAssignee && finishResolution.assigneeEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {finishResolution.assigneeEntries.map((entry) => {
                          const u = users.find((user) => user.id === entry.userId);
                          const shortName = getPersonalName(u?.name || entry.userId, true);
                          return (
                            <span
                              key={entry.userId}
                              className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/90 text-slate-700 border border-slate-200"
                            >
                              {shortName}: {entry.calc.isOff ? 'Nghỉ ca' : `${entry.calc.shiftInfo.name} (${entry.calc.formattedDeadlineText})`}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Xử lý tình huống nhân sự có lịch NGHỈ CA vào ngày hạn chót */}
                    {isFinishOff && (
                      <div className="bg-white/95 rounded-lg p-2.5 border border-amber-300 space-y-2 mt-1">
                        <div className="flex items-start space-x-2 text-amber-900 text-xs">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">
                              Lưu ý: {primaryAssigneeUser ? getPersonalName(primaryAssigneeUser.name) : 'Nhân sự'} có lịch Nghỉ Ca vào ngày hạn chót ({finishDateFormatted}).
                            </p>
                            <p className="text-[11px] text-amber-800 mt-0.5">
                              Đề xuất xử lý: <strong>(1) Gia hạn sang ca trực kế tiếp</strong> hoặc <strong>(2) Thay đổi hạn chót cho công việc đó</strong>.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setDurationDays(actualDays + 1)}
                            className="text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg shadow-xs transition-all active:scale-95 cursor-pointer flex items-center space-x-1"
                          >
                            <span>➕ (1) Gia hạn sang ca trực kế tiếp (+1 ngày)</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Giải thích khi ngày này chưa có lịch điều phối (rơi vào tuần sau) */}
                    {!hasFinishShift && (
                      <p className="text-[11px] text-slate-500 italic bg-white/80 p-2 rounded-lg border border-slate-200/80">
                        💡 <strong>Lưu ý về lịch phân ca:</strong> Lịch làm việc tuần sau chưa được nhân viên điều phối lập (lịch sẽ được lập và duyệt vào Thứ 6). Hệ thống tạm áp dụng khung giờ chuẩn <strong>16:00</strong> và sẽ <strong>tự động đồng bộ theo ca trực thực tế</strong> ngay khi Điều phối viên duyệt lịch tuần.
                      </p>
                    )}
                  </div>

                  {/* Thông tin ca trực & cơ chế nhắc nhở hằng ngày */}
                  <div className="bg-white rounded-xl p-3 border border-slate-200/80 space-y-1.5">
                    <p className="text-xs font-bold text-slate-800">
                      {isMultiAssignee
                        ? 'Ca trực ngày bắt đầu (nhân sự được giao): '
                        : `Ca trực ngày bắt đầu của ${primaryAssigneeUser ? getPersonalName(primaryAssigneeUser.name) : 'nhân sự'}: `}
                      <span className="text-blue-700">
                        {hasStartShift
                          ? isStartOff
                            ? 'Nghỉ ca (OFF)'
                            : startShiftCalc?.formattedShiftText
                          : 'Chưa có lịch ca (Chờ điều phối)'}
                      </span>
                    </p>
                    {actualDays > 1 ? (
                      <p className="text-[11px] text-blue-900 font-medium bg-blue-50/70 p-2 rounded-lg border border-blue-100">
                        🔔 <strong>Cơ chế nhắc nhở hằng ngày:</strong> Hệ thống tự động kiểm tra ca làm việc thực tế của từng ngày đang diễn ra và gửi thông báo nhắc nhân viên cập nhật tiến độ trước khi hết ca 60 phút mỗi ngày.
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Hệ thống tự động đồng bộ hạn nộp theo ca làm việc thực tế do điều phối viên sắp xếp.
                      </p>
                    )}
                  </div>
                </div>
              );
            }
            return (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Ưu tiên
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-2.5 bg-white font-medium"
                >
                  <option value="LOW">Thấp</option>
                  <option value="MEDIUM">Bình thường</option>
                  <option value="HIGH">Ưu tiên cao</option>
                  <option value="URGENT">Khẩn cấp</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>Hạn hoàn thành</span>
                </label>
                <input
                  type="datetime-local"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-xl px-2 py-2"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center space-x-1">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Hạn nộp báo cáo</span>
                </label>
                <input
                  type="datetime-local"
                  value={reportDeadline}
                  onChange={(e) => setReportDeadline(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-xl px-2 py-2"
                />
              </div>
            </div>
          );
        })()}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-500/25 transition-all flex items-center space-x-2"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{editingTask ? 'Lưu Thay Đổi' : isDaily ? 'Giao Việc Hằng Ngày' : 'Giao Việc'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
