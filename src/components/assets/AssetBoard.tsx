'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Package,
  Plus,
  Wrench,
  FileText,
  Printer,
  QrCode,
  Pencil,
  Trash2,
  Upload,
  Download,
  BarChart3,
  List,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Send,
  ShieldCheck,
  X,
  Grid3X3,
  Sparkles,
  Receipt,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type {
  Asset,
  AssetBranch,
  AssetDisposalStatus,
  AssetOperatingStatus,
  AssetRepairLog,
  Attachment,
  LightingPole,
  Task,
} from '@/types';
import {
  ASSET_BRANCH_LIST,
  ASSET_BRANCH_META,
  DISPOSAL_STATUS_META,
  OPERATING_STATUS_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  findAssetByExactQuery,
  formatLightingSubLocation,
  formatVnd,
  getDepreciationInfo,
  normalizeAssetCode,
  summarizeAssetRepairHistory,
  summarizeLightingCourse,
} from '@/utils/assetHelper';
import {
  exportAssetProfileDocument,
  exportAssetsAndLogsToExcel,
} from '@/utils/assetExportHelper';
import { formatVnDateShort } from '@/utils/eventHelper';
import { LightingPoleMap } from './LightingPoleMap';
import {
  AssetFormModal,
  AssetImportModal,
  AssetQrModal,
  RepairLogModal,
} from './AssetModals';

interface AssetBoardProps {
  initialAssetCode?: string | null;
  onConsumeInitialAssetCode?: () => void;
  onOpenReviewModal: (task: Task) => void;
  onOpenCreateAssetTask: (params: {
    assetId: string;
    assetCode: string;
    assetName: string;
    initialTitle: string;
    initialDescription: string;
  }) => void;
}

