'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Plus,
  Pencil,
  Trash2,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Camera,
  Loader2,
  Receipt,
  X,
  Filter,
  Sliders,
} from 'lucide-react';
import type {
  Asset,
  AssetOperatingStatus,
  AssetRepairLog,
  AssetRepairStatus,
  AssetRepairType,
  AssetSubComponent,
  Attachment,
  User,
} from '@/types';
import {
  OPERATING_STATUS_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  SUB_COMPONENT_QUICK_PARTS,
  formatVnd,
  parseWarehouseCodes,
} from '@/utils/assetHelper';
import { formatVnDateShort, getVnDateString } from '@/utils/eventHelper';
import { getPersonalName } from '@/utils/nameHelper';
import { compressImage } from '@/lib/imageCompression';

interface AssetSubComponentsPanelProps {
  asset: Asset;
  repairLogs: AssetRepairLog[];
  staffUsers: User[];
  selectedComponentId: string | null;
  onSelectComponentFilter: (componentId: string | null) => void;
  onUpdateSubComponents: (nextComponents: AssetSubComponent[]) => void;
  onSaveRepairLog: (
    data: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextComponentStatus?: AssetOperatingStatus;
    }
  ) => Promise<AssetRepairLog | null>;
  onDeleteRepairLog: (logId: string) => void;
  onPreviewPhoto?: (url: string) => void;
}

const COMPONENT_CATEGORIES = [
  'Tủ điều khiển',
  'Máy bơm',
  'Biến tần',
  'Đường ống / Van',
  'Motor / Động cơ',
  'Cảm biến / Phao',
  'Máy phát điện',
  'Cụm Chiller',
  'Khác',
];

