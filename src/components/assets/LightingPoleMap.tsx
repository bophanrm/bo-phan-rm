'use client';

import React, { useMemo, useState } from 'react';
import {
  Lightbulb,
  Plus,
  Pencil,
  Trash2,
  Wrench,
  Upload,
  Download,
  AlertTriangle,
  CheckCircle2,
  Send,
  X,
  Filter,
  Sparkles,
} from 'lucide-react';
import type {
  Asset,
  AssetRepairLog,
  LightingLampStatus,
  LightingPole,
} from '@/types';
import {
  LIGHTING_POLE_ZONES,
  normalizeAssetCode,
  summarizeLightingCourse,
  syncPoleLampStatuses,
} from '@/utils/assetHelper';
import {
  downloadLightingPolesExcelTemplate,
  parseLightingPolesExcelImport,
} from '@/utils/assetExportHelper';

interface LightingPoleMapProps {
  asset: Asset;
  repairLogs: AssetRepairLog[];
  selectedPoleId: string | null;
  onSelectPoleFilter: (poleId: string | null) => void;
  onUpdatePoles: (nextPoles: LightingPole[]) => void;
  onOpenLogRepairForPole: (pole: LightingPole, preselectedLamps: number[]) => void;
  onCreateRepairTaskForPole?: (pole: LightingPole, brokenLamps: number[]) => void;
}

const LAMP_STATUS_STYLE: Record<
  LightingLampStatus,
  { label: string; pill: string; ring: string }
> = {
  OK: {
    label: 'Đang sáng tốt',
    pill: 'bg-emerald-500 text-white border-emerald-600 hover:bg-emerald-600',
    ring: 'focus-visible:ring-emerald-500',
  },
  BROKEN: {
    label: 'Hư / Cháy bóng',
    pill: 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700 shadow-sm',
    ring: 'focus-visible:ring-rose-500',
  },
  DIM: {
    label: 'Chập chờn / Yếu',
    pill: 'bg-amber-500 text-white border-amber-600 hover:bg-amber-600',
    ring: 'focus-visible:ring-amber-500',
  },
};