export function AssetBoard({
  initialAssetCode,
  onConsumeInitialAssetCode,
  onOpenReviewModal,
  onOpenCreateAssetTask,
}: AssetBoardProps) {
  const {
    users,
    tasks,
    assets,
    assetRepairLogs,
    saveAsset,
    bulkImportAssets,
    deleteAsset,
    updateAssetLightingPoles,
    saveAssetRepairLog,
    deleteAssetRepairLog,
  } = useApp();

  const staffUsers = useMemo(() => users.filter((u) => u.role !== 'ADMIN'), [users]);

  const [subTab, setSubTab] = useState<'LOOKUP' | 'DIRECTORY' | 'DASHBOARD'>('LOOKUP');
  const [lookupInput, setLookupInput] = useState('');
  const [lookupNotFound, setLookupNotFound] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(() => assets[0]?.id || null);
  const [selectedPoleFilterId, setSelectedPoleFilterId] = useState<string | null>(null);

  // Directory filters
  const [branchFilter, setBranchFilter] = useState<AssetBranch | 'ALL'>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [depFilter, setDepFilter] = useState<'ALL' | 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN'>('ALL');
  const [opFilter, setOpFilter] = useState<AssetOperatingStatus | 'ALL'>('ALL');
  const [disposalFilter, setDisposalFilter] = useState<AssetDisposalStatus | 'ALL'>('ALL');
  const [dirSearch, setDirSearch] = useState('');
  const [drGridMode, setDrGridMode] = useState(true);

  // Modals
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<AssetRepairLog | null>(null);
  const [prefillPole, setPrefillPole] = useState<LightingPole | null>(null);
  const [prefillLamps, setPrefillLamps] = useState<number[]>([]);
  const [prefillFromTask, setPrefillFromTask] = useState<{
    linkedTaskId: string;
    date: string;
    issueDescription: string;
    repairAction: string;
    performedByIds: string[];
    performedByNames: string[];
    attachments?: Attachment[];
  } | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3200);
  };

  // Mở trực tiếp qua ?assetCode=... (quét QR)
  useEffect(() => {
    if (!initialAssetCode || assets.length === 0) return;
    const hit = findAssetByExactQuery(initialAssetCode, assets, assetRepairLogs);
    if (hit) {
      setSelectedAssetId(hit.asset.id);
      setSelectedPoleFilterId(hit.matchedPole?.id || null);
      setLookupInput(initialAssetCode);
      setSubTab('LOOKUP');
      setLookupNotFound(null);
    }
    onConsumeInitialAssetCode?.();
  }, [initialAssetCode, assets, assetRepairLogs, onConsumeInitialAssetCode]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) || assets[0] || null,
    [assets, selectedAssetId]
  );

  // Gợi ý nhanh khi gõ vào thanh tra cứu
  const lookupSuggestions = useMemo(() => {
    const q = lookupInput.trim().toLowerCase();
    if (!q) return [];
    const exact = findAssetByExactQuery(lookupInput, assets, assetRepairLogs);
    const list: Array<{ asset: Asset; hint: string; pole?: LightingPole }> = [];
    if (exact) {
      const hint =
        exact.matchedBy === 'POLE_CODE' && exact.matchedPole
          ? `Khớp Trụ đèn ${exact.matchedPole.code}`
          : exact.matchedBy === 'FIXED_ASSET_CODE'
            ? `Khớp Mã TS ${exact.asset.fixedAssetCode}`
            : exact.matchedBy === 'PXK_CODE'
              ? `Khớp Phiếu Xuất VT / YC`
              : `Khớp Mã QL`;
      list.push({ asset: exact.asset, hint, pole: exact.matchedPole });
    }
    for (const a of assets) {
      if (list.length >= 8) break;
      if (list.some((x) => x.asset.id === a.id)) continue;
      const hay = `${a.code} ${a.fixedAssetCode || ''} ${a.name} ${a.location} ${a.brand || ''} ${a.model || ''}`.toLowerCase();
      if (hay.includes(q)) {
        list.push({ asset: a, hint: `${ASSET_BRANCH_META[a.branch].shortLabel} • ${a.location}` });
      }
    }
    return list;
  }, [lookupInput, assets, assetRepairLogs]);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim();
    if (!q) return;
    const exact = findAssetByExactQuery(q, assets, assetRepairLogs);
    if (exact) {
      setSelectedAssetId(exact.asset.id);
      setSelectedPoleFilterId(exact.matchedPole?.id || null);
      setSubTab('LOOKUP');
      setLookupNotFound(null);
      return;
    }
    if (lookupSuggestions.length > 0) {
      const first = lookupSuggestions[0];
      setSelectedAssetId(first.asset.id);
      setSelectedPoleFilterId(first.pole?.id || null);
      setSubTab('LOOKUP');
      setLookupNotFound(null);
      return;
    }
    setLookupNotFound(`Không tìm thấy thiết bị, trụ đèn hoặc phiếu xuất kho nào khớp với "${q}".`);
  };

  // Nhật ký sửa chữa của thiết bị đang xem
  const selectedAssetLogs = useMemo(() => {
    if (!selectedAsset) return [];
    return assetRepairLogs
      .filter((l) => l.assetId === selectedAsset.id)
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [assetRepairLogs, selectedAsset]);

  const filteredSelectedLogs = useMemo(() => {
    if (!selectedPoleFilterId) return selectedAssetLogs;
    const pole = (selectedAsset?.lightingPoles || []).find((p) => p.id === selectedPoleFilterId);
    return selectedAssetLogs.filter(
      (l) =>
        l.poleId === selectedPoleFilterId ||
        (pole && normalizeAssetCode(l.poleCode) === normalizeAssetCode(pole.code))
    );
  }, [selectedAssetLogs, selectedPoleFilterId, selectedAsset]);

  const selectedSummary = useMemo(
    () => summarizeAssetRepairHistory(filteredSelectedLogs),
    [filteredSelectedLogs]
  );

  const linkedTasks = useMemo(() => {
    if (!selectedAsset) return [];
    return tasks.filter(
      (t) =>
        t.assetId === selectedAsset.id ||
        (t.assetCode && normalizeAssetCode(t.assetCode) === normalizeAssetCode(selectedAsset.code))
    );
  }, [tasks, selectedAsset]);

  // Danh sách vị trí duy nhất cho bộ lọc Danh mục
  const allLocations = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => {
      if (a.location?.trim()) set.add(a.location.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [assets]);

  const filteredDirectoryAssets = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return assets.filter((a) => {
      if (branchFilter !== 'ALL' && a.branch !== branchFilter) return false;
      if (locationFilter !== 'ALL' && a.location !== locationFilter) return false;
      if (opFilter !== 'ALL' && a.operatingStatus !== opFilter) return false;
      if (disposalFilter !== 'ALL' && a.disposalStatus !== disposalFilter) return false;
      if (depFilter !== 'ALL' && getDepreciationInfo(a.depreciationEndDate).state !== depFilter) {
        return false;
      }
      if (q) {
        const hay = `${a.code} ${a.fixedAssetCode || ''} ${a.name} ${a.brand || ''} ${a.model || ''} ${a.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, branchFilter, locationFilter, opFilter, disposalFilter, depFilter, dirSearch]);

  // Dashboard Stats (100% thực tế, không bao giờ đếm dòng trống!)
  const dashboardStats = useMemo(() => {
    const total = assets.length;
    const activeUse = assets.filter((a) => a.disposalStatus === 'ACTIVE').length;
    const disposedOrPending = assets.filter((a) => a.disposalStatus !== 'ACTIVE').length;
    const needsRepair = assets.filter(
      (a) => a.operatingStatus === 'BROKEN' || a.operatingStatus === 'UNDER_REPAIR'
    ).length;
    const expiredDep = assets.filter((a) => getDepreciationInfo(a.depreciationEndDate).state === 'EXPIRED').length;
    const expiringDep = assets.filter((a) => getDepreciationInfo(a.depreciationEndDate).state === 'EXPIRING_SOON').length;
    const totalRepairs = assetRepairLogs.length;
    const totalRepairCost = assetRepairLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0);

    const byBranch = ASSET_BRANCH_LIST.map((b) => {
      const list = assets.filter((a) => a.branch === b.id);
      const ids = new Set(list.map((x) => x.id));
      const bLogs = assetRepairLogs.filter((l) => ids.has(l.assetId));
      return {
        branch: b,
        count: list.length,
        repairs: bLogs.length,
        cost: bLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0),
      };
    }).filter((x) => x.count > 0);

    const locMap = new Map<string, { location: string; count: number; repairs: number; cost: number }>();
    assets.forEach((a) => {
      const loc = a.location || 'Chưa phân bổ';
      if (!locMap.has(loc)) locMap.set(loc, { location: loc, count: 0, repairs: 0, cost: 0 });
      const entry = locMap.get(loc)!;
      entry.count++;
    });
    assetRepairLogs.forEach((l) => {
      const a = assets.find((x) => x.id === l.assetId);
      const loc = a?.location || 'Chưa phân bổ';
      if (!locMap.has(loc)) locMap.set(loc, { location: loc, count: 0, repairs: 0, cost: 0 });
      const entry = locMap.get(loc)!;
      entry.repairs++;
      entry.cost += Number(l.cost) || 0;
    });
    const byLocation = Array.from(locMap.values()).sort((a, b) => b.count - a.count);

    const topProblemAssets = assets
      .map((a) => {
        const logs = assetRepairLogs.filter((l) => l.assetId === a.id);
        return {
          asset: a,
          repairs: logs.length,
          cost: logs.reduce((s, l) => s + (Number(l.cost) || 0), 0),
        };
      })
      .filter((x) => x.repairs > 0)
      .sort((a, b) => (b.cost !== a.cost ? b.cost - a.cost : b.repairs - a.repairs))
      .slice(0, 10);

    return {
      total,
      activeUse,
      disposedOrPending,
      needsRepair,
      expiredDep,
      expiringDep,
      totalRepairs,
      totalRepairCost,
      byBranch,
      byLocation,
      topProblemAssets,
    };
  }, [assets, assetRepairLogs]);

  const openRepairModalForAsset = (
    pole: LightingPole | null = null,
    lamps: number[] = [],
    logToEdit: AssetRepairLog | null = null
  ) => {
    setEditingLog(logToEdit);
    setPrefillPole(pole);
    setPrefillLamps(lamps);
    setPrefillFromTask(null);
    setRepairModalOpen(true);
  };

  const handleConvertApprovedTaskToRepairLog = (task: Task) => {
    if (!selectedAsset) return;
    const latestReport = task.reports?.[task.reports.length - 1];
    setEditingLog(null);
    setPrefillPole(null);
    setPrefillLamps([]);
    setPrefillFromTask({
      linkedTaskId: task.id,
      date: (latestReport?.submittedAt || task.dueDate || new Date().toISOString()).slice(0, 10),
      issueDescription: task.title,
      repairAction: latestReport?.summary || task.description || task.title,
      performedByIds: task.assignedTo || [],
      performedByNames: task.assignedToNames || [],
      attachments: latestReport?.attachments || [],
    });
    setRepairModalOpen(true);
  };

  const selectedBranchMeta = selectedAsset ? ASSET_BRANCH_META[selectedAsset.branch] : null;
  const selectedDep = selectedAsset ? getDepreciationInfo(selectedAsset.depreciationEndDate) : null;
  const selectedPoleFilterObj =
    selectedAsset && selectedPoleFilterId
      ? (selectedAsset.lightingPoles || []).find((p) => p.id === selectedPoleFilterId) || null
      : null;

  return (
    <div className="space-y-5">
      {/* Banner thử nghiệm chỉ Admin */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white p-4 sm:p-5 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" />
                Chế độ Admin — Đang hoàn thiện danh mục
              </span>
              <span className="text-[11px] text-blue-200 font-semibold">
                {assets.length} thiết bị • {assetRepairLogs.length} lượt sửa chữa
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
              Quản Lý Tài Sản &amp; Truy Xuất Lịch Sử Sửa Chữa
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingAsset(null);
                setAssetModalOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm tài sản</span>
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import Excel</span>
            </button>
            <button
              type="button"
              onClick={() => exportAssetsAndLogsToExcel(assets, assetRepairLogs)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Xuất Excel</span>
            </button>
          </div>
        </div>

        {/* THANH TRA CỨU TỨC THÌ BẰNG MÃ SỐ */}
        <div className="relative">
          <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="asset-hero-lookup" className="sr-only">
                Nhập mã quản lý thiết bị, mã tài sản, mã trụ đèn hoặc số PXK
              </label>
              <input
                id="asset-hero-lookup"
                type="text"
                value={lookupInput}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupNotFound) setLookupNotFound(null);
                }}
                placeholder="Nhập Mã số (VD: FB004, 130-1171, DR01, DESERT, D3-T2, PXK-045) hoặc tên thiết bị..."
                className="w-full min-h-[48px] pl-11 pr-10 py-3 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-sm font-semibold outline-none focus:ring-2 focus:ring-blue-400 shadow-sm"
              />
              {lookupInput && (
                <button
                  type="button"
                  aria-label="Xóa ô tìm kiếm"
                  onClick={() => {
                    setLookupInput('');
                    setLookupNotFound(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold cursor-pointer shadow-sm transition-colors shrink-0"
            >
              Tra cứu ngay
            </button>
          </form>

          {/* Gợi ý tức thì khi đang gõ */}
          {lookupInput.trim() && lookupSuggestions.length > 0 && (
            <div className="mt-2 bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-xl overflow-hidden divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {lookupSuggestions.map((sug) => (
                <button
                  key={`${sug.asset.id}-${sug.pole?.id || ''}`}
                  type="button"
                  onClick={() => {
                    setSelectedAssetId(sug.asset.id);
                    setSelectedPoleFilterId(sug.pole?.id || null);
                    setSubTab('LOOKUP');
                    setLookupInput('');
                    setLookupNotFound(null);
                  }}
                  className="w-full px-4 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-extrabold">
                        {sug.asset.code}
                      </span>
                      {sug.asset.fixedAssetCode && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] font-bold">
                          TS: {sug.asset.fixedAssetCode}
                        </span>
                      )}
                      <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {sug.asset.name}
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                    {sug.hint}
                  </span>
                </button>
              ))}
            </div>
          )}

          {lookupNotFound && (
            <div className="mt-2 rounded-xl bg-rose-500/20 border border-rose-300/40 px-3.5 py-2 text-xs font-bold text-rose-100">
              {lookupNotFound}
            </div>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-900 flex items-center justify-between">
          <span>✓ {toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 Tab con */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 p-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('LOOKUP')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'LOOKUP'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Hồ sơ chi tiết {selectedAsset ? `(${selectedAsset.code})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('DIRECTORY')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'DIRECTORY'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <List className="w-4 h-4" />
            <span>Danh mục tổng hợp ({assets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('DASHBOARD')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'DASHBOARD'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Dashboard thống kê</span>
          </button>
        </div>

        {/* Lối tắt nhanh sang 3 sân đèn & vài mã mẫu */}
        <div className="hidden lg:flex items-center gap-1.5 text-[11px]">
          <span className="text-slate-400 font-semibold">Mở nhanh:</span>
          {['FB004', 'DR01', 'PALM', 'DESERT', 'LOTUS'].map((quickCode) => {
            const target = assets.find((a) => normalizeAssetCode(a.code) === quickCode);
            if (!target) return null;
            return (
              <button
                key={quickCode}
                type="button"
                onClick={() => {
                  setSelectedAssetId(target.id);
                  setSelectedPoleFilterId(null);
                  setSubTab('LOOKUP');
                }}
                className={`px-2 py-1 rounded-lg font-mono font-bold border cursor-pointer transition-colors ${
                  selectedAsset?.id === target.id && subTab === 'LOOKUP'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {quickCode}
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== TAB 1: HỒ SƠ CHI TIẾT THIẾT BỊ ==================== */}
      {subTab === 'LOOKUP' && selectedAsset && selectedBranchMeta && selectedDep && (
        <div className="space-y-4">
          {/* Header Hồ sơ Thiết bị */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                {selectedAsset.photoUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewPhotoUrl(selectedAsset.photoUrl!)}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-slate-200 hover:border-blue-500 shrink-0 cursor-pointer"
                  >
                    <img
                      src={selectedAsset.photoUrl}
                      alt={selectedAsset.name}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                    <Package className="w-7 h-7" />
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-sm font-black tracking-wide">
                      {selectedAsset.code}
                    </span>
                    {selectedAsset.fixedAssetCode && (
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 font-mono text-xs font-bold">
                        Mã TS: {selectedAsset.fixedAssetCode}
                      </span>
                    )}
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${selectedBranchMeta.badgeClass}`}>
                      {selectedBranchMeta.shortLabel}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${OPERATING_STATUS_META[selectedAsset.operatingStatus].badge}`}>
                      {OPERATING_STATUS_META[selectedAsset.operatingStatus].label}
                    </span>
                    {selectedAsset.disposalStatus !== 'ACTIVE' && (
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${DISPOSAL_STATUS_META[selectedAsset.disposalStatus].badge}`}>
                        {DISPOSAL_STATUS_META[selectedAsset.disposalStatus].label}
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                    {selectedAsset.name}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      {selectedAsset.location}
                    </span>
                    {selectedAsset.brand && (
                      <span>
                        Hãng: <strong className="text-slate-800">{selectedAsset.brand}</strong>
                      </span>
                    )}
                    {selectedAsset.model && (
                      <span>
                        Model: <strong className="text-slate-800 font-mono">{selectedAsset.model}</strong>
                      </span>
                    )}
                    {selectedAsset.powerWatt && (
                      <span>
                        Công suất: <strong className="text-slate-800">{selectedAsset.powerWatt} W</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Thanh công cụ thao tác nhanh */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openRepairModalForAsset()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                >
                  <Wrench className="w-4 h-4" />
                  <span>Ghi sửa chữa</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCreateAssetTask({
                      assetId: selectedAsset.id,
                      assetCode: selectedAsset.code,
                      assetName: selectedAsset.name,
                      initialTitle: `[Sửa thiết bị ${selectedAsset.code}] ${selectedAsset.name}`,
                      initialDescription: `📍 Vị trí: ${selectedAsset.location}\n🔧 Mã quản lý: ${selectedAsset.code}${selectedAsset.fixedAssetCode ? ` | Mã TS: ${selectedAsset.fixedAssetCode}` : ''}\n📋 Nội dung cần kiểm tra / sửa chữa:`,
                    })
                  }
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Tạo việc sửa</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportAssetProfileDocument(
                      selectedAsset,
                      filteredSelectedLogs,
                      'PRINT',
                      selectedPoleFilterObj ? `Trụ ${selectedPoleFilterObj.code}` : undefined
                    )
                  }
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="In hoặc Lưu PDF chuẩn A4"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportAssetProfileDocument(
                      selectedAsset,
                      filteredSelectedLogs,
                      'WORD',
                      selectedPoleFilterObj ? `Trụ ${selectedPoleFilterObj.code}` : undefined
                    )
                  }
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Tải file Word (.doc) chuẩn A4"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Xuất Word</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrAsset(selectedAsset)}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Xem & In tem QR dán lên thiết bị"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAsset(selectedAsset);
                    setAssetModalOpen(true);
                  }}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-amber-500 text-slate-700 hover:text-white cursor-pointer transition-colors"
                  title="Chỉnh sửa thông tin tài sản"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        `Xóa thiết bị "${selectedAsset.code} - ${selectedAsset.name}" cùng toàn bộ nhật ký sửa chữa của nó?`
                      )
                    ) {
                      deleteAsset(selectedAsset.id);
                      setSelectedAssetId(null);
                      showToast(`Đã xóa thiết bị ${selectedAsset.code}.`);
                    }
                  }}
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white cursor-pointer transition-colors"
                  title="Xóa thiết bị"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 6 Thẻ Thống kê Bảo trì (đúng như Sheet 1 của file mẫu) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] font-bold text-slate-500">Tổng số lần sửa</p>
                <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {selectedSummary.totalRepairs}
                </p>
              </div>
              <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-3">
                <p className="text-[11px] font-bold text-blue-800">Tổng chi phí sửa</p>
                <p className="text-sm sm:text-base font-extrabold text-blue-950 tabular-nums mt-0.5 truncate">
                  {formatVnd(selectedSummary.totalCost)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] font-bold text-slate-500">Chi phí TB / lần</p>
                <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
                  {formatVnd(selectedSummary.avgCost)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] font-bold text-slate-500">Lần sửa gần nhất</p>
                <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {selectedSummary.lastRepairDate ? formatVnDateShort(selectedSummary.lastRepairDate) : 'Chưa có'}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3">
                <p className="text-[11px] font-bold text-amber-800">Ca đang xử lý / chờ</p>
                <p className="text-lg font-extrabold text-amber-950 tabular-nums mt-0.5">
                  {selectedSummary.openRepairs}
                </p>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  selectedSummary.isHighFrequencyFailure
                    ? 'bg-rose-50 border-rose-300'
                    : 'bg-emerald-50/60 border-emerald-200'
                }`}
              >
                <p
                  className={`text-[11px] font-bold ${
                    selectedSummary.isHighFrequencyFailure ? 'text-rose-800' : 'text-emerald-800'
                  }`}
                >
                  Tần suất 6 tháng
                </p>
                <p
                  className={`text-xs font-extrabold mt-1 ${
                    selectedSummary.isHighFrequencyFailure ? 'text-rose-900' : 'text-emerald-900'
                  }`}
                >
                  {selectedSummary.isHighFrequencyFailure
                    ? `⚠ Hỏng nhiều (${selectedSummary.recent6MonthRepairs} lần)`
                    : `Ổn định (${selectedSummary.recent6MonthRepairs} lần)`}
                </p>
              </div>
            </div>

            {/* Thông số Kỹ thuật theo Nhánh + Khấu hao & Thanh lý */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Khối Thông số Kỹ thuật */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2">
                <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                  Thông số kỹ thuật ({selectedBranchMeta.shortLabel})
                </h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Hãng / Thương hiệu</span>
                    <span className="font-bold text-slate-900">{selectedAsset.brand || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Model / Serial</span>
                    <span className="font-bold text-slate-900 font-mono">
                      {[selectedAsset.model, selectedAsset.serialNumber].filter(Boolean).join(' / ') || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Điện năng tiêu thụ (W)</span>
                    <span className="font-bold text-slate-900">{selectedAsset.powerWatt || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Khu vực lắp đặt</span>
                    <span className="font-bold text-slate-900">{selectedAsset.location}</span>
                  </div>
                  {selectedBranchMeta.specFields.map((f) => {
                    const val = selectedAsset.customSpecs?.[f.key];
                    if (!val) return null;
                    return (
                      <div key={f.key}>
                        <span className="text-indigo-700 block text-[11px] font-semibold">{f.label}</span>
                        <span className="font-bold text-slate-900">{val}</span>
                      </div>
                    );
                  })}
                </div>
                {selectedAsset.specs && (
                  <p className="text-xs text-slate-700 bg-white rounded-lg border border-slate-200 p-2 mt-1">
                    {selectedAsset.specs}
                  </p>
                )}
              </div>

              {/* Khối Kế toán, Khấu hao tự động & Thanh lý */}
              {(selectedBranchMeta.showAccountingByDefault ||
                selectedAsset.fixedAssetCode ||
                selectedAsset.startDate ||
                selectedAsset.depreciationEndDate ||
                selectedAsset.disposalStatus !== 'ACTIVE') ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                      Khấu hao &amp; Thanh lý (Kế toán)
                    </h4>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${selectedDep.badgeClass}`}>
                      {selectedDep.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Mã tài sản cố định</span>
                      <span className="font-bold text-slate-900 font-mono">
                        {selectedAsset.fixedAssetCode || 'Chưa cấp mã'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Tình trạng thanh lý</span>
                      <span className="font-bold text-slate-900">
                        {DISPOSAL_STATUS_META[selectedAsset.disposalStatus].label}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Ngày bắt đầu SD</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {selectedAsset.startDate ? formatVnDateShort(selectedAsset.startDate) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Ngày kết thúc khấu hao</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {selectedAsset.depreciationEndDate
                          ? formatVnDateShort(selectedAsset.depreciationEndDate)
                          : '—'}
                      </span>
                    </div>
                    {(selectedAsset.disposalDate || selectedAsset.disposalNote) && (
                      <div className="col-span-2">
                        <span className="text-slate-500 block text-[11px]">Chi tiết thanh lý</span>
                        <span className="font-bold text-rose-800">
                          {[
                            selectedAsset.disposalDate ? formatVnDateShort(selectedAsset.disposalDate) : '',
                            selectedAsset.disposalNote || '',
                          ]
                            .filter(Boolean)
                            .join(' — ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 flex flex-col justify-center text-xs text-slate-600 space-y-1">
                  <p className="font-bold text-slate-800">
                    Quản lý kỹ thuật theo phân nhánh {selectedBranchMeta.shortLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Thiết bị nhánh này không bắt buộc mã khấu hao kế toán riêng lẻ. Bạn vẫn có thể bấm nút <strong>Chỉnh sửa</strong> để bật phần Khấu hao / Thanh lý nếu cần.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* SƠ ĐỒ TRỤ ĐÈN & BÓNG ĐÈN (CHỈ HIỆN CHO NHÁNH CHIẾU SÁNG SÂN GOLF) */}
          {selectedAsset.branch === 'GOLF_LIGHTING' && (
            <LightingPoleMap
              asset={selectedAsset}
              repairLogs={selectedAssetLogs}
              selectedPoleId={selectedPoleFilterId}
              onSelectPoleFilter={setSelectedPoleFilterId}
              onUpdatePoles={(nextPoles) => {
                updateAssetLightingPoles(selectedAsset.id, nextPoles);
              }}
              onOpenLogRepairForPole={(pole, lamps) => openRepairModalForAsset(pole, lamps)}
              onCreateRepairTaskForPole={(pole, brokenLamps) =>
                onOpenCreateAssetTask({
                  assetId: selectedAsset.id,
                  assetCode: selectedAsset.code,
                  assetName: selectedAsset.name,
                  initialTitle: `[Đèn ${selectedAsset.code}] Sửa Trụ ${pole.code} (Hố ${pole.holeNumber}) — Bóng ${brokenLamps.map((n) => `#${n}`).join(', ')}`,
                  initialDescription: `📍 ${selectedAsset.name} — ${formatLightingSubLocation(pole.holeNumber, pole.code, brokenLamps)}\n⚡ Tủ điện: ${pole.cabinetName || 'Chưa rõ'} | Loại bóng: ${pole.lampSpecs || 'Chưa rõ'}\n🔧 Đề nghị kiểm tra / thay bóng & driver hư.`,
                })
              }
            />
          )}

          {/* Công việc sửa chữa liên kết từ bảng Công việc */}
          {linkedTasks.length > 0 && (
            <div className="bg-white rounded-2xl border border-blue-200 p-4 space-y-2.5 shadow-2xs">
              <h3 className="text-xs font-extrabold text-blue-950 uppercase flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                Công việc sửa chữa đang liên kết ({linkedTasks.length})
              </h3>
              <div className="space-y-2">
                {linkedTasks.map((t) => {
                  const alreadyLogged = selectedAssetLogs.some((l) => l.linkedTaskId === t.id);
                  return (
                    <div
                      key={t.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenReviewModal(t)}
                        className="text-left flex-1 min-w-0 cursor-pointer hover:text-blue-700"
                      >
                        <p className="font-bold text-slate-900 truncate">{t.title}</p>
                        <p className="text-[11px] text-slate-500">
                          Thực hiện: {t.assignedToNames.join(', ')} • Trạng thái:{' '}
                          <strong>
                            {t.status === 'APPROVED'
                              ? 'Đã duyệt hoàn thành'
                              : t.status === 'SUBMITTED'
                                ? 'Chờ duyệt'
                                : 'Đang thực hiện'}
                          </strong>
                        </p>
                      </button>
                      {t.status === 'APPROVED' && !alreadyLogged && (
                        <button
                          type="button"
                          onClick={() => handleConvertApprovedTaskToRepairLog(t)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          + Chốt vào Nhật ký máy
                        </button>
                      )}
                      {alreadyLogged && (
                        <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                          ✓ Đã ghi nhật ký
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TIMELINE NHẬT KÝ SỬA CHỮA & ĐỐI SOÁT PXK */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-blue-600" />
                  <span>
                    Lịch Sử Bảo Trì, Sửa Chữa &amp; Chứng Từ Vật Tư ({filteredSelectedLogs.length})
                  </span>
                </h3>
                {selectedPoleFilterObj && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                      Đang lọc riêng Trụ {selectedPoleFilterObj.code} (Hố {selectedPoleFilterObj.holeNumber})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPoleFilterId(null)}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Xem lại toàn sân
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => openRepairModalForAsset(selectedPoleFilterObj, [])}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm nhật ký sửa chữa</span>
              </button>
            </div>

            {filteredSelectedLogs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2">
                <p className="text-sm font-bold text-slate-700">
                  Chưa có lịch sử sửa chữa nào cho {selectedPoleFilterObj ? `Trụ ${selectedPoleFilterObj.code}` : selectedAsset.code}
                </p>
                <p className="text-xs text-slate-500">
                  Bấm <strong>Thêm nhật ký sửa chữa</strong> để ghi nhận sự cố, linh kiện thay thế, các số Phiếu Xuất Vật Tư (PXK) và chụp ảnh hiện trường.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSelectedLogs.map((log, idx) => {
                  const who = [
                    ...(log.performedByNames || []),
                    ...(log.externalUnit ? [log.externalUnit] : []),
                  ].join(', ');

                  return (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5 hover:border-blue-300 transition-colors"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold">
                            Lần #{filteredSelectedLogs.length - idx}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                            <Clock className="w-3 h-3 text-blue-600" />
                            {formatVnDateShort(log.date)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold">
                            {REPAIR_TYPE_LABELS[log.maintenanceType]}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${REPAIR_STATUS_META[log.status].badge}`}>
                            {REPAIR_STATUS_META[log.status].label}
                          </span>
                          {log.subLocation && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-extrabold">
                              📍 {log.subLocation}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-extrabold tabular-nums">
                            {formatVnd(log.cost)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openRepairModalForAsset(null, [], log)}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer"
                            title="Sửa nhật ký"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('Xóa dòng nhật ký sửa chữa này?')) {
                                deleteAssetRepairLog(log.id);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                            title="Xóa nhật ký"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="bg-white rounded-xl border border-slate-200/80 p-3">
                          <span className="block text-[11px] font-bold text-rose-700 uppercase mb-1">
                            Sự cố / Hư hỏng
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{log.issueDescription}</p>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200/80 p-3">
                          <span className="block text-[11px] font-bold text-emerald-700 uppercase mb-1">
                            Xử lý &amp; Linh kiện thay thế
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{log.repairAction}</p>
                        </div>
                      </div>

                      {/* Chứng từ Kế toán (Phiếu YC + Các số PXK) + Kỹ thuật viên + Bảo hành */}
                      <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
                        {log.requestCode && (
                          <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                            YC: {log.requestCode}
                          </span>
                        )}
                        {log.warehouseIssueCodes && log.warehouseIssueCodes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] font-bold text-slate-500">PXK:</span>
                            {log.warehouseIssueCodes.map((pxk) => (
                              <span
                                key={pxk}
                                className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[11px] font-extrabold"
                              >
                                {pxk}
                              </span>
                            ))}
                          </div>
                        )}
                        {who && (
                          <span className="text-[11px] text-slate-600">
                            Thực hiện: <strong className="text-slate-900">{who}</strong>
                          </span>
                        )}
                        {log.warrantyUntil && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                            Bảo hành đến {formatVnDateShort(log.warrantyUntil)}
                          </span>
                        )}
                      </div>

                      {log.attachments && log.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {log.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setPreviewPhotoUrl(att.url)}
                              className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 hover:border-blue-500 cursor-pointer"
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
          </div>
        </div>
      )}

      {/* ==================== TAB 2: DANH MỤC TỔNG HỢP THIẾT BỊ ==================== */}
      {subTab === 'DIRECTORY' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
          {/* Lọc theo Phân nhánh */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBranchFilter('ALL')}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                branchFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ({assets.length})
            </button>
            {ASSET_BRANCH_LIST.map((b) => {
              const cnt = assets.filter((a) => a.branch === b.id).length;
              if (cnt === 0 && branchFilter !== b.id) return null;
              const active = branchFilter === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBranchFilter(b.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {b.shortLabel} ({cnt})
                </button>
              );
            })}
          </div>

          {/* Bộ lọc chi tiết */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Lọc mã QL, mã TS, tên máy, hãng, model..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Tất cả vị trí</option>
              {allLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            <select
              value={depFilter}
              onChange={(e) => setDepFilter(e.target.value as any)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Mọi khấu hao</option>
              <option value="VALID">Còn hạn khấu hao</option>
              <option value="EXPIRING_SOON">Sắp hết hạn (≤90 ngày)</option>
              <option value="EXPIRED">Đã hết hạn khấu hao</option>
              <option value="UNKNOWN">Chưa cập nhật KH</option>
            </select>

            <select
              value={opFilter}
              onChange={(e) => setOpFilter(e.target.value as any)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Mọi trạng thái</option>
              {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => (
                <option key={st} value={st}>
                  {OPERATING_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>

          {/* Toggle chế độ Sơ đồ lưới Line riêng cho Sân tập DR */}
          {branchFilter === 'DRIVING_RANGE' && (
            <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs">
              <span className="font-bold text-emerald-950">
                Sơ đồ lưới các Line máy banh Sân tập ({filteredDirectoryAssets.length} máy) — bấm vào ô để mở hồ sơ &amp; lịch sử sửa chữa
              </span>
              <button
                type="button"
                onClick={() => setDrGridMode((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>{drGridMode ? 'Xem dạng bảng' : 'Xem dạng lưới'}</span>
              </button>
            </div>
          )}

          {branchFilter === 'DRIVING_RANGE' && drGridMode ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-11 gap-2">
              {filteredDirectoryAssets.map((a) => {
                const repCount = assetRepairLogs.filter((l) => l.assetId === a.id).length;
                const dotColor = OPERATING_STATUS_META[a.operatingStatus].dot;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setSelectedAssetId(a.id);
                      setSelectedPoleFilterId(null);
                      setSubTab('LOOKUP');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer hover:shadow-xs ${
                      a.operatingStatus === 'BROKEN'
                        ? 'bg-rose-50 border-rose-300'
                        : a.operatingStatus === 'UNDER_REPAIR'
                          ? 'bg-amber-50 border-amber-300'
                          : 'bg-slate-50 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-extrabold text-slate-900">{a.code}</span>
                      <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                    </div>
                    <p className="text-[10px] text-slate-600 truncate mt-0.5">
                      {a.customSpecs?.lineNumber || a.name}
                    </p>
                    {repCount > 0 && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-extrabold">
                        {repCount} lần sửa
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-extrabold">
                  <tr>
                    <th className="px-3 py-2.5">Mã QL</th>
                    <th className="px-3 py-2.5">Tên thiết bị</th>
                    <th className="px-3 py-2.5 hidden md:table-cell">Phân nhánh</th>
                    <th className="px-3 py-2.5">Vị trí</th>
                    <th className="px-3 py-2.5 hidden lg:table-cell">Mã TS / Khấu hao</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                    <th className="px-3 py-2.5 text-right">Sửa chữa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDirectoryAssets.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Không tìm thấy thiết bị nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredDirectoryAssets.map((a) => {
                      const dep = getDepreciationInfo(a.depreciationEndDate);
                      const aLogs = assetRepairLogs.filter((l) => l.assetId === a.id);
                      const cost = aLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0);
                      const poleStats =
                        a.branch === 'GOLF_LIGHTING'
                          ? summarizeLightingCourse(a.lightingPoles || [])
                          : null;

                      return (
                        <tr
                          key={a.id}
                          onClick={() => {
                            setSelectedAssetId(a.id);
                            setSelectedPoleFilterId(null);
                            setSubTab('LOOKUP');
                          }}
                          className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                        >
                          <td className="px-3 py-2.5 font-mono font-extrabold text-slate-900 whitespace-nowrap">
                            {a.code}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-bold text-slate-900">{a.name}</p>
                            {(a.brand || a.model) && (
                              <p className="text-[11px] text-slate-500">
                                {[a.brand, a.model].filter(Boolean).join(' • ')}
                              </p>
                            )}
                            {poleStats && poleStats.totalPoles > 0 && (
                              <p className="text-[11px] font-bold text-amber-800">
                                {poleStats.totalPoles} trụ • {poleStats.okLamps}/{poleStats.totalLamps} bóng sáng
                                {poleStats.brokenLamps > 0 ? ` (${poleStats.brokenLamps} hư)` : ''}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 hidden md:table-cell whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ASSET_BRANCH_META[a.branch].badgeClass}`}>
                              {ASSET_BRANCH_META[a.branch].shortLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 font-medium whitespace-nowrap">
                            {a.location}
                          </td>
                          <td className="px-3 py-2.5 hidden lg:table-cell whitespace-nowrap">
                            {a.fixedAssetCode ? (
                              <span className="block font-mono text-[11px] font-bold text-slate-700">
                                {a.fixedAssetCode}
                              </span>
                            ) : null}
                            {a.depreciationEndDate && (
                              <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${dep.badgeClass}`}>
                                {dep.label}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${OPERATING_STATUS_META[a.operatingStatus].badge}`}>
                              {OPERATING_STATUS_META[a.operatingStatus].label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <span className="font-extrabold text-slate-900">{aLogs.length} lần</span>
                            {cost > 0 && (
                              <span className="block text-[10px] font-bold text-blue-700 tabular-nums">
                                {formatVnd(cost)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: DASHBOARD THỐNG KÊ THỰC TẾ ==================== */}
      {subTab === 'DASHBOARD' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-slate-500 uppercase">Tổng thiết bị</p>
              <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">{dashboardStats.total}</p>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-emerald-700 uppercase">Đang sử dụng</p>
              <p className="text-2xl font-black text-emerald-900 tabular-nums mt-1">{dashboardStats.activeUse}</p>
            </div>
            <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-rose-700 uppercase">Hư / Đang sửa</p>
              <p className="text-2xl font-black text-rose-900 tabular-nums mt-1">{dashboardStats.needsRepair}</p>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-amber-800 uppercase">Hết hạn KH</p>
              <p className="text-2xl font-black text-amber-950 tabular-nums mt-1">{dashboardStats.expiredDep}</p>
              {dashboardStats.expiringDep > 0 && (
                <p className="text-[10px] font-bold text-amber-700 mt-0.5">
                  +{dashboardStats.expiringDep} sắp hết hạn
                </p>
              )}
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-indigo-700 uppercase">Tổng lượt sửa</p>
              <p className="text-2xl font-black text-indigo-950 tabular-nums mt-1">{dashboardStats.totalRepairs}</p>
            </div>
            <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-2xs">
              <p className="text-[11px] font-bold text-blue-700 uppercase">Tổng chi phí</p>
              <p className="text-base sm:text-lg font-black text-blue-950 tabular-nums mt-1 truncate">
                {formatVnd(dashboardStats.totalRepairCost)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Phân bổ theo Phân nhánh */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase">
                Phân bổ thiết bị &amp; Chi phí theo Phân nhánh
              </h3>
              <div className="space-y-2.5">
                {dashboardStats.byBranch.map((row) => {
                  const pct = dashboardStats.total > 0 ? Math.round((row.count / dashboardStats.total) * 100) : 0;
                  return (
                    <div key={row.branch.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">{row.branch.label}</span>
                        <span className="text-slate-600 tabular-nums">
                          <strong>{row.count}</strong> TB ({pct}%) • {row.repairs} sửa •{' '}
                          <strong className="text-blue-700">{formatVnd(row.cost)}</strong>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Phân bổ theo Khu vực / Vị trí */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase">
                Phân bổ theo Khu vực / Vị trí (Số liệu thực tế 100%)
              </h3>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">Khu vực</th>
                      <th className="px-2.5 py-2 text-right">Số TB</th>
                      <th className="px-2.5 py-2 text-right">Lượt sửa</th>
                      <th className="px-2.5 py-2 text-right">Chi phí</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboardStats.byLocation.map((r) => (
                      <tr key={r.location}>
                        <td className="px-2.5 py-2 font-bold text-slate-800">{r.location}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums font-bold">{r.count}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{r.repairs}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums font-bold text-blue-700">
                          {formatVnd(r.cost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Top thiết bị chi phí sửa cao / hỏng nhiều */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
            <h3 className="text-xs font-extrabold text-slate-800 uppercase">
              Top Thiết Bị Sửa Chữa Nhiều / Chi Phí Cao Nhất (Hỗ trợ đánh giá Thanh lý)
            </h3>
            {dashboardStats.topProblemAssets.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-4 text-center">
                Chưa có dữ liệu sửa chữa nào để xếp hạng.
              </p>
            ) : (
              <div className="space-y-2">
                {dashboardStats.topProblemAssets.map((item, i) => (
                  <button
                    key={item.asset.id}
                    type="button"
                    onClick={() => {
                      setSelectedAssetId(item.asset.id);
                      setSelectedPoleFilterId(null);
                      setSubTab('LOOKUP');
                    }}
                    className="w-full p-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 flex items-center justify-between gap-3 text-left text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">
                          <span className="font-mono text-blue-700 mr-1.5">{item.asset.code}</span>
                          {item.asset.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.asset.location}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-extrabold text-rose-700 tabular-nums">{formatVnd(item.cost)}</p>
                      <p className="text-[11px] text-slate-600">{item.repairs} lần sửa</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALS */}
      <AssetFormModal
        isOpen={assetModalOpen}
        editingAsset={editingAsset}
        onClose={() => setAssetModalOpen(false)}
        onSave={async (data) => {
          const res = await saveAsset(data);
          if (res.ok && res.asset) {
            setSelectedAssetId(res.asset.id);
            setSubTab('LOOKUP');
            showToast(editingAsset ? `Đã cập nhật ${res.asset.code}.` : `Đã thêm tài sản ${res.asset.code}.`);
          }
          return res;
        }}
      />

      <RepairLogModal
        isOpen={repairModalOpen}
        asset={selectedAsset}
        editingLog={editingLog}
        prefillPole={prefillPole}
        prefillLamps={prefillLamps}
        prefillFromTask={prefillFromTask}
        staffUsers={staffUsers}
        onClose={() => setRepairModalOpen(false)}
        onSave={async (data) => {
          const saved = await saveAssetRepairLog(data);
          if (saved) showToast('Đã lưu nhật ký sửa chữa lên hệ thống.');
          return saved;
        }}
      />

      <AssetImportModal
        isOpen={importModalOpen}
        existingAssets={assets}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={(rows, mode) => {
          const res = bulkImportAssets(rows, mode);
          showToast(
            `Import Excel xong: Thêm mới ${res.added}, Cập nhật ${res.updated}${res.skipped ? `, Bỏ qua ${res.skipped}` : ''}.`
          );
          return res;
        }}
      />

      <AssetQrModal asset={qrAsset} onClose={() => setQrAsset(null)} />

      {/* Lightbox xem ảnh phóng to */}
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
            alt="Ảnh thiết bị / sửa chữa"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
