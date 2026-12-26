'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Wrench,
  Clock,
  Pencil,
  Trash2,
  Camera,
  Loader2,
  Receipt,
  MapPin,
} from 'lucide-react';
import type {
  Asset,
  AssetRepairLog,
  AssetRepairStatus,
  AssetRepairType,
  Attachment,
  LightingLampStatus,
  LightingLampType,
  LightingPole,
  User,
} from '@/types';
import {
  LAMP_TYPE_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  formatLightingSubLocation,
  formatVnd,
  getLampDisplayLabel,
  getPoleHoleLabel,
  normalizeAssetCode,
  parseWarehouseCodes,
  syncPoleLampStatuses,
  syncPoleLampTypes,
} from '@/utils/assetHelper';
import { formatVnDateShort, getVnDateString } from '@/utils/eventHelper';
import { getPersonalName } from '@/utils/nameHelper';
import { compressImage } from '@/lib/imageCompression';

interface LampDetailModalProps {
  isOpen: boolean;
  asset: Asset;
  pole: LightingPole | null;
  lampNo: number | null;
  repairLogs: AssetRepairLog[];
  staffUsers: User[];
  onClose: () => void;
  onChangeLampStatus: (poleId: string, lampNo: number, nextStatus: LightingLampStatus) => void;
  onChangeLampType: (poleId: string, lampNo: number, nextType: LightingLampType) => void;
  onSaveRepairLog: (
    data: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextLampStatus?: LightingLampStatus;
      nextLampType?: LightingLampType;
    }
  ) => Promise<AssetRepairLog | null>;
  onDeleteRepairLog: (logId: string) => void;
  onPreviewPhoto?: (url: string) => void;
}

const LAMP_STATUS_OPTIONS: Array<{
  value: LightingLampStatus;
  label: string;
  desc: string;
  activeClass: string;
  badgeClass: string;
  icon: 'OK' | 'BROKEN' | 'DIM';
}> = [
  {
    value: 'OK',
    label: 'Sáng tốt',
    desc: 'Hoạt động bình thường',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: 'OK',
  },
  {
    value: 'BROKEN',
    label: 'Đang hư / Tắt',
    desc: 'Không sáng, cần sửa / thay',
    activeClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: 'BROKEN',
  },
  {
    value: 'DIM',
    label: 'Chập chờn / Mờ',
    desc: 'Sáng yếu hoặc nhấp nháy',
    activeClass: 'bg-amber-500 text-white border-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: 'DIM',
  },
];