export function LightingPoleMap({
  asset,
  repairLogs,
  selectedPoleId,
  onSelectPoleFilter,
  onUpdatePoles,
  onOpenLogRepairForPole,
  onCreateRepairTaskForPole,
}: LightingPoleMapProps) {
  const poles = asset.lightingPoles || [];
  const stats = useMemo(() => summarizeLightingCourse(poles), [poles]);

  const [holeFilter, setHoleFilter] = useState<number | 'ALL'>('ALL');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [poleModalOpen, setPoleModalOpen] = useState(false);
  const [editingPole, setEditingPole] = useState<LightingPole | null>(null);
  const [formHole, setFormHole] = useState<number>(1);
  const [formCode, setFormCode] = useState('');
  const [formZone, setFormZone] = useState<string>('Fairway');
  const [formLampCount, setFormLampCount] = useState<number>(6);
  const [formLampSpecs, setFormLampSpecs] = useState('LED 1000W');
  const [formCabinet, setFormCabinet] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const openAddPoleModal = (defaultHole?: number) => {
    const hole = defaultHole !== undefined ? defaultHole : holeFilter === 'ALL' ? 1 : holeFilter;
    const prefix = asset.code.slice(0, 1).toUpperCase();
    const countInHole = poles.filter((p) => p.holeNumber === hole).length;
    setEditingPole(null);
    setFormHole(hole);
    setFormCode(hole === 0 ? `${prefix}C-T${countInHole + 1}` : `${prefix}${hole}-T${countInHole + 1}`);
    setFormZone('Fairway');
    setFormLampCount(6);
    setFormLampSpecs(asset.customSpecs?.lampStandard || 'LED 1000W');
    setFormCabinet(hole === 0 ? 'Tủ điện khu chung' : `Tủ điện Hố ${hole}`);
    setFormNote('');
    setFormError(null);
    setPoleModalOpen(true);
  };

  const openEditPoleModal = (pole: LightingPole) => {
    setEditingPole(pole);
    setFormHole(pole.holeNumber);
    setFormCode(pole.code);
    setFormZone(pole.zone || 'Fairway');
    setFormLampCount(pole.lampCount);
    setFormLampSpecs(pole.lampSpecs || '');
    setFormCabinet(pole.cabinetName || '');
    setFormNote(pole.note || '');
    setFormError(null);
    setPoleModalOpen(true);
  };

  const handleSavePole = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeAssetCode(formCode);
    if (!cleanCode) {
      setFormError('Vui lòng nhập Mã trụ đèn (VD: D3-T1).');
      return;
    }
    const dup = poles.find(
      (p) => normalizeAssetCode(p.code) === cleanCode && p.id !== editingPole?.id
    );
    if (dup) {
      setFormError(`Mã trụ "${cleanCode}" đã tồn tại trên sân ${asset.code}.`);
      return;
    }
    const safeCount = Math.max(1, Math.min(36, Number(formLampCount) || 1));
    const nextPole: LightingPole = {
      id: editingPole?.id || `pole-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: cleanCode,
      holeNumber: formHole,
      zone: formZone.trim() || 'Fairway',
      lampCount: safeCount,
      lampSpecs: formLampSpecs.trim() || undefined,
      cabinetName: formCabinet.trim() || undefined,
      lampStatuses: syncPoleLampStatuses(safeCount, editingPole?.lampStatuses),
      note: formNote.trim() || undefined,
    };

    const nextList = editingPole
      ? poles.map((p) => (p.id === editingPole.id ? nextPole : p))
      : [...poles, nextPole];
    nextList.sort((a, b) => {
      if (a.holeNumber !== b.holeNumber) return a.holeNumber - b.holeNumber;
      return a.code.localeCompare(b.code, undefined, { numeric: true });
    });
    onUpdatePoles(nextList);
    setPoleModalOpen(false);
  };

  const handleQuickCreate9Holes = () => {
    const prefix = asset.code.slice(0, 1).toUpperCase();
    const samplePoles: LightingPole[] = [];
    for (let h = 1; h <= 9; h++) {
      samplePoles.push(
        {
          id: `pole-${prefix.toLowerCase()}${h}-t1-${Date.now()}`,
          code: `${prefix}${h}-T1`,
          holeNumber: h,
          zone: 'Tee-box',
          lampCount: 4,
          lampSpecs: asset.customSpecs?.lampStandard || 'LED 1000W',
          cabinetName: `Tủ điện Hố ${h}`,
          lampStatuses: syncPoleLampStatuses(4),
        },
        {
          id: `pole-${prefix.toLowerCase()}${h}-t2-${Date.now() + h}`,
          code: `${prefix}${h}-T2`,
          holeNumber: h,
          zone: 'Fairway',
          lampCount: 8,
          lampSpecs: asset.customSpecs?.lampStandard || 'LED 1000W',
          cabinetName: `Tủ điện Hố ${h}`,
          lampStatuses: syncPoleLampStatuses(8),
        },
        {
          id: `pole-${prefix.toLowerCase()}${h}-t3-${Date.now() + h + 10}`,
          code: `${prefix}${h}-T3`,
          holeNumber: h,
          zone: 'Green',
          lampCount: 6,
          lampSpecs: asset.customSpecs?.lampStandard || 'LED 1000W',
          cabinetName: `Tủ điện Hố ${h}`,
          lampStatuses: syncPoleLampStatuses(6),
        }
      );
    }
    onUpdatePoles(samplePoles);
  };

  const handleCycleLampStatus = (pole: LightingPole, lampIdx: number) => {
    const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
    const curr = statuses[lampIdx];
    const next: LightingLampStatus =
      curr === 'OK' ? 'BROKEN' : curr === 'BROKEN' ? 'DIM' : 'OK';
    statuses[lampIdx] = next;
    const nextPoles = poles.map((p) => (p.id === pole.id ? { ...p, lampStatuses: statuses } : p));
    onUpdatePoles(nextPoles);
  };

  const handleImportPolesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { poles: imported, warnings } = await parseLightingPolesExcelImport(file);
      if (imported.length === 0) {
        setImportNotice(warnings[0] || 'Không đọc được trụ đèn nào từ file Excel.');
        return;
      }
      const existingByCode = new Map(poles.map((p) => [normalizeAssetCode(p.code), p]));
      for (const p of imported) {
        const prev = existingByCode.get(normalizeAssetCode(p.code));
        if (prev) {
          existingByCode.set(normalizeAssetCode(p.code), {
            ...p,
            id: prev.id,
            lampStatuses: syncPoleLampStatuses(p.lampCount, prev.lampStatuses),
          });
        } else {
          existingByCode.set(normalizeAssetCode(p.code), p);
        }
      }
      const merged = Array.from(existingByCode.values()).sort((a, b) =>
        a.holeNumber !== b.holeNumber
          ? a.holeNumber - b.holeNumber
          : a.code.localeCompare(b.code, undefined, { numeric: true })
      );
      onUpdatePoles(merged);
      setImportNotice(
        `Đã nhập thành công ${imported.length} trụ đèn vào sân ${asset.code}.${
          warnings.length > 0 ? ` (${warnings.length} dòng cảnh báo)` : ''
        }`
      );
    } catch (err: any) {
      setImportNotice(`Lỗi đọc file Excel: ${err?.message || 'Không hợp lệ'}`);
    }
  };

  const visiblePoles = useMemo(() => {
    return poles.filter((p) => {
      if (holeFilter !== 'ALL' && p.holeNumber !== holeFilter) return false;
      if (onlyIssues) {
        const sts = syncPoleLampStatuses(p.lampCount, p.lampStatuses);
        if (!sts.some((s) => s !== 'OK')) return false;
      }
      return true;
    });
  }, [poles, holeFilter, onlyIssues]);

  const holesToShow = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

  return (
    <div className="bg-white rounded-2xl border border-amber-200/90 shadow-xs p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Lightbulb className="w-5 h-5 text-amber-500 shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Sơ Đồ Trụ Đèn &amp; Từng Bóng Đèn — {asset.name}
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
              {stats.totalPoles} trụ • {stats.totalLamps} bóng
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Chạm trực tiếp vào số bóng trên trụ để đổi trạng thái (<strong className="text-emerald-700">Xanh: Sáng</strong> → <strong className="text-rose-700">Đỏ: Hư</strong> → <strong className="text-amber-700">Cam: Chập chờn</strong>), hoặc bấm ghi sửa chữa cho riêng trụ đó.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddPoleModal()}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm trụ đèn</span>
          </button>
          <label className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>Nhập Excel trụ</span>
            <input
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={handleImportPolesFile}
            />
          </label>
          <button
            type="button"
            onClick={() => downloadLightingPolesExcelTemplate(asset.code)}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Tải file Excel mẫu khai báo danh sách trụ đèn"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Mẫu Excel trụ</span>
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs font-semibold text-blue-900 flex items-center justify-between gap-2">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-blue-600 hover:text-blue-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tóm tắt số bóng sáng/hư + Bộ lọc chỉ xem trụ hỏng */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <p className="text-[11px] font-bold text-emerald-800">Bóng đang sáng</p>
          <p className="text-lg font-extrabold text-emerald-950 tabular-nums mt-0.5">
            {stats.okLamps} <span className="text-xs font-semibold text-emerald-700">/ {stats.totalLamps}</span>
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3">
          <p className="text-[11px] font-bold text-rose-800">Bóng đang hư / cháy</p>
          <p className="text-lg font-extrabold text-rose-900 tabular-nums mt-0.5">{stats.brokenLamps}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
          <p className="text-[11px] font-bold text-amber-800">Bóng chập chờn</p>
          <p className="text-lg font-extrabold text-amber-900 tabular-nums mt-0.5">{stats.dimLamps}</p>
        </div>
        <button
          type="button"
          onClick={() => setOnlyIssues((v) => !v)}
          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
            onlyIssues
              ? 'bg-rose-600 border-rose-700 text-white shadow-sm'
              : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold ${onlyIssues ? 'text-rose-100' : 'text-slate-600'}`}>
              Lọc trụ cần xe nâng
            </span>
            <Filter className="w-3.5 h-3.5" />
          </div>
          <p className="text-sm font-extrabold mt-1">
            {onlyIssues ? `Đang lọc (${stats.polesWithIssues} trụ hư)` : `${stats.polesWithIssues} trụ có vấn đề`}
          </p>
        </button>
      </div>

      {/* Nếu chưa khai báo trụ nào -> cho nút tạo nhanh 9 hố mẫu */}
      {poles.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-6 text-center space-y-3">
          <p className="text-sm font-extrabold text-slate-900">
            Chưa khai báo danh sách trụ đèn cho {asset.name}
          </p>
          <p className="text-xs text-slate-600 max-w-lg mx-auto">
            Bạn có thể bấm <strong>Thêm trụ đèn</strong> từng trụ theo số bóng thực tế, nhập hàng loạt bằng file <strong>Excel mẫu</strong>, hoặc tạo nhanh <strong>khung 9 Hố mẫu</strong> (mỗi hố 3 trụ: Tee 4 bóng, Fairway 8 bóng, Green 6 bóng) rồi sửa lại cho khớp thực tế.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleQuickCreate9Holes}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              <span>Tạo nhanh khung 9 Hố mẫu (27 trụ)</span>
            </button>
            <button
              type="button"
              onClick={() => openAddPoleModal(1)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tự thêm từng trụ</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Thanh chọn 9 Hố */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHoleFilter('ALL')}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                holeFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ({poles.length})
            </button>
            {holesToShow.map((h) => {
              const holeStat = stats.byHole[h];
              if (!holeStat && h === 0) return null;
              const issuesInHole = (holeStat?.brokenLamps || 0) + (holeStat?.dimLamps || 0);
              const active = holeFilter === h;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHoleFilter(h)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : issuesInHole > 0
                        ? 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{h === 0 ? 'Khu chung' : `Hố ${h}`}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold ${
                      active
                        ? 'bg-white/20 text-white'
                        : issuesInHole > 0
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {issuesInHole > 0 ? `${issuesInHole} hư` : holeStat?.poles || 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Lưới các Thẻ Trụ đèn */}
          {visiblePoles.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              Không có trụ đèn nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visiblePoles.map((pole) => {
                const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
                const brokenLamps = statuses
                  .map((st, i) => (st === 'BROKEN' || st === 'DIM' ? i + 1 : 0))
                  .filter(Boolean);
                const poleRepairCount = repairLogs.filter(
                  (l) => l.poleId === pole.id || normalizeAssetCode(l.poleCode) === normalizeAssetCode(pole.code)
                ).length;
                const isSelectedForFilter = selectedPoleId === pole.id;

                return (
                  <div
                    key={pole.id}
                    className={`rounded-2xl border p-3.5 space-y-3 transition-all ${
                      isSelectedForFilter
                        ? 'border-blue-500 ring-2 ring-blue-100 bg-blue-50/20'
                        : brokenLamps.length > 0
                          ? 'border-rose-300 bg-rose-50/30'
                          : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    {/* Header Trụ */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold">
                            {pole.code}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold">
                            {pole.holeNumber === 0 ? 'Khu chung' : `Hố ${pole.holeNumber}`} • {pole.zone}
                          </span>
                          <span className="text-[11px] font-bold text-slate-600">
                            {pole.lampCount} bóng
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 truncate">
                          {[pole.lampSpecs, pole.cabinetName].filter(Boolean).join(' • ') || 'Chưa ghi tủ điện/loại bóng'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditPoleModal(pole)}
                          className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer"
                          title="Sửa thông tin trụ"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Xóa trụ đèn "${pole.code}"?`)) {
                              if (selectedPoleId === pole.id) onSelectPoleFilter(null);
                              onUpdatePoles(poles.filter((p) => p.id !== pole.id));
                            }
                          }}
                          className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                          title="Xóa trụ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Dãy ô tròn từng vị trí bóng đèn (#1..#N) */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="font-bold text-slate-600">
                          Vị trí bóng trên trụ (bấm vào bóng để báo hư / sáng):
                        </span>
                        {brokenLamps.length > 0 ? (
                          <span className="font-extrabold text-rose-700 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Hư bóng {brokenLamps.map((n) => `#${n}`).join(', ')}
                          </span>
                        ) : (
                          <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Sáng đủ {pole.lampCount}/{pole.lampCount}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {statuses.map((st, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleCycleLampStatus(pole, idx)}
                            title={`Bóng #${idx + 1}: ${LAMP_STATUS_STYLE[st].label} (Bấm để đổi trạng thái)`}
                            className={`min-h-[40px] min-w-[40px] px-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${LAMP_STATUS_STYLE[st].pill} ${LAMP_STATUS_STYLE[st].ring}`}
                          >
                            #{idx + 1}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Thanh thao tác nhanh của trụ */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectPoleFilter(isSelectedForFilter ? null : pole.id)
                        }
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          isSelectedForFilter
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700'
                        }`}
                      >
                        {isSelectedForFilter
                          ? `Đang lọc lịch sử trụ (${poleRepairCount})`
                          : `Xem lịch sử trụ (${poleRepairCount})`}
                      </button>

                      <div className="flex items-center gap-1.5">
                        {onCreateRepairTaskForPole && brokenLamps.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onCreateRepairTaskForPole(pole, brokenLamps)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Send className="w-3 h-3" />
                            <span>Giao việc sửa</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenLogRepairForPole(pole, brokenLamps)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Ghi sửa trụ này</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal Thêm / Sửa Trụ Đèn */}
      {poleModalOpen && (
        <div
          onClick={() => setPoleModalOpen(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h4 className="font-extrabold text-base text-slate-900">
                {editingPole ? `Chỉnh sửa Trụ ${editingPole.code}` : `Thêm Trụ Đèn — ${asset.name}`}
              </h4>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setPoleModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePole} className="p-5 overflow-y-auto space-y-4 text-sm">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pole-hole" className="block text-xs font-bold text-slate-700 mb-1">
                    Hố số *
                  </label>
                  <select
                    id="pole-hole"
                    value={formHole}
                    onChange={(e) => setFormHole(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => (
                      <option key={h} value={h}>
                        Hố {h}
                      </option>
                    ))}
                    <option value={0}>Khu chung / Đường xe điện</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pole-code" className="block text-xs font-bold text-slate-700 mb-1">
                    Mã trụ đèn *
                  </label>
                  <input
                    id="pole-code"
                    type="text"
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="VD: D3-T2"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono font-bold uppercase outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pole-zone" className="block text-xs font-bold text-slate-700 mb-1">
                    Vị trí trên hố
                  </label>
                  <select
                    id="pole-zone"
                    value={formZone}
                    onChange={(e) => setFormZone(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {LIGHTING_POLE_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pole-lamps" className="block text-xs font-bold text-slate-700 mb-1">
                    Số lượng bóng trên trụ *
                  </label>
                  <input
                    id="pole-lamps"
                    type="number"
                    min={1}
                    max={36}
                    required
                    value={formLampCount}
                    onChange={(e) => setFormLampCount(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-extrabold outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pole-specs" className="block text-xs font-bold text-slate-700 mb-1">
                  Loại bóng &amp; Driver
                </label>
                <input
                  id="pole-specs"
                  type="text"
                  value={formLampSpecs}
                  onChange={(e) => setFormLampSpecs(e.target.value)}
                  placeholder="VD: LED 1000W — Driver MeanWell"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label htmlFor="pole-cabinet" className="block text-xs font-bold text-slate-700 mb-1">
                  Tủ điện / CB cấp nguồn
                </label>
                <input
                  id="pole-cabinet"
                  type="text"
                  value={formCabinet}
                  onChange={(e) => setFormCabinet(e.target.value)}
                  placeholder="VD: Tủ điện Hố 3 - CB2"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label htmlFor="pole-note" className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú trụ
                </label>
                <input
                  id="pole-note"
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="VD: Trụ cao 18m, cần xe nâng cắt kéo..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPoleModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  {editingPole ? 'Lưu thay đổi Trụ' : 'Thêm Trụ Đèn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