export function AssetSubComponentsPanel({
  asset,
  repairLogs,
  staffUsers,
  selectedComponentId,
  onSelectComponentFilter,
  onUpdateSubComponents,
  onSaveRepairLog,
  onDeleteRepairLog,
  onPreviewPhoto,
}: AssetSubComponentsPanelProps) {
  const components = asset.subComponents || [];

  // Modal Thêm / Sửa thiết bị con
  const [compModalOpen, setCompModalOpen] = useState(false);
  const [editingComp, setEditingComp] = useState<AssetSubComponent | null>(null);
  const [compName, setCompName] = useState('');
  const [compCategory, setCompCategory] = useState('Máy bơm');
  const [compSpecs, setCompSpecs] = useState('');
  const [compStatus, setCompStatus] = useState<AssetOperatingStatus>('NORMAL');
  const [compNote, setCompNote] = useState('');

  // Modal Chi tiết & Sửa chữa riêng của 1 thiết bị con
  const [activeCompId, setActiveCompId] = useState<string | null>(null);
  const activeComponent = useMemo(
    () => (activeCompId ? components.find((c) => c.id === activeCompId) || null : null),
    [components, activeCompId]
  );

  // Thống kê nhanh theo từng thiết bị con
  const logStatsByCompId = useMemo(() => {
    const map = new Map<string, { count: number; cost: number }>();
    for (const log of repairLogs) {
      if (!log.componentId) continue;
      const cur = map.get(log.componentId) || { count: 0, cost: 0 };
      cur.count += 1;
      cur.cost += Number(log.cost) || 0;
      map.set(log.componentId, cur);
    }
    return map;
  }, [repairLogs]);

  const okCount = components.filter((c) => c.status === 'NORMAL').length;
  const issueCount = components.filter(
    (c) => c.status === 'BROKEN' || c.status === 'UNDER_REPAIR'
  ).length;

  const openAddComp = () => {
    setEditingComp(null);
    const pumpCount = components.filter((c) => (c.category || '').includes('bơm')).length;
    setCompName(pumpCount > 0 ? `Bơm số ${pumpCount + 1}` : '');
    setCompCategory('Máy bơm');
    setCompSpecs('');
    setCompStatus('NORMAL');
    setCompNote('');
    setCompModalOpen(true);
  };

  const openEditComp = (comp: AssetSubComponent) => {
    setEditingComp(comp);
    setCompName(comp.name);
    setCompCategory(comp.category || 'Khác');
    setCompSpecs(comp.specs || '');
    setCompStatus(comp.status || 'NORMAL');
    setCompNote(comp.note || '');
    setCompModalOpen(true);
  };

  const handleSaveComp = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = compName.trim();
    if (!cleanName) return;
    const item: AssetSubComponent = {
      id: editingComp?.id || `comp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      category: compCategory,
      specs: compSpecs.trim() || undefined,
      status: compStatus,
      note: compNote.trim() || undefined,
    };
    const next = editingComp
      ? components.map((c) => (c.id === editingComp.id ? item : c))
      : [...components, item];
    onUpdateSubComponents(next);
    setCompModalOpen(false);
  };

  const handleDeleteComp = (comp: AssetSubComponent) => {
    if (!confirm(`Xóa thiết bị con "${comp.name}" khỏi ${asset.name}?`)) return;
    onUpdateSubComponents(components.filter((c) => c.id !== comp.id));
    if (selectedComponentId === comp.id) onSelectComponentFilter(null);
    if (activeCompId === comp.id) setActiveCompId(null);
  };

  const handleChangeCompStatus = (compId: string, nextStatus: AssetOperatingStatus) => {
    onUpdateSubComponents(
      components.map((c) => (c.id === compId ? { ...c, status: nextStatus } : c))
    );
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 space-y-4 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Cpu className="w-4 h-4 text-emerald-700 shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
              Thiết Bị / Cụm Con Trong {asset.name} ({components.length})
            </h3>
            {components.length > 0 && (
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                · <strong className="text-emerald-700">{okCount}</strong> ổn định
                {issueCount > 0 && (
                  <span className="text-rose-700 font-bold"> · {issueCount} cần xử lý</span>
                )}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Nhấn trực tiếp vào từng thiết bị con (tủ điều khiển, máy bơm...) để cập nhật trạng thái, điền sửa chữa &amp; xem lịch sử riêng.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddComp}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer w-full sm:w-auto transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Thêm thiết bị con</span>
        </button>
      </div>

      {components.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
          <Sliders className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs sm:text-sm font-bold text-slate-800">
            Chưa khai báo thiết bị con nào cho {asset.name}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm <strong>Thêm thiết bị con</strong> để thêm Tủ điều khiển, Bơm số 1, Bơm số 2... giúp theo dõi lịch sử sửa chữa riêng từng cụm mà không cần dán tem mã số.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {components.map((comp) => {
            const stMeta = OPERATING_STATUS_META[comp.status] || OPERATING_STATUS_META.NORMAL;
            const stats = logStatsByCompId.get(comp.id) || { count: 0, cost: 0 };
            const isFiltered = selectedComponentId === comp.id;

            return (
              <div
                key={comp.id}
                onClick={() => setActiveCompId(comp.id)}
                className={`rounded-xl border p-3.5 cursor-pointer transition-colors space-y-2.5 ${
                  isFiltered
                    ? 'border-emerald-500 bg-emerald-50/30 ring-1 ring-emerald-500/30'
                    : comp.status === 'BROKEN'
                      ? 'border-rose-200 bg-rose-50/20 hover:border-rose-400'
                      : comp.status === 'UNDER_REPAIR'
                        ? 'border-amber-200 bg-amber-50/20 hover:border-amber-400'
                        : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-slate-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {comp.category && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold">
                          {comp.category}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${stMeta.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dot}`} />
                        {stMeta.label}
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                      {comp.name}
                    </h4>
                    {comp.specs && (
                      <p className="text-[11px] text-slate-500 truncate">{comp.specs}</p>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectComponentFilter(isFiltered ? null : comp.id)}
                      className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                        isFiltered
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                      title={
                        isFiltered
                          ? 'Bỏ lọc lịch sử thiết bị con này'
                          : 'Lọc bảng nhật ký tổng bên dưới theo thiết bị con này'
                      }
                    >
                      <Filter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditComp(comp)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-amber-700 cursor-pointer transition-colors"
                      title="Sửa thông tin thiết bị con"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteComp(comp)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer transition-colors"
                      title="Xóa thiết bị con"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                  <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                    {stats.count > 0 ? (
                      <>
                        <strong className="text-slate-900">{stats.count}</strong> lần sửa
                        {stats.cost > 0 ? ` · ${formatVnd(stats.cost)}` : ''}
                      </>
                    ) : (
                      'Chưa có lịch sử sửa chữa'
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveCompId(comp.id);
                    }}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors w-full sm:w-auto shrink-0"
                  >
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span>Điền thông tin sửa chữa</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL THÊM / SỬA THIẾT BỊ CON */}
      {compModalOpen && (
        <div
          onClick={() => setCompModalOpen(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-extrabold text-base text-slate-900">
                {editingComp ? `Sửa: ${editingComp.name}` : `Thêm thiết bị con — ${asset.name}`}
              </h4>
              <button
                type="button"
                onClick={() => setCompModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveComp} className="p-5 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label htmlFor="subcomp-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Tên thiết bị con *
                </label>
                <input
                  id="subcomp-name"
                  type="text"
                  required
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="VD: Tủ điều khiển, Bơm số 1, Bơm số 2..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="subcomp-cat" className="block text-xs font-bold text-slate-700 mb-1">
                    Loại cụm
                  </label>
                  <select
                    id="subcomp-cat"
                    value={compCategory}
                    onChange={(e) => setCompCategory(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold outline-none focus:border-emerald-600"
                  >
                    {COMPONENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="subcomp-st" className="block text-xs font-bold text-slate-700 mb-1">
                    Trạng thái
                  </label>
                  <select
                    id="subcomp-st"
                    value={compStatus}
                    onChange={(e) => setCompStatus(e.target.value as AssetOperatingStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold outline-none focus:border-emerald-600"
                  >
                    {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {OPERATING_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="subcomp-specs" className="block text-xs font-bold text-slate-700 mb-1">
                  Thông số kỹ thuật riêng (tùy chọn)
                </label>
                <input
                  id="subcomp-specs"
                  type="text"
                  value={compSpecs}
                  onChange={(e) => setCompSpecs(e.target.value)}
                  placeholder="VD: Bơm Grundfos 15kW / Biến tần ABB 22kW..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="subcomp-note" className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <input
                  id="subcomp-note"
                  type="text"
                  value={compNote}
                  onChange={(e) => setCompNote(e.target.value)}
                  placeholder="Ghi chú vận hành / bảo trì..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingComp ? 'Lưu thay đổi' : 'Thêm thiết bị con'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CHI TIẾT + SỬA CHỮA + LỊCH SỬ RIÊNG CỦA 1 THIẾT BỊ CON */}
      <SubComponentDetailModal
        isOpen={Boolean(activeComponent)}
        asset={asset}
        component={activeComponent}
        repairLogs={repairLogs}
        staffUsers={staffUsers}
        onClose={() => setActiveCompId(null)}
        onChangeStatus={handleChangeCompStatus}
        onSaveRepairLog={onSaveRepairLog}
        onDeleteRepairLog={onDeleteRepairLog}
        onPreviewPhoto={onPreviewPhoto}
      />
    </section>
  );
}

interface SubComponentDetailModalProps {
  isOpen: boolean;
  asset: Asset;
  component: AssetSubComponent | null;
  repairLogs: AssetRepairLog[];
  staffUsers: User[];
  onClose: () => void;
  onChangeStatus: (compId: string, nextStatus: AssetOperatingStatus) => void;
  onSaveRepairLog: (
    data: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextComponentStatus?: AssetOperatingStatus;
    }
  ) => Promise<AssetRepairLog | null>;
  onDeleteRepairLog: (logId: string) => void;
  onPreviewPhoto?: (url: string) => void;
}

function SubComponentDetailModal({
  isOpen,
  asset,
  component,
  repairLogs,
  staffUsers,
  onClose,
  onChangeStatus,
  onSaveRepairLog,
  onDeleteRepairLog,
  onPreviewPhoto,
}: SubComponentDetailModalProps) {
  const [editingLog, setEditingLog] = useState<AssetRepairLog | null>(null);
  const [date, setDate] = useState(getVnDateString(new Date()));
  const [maintenanceType, setMaintenanceType] = useState<AssetRepairType>('REPAIR');
  const [status, setStatus] = useState<AssetRepairStatus>('COMPLETED');
  const [requestCode, setRequestCode] = useState('');
  const [pxkRaw, setPxkRaw] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [repairAction, setRepairAction] = useState('');
  const [cost, setCost] = useState('0');
  const [warrantyUntil, setWarrantyUntil] = useState('');
  const [performedByIds, setPerformedByIds] = useState<string[]>([]);
  const [externalUnit, setExternalUnit] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<AssetOperatingStatus>(
    component?.status || 'NORMAL'
  );

  const resetForm = () => {
    setEditingLog(null);
    setDate(getVnDateString(new Date()));
    setMaintenanceType('REPAIR');
    setStatus('COMPLETED');
    setRequestCode('');
    setPxkRaw('');
    setIssueDescription('');
    setRepairAction('');
    setCost('0');
    setWarrantyUntil('');
    setPerformedByIds([]);
    setExternalUnit('');
    setAttachments([]);
    setError(null);
  };

  useEffect(() => {
    if (!isOpen || !component) return;
    setSelectedStatus(component.status || 'NORMAL');
    setFeedback(null);
    resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, component?.id]);

  useEffect(() => {
    if (component) setSelectedStatus(component.status || 'NORMAL');
  }, [component]);

  const compLogs = useMemo(() => {
    if (!component) return [];
    return repairLogs
      .filter((l) => l.componentId === component.id)
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [repairLogs, component]);

  if (!isOpen || !component) return null;

  const stMeta = OPERATING_STATUS_META[selectedStatus] || OPERATING_STATUS_META.NORMAL;
  const totalCost = compLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0);
  const quickParts = component.category ? SUB_COMPONENT_QUICK_PARTS[component.category] || [] : [];

  const handleStatusTap = (nextSt: AssetOperatingStatus) => {
    setSelectedStatus(nextSt);
    onChangeStatus(component.id, nextSt);
    setFeedback(`Đã cập nhật trạng thái "${OPERATING_STATUS_META[nextSt].label}".`);
    setTimeout(() => setFeedback(null), 2200);
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const next: Attachment[] = [];
      for (let i = 0; i < Math.min(files.length, 4); i++) {
        const f = files[i];
        const comp = await compressImage(f, 960, 960, 0.72);
        next.push({
          id: `cphoto-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          name: f.name || `comp-${i + 1}.jpg`,
          url: comp.dataUrl,
          size: comp.compressedSize,
          type: 'image/jpeg',
        });
      }
      setAttachments((prev) => [...prev, ...next]);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueDescription.trim()) {
      setError('Vui lòng nhập mô tả sự cố / tình trạng hư hỏng.');
      return;
    }
    if (!repairAction.trim()) {
      setError('Vui lòng nhập nội dung xử lý / linh kiện thay thế.');
      return;
    }
    setSaving(true);
    setError(null);

    const saved = await onSaveRepairLog({
      id: editingLog?.id,
      assetId: asset.id,
      date,
      requestCode: requestCode.trim() || undefined,
      warehouseIssueCodes: parseWarehouseCodes(pxkRaw),
      maintenanceType,
      issueDescription: issueDescription.trim(),
      repairAction: repairAction.trim(),
      cost: Math.max(0, Number(cost.replace(/[^0-9]/g, '')) || 0),
      status,
      warrantyUntil: warrantyUntil || undefined,
      performedByIds,
      externalUnit: externalUnit.trim() || undefined,
      subLocation: component.name,
      componentId: component.id,
      componentName: component.name,
      attachments,
      nextComponentStatus: selectedStatus,
    });

    setSaving(false);
    if (saved) {
      setFeedback(
        editingLog ? 'Đã cập nhật dòng lịch sử sửa chữa.' : `Đã lưu thông tin sửa chữa cho ${component.name}.`
      );
      resetForm();
      setTimeout(() => setFeedback(null), 2500);
    }
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-3xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold">
                {asset.name}
              </span>
              {component.category && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                  {component.category}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${stMeta.badge}`}>
                {stMeta.label}
              </span>
            </div>
            <h3 className="font-extrabold text-base sm:text-lg text-slate-900 leading-snug">
              {component.name}
            </h3>
            {component.specs && <p className="text-xs text-slate-500">{component.specs}</p>}
          </div>

          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 space-y-4 bg-slate-50/70 text-xs sm:text-sm">
          {feedback && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* 1. Trạng thái hiện tại */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                1. Tình trạng hoạt động hiện tại
              </h4>
              <span className="text-[11px] text-slate-500">Chạm để cập nhật ngay</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => {
                const active = selectedStatus === st;
                const m = OPERATING_STATUS_META[st];
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleStatusTap(st)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${
                      active
                        ? st === 'BROKEN'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : st === 'UNDER_REPAIR'
                            ? 'bg-amber-500 text-white border-amber-500'
                            : st === 'STOPPED'
                              ? 'bg-slate-700 text-white border-slate-700'
                              : 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${active ? 'bg-white' : m.dot}`}
                    />
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Form ghi sửa chữa */}
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-emerald-600" />
                <span>
                  {editingLog
                    ? '2. Chỉnh sửa dòng lịch sử sửa chữa'
                    : `2. Điền thông tin sửa chữa — ${component.name}`}
                </span>
              </h4>
              {editingLog && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Hủy chỉnh sửa
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ngày sửa chữa *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phân loại</label>
                <select
                  value={maintenanceType}
                  onChange={(e) => setMaintenanceType(e.target.value as AssetRepairType)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                >
                  {(Object.keys(REPAIR_TYPE_LABELS) as AssetRepairType[]).map((t) => (
                    <option key={t} value={t}>
                      {REPAIR_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Trạng thái xử lý</label>
                <select
                  value={status}
                  onChange={(e) => {
                    const nextSt = e.target.value as AssetRepairStatus;
                    setStatus(nextSt);
                    if (nextSt === 'COMPLETED') setSelectedStatus('NORMAL');
                    else if (selectedStatus === 'NORMAL') setSelectedStatus('UNDER_REPAIR');
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                >
                  {(Object.keys(REPAIR_STATUS_META) as AssetRepairStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {REPAIR_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mô tả sự cố / Hư hỏng *
                </label>
                <textarea
                  rows={2}
                  required
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder="VD: Bơm kêu to, xì nước phớt trục / Tủ báo lỗi quá tải..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nội dung xử lý / Linh kiện thay thế *
                </label>
                <textarea
                  rows={2}
                  required
                  value={repairAction}
                  onChange={(e) => setRepairAction(e.target.value)}
                  placeholder="VD: Thay phớt cơ khí + thay cặp bạc đạn 6308..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {quickParts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500">Chọn nhanh:</span>
                {quickParts.map((part) => (
                  <button
                    key={part}
                    type="button"
                    onClick={() =>
                      setRepairAction((prev) =>
                        prev.trim()
                          ? prev.includes(part)
                            ? prev
                            : `${prev.trim()}, ${part}`
                          : part
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                  >
                    + {part}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Chi phí (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Số PXK</label>
                <input
                  type="text"
                  value={pxkRaw}
                  onChange={(e) => setPxkRaw(e.target.value)}
                  placeholder="PXK-045"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Phiếu YC</label>
                <input
                  type="text"
                  value={requestCode}
                  onChange={(e) => setRequestCode(e.target.value)}
                  placeholder="YC-..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Bảo hành đến</label>
                <input
                  type="date"
                  value={warrantyUntil}
                  onChange={(e) => setWarrantyUntil(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Nhân sự */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-700">
                Kỹ thuật viên RM thực hiện ({performedByIds.length})
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {staffUsers.map((u) => {
                  const active = performedByIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        setPerformedByIds((prev) =>
                          prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {getPersonalName(u.name, false)}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={externalUnit}
                onChange={(e) => setExternalUnit(e.target.value)}
                placeholder="Hoặc đơn vị / nhà thầu ngoài thực hiện..."
                className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  <span>{uploading ? 'Đang nén...' : 'Ảnh hiện trường'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handlePhotoUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200"
                  >
                    <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                      className="absolute top-0 right-0 w-4 h-4 bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{editingLog ? 'Cập nhật nhật ký' : 'Lưu thông tin sửa chữa'}</span>
              </button>
            </div>
          </form>

          {/* 3. Lịch sử sửa chữa riêng của thiết bị con này */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-slate-600" />
                <span>Lịch sử sửa chữa — {component.name} ({compLogs.length})</span>
              </h4>
              {compLogs.length > 0 && (
                <span className="text-xs font-bold text-slate-700 tabular-nums">
                  Tổng: <strong className="text-emerald-700">{formatVnd(totalCost)}</strong>
                </span>
              )}
            </div>

            {compLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                <strong>{component.name}</strong> chưa có lịch sử sửa chữa nào.
              </div>
            ) : (
              <div className="space-y-2.5">
                {compLogs.map((log, idx) => {
                  const who = [
                    ...(log.performedByNames || []),
                    ...(log.externalUnit ? [log.externalUnit] : []),
                  ].join(', ');
                  return (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                            #{compLogs.length - idx}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-800 tabular-nums">
                            <Clock className="w-3 h-3 text-slate-500" />
                            {formatVnDateShort(log.date)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${REPAIR_STATUS_META[log.status].badge}`}
                          >
                            {REPAIR_STATUS_META[log.status].label}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-900 text-[11px] font-extrabold tabular-nums">
                            {formatVnd(log.cost)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLog(log);
                              setDate(log.date || getVnDateString(new Date()));
                              setMaintenanceType(log.maintenanceType || 'REPAIR');
                              setStatus(log.status || 'COMPLETED');
                              setRequestCode(log.requestCode || '');
                              setPxkRaw((log.warehouseIssueCodes || []).join(', '));
                              setIssueDescription(log.issueDescription || '');
                              setRepairAction(log.repairAction || '');
                              setCost(String(log.cost || 0));
                              setWarrantyUntil(log.warrantyUntil || '');
                              setPerformedByIds(log.performedByIds || []);
                              setExternalUnit(log.externalUnit || '');
                              setAttachments(log.attachments || []);
                            }}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer"
                            title="Sửa dòng này"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('Xóa dòng lịch sử sửa chữa này?')) {
                                onDeleteRepairLog(log.id);
                                if (editingLog?.id === log.id) resetForm();
                              }
                            }}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                            title="Xóa dòng này"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                          <span className="block text-[10px] font-extrabold text-rose-700 uppercase mb-0.5">
                            Sự cố
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{log.issueDescription}</p>
                        </div>
                        <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                          <span className="block text-[10px] font-extrabold text-emerald-700 uppercase mb-0.5">
                            Xử lý &amp; Linh kiện
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{log.repairAction}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {(log.warehouseIssueCodes || []).map((pxk) => (
                          <span
                            key={pxk}
                            className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold"
                          >
                            {pxk}
                          </span>
                        ))}
                        {who && (
                          <span className="text-slate-600">
                            Thực hiện: <strong className="text-slate-900">{who}</strong>
                          </span>
                        )}
                      </div>

                      {log.attachments && log.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {log.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => onPreviewPhoto?.(att.url)}
                              className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 hover:border-emerald-600 cursor-pointer"
                            >
                              <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-white flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