export function LampDetailModal({
  isOpen,
  asset,
  pole,
  lampNo,
  repairLogs,
  staffUsers,
  onClose,
  onChangeLampStatus,
  onChangeLampType,
  onSaveRepairLog,
  onDeleteRepairLog,
  onPreviewPhoto,
}: LampDetailModalProps) {
  const [editingLog, setEditingLog] = useState<AssetRepairLog | null>(null);
  const [date, setDate] = useState(getVnDateString(new Date()));
  const [maintenanceType, setMaintenanceType] = useState<AssetRepairType>('PART_REPLACEMENT');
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
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const currentLampStatus: LightingLampStatus = useMemo(() => {
    if (!pole || !lampNo) return 'OK';
    const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
    return statuses[lampNo - 1] || 'OK';
  }, [pole, lampNo]);

  const currentLampType: LightingLampType = useMemo(() => {
    if (!pole || !lampNo) return 'LED';
    const types = syncPoleLampTypes(pole.lampCount, pole.lampTypes, pole.lampSpecs);
    return types[lampNo - 1] || 'LED';
  }, [pole, lampNo]);

  const [selectedLampStatus, setSelectedLampStatus] = useState<LightingLampStatus>(currentLampStatus);
  const [selectedLampType, setSelectedLampType] = useState<LightingLampType>(currentLampType);

  const resetForm = () => {
    setEditingLog(null);
    setDate(getVnDateString(new Date()));
    setMaintenanceType('PART_REPLACEMENT');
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
    if (!isOpen || !pole || !lampNo) return;
    setSelectedLampStatus(currentLampStatus);
    setSelectedLampType(currentLampType);
    setStatusFeedback(null);
    resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pole?.id, lampNo]);

  useEffect(() => {
    setSelectedLampStatus(currentLampStatus);
  }, [currentLampStatus]);

  useEffect(() => {
    setSelectedLampType(currentLampType);
  }, [currentLampType]);

  const lampLogs = useMemo(() => {
    if (!pole || !lampNo) return [];
    const normPole = normalizeAssetCode(pole.code);
    return repairLogs
      .filter((l) => {
        const matchPole =
          l.poleId === pole.id || (l.poleCode && normalizeAssetCode(l.poleCode) === normPole);
        if (!matchPole) return false;
        return (l.lampNumbers || []).includes(lampNo);
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [repairLogs, pole, lampNo]);

  if (!isOpen || !pole || !lampNo) return null;

  const lampLabel = getLampDisplayLabel(pole, lampNo);
  const holeLabel = getPoleHoleLabel(pole);
  const statusMeta = LAMP_STATUS_OPTIONS.find((o) => o.value === selectedLampStatus) || LAMP_STATUS_OPTIONS[0];
  const parsedPxk = parseWarehouseCodes(pxkRaw);
  const totalLampCost = lampLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0);

  const handleSelectBrightness = (nextSt: LightingLampStatus) => {
    setSelectedLampStatus(nextSt);
    onChangeLampStatus(pole.id, lampNo, nextSt);
    const meta = LAMP_STATUS_OPTIONS.find((o) => o.value === nextSt);
    setStatusFeedback(`Đã cập nhật tình trạng bóng thành "${meta?.label || nextSt}".`);
    setTimeout(() => setStatusFeedback(null), 2400);
  };

  const handleSelectLampType = (nextType: LightingLampType) => {
    setSelectedLampType(nextType);
    onChangeLampType(pole.id, lampNo, nextType);
    setStatusFeedback(`Đã cập nhật loại đèn bóng này thành "${LAMP_TYPE_META[nextType].label}".`);
    setTimeout(() => setStatusFeedback(null), 2400);
  };

  const handleLoadLogForEdit = (log: AssetRepairLog) => {
    setEditingLog(log);
    setDate(log.date || getVnDateString(new Date()));
    setMaintenanceType(log.maintenanceType || 'PART_REPLACEMENT');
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
    setError(null);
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
          id: `lphoto-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          name: f.name || `lamp-${lampNo}-${i + 1}.jpg`,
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

  const handleSubmitRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueDescription.trim()) {
      setError('Vui lòng nhập mô tả sự cố / tình trạng hư hỏng của bóng đèn.');
      return;
    }
    if (!repairAction.trim()) {
      setError('Vui lòng nhập nội dung xử lý / linh kiện thay thế.');
      return;
    }

    setSaving(true);
    setError(null);

    const targetLampStatus: LightingLampStatus = selectedLampStatus;
    const subLocation = formatLightingSubLocation(pole.holeNumber, pole.code, [lampNo], pole);

    const saved = await onSaveRepairLog({
      id: editingLog?.id,
      assetId: asset.id,
      date,
      requestCode: requestCode.trim() || undefined,
      warehouseIssueCodes: parsedPxk,
      maintenanceType,
      issueDescription: issueDescription.trim(),
      repairAction: repairAction.trim(),
      cost: Math.max(0, Number(cost.replace(/[^0-9]/g, '')) || 0),
      status,
      warrantyUntil: warrantyUntil || undefined,
      performedByIds,
      externalUnit: externalUnit.trim() || undefined,
      subLocation,
      poleId: pole.id,
      poleCode: pole.code,
      holeNumber: pole.holeNumber,
      lampNumbers: [lampNo],
      attachments,
      nextLampStatus: targetLampStatus,
      nextLampType: selectedLampType,
    });

    setSaving(false);
    if (saved) {
      setStatusFeedback(
        editingLog ? 'Đã cập nhật dòng lịch sử sửa chữa.' : 'Đã lưu thông tin sửa chữa cho bóng đèn này.'
      );
      resetForm();
      setTimeout(() => setStatusFeedback(null), 2600);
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
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${statusMeta.badgeClass}`}
            >
              <Lightbulb className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-extrabold">
                  {pole.code}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                  {holeLabel}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${LAMP_TYPE_META[selectedLampType].badgeClass}`}
                >
                  {LAMP_TYPE_META[selectedLampType].label}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900 leading-snug">
                Bóng {lampLabel}
              </h3>
              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-emerald-600" />
                  {pole.zone}
                  {pole.landmark ? ` — ${pole.landmark}` : ''}
                </span>
                {pole.lampSpecs && <span>· {pole.lampSpecs}</span>}
              </p>
            </div>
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
          {statusFeedback && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusFeedback}</span>
            </div>
          )}

          {/* KHỐI 1: TÌNH TRẠNG SÁNG & LOẠI ĐÈN CỦA BÓNG */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  1. Tình trạng sáng &amp; Loại đèn của bóng này
                </h4>
                <span className="text-[11px] text-slate-500">Chạm để cập nhật ngay</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {LAMP_STATUS_OPTIONS.map((opt) => {
                  const active = selectedLampStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectBrightness(opt.value)}
                      className={`min-h-[46px] px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors flex items-center gap-2.5 ${
                        active
                          ? opt.activeClass
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.icon === 'OK' && (
                        <CheckCircle2 className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-emerald-600'}`} />
                      )}
                      {opt.icon === 'BROKEN' && (
                        <AlertTriangle className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-rose-600'}`} />
                      )}
                      {opt.icon === 'DIM' && (
                        <Zap className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-amber-500'}`} />
                      )}
                      <div className="min-w-0">
                        <span className="block text-xs font-extrabold leading-tight">{opt.label}</span>
                        <span className={`block text-[10px] mt-0.5 ${active ? 'opacity-90' : 'text-slate-500'}`}>
                          {opt.desc}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <span className="block text-[11px] font-bold text-slate-600">
                Loại đèn tại vị trí này (1 trụ có thể có cả Halogen &amp; LED):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(['LED', 'HALOGEN'] as LightingLampType[]).map((lt) => {
                  const meta = LAMP_TYPE_META[lt];
                  const active = selectedLampType === lt;
                  return (
                    <button
                      key={lt}
                      type="button"
                      onClick={() => handleSelectLampType(lt)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? lt === 'HALOGEN'
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-extrabold leading-tight">{meta.label}</span>
                        <span className={`block text-[10px] mt-0.5 ${active ? 'opacity-90' : 'text-slate-500'}`}>
                          {meta.detail}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-black shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-white border border-slate-200 text-slate-700'
                        }`}
                      >
                        {meta.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* KHỐI 2: ĐIỀN THÔNG TIN SỬA CHỮA CHO BÓNG NÀY */}
          <form
            onSubmit={handleSubmitRepair}
            className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-emerald-600" />
                <span>
                  {editingLog ? '2. Chỉnh sửa dòng nhật ký sửa chữa' : '2. Điền thông tin sửa chữa cho bóng này'}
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
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lamp-r-date" className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày sửa chữa *
                </label>
                <input
                  id="lamp-r-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label htmlFor="lamp-r-type" className="block text-xs font-bold text-slate-700 mb-1">
                  Phân loại
                </label>
                <select
                  id="lamp-r-type"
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
                <label htmlFor="lamp-r-status" className="block text-xs font-bold text-slate-700 mb-1">
                  Trạng thái xử lý
                </label>
                <select
                  id="lamp-r-status"
                  value={status}
                  onChange={(e) => {
                    const nextRepStatus = e.target.value as AssetRepairStatus;
                    setStatus(nextRepStatus);
                    if (nextRepStatus === 'COMPLETED') {
                      setSelectedLampStatus('OK');
                    } else if (selectedLampStatus === 'OK') {
                      setSelectedLampStatus('BROKEN');
                    }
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
                <label htmlFor="lamp-r-issue" className="block text-xs font-bold text-slate-700 mb-1">
                  Mô tả sự cố / Hư hỏng *
                </label>
                <textarea
                  id="lamp-r-issue"
                  rows={2}
                  required
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder={
                    selectedLampType === 'HALOGEN'
                      ? 'VD: Bóng Halogen tắt, hư tụ kích / cháy tăng phô...'
                      : 'VD: Bóng LED tắt hoàn toàn, cháy nguồn Driver / vỡ chóa...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label htmlFor="lamp-r-action" className="block text-xs font-bold text-slate-700 mb-1">
                  Nội dung xử lý / Linh kiện thay thế *
                </label>
                <textarea
                  id="lamp-r-action"
                  rows={2}
                  required
                  value={repairAction}
                  onChange={(e) => setRepairAction(e.target.value)}
                  placeholder={
                    selectedLampType === 'HALOGEN'
                      ? 'VD: Thay tụ kích + thay tăng phô / thay bóng Halogen mới...'
                      : 'VD: Thay bóng LED 1000W mới + thay Driver MeanWell...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            {/* Chọn nhanh hạng mục linh kiện theo đúng loại đèn (Halogen: tụ/tăng phô/bóng; LED: bóng/driver) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500">
                Chọn nhanh ({LAMP_TYPE_META[selectedLampType].shortLabel}):
              </span>
              {LAMP_TYPE_META[selectedLampType].quickParts.map((part) => (
                <button
                  key={part}
                  type="button"
                  onClick={() => {
                    setRepairAction((prev) =>
                      prev.trim()
                        ? prev.includes(part)
                          ? prev
                          : `${prev.trim()}, ${part}`
                        : part
                    );
                    if (part.toLowerCase().includes('chuyển đổi') && selectedLampType === 'HALOGEN') {
                      setSelectedLampType('LED');
                    }
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                >
                  + {part}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="lamp-r-cost" className="block text-xs font-bold text-slate-700 mb-1">
                  Chi phí (VNĐ)
                </label>
                <input
                  id="lamp-r-cost"
                  type="number"
                  min={0}
                  step={1000}
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="lamp-r-pxk" className="block text-xs font-bold text-slate-700 mb-1">
                  Số PXK (cách dấu phẩy)
                </label>
                <input
                  id="lamp-r-pxk"
                  type="text"
                  value={pxkRaw}
                  onChange={(e) => setPxkRaw(e.target.value)}
                  placeholder="PXK-045"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="lamp-r-req" className="block text-xs font-bold text-slate-700 mb-1">
                  Phiếu yêu cầu
                </label>
                <input
                  id="lamp-r-req"
                  type="text"
                  value={requestCode}
                  onChange={(e) => setRequestCode(e.target.value)}
                  placeholder="YC-2026-..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="lamp-r-warr" className="block text-xs font-bold text-slate-700 mb-1">
                  Bảo hành đến
                </label>
                <input
                  id="lamp-r-warr"
                  type="date"
                  value={warrantyUntil}
                  onChange={(e) => setWarrantyUntil(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Nhân sự & Nhà thầu */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Kỹ thuật viên RM thực hiện ({performedByIds.length})
                </span>
              </div>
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
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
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
                placeholder="Hoặc tên đơn vị / nhà thầu ngoài (nếu có)..."
                className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>

            {/* Ảnh hiện trường + Nút Lưu */}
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
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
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

          {/* KHỐI 3: LỊCH SỬ SỬA CHỮA CỦA RIÊNG BÓNG ĐÈN NÀY */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-slate-600" />
                <span>Lịch sử sửa chữa của bóng này ({lampLogs.length})</span>
              </h4>
              {lampLogs.length > 0 && (
                <span className="text-xs font-bold text-slate-700 tabular-nums">
                  Tổng chi phí: <strong className="text-emerald-700">{formatVnd(totalLampCost)}</strong>
                </span>
              )}
            </div>

            {lampLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                Bóng <strong>{lampLabel}</strong> trên trụ <strong>{pole.code}</strong> chưa có lịch sử sửa chữa nào.
              </div>
            ) : (
              <div className="space-y-2.5">
                {lampLogs.map((log, idx) => {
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
                            #{lampLogs.length - idx}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-800 tabular-nums">
                            <Clock className="w-3 h-3 text-slate-500" />
                            {formatVnDateShort(log.date)}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold">
                            {REPAIR_TYPE_LABELS[log.maintenanceType]}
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
                            onClick={() => handleLoadLogForEdit(log)}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer"
                            title="Chỉnh sửa dòng này"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('Xóa dòng lịch sử sửa chữa này của bóng đèn?')) {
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
                        {log.requestCode && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono font-bold text-slate-700">
                            YC: {log.requestCode}
                          </span>
                        )}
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
                        {log.warrantyUntil && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                            BH đến {formatVnDateShort(log.warrantyUntil)}
                          </span>
                        )}
                      </div>

                      {log.attachments && log.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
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

        {/* Footer */}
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
