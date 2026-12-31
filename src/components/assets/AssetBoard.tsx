'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Receipt,
  RotateCcw,
  ChevronRight,
  Link2,
  SlidersHorizontal,
  ArrowUpRight,
  Layers,
  Activity,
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
  DISPOSAL_STATUS_META,
  OPERATING_STATUS_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  findAssetByExactQuery,
  formatVnd,
  getDepreciationInfo,
  getEffectiveBranchList,
  getEffectiveBranchMeta,
  getPoleHoleLabel,
  normalizeAssetCode,
  stripVietnameseAccents,
  summarizeAssetRepairHistory,
  summarizeLightingCourse,
} from '@/utils/assetHelper';
import {
  exportAssetProfileDocument,
  exportAssetsAndLogsToExcel,
} from '@/utils/assetExportHelper';
import { formatVnDateShort } from '@/utils/eventHelper';
import { canAssignAnyTask } from '@/utils/permissions';
import { LightingPoleMap } from './LightingPoleMap';
import { AssetSubComponentsPanel } from './AssetSubComponentsPanel';
import {
  AssetFormModal,
  AssetImportModal,
  AssetQrModal,
  RepairLogModal,
  SYSTEM_GENERAL_COMPONENT_SCOPE,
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

const QUICK_SAMPLE_CODES = ['FB004', 'DR01', 'PALM', 'DESERT', 'LOTUS'];

export function AssetBoard({
  initialAssetCode,
  onConsumeInitialAssetCode,
  onOpenReviewModal,
  onOpenCreateAssetTask,
}: AssetBoardProps) {
  const {
    currentUser,
    users,
    tasks,
    assets,
    assetRepairLogs,
    saveAsset,
    bulkImportAssets,
    deleteAsset,
    updateAssetLightingPoles,
    updateAssetSubComponents,
    saveAssetRepairLog,
    deleteAssetRepairLog,
    assetBranchConfig,
    addAssetBranch,
    renameAssetBranch,
    deleteAssetBranch,
    addBranchLocation,
    renameBranchLocation,
    deleteBranchLocation,
  } = useApp();

  const branchList = useMemo(
    () => getEffectiveBranchList(assetBranchConfig),
    [assetBranchConfig]
  );
  const getBranchMeta = (branchId: string) =>
    getEffectiveBranchMeta(branchId, assetBranchConfig);

  const staffUsers = useMemo(() => users.filter((u) => u.role !== 'ADMIN'), [users]);

  const [subTab, setSubTab] = useState<'LOOKUP' | 'DIRECTORY' | 'DASHBOARD'>('LOOKUP');
  const [lookupInput, setLookupInput] = useState('');
  const [lookupFocused, setLookupFocused] = useState(false);
  const [lookupNotFound, setLookupNotFound] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(() => assets[0]?.id || null);
  const [selectedPoleFilterId, setSelectedPoleFilterId] = useState<string | null>(null);
  const [selectedComponentFilterId, setSelectedComponentFilterId] = useState<string | null>(null);
  const lookupBoxRef = useRef<HTMLDivElement>(null);

  // Left Master-Detail navigator rail filters (Tab 1)
  const [railBranch, setRailBranch] = useState<AssetBranch | 'ALL'>('ALL');
  const [railQuery, setRailQuery] = useState('');
  const [mobileSwitcherOpen, setMobileSwitcherOpen] = useState(false);

  // Directory filters (Tab 2)
  const [branchFilter, setBranchFilter] = useState<AssetBranch | 'ALL'>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [depFilter, setDepFilter] = useState<'ALL' | 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN'>('ALL');
  const [opFilter, setOpFilter] = useState<AssetOperatingStatus | 'ALL'>('ALL');
  const [disposalFilter, setDisposalFilter] = useState<AssetDisposalStatus | 'ALL'>('ALL');
  const [dirSearch, setDirSearch] = useState('');
  const [drGridMode, setDrGridMode] = useState(false);

  // Modals
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [repairModalAsset, setRepairModalAsset] = useState<Asset | null>(null);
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
  const [deleteTargetAsset, setDeleteTargetAsset] = useState<Asset | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3200);
  };

  // Close floating spotlight dropdown when clicking outside
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (lookupBoxRef.current && !lookupBoxRef.current.contains(e.target as Node)) {
        setLookupFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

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

  // Pre-compute repair counts & costs per asset for fast lookup in rail & directory
  const repairMetaByAssetId = useMemo(() => {
    const map = new Map<string, { count: number; cost: number }>();
    for (const log of assetRepairLogs) {
      const cur = map.get(log.assetId) || { count: 0, cost: 0 };
      cur.count += 1;
      cur.cost += Number(log.cost) || 0;
      map.set(log.assetId, cur);
    }
    return map;
  }, [assetRepairLogs]);

  // Gợi ý tức thì khi gõ vào thanh tra cứu (hỗ trợ tìm không dấu & tên thiết bị con)
  const lookupSuggestions = useMemo(() => {
    const q = stripVietnameseAccents(lookupInput);
    if (!q) return [];
    const exact = findAssetByExactQuery(lookupInput, assets, assetRepairLogs);
    const list: Array<{ asset: Asset; hint: string; pole?: LightingPole }> = [];
    if (exact) {
      const hint =
        exact.matchedBy === 'POLE_CODE' && exact.matchedPole
          ? `Trụ đèn ${exact.matchedPole.code}`
          : exact.matchedBy === 'FIXED_ASSET_CODE'
            ? `Mã TS ${exact.asset.fixedAssetCode}`
            : exact.matchedBy === 'PXK_CODE'
              ? `Phiếu Xuất VT / YC`
              : exact.matchedBy === 'NAME'
                ? `Khớp Tên · ${exact.asset.location}`
                : `Khớp Mã QL`;
      list.push({ asset: exact.asset, hint, pole: exact.matchedPole });
    }
    for (const a of assets) {
      if (list.length >= 8) break;
      if (list.some((x) => x.asset.id === a.id)) continue;
      const compNames = (a.subComponents || []).map((c) => c.name).join(' ');
      const hay = stripVietnameseAccents(
        `${a.code} ${a.fixedAssetCode || ''} ${a.name} ${a.location} ${a.brand || ''} ${a.model || ''} ${compNames}`
      );
      if (hay.includes(q)) {
        list.push({ asset: a, hint: `${getBranchMeta(a.branch).shortLabel} · ${a.location}` });
      }
    }
    return list;
  }, [lookupInput, assets, assetRepairLogs, assetBranchConfig]);

  const selectAssetForView = (assetId: string, poleId: string | null = null) => {
    setSelectedAssetId(assetId);
    setSelectedPoleFilterId(poleId);
    setSelectedComponentFilterId(null);
    setSubTab('LOOKUP');
    setLookupNotFound(null);
    setLookupFocused(false);
    setMobileSwitcherOpen(false);
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim();
    if (!q) return;
    const exact = findAssetByExactQuery(q, assets, assetRepairLogs);
    if (exact) {
      selectAssetForView(exact.asset.id, exact.matchedPole?.id || null);
      return;
    }
    if (lookupSuggestions.length > 0) {
      const first = lookupSuggestions[0];
      selectAssetForView(first.asset.id, first.pole?.id || null);
      return;
    }
    setLookupNotFound(`Không tìm thấy thiết bị, trụ đèn hoặc phiếu xuất kho khớp với "${q}".`);
  };

  // Master–Detail rail filtered list (hỗ trợ tìm không dấu & tên cụm con)
  const railAssets = useMemo(() => {
    const q = stripVietnameseAccents(railQuery);
    return assets.filter((a) => {
      if (railBranch !== 'ALL' && a.branch !== railBranch) return false;
      if (q) {
        const compNames = (a.subComponents || []).map((c) => c.name).join(' ');
        const hay = stripVietnameseAccents(
          `${a.code} ${a.fixedAssetCode || ''} ${a.name} ${a.location} ${a.brand || ''} ${compNames}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, railBranch, railQuery]);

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
    if (selectedPoleFilterId) {
      const pole = (selectedAsset?.lightingPoles || []).find((p) => p.id === selectedPoleFilterId);
      return selectedAssetLogs.filter(
        (l) =>
          l.poleId === selectedPoleFilterId ||
          (pole && normalizeAssetCode(l.poleCode) === normalizeAssetCode(pole.code))
      );
    }
    if (selectedComponentFilterId === SYSTEM_GENERAL_COMPONENT_SCOPE) {
      return selectedAssetLogs.filter((l) => !l.componentId);
    }
    if (selectedComponentFilterId) {
      return selectedAssetLogs.filter((l) => l.componentId === selectedComponentFilterId);
    }
    return selectedAssetLogs;
  }, [selectedAssetLogs, selectedPoleFilterId, selectedComponentFilterId, selectedAsset]);

  const generalSystemLogsCount = useMemo(
    () => selectedAssetLogs.filter((l) => !l.componentId).length,
    [selectedAssetLogs]
  );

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

  const activeDirectoryFilterCount = useMemo(() => {
    let n = 0;
    if (branchFilter !== 'ALL') n++;
    if (locationFilter !== 'ALL') n++;
    if (depFilter !== 'ALL') n++;
    if (opFilter !== 'ALL') n++;
    if (disposalFilter !== 'ALL') n++;
    if (dirSearch.trim()) n++;
    return n;
  }, [branchFilter, locationFilter, depFilter, opFilter, disposalFilter, dirSearch]);

  const resetDirectoryFilters = () => {
    setBranchFilter('ALL');
    setLocationFilter('ALL');
    setDepFilter('ALL');
    setOpFilter('ALL');
    setDisposalFilter('ALL');
    setDirSearch('');
  };

  const jumpToDirectoryWithFilter = (opts: {
    branch?: AssetBranch | 'ALL';
    location?: string;
    dep?: 'ALL' | 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN';
    op?: AssetOperatingStatus | 'ALL';
    disposal?: AssetDisposalStatus | 'ALL';
  }) => {
    setBranchFilter(opts.branch ?? 'ALL');
    setLocationFilter(opts.location ?? 'ALL');
    setDepFilter(opts.dep ?? 'ALL');
    setOpFilter(opts.op ?? 'ALL');
    setDisposalFilter(opts.disposal ?? 'ALL');
    setDirSearch('');
    setSubTab('DIRECTORY');
  };

  const filteredDirectoryAssets = useMemo(() => {
    const q = stripVietnameseAccents(dirSearch);
    return assets.filter((a) => {
      if (branchFilter !== 'ALL' && a.branch !== branchFilter) return false;
      if (locationFilter !== 'ALL' && a.location !== locationFilter) return false;
      if (opFilter !== 'ALL' && a.operatingStatus !== opFilter) return false;
      if (disposalFilter !== 'ALL' && a.disposalStatus !== disposalFilter) return false;
      if (depFilter !== 'ALL' && getDepreciationInfo(a.depreciationEndDate).state !== depFilter) {
        return false;
      }
      if (q) {
        const compNames = (a.subComponents || []).map((c) => c.name).join(' ');
        const hay = stripVietnameseAccents(
          `${a.code} ${a.fixedAssetCode || ''} ${a.name} ${a.brand || ''} ${a.model || ''} ${a.location} ${compNames}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, branchFilter, locationFilter, opFilter, disposalFilter, depFilter, dirSearch]);

  // Dashboard Stats (100% thực tế, không đếm dòng trống)
  const dashboardStats = useMemo(() => {
    const total = assets.length;
    const activeUse = assets.filter((a) => a.disposalStatus === 'ACTIVE').length;
    const disposedOrPending = assets.filter((a) => a.disposalStatus !== 'ACTIVE').length;
    const brokenCount = assets.filter((a) => a.operatingStatus === 'BROKEN').length;
    const underRepairCount = assets.filter((a) => a.operatingStatus === 'UNDER_REPAIR').length;
    const needsRepair = brokenCount + underRepairCount;

    let validDep = 0;
    let expiringDep = 0;
    let expiredDep = 0;
    let unknownDep = 0;
    for (const a of assets) {
      const st = getDepreciationInfo(a.depreciationEndDate).state;
      if (st === 'VALID') validDep++;
      else if (st === 'EXPIRING_SOON') expiringDep++;
      else if (st === 'EXPIRED') expiredDep++;
      else unknownDep++;
    }

    const totalRepairs = assetRepairLogs.length;
    const totalRepairCost = assetRepairLogs.reduce((s, l) => s + (Number(l.cost) || 0), 0);

    const byBranch = branchList.map((b) => {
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
      locMap.get(loc)!.count++;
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
        const meta = repairMetaByAssetId.get(a.id) || { count: 0, cost: 0 };
        return {
          asset: a,
          repairs: meta.count,
          cost: meta.cost,
        };
      })
      .filter((x) => x.repairs > 0)
      .sort((a, b) => (b.cost !== a.cost ? b.cost - a.cost : b.repairs - a.repairs))
      .slice(0, 10);

    return {
      total,
      activeUse,
      disposedOrPending,
      brokenCount,
      underRepairCount,
      needsRepair,
      validDep,
      expiringDep,
      expiredDep,
      unknownDep,
      totalRepairs,
      totalRepairCost,
      byBranch,
      byLocation,
      topProblemAssets,
    };
  }, [assets, assetRepairLogs, repairMetaByAssetId, branchList]);

  const openRepairModalForAsset = (
    targetAsset: Asset | null = selectedAsset,
    pole: LightingPole | null = null,
    lamps: number[] = [],
    logToEdit: AssetRepairLog | null = null
  ) => {
    setRepairModalAsset(targetAsset);
    setEditingLog(logToEdit);
    setPrefillPole(pole);
    setPrefillLamps(lamps);
    setPrefillFromTask(null);
    setRepairModalOpen(true);
  };

  const handleConvertApprovedTaskToRepairLog = (task: Task) => {
    if (!selectedAsset) return;
    const latestReport = task.reports?.[task.reports.length - 1];
    setRepairModalAsset(selectedAsset);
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

  const selectedBranchMeta = selectedAsset ? getBranchMeta(selectedAsset.branch) : null;
  const selectedDep = selectedAsset ? getDepreciationInfo(selectedAsset.depreciationEndDate) : null;
  const selectedPoleFilterObj =
    selectedAsset && selectedPoleFilterId
      ? (selectedAsset.lightingPoles || []).find((p) => p.id === selectedPoleFilterId) || null
      : null;
  const selectedComponentFilterObj =
    selectedAsset && selectedComponentFilterId
      ? (selectedAsset.subComponents || []).find((c) => c.id === selectedComponentFilterId) || null
      : null;

  const activeBranches = useMemo(
    () =>
      branchList.map((b) => ({
        ...b,
        count: assets.filter((a) => a.branch === b.id).length,
      })).filter((b) => b.count > 0),
    [assets, branchList]
  );

  const showAccountingPanel = Boolean(
    selectedAsset &&
      selectedBranchMeta &&
      (selectedBranchMeta.showAccountingByDefault ||
        selectedAsset.fixedAssetCode ||
        selectedAsset.startDate ||
        selectedAsset.depreciationEndDate ||
        selectedAsset.disposalStatus !== 'ACTIVE')
  );

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {/* ==================== LIGHT SURFACE COMMAND HEADER ==================== */}
      <header className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          {/* Top Row: Title & Global Actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Admin Preview</span>
                </span>
                <span className="text-xs text-slate-500 font-medium tabular-nums">
                  {assets.length} thiết bị · {assetRepairLogs.length} lượt sửa chữa
                </span>
                {dashboardStats.needsRepair > 0 && (
                  <button
                    type="button"
                    onClick={() => jumpToDirectoryWithFilter({ op: dashboardStats.brokenCount > 0 ? 'BROKEN' : 'UNDER_REPAIR' })}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold hover:bg-rose-100 cursor-pointer transition-colors"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>{dashboardStats.needsRepair} đang cần xử lý</span>
                  </button>
                )}
              </div>
              <h1 className="text-base sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
                Quản Lý Tài Sản &amp; Lịch Sử Sửa Chữa
              </h1>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto shrink-0">
              <div className="grid grid-cols-2 sm:inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-slate-700 hover:bg-white hover:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Import</span>
                </button>
                <span className="hidden sm:block w-px h-4 bg-slate-200" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => exportAssetsAndLogsToExcel(assets, assetRepairLogs)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-slate-700 hover:bg-white hover:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Xuất Excel</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingAsset(null);
                  setAssetModalOpen(true);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Thêm tài sản</span>
              </button>
            </div>
          </div>

          {/* Spotlight Code Lookup Bar (Floating Autocomplete) */}
          <div ref={lookupBoxRef} className="relative">
            <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="asset-hero-lookup" className="sr-only">
                  Nhập mã quản lý thiết bị, mã tài sản, mã trụ đèn hoặc số PXK
                </label>
                <input
                  id="asset-hero-lookup"
                  type="text"
                  value={lookupInput}
                  onFocus={() => setLookupFocused(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setLookupFocused(false);
                  }}
                  onChange={(e) => {
                    setLookupInput(e.target.value);
                    setLookupFocused(true);
                    if (lookupNotFound) setLookupNotFound(null);
                  }}
                  placeholder="Tra cứu nhanh theo Tên (Trạm bơm Nam, Bơm 1...), Mã QL (FB004, DR01), Mã TS, Trụ đèn hoặc Số PXK..."
                  className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 text-sm font-medium outline-none focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 transition-colors"
                />
                {lookupInput && (
                  <button
                    type="button"
                    aria-label="Xóa ô tìm kiếm"
                    onClick={() => {
                      setLookupInput('');
                      setLookupNotFound(null);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
              >
                Tra cứu mã
              </button>
            </form>

            {/* Floating Autocomplete Dropdown (does not shift layout!) */}
            {lookupFocused && lookupInput.trim() && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white text-slate-900 rounded-xl border border-slate-200 shadow-lg overflow-hidden">
                {lookupSuggestions.length > 0 ? (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {lookupSuggestions.map((sug) => {
                      const opDot = OPERATING_STATUS_META[sug.asset.operatingStatus].dot;
                      return (
                        <button
                          key={`${sug.asset.id}-${sug.pole?.id || ''}`}
                          type="button"
                          onClick={() => {
                            selectAssetForView(sug.asset.id, sug.pole?.id || null);
                            setLookupInput('');
                          }}
                          className="w-full px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${opDot}`} />
                            {sug.asset.isNameManaged ? (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[11px] font-bold shrink-0">
                                Theo tên
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-bold shrink-0">
                                {sug.asset.code}
                              </span>
                            )}
                            {sug.asset.fixedAssetCode && (
                              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[11px] font-semibold shrink-0">
                                {sug.asset.fixedAssetCode}
                              </span>
                            )}
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                              {sug.asset.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700 shrink-0 flex items-center gap-1">
                            <span>{sug.hint}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 text-xs text-slate-600 space-y-2.5">
                    <p className="font-semibold text-slate-800">
                      Không tìm thấy kết quả khớp với &ldquo;{lookupInput.trim()}&rdquo;.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Thử mở nhanh:</span>
                      {QUICK_SAMPLE_CODES.map((qc) => {
                        const target = assets.find((a) => normalizeAssetCode(a.code) === qc);
                        if (!target) return null;
                        return (
                          <button
                            key={qc}
                            type="button"
                            onClick={() => {
                              selectAssetForView(target.id, null);
                              setLookupInput('');
                            }}
                            className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-mono text-[11px] font-bold cursor-pointer"
                          >
                            {qc}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {lookupNotFound && !lookupFocused && (
              <div className="mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  {lookupNotFound}
                </span>
                <button
                  type="button"
                  onClick={() => setLookupNotFound(null)}
                  className="text-rose-600 hover:text-rose-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Integrated Segmented View Switcher */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-slate-50/80 border-t border-slate-200 rounded-b-2xl flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto items-center gap-1 p-1 rounded-xl bg-slate-200/70">
            <button
              type="button"
              onClick={() => setSubTab('LOOKUP')}
              className={`min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors min-w-0 ${
                subTab === 'LOOKUP'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Hồ sơ</span>
              {selectedAsset && (
                <span className="hidden sm:inline-block text-[11px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 max-w-[160px] truncate font-semibold">
                  {selectedAsset.isNameManaged ? selectedAsset.name : selectedAsset.code}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('DIRECTORY')}
              className={`min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors min-w-0 ${
                subTab === 'DIRECTORY'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Danh mục ({assets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('DASHBOARD')}
              className={`min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors min-w-0 ${
                subTab === 'DASHBOARD'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Thống kê</span>
            </button>
          </div>

          {/* Quick Jump Chips (Desktop) */}
          <div className="hidden xl:flex items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 font-semibold">Mở nhanh:</span>
            {QUICK_SAMPLE_CODES.map((quickCode) => {
              const target = assets.find((a) => normalizeAssetCode(a.code) === quickCode);
              if (!target) return null;
              const isCurrent = selectedAsset?.id === target.id && subTab === 'LOOKUP';
              return (
                <button
                  key={quickCode}
                  type="button"
                  onClick={() => selectAssetForView(target.id, null)}
                  className={`px-2 py-1 rounded-lg font-mono font-bold border cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                  }`}
                >
                  {quickCode}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setToastMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== TAB 1: MASTER–DETAIL HỒ SƠ CHI TIẾT ==================== */}
      {subTab === 'LOOKUP' && selectedAsset && selectedBranchMeta && selectedDep && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Mobile Quick Switcher Drawer Toggle */}
          <div className="lg:hidden bg-white rounded-xl border border-slate-200 p-2.5 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex items-center gap-2 flex-1">
              {selectedAsset.isNameManaged ? (
                <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[10px] font-bold shrink-0">
                  Theo tên
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold max-w-[92px] truncate shrink-0">
                  {selectedAsset.code}
                </span>
              )}
              <span className="text-xs font-bold text-slate-800 truncate">{selectedAsset.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileSwitcherOpen((v) => !v)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{mobileSwitcherOpen ? 'Ẩn' : `Đổi (${assets.length})`}</span>
            </button>
          </div>

          {/* LEFT RAIL: Asset Navigator (Sticky on Desktop, Collapsible on Mobile) */}
          <aside
            className={`lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-110px)] ${
              mobileSwitcherOpen ? 'flex max-h-96' : 'hidden lg:flex'
            }`}
          >
            <div className="p-3 border-b border-slate-200 space-y-2.5 shrink-0 bg-slate-50/70">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Danh sách thiết bị ({railAssets.length})
                </span>
                {(railBranch !== 'ALL' || railQuery.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setRailBranch('ALL');
                      setRailQuery('');
                    }}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={railQuery}
                  onChange={(e) => setRailQuery(e.target.value)}
                  placeholder="Lọc mã, tên, vị trí..."
                  className="w-full min-h-[36px] pl-8 pr-7 py-1.5 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
                {railQuery && (
                  <button
                    type="button"
                    aria-label="Xóa lọc"
                    onClick={() => setRailQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setRailBranch('ALL')}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    railBranch === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả
                </button>
                {activeBranches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setRailBranch(b.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      railBranch === b.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {b.shortLabel} ({b.count})
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {railAssets.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Không có thiết bị khớp bộ lọc.
                </div>
              ) : (
                railAssets.map((a) => {
                  const isActive = a.id === selectedAsset.id;
                  const meta = repairMetaByAssetId.get(a.id);
                  const opDot = OPERATING_STATUS_META[a.operatingStatus].dot;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => selectAssetForView(a.id, null)}
                      className={`w-full px-3 py-2.5 text-left cursor-pointer transition-colors border-l-[3px] ${
                        isActive
                          ? 'bg-emerald-50/80 border-l-emerald-600'
                          : 'bg-white border-l-transparent hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${opDot}`} />
                          {a.isNameManaged ? (
                            <span
                              className={`text-xs font-extrabold truncate ${
                                isActive ? 'text-emerald-900' : 'text-slate-900'
                              }`}
                            >
                              {a.name}
                            </span>
                          ) : (
                            <>
                              <span
                                className={`font-mono text-xs font-extrabold ${
                                  isActive ? 'text-emerald-900' : 'text-slate-900'
                                }`}
                              >
                                {a.code}
                              </span>
                              {a.fixedAssetCode && (
                                <span className="text-[10px] font-mono text-slate-400 truncate">
                                  {a.fixedAssetCode}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        {meta && meta.count > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold tabular-nums shrink-0">
                            {meta.count} sửa
                          </span>
                        )}
                      </div>
                      {!a.isNameManaged && (
                        <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                          {a.name}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {a.location}
                        {a.subComponents && a.subComponents.length > 0
                          ? ` · ${a.subComponents.length} cụm con`
                          : ''}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* RIGHT DETAIL CANVAS */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4 min-w-0">
            {/* Profile Identity & Action Hierarchy Card */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 space-y-4 overflow-hidden">
              <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3.5">
                {/* Identity */}
                <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
                  {selectedAsset.photoUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewPhotoUrl(selectedAsset.photoUrl!)}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-slate-200 hover:border-emerald-600 shrink-0 cursor-pointer transition-colors"
                    >
                      <img
                        src={selectedAsset.photoUrl}
                        alt={selectedAsset.name}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                      <Package className="w-7 h-7" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedAsset.isNameManaged ? (
                        <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[11px] font-bold">
                          Quản lý theo tên
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-mono text-sm font-black tracking-wide">
                          {selectedAsset.code}
                        </span>
                      )}
                      {selectedAsset.fixedAssetCode && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-bold">
                          TS: {selectedAsset.fixedAssetCode}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${selectedBranchMeta.badgeClass}`}
                      >
                        {selectedBranchMeta.shortLabel}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold border ${OPERATING_STATUS_META[selectedAsset.operatingStatus].badge}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${OPERATING_STATUS_META[selectedAsset.operatingStatus].dot}`}
                        />
                        {OPERATING_STATUS_META[selectedAsset.operatingStatus].label}
                      </span>
                      {selectedAsset.disposalStatus !== 'ACTIVE' && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${DISPOSAL_STATUS_META[selectedAsset.disposalStatus].badge}`}
                        >
                          {DISPOSAL_STATUS_META[selectedAsset.disposalStatus].label}
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                      {selectedAsset.name}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{selectedAsset.location}</span>
                      </span>
                      {selectedAsset.brand && (
                        <span>
                          Hãng: <strong className="text-slate-900">{selectedAsset.brand}</strong>
                        </span>
                      )}
                      {selectedAsset.model && (
                        <span>
                          Model:{' '}
                          <strong className="text-slate-900 font-mono">{selectedAsset.model}</strong>
                        </span>
                      )}
                      {selectedAsset.powerWatt && (
                        <span>
                          Công suất: <strong className="text-slate-900">{selectedAsset.powerWatt} W</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Clear Action Hierarchy: Primary -> Secondary -> Compact Utility Group */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full xl:w-auto shrink-0">
                  <div
                    className={`grid ${
                      canAssignAnyTask(currentUser) ? 'grid-cols-2' : 'grid-cols-1'
                    } sm:flex items-center gap-2`}
                  >
                    <button
                      type="button"
                      onClick={() => openRepairModalForAsset(selectedAsset)}
                      className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
                    >
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Ghi sửa chữa</span>
                    </button>

                    {canAssignAnyTask(currentUser) && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCreateAssetTask({
                            assetId: selectedAsset.id,
                            assetCode: selectedAsset.code,
                            assetName: selectedAsset.name,
                            initialTitle: `[Sửa thiết bị ${selectedAsset.code}] ${selectedAsset.name}`,
                            initialDescription: `Vị trí: ${selectedAsset.location}\nMã quản lý: ${selectedAsset.code}${selectedAsset.fixedAssetCode ? ` | Mã TS: ${selectedAsset.fixedAssetCode}` : ''}\nNội dung cần kiểm tra / sửa chữa:`,
                          })
                        }
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                      >
                        <Send className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        <span className="truncate">Tạo việc sửa</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-5 sm:inline-flex items-center rounded-xl bg-slate-100 border border-slate-200 p-0.5 w-full sm:w-auto">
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
                      className="min-h-[36px] px-1.5 sm:px-2.5 py-1.5 rounded-lg text-slate-700 hover:bg-white hover:text-slate-900 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      title="In hoặc Lưu PDF chuẩn A4"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">In/PDF</span>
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
                      className="min-h-[36px] px-1.5 sm:px-2.5 py-1.5 rounded-lg text-slate-700 hover:bg-white hover:text-slate-900 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      title="Tải file Word (.doc) chuẩn A4"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrAsset(selectedAsset)}
                      className="min-h-[36px] px-1.5 sm:px-2.5 py-1.5 rounded-lg text-slate-700 hover:bg-white hover:text-slate-900 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      title="Xem & In tem QR"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">QR</span>
                    </button>
                    <span className="hidden sm:block w-px h-4 bg-slate-200 mx-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAsset(selectedAsset);
                        setAssetModalOpen(true);
                      }}
                      className="min-h-[36px] px-1.5 sm:min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-amber-700 cursor-pointer transition-colors"
                      title="Chỉnh sửa tài sản"
                      aria-label="Chỉnh sửa tài sản"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTargetAsset(selectedAsset)}
                      className="min-h-[36px] px-1.5 sm:px-2.5 py-1.5 rounded-lg text-rose-700 hover:bg-rose-600 hover:text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      title="Xóa tài sản"
                      aria-label="Xóa tài sản"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Xóa</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact 4-Metric KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 pt-3 border-t border-slate-100">
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 sm:px-3.5 sm:py-2.5 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 truncate">Lượt sửa chữa</p>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 mt-1">
                    <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {selectedSummary.totalRepairs}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        selectedSummary.openRepairs > 0 ? 'text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      {selectedSummary.openRepairs > 0
                        ? `${selectedSummary.openRepairs} đang xử lý`
                        : 'Đã xử lý hết'}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 sm:px-3.5 sm:py-2.5 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 truncate">Tổng chi phí sửa</p>
                  <p className="text-base font-extrabold text-slate-900 tabular-nums mt-1 truncate">
                    {formatVnd(selectedSummary.totalCost)}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums truncate">
                    TB: {formatVnd(selectedSummary.avgCost)} / lần
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 sm:px-3.5 sm:py-2.5 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 truncate">Lần sửa gần nhất</p>
                  <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-1 truncate">
                    {selectedSummary.lastRepairDate
                      ? formatVnDateShort(selectedSummary.lastRepairDate)
                      : 'Chưa ghi nhận'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {selectedPoleFilterObj ? `Trụ ${selectedPoleFilterObj.code}` : 'Toàn thiết bị'}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 sm:px-3.5 sm:py-2.5 min-w-0 ${
                    selectedSummary.isHighFrequencyFailure
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-emerald-50/60 border-emerald-200'
                  }`}
                >
                  <p
                    className={`text-[11px] font-semibold truncate ${
                      selectedSummary.isHighFrequencyFailure ? 'text-rose-700' : 'text-emerald-800'
                    }`}
                  >
                    Tần suất 6 tháng
                  </p>
                  <p
                    className={`text-xs sm:text-sm font-extrabold mt-1 inline-flex items-center gap-1 leading-tight ${
                      selectedSummary.isHighFrequencyFailure ? 'text-rose-900' : 'text-emerald-900'
                    }`}
                  >
                    {selectedSummary.isHighFrequencyFailure ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Hỏng nhiều ({selectedSummary.recent6MonthRepairs} lần)</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Ổn định ({selectedSummary.recent6MonthRepairs} lần)</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* 2-Column Engineering Spec Sheet + Accounting / Depreciation */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Spec Sheet */}
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden min-w-0">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider truncate">
                      Thông số kỹ thuật ({selectedBranchMeta.shortLabel})
                    </h3>
                  </div>
                  <dl className="divide-y divide-slate-100 text-xs">
                    <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Hãng / Thương hiệu</dt>
                      <dd className="font-bold text-slate-900 text-right min-w-0 break-words">
                        {selectedAsset.brand || '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Model / Serial</dt>
                      <dd className="font-bold text-slate-900 font-mono text-right min-w-0 break-all">
                        {[selectedAsset.model, selectedAsset.serialNumber].filter(Boolean).join(' / ') || '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Điện năng tiêu thụ</dt>
                      <dd className="font-bold text-slate-900 tabular-nums text-right min-w-0 break-words">
                        {selectedAsset.powerWatt ? `${selectedAsset.powerWatt} W` : '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Khu vực lắp đặt</dt>
                      <dd className="font-bold text-slate-900 text-right min-w-0 break-words">
                        {selectedAsset.location}
                      </dd>
                    </div>
                    {selectedBranchMeta.specFields.map((f) => {
                      const val = selectedAsset.customSpecs?.[f.key];
                      if (!val) return null;
                      return (
                        <div key={f.key} className="px-3.5 py-2 flex items-start justify-between gap-3">
                          <dt className="text-slate-500 shrink-0">{f.label}</dt>
                          <dd className="font-bold text-slate-900 text-right min-w-0 break-words">{val}</dd>
                        </div>
                      );
                    })}
                  </dl>
                  {selectedAsset.specs && (
                    <div className="px-3.5 py-2.5 bg-slate-50/70 border-t border-slate-100 text-xs text-slate-700 break-words">
                      {selectedAsset.specs}
                    </div>
                  )}
                </div>

                {/* Accounting & Depreciation */}
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col min-w-0">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider">
                      Kế toán, Khấu hao &amp; Thanh lý
                    </h3>
                    {showAccountingPanel && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${selectedDep.badgeClass}`}
                      >
                        {selectedDep.label}
                      </span>
                    )}
                  </div>

                  {showAccountingPanel ? (
                    <dl className="divide-y divide-slate-100 text-xs flex-1">
                      <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Mã tài sản cố định</dt>
                        <dd className="font-bold text-slate-900 font-mono text-right min-w-0 break-all">
                          {selectedAsset.fixedAssetCode || 'Chưa cấp mã'}
                        </dd>
                      </div>
                      <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Ngày bắt đầu sử dụng</dt>
                        <dd className="font-bold text-slate-900 tabular-nums text-right">
                          {selectedAsset.startDate ? formatVnDateShort(selectedAsset.startDate) : '—'}
                        </dd>
                      </div>
                      <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Ngày kết thúc khấu hao</dt>
                        <dd className="font-bold text-slate-900 tabular-nums text-right">
                          {selectedAsset.depreciationEndDate
                            ? formatVnDateShort(selectedAsset.depreciationEndDate)
                            : '—'}
                        </dd>
                      </div>
                      <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Tình trạng thanh lý</dt>
                        <dd className="font-bold text-slate-900 text-right min-w-0 break-words">
                          {DISPOSAL_STATUS_META[selectedAsset.disposalStatus].label}
                        </dd>
                      </div>
                      {(selectedAsset.disposalDate || selectedAsset.disposalNote) && (
                        <div className="px-3.5 py-2 flex items-start justify-between gap-3 bg-rose-50/40">
                          <dt className="text-rose-700 font-semibold shrink-0">Chi tiết thanh lý</dt>
                          <dd className="font-bold text-rose-900 text-right min-w-0 break-words">
                            {[
                              selectedAsset.disposalDate
                                ? formatVnDateShort(selectedAsset.disposalDate)
                                : '',
                              selectedAsset.disposalNote || '',
                            ]
                              .filter(Boolean)
                              .join(' — ')}
                          </dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    <div className="p-4 flex-1 flex flex-col justify-center text-xs text-slate-600 space-y-1.5">
                      <p className="font-bold text-slate-800">
                        Theo dõi kỹ thuật theo phân nhánh {selectedBranchMeta.shortLabel}
                      </p>
                      <p className="text-slate-500 leading-relaxed">
                        Nhánh này không bắt buộc khấu hao kế toán riêng. Nhấn{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAsset(selectedAsset);
                            setAssetModalOpen(true);
                          }}
                          className="font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Chỉnh sửa
                        </button>{' '}
                        nếu muốn bổ sung mã tài sản cố định hoặc ngày khấu hao.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* SƠ ĐỒ TRỤ ĐÈN & BÓNG ĐÈN (CHỈ HIỆN CHO NHÁNH CHIẾU SÁNG SÂN GOLF) */}
            {(selectedAsset.branch === 'GOLF_LIGHTING' ||
              Boolean(selectedAsset.lightingPoles && selectedAsset.lightingPoles.length > 0)) && (
              <LightingPoleMap
                asset={selectedAsset}
                repairLogs={selectedAssetLogs}
                staffUsers={staffUsers}
                selectedPoleId={selectedPoleFilterId}
                onSelectPoleFilter={setSelectedPoleFilterId}
                onUpdatePoles={(nextPoles) => {
                  updateAssetLightingPoles(selectedAsset.id, nextPoles);
                }}
                onOpenLogRepairForPole={(pole, lamps) =>
                  openRepairModalForAsset(selectedAsset, pole, lamps)
                }
                onSaveRepairLog={async (data) => {
                  const saved = await saveAssetRepairLog(data);
                  if (saved) showToast('Đã lưu thông tin sửa chữa bóng đèn lên hệ thống.');
                  return saved;
                }}
                onDeleteRepairLog={(logId) => {
                  deleteAssetRepairLog(logId);
                  showToast('Đã xóa dòng lịch sử sửa chữa.');
                }}
                onPreviewPhoto={setPreviewPhotoUrl}
              />
            )}

            {/* CỤM THIẾT BỊ CON BÊN TRONG HỆ THỐNG / TRẠM BƠM (VD: Tủ điều khiển + Bơm 1, 2, 3) */}
            {selectedAsset.branch !== 'GOLF_LIGHTING' &&
              (selectedAsset.isSystem ||
                selectedAsset.branch === 'UTILITIES' ||
                selectedAsset.branch === 'POWER' ||
                selectedAsset.isNameManaged ||
                (selectedAsset.subComponents && selectedAsset.subComponents.length > 0)) && (
                <AssetSubComponentsPanel
                  asset={selectedAsset}
                  repairLogs={selectedAssetLogs}
                  staffUsers={staffUsers}
                  selectedComponentId={selectedComponentFilterId}
                  onSelectComponentFilter={setSelectedComponentFilterId}
                  onUpdateSubComponents={(nextComps) => {
                    updateAssetSubComponents(selectedAsset.id, nextComps);
                  }}
                  onSaveRepairLog={async (data) => {
                    const saved = await saveAssetRepairLog(data);
                    if (saved) showToast('Đã lưu thông tin sửa chữa thiết bị con.');
                    return saved;
                  }}
                  onDeleteRepairLog={(logId) => {
                    deleteAssetRepairLog(logId);
                    showToast('Đã xóa dòng lịch sử sửa chữa.');
                  }}
                  onPreviewPhoto={setPreviewPhotoUrl}
                />
              )}

            {/* Công việc sửa chữa liên kết từ bảng Công việc */}
            {linkedTasks.length > 0 && (
              <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-emerald-600" />
                    <span>Công việc sửa chữa đang liên kết ({linkedTasks.length})</span>
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {linkedTasks.map((t) => {
                    const alreadyLogged = selectedAssetLogs.some((l) => l.linkedTaskId === t.id);
                    return (
                      <div
                        key={t.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-white hover:bg-slate-50/70 text-xs transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenReviewModal(t)}
                          className="text-left flex-1 min-w-0 cursor-pointer group"
                        >
                          <p className="font-bold text-slate-900 group-hover:text-emerald-700 truncate inline-flex items-center gap-1 max-w-full">
                            <span className="truncate">{t.title}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Thực hiện: {t.assignedToNames.join(', ')} ·{' '}
                            <strong className="text-slate-700">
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
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Chốt vào Nhật ký máy</span>
                          </button>
                        )}
                        {alreadyLogged && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Đã ghi nhật ký</span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TIMELINE NHẬT KÝ SỬA CHỮA & ĐỐI SOÁT PXK */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 space-y-4 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="leading-snug">
                      Nhật Ký Bảo Trì, Sửa Chữa &amp; Chứng Từ PXK ({filteredSelectedLogs.length})
                    </span>
                  </h3>
                  {selectedPoleFilterObj && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                        Đang lọc Trụ {selectedPoleFilterObj.code} ({getPoleHoleLabel(selectedPoleFilterObj)})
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
                  {selectedComponentFilterObj && (
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                        Đang lọc riêng: {selectedComponentFilterObj.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedComponentFilterId(null)}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Xem lại toàn hệ thống
                      </button>
                    </div>
                  )}
                  {selectedComponentFilterId === SYSTEM_GENERAL_COMPONENT_SCOPE && (
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                        Đang lọc: Phần chung của hệ thống
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedComponentFilterId(null)}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Xem lại toàn hệ thống
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openRepairModalForAsset(selectedAsset, selectedPoleFilterObj, [])}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer w-full sm:w-auto transition-colors shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Ghi nhật ký mới</span>
                </button>
              </div>

              {/* Bộ lọc nhanh theo Thiết bị con & Phần chung hệ thống */}
              {selectedAsset.branch !== 'GOLF_LIGHTING' &&
                selectedAsset.subComponents &&
                selectedAsset.subComponents.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedComponentFilterId(null)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                        !selectedComponentFilterId
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Tất cả ({selectedAssetLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedComponentFilterId(
                          selectedComponentFilterId === SYSTEM_GENERAL_COMPONENT_SCOPE
                            ? null
                            : SYSTEM_GENERAL_COMPONENT_SCOPE
                        )
                      }
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                        selectedComponentFilterId === SYSTEM_GENERAL_COMPONENT_SCOPE
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100/70'
                      }`}
                    >
                      Phần chung hệ thống ({generalSystemLogsCount})
                    </button>
                    {selectedAsset.subComponents.map((comp) => {
                      const cnt = selectedAssetLogs.filter((l) => l.componentId === comp.id).length;
                      const active = selectedComponentFilterId === comp.id;
                      return (
                        <button
                          key={comp.id}
                          type="button"
                          onClick={() => setSelectedComponentFilterId(active ? null : comp.id)}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {comp.name} ({cnt})
                        </button>
                      );
                    })}
                  </div>
                )}

              {filteredSelectedLogs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                    <Wrench className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    Chưa có lịch sử sửa chữa cho{' '}
                    {selectedPoleFilterObj
                      ? `Trụ ${selectedPoleFilterObj.code}`
                      : selectedComponentFilterId === SYSTEM_GENERAL_COMPONENT_SCOPE
                        ? 'Phần chung của hệ thống'
                        : selectedComponentFilterObj
                          ? selectedComponentFilterObj.name
                          : selectedAsset.isNameManaged
                            ? selectedAsset.name
                            : selectedAsset.code}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Ghi nhận sự cố, linh kiện thay thế, số Phiếu Xuất Vật Tư (PXK) và ảnh hiện trường để truy xuất về sau.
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
                      <article
                        key={log.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 sm:p-4 space-y-3 hover:border-slate-300 transition-colors"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold">
                              #{filteredSelectedLogs.length - idx}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                              <Clock className="w-3 h-3 text-slate-500" />
                              {formatVnDateShort(log.date)}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                              {REPAIR_TYPE_LABELS[log.maintenanceType]}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${REPAIR_STATUS_META[log.status].badge}`}
                            >
                              {REPAIR_STATUS_META[log.status].label}
                            </span>
                            {(log.componentName || log.subLocation) && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                  log.componentId
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}
                              >
                                {log.componentId ? (
                                  <Layers className="w-3 h-3 text-emerald-600 shrink-0" />
                                ) : (
                                  <MapPin className="w-3 h-3 text-amber-600 shrink-0" />
                                )}
                                <span>{log.subLocation || log.componentName}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-900 text-xs font-extrabold tabular-nums">
                              {formatVnd(log.cost)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openRepairModalForAsset(selectedAsset, null, [], log)}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer transition-colors"
                              title="Sửa nhật ký"
                              aria-label="Sửa nhật ký"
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
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer transition-colors"
                              title="Xóa nhật ký"
                              aria-label="Xóa nhật ký"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="bg-white rounded-lg border border-slate-200 p-3">
                            <span className="block text-[10px] font-extrabold text-rose-700 uppercase tracking-wider mb-1">
                              Sự cố / Hư hỏng
                            </span>
                            <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                              {log.issueDescription}
                            </p>
                          </div>
                          <div className="bg-white rounded-lg border border-slate-200 p-3">
                            <span className="block text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider mb-1">
                              Xử lý &amp; Linh kiện thay thế
                            </span>
                            <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                              {log.repairAction}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                          {log.requestCode && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                              YC: {log.requestCode}
                            </span>
                          )}
                          {log.warehouseIssueCodes && log.warehouseIssueCodes.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[11px] font-bold text-slate-500">PXK:</span>
                              {log.warehouseIssueCodes.map((pxk) => (
                                <span
                                  key={pxk}
                                  className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-bold"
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
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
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
                                className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 hover:border-emerald-600 cursor-pointer transition-colors"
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
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: DANH MỤC TỔNG HỢP ==================== */}
      {subTab === 'DIRECTORY' && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 space-y-4">
          {/* Branch Pill Bar + Reset Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBranchFilter('ALL')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                  branchFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Tất cả ({assets.length})
              </button>
              {branchList.map((b) => {
                const cnt = assets.filter((a) => a.branch === b.id).length;
                if (cnt === 0 && branchFilter !== b.id) return null;
                const active = branchFilter === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBranchFilter(b.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {b.shortLabel} ({cnt})
                  </button>
                );
              })}
            </div>

            {activeDirectoryFilterCount > 0 && (
              <button
                type="button"
                onClick={resetDirectoryFilters}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Đặt lại ({activeDirectoryFilterCount})</span>
              </button>
            )}
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
            <div className="relative col-span-2 lg:col-span-2 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Lọc mã QL, mã TS, tên máy, hãng, model..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <select
              aria-label="Lọc theo vị trí"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">Tất cả vị trí</option>
              {allLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo khấu hao"
              value={depFilter}
              onChange={(e) => setDepFilter(e.target.value as any)}
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">Mọi khấu hao</option>
              <option value="VALID">Còn hạn khấu hao</option>
              <option value="EXPIRING_SOON">Sắp hết hạn (≤90 ngày)</option>
              <option value="EXPIRED">Đã hết hạn khấu hao</option>
              <option value="UNKNOWN">Chưa cập nhật KH</option>
            </select>

            <select
              aria-label="Lọc theo trạng thái vận hành"
              value={opFilter}
              onChange={(e) => setOpFilter(e.target.value as any)}
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">Mọi trạng thái</option>
              {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => (
                <option key={st} value={st}>
                  {OPERATING_STATUS_META[st].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo tình trạng thanh lý"
              value={disposalFilter}
              onChange={(e) => setDisposalFilter(e.target.value as any)}
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">Mọi tình trạng SD</option>
              {(Object.keys(DISPOSAL_STATUS_META) as AssetDisposalStatus[]).map((st) => (
                <option key={st} value={st}>
                  {DISPOSAL_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Hiển thị <strong className="text-slate-900 tabular-nums">{filteredDirectoryAssets.length}</strong> /{' '}
              <span className="tabular-nums">{assets.length}</span> thiết bị
            </span>
          </div>

          {/* Toggle chế độ Sơ đồ lưới Line (tùy chọn riêng cho Sân tập DR; mặc định hiển thị dạng danh sách chuẩn như mọi nhánh khác) */}
          {branchFilter === 'DRIVING_RANGE' && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-slate-700">
                  {drGridMode
                    ? `Sơ đồ lưới Sân tập DR (${filteredDirectoryAssets.length} thiết bị)`
                    : `Danh sách Sân tập DR (${filteredDirectoryAssets.length} thiết bị)`}
                </span>
                {drGridMode && (
                  <div className="flex items-center gap-2.5 text-[11px] font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Bình thường
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Đang sửa
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      Hư hỏng
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrGridMode((v) => !v)}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>{drGridMode ? 'Xem danh sách chuẩn' : 'Xem sơ đồ lưới'}</span>
              </button>
            </div>
          )}

          {filteredDirectoryAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2.5">
              <SlidersHorizontal className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-800">
                Không có thiết bị nào khớp điều kiện lọc hiện tại.
              </p>
              <button
                type="button"
                onClick={resetDirectoryFilters}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Đặt lại toàn bộ bộ lọc</span>
              </button>
            </div>
          ) : branchFilter === 'DRIVING_RANGE' && drGridMode ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-11 gap-2">
              {filteredDirectoryAssets.map((a) => {
                const repCount = repairMetaByAssetId.get(a.id)?.count || 0;
                const dotColor = OPERATING_STATUS_META[a.operatingStatus].dot;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => selectAssetForView(a.id, null)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      a.operatingStatus === 'BROKEN'
                        ? 'bg-rose-50 border-rose-300 hover:border-rose-400'
                        : a.operatingStatus === 'UNDER_REPAIR'
                          ? 'bg-amber-50 border-amber-300 hover:border-amber-400'
                          : 'bg-white border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <span className="font-mono text-xs font-extrabold text-slate-900 truncate">
                        {a.isNameManaged ? a.name : a.code}
                      </span>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                    </div>
                    <p className="text-[10px] text-slate-600 truncate mt-0.5">
                      {a.isNameManaged ? a.location : a.customSpecs?.lineNumber || a.name}
                    </p>
                    {repCount > 0 && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-bold tabular-nums">
                        {repCount} sửa
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {/* MOBILE CARDS (< md) */}
              <div className="md:hidden space-y-2.5">
                {filteredDirectoryAssets.map((a) => {
                  const dep = getDepreciationInfo(a.depreciationEndDate);
                  const meta = repairMetaByAssetId.get(a.id) || { count: 0, cost: 0 };
                  const poleStats =
                    a.branch === 'GOLF_LIGHTING' ? summarizeLightingCourse(a.lightingPoles || []) : null;

                  return (
                    <div
                      key={a.id}
                      onClick={() => selectAssetForView(a.id, null)}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 active:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {a.isNameManaged ? (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[10px] font-bold">
                                Theo tên
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-extrabold">
                                {a.code}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${getBranchMeta(a.branch).badgeClass}`}
                            >
                              {getBranchMeta(a.branch).shortLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${OPERATING_STATUS_META[a.operatingStatus].badge}`}
                            >
                              {OPERATING_STATUS_META[a.operatingStatus].label}
                            </span>
                          </div>
                          <p className="text-sm font-extrabold text-slate-900 mt-1 leading-snug">
                            {a.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>{a.location}</span>
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {a.fixedAssetCode && (
                            <span className="font-mono font-bold text-slate-600">
                              TS: {a.fixedAssetCode}
                            </span>
                          )}
                          {a.depreciationEndDate && (
                            <span className={`px-1.5 py-0.5 rounded border font-bold ${dep.badgeClass}`}>
                              {dep.label}
                            </span>
                          )}
                          {poleStats && poleStats.totalPoles > 0 && (
                            <span className="font-bold text-amber-800">
                              {poleStats.totalPoles} trụ · {poleStats.okLamps}/{poleStats.totalLamps} sáng
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-slate-800 tabular-nums">
                          {meta.count} sửa{meta.cost > 0 ? ` · ${formatVnd(meta.cost)}` : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRepairModalForAsset(a);
                          }}
                          className="min-h-[36px] px-1.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                        >
                          <Wrench className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Sửa máy</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQrAsset(a);
                          }}
                          className="min-h-[36px] px-1.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                        >
                          <QrCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingAsset(a);
                            setAssetModalOpen(true);
                          }}
                          className="min-h-[36px] px-1.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTargetAsset(a);
                          }}
                          className="min-h-[36px] px-1.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Xóa</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[11px] tracking-wider">
                    <tr>
                      <th className="px-3.5 py-2.5">Mã QL</th>
                      <th className="px-3.5 py-2.5">Thiết bị</th>
                      <th className="px-3.5 py-2.5">Phân nhánh</th>
                      <th className="px-3.5 py-2.5">Vị trí</th>
                      <th className="px-3.5 py-2.5 hidden xl:table-cell">Mã TS / Khấu hao</th>
                      <th className="px-3.5 py-2.5">Trạng thái</th>
                      <th className="px-3.5 py-2.5 text-right">Sửa chữa</th>
                      <th className="px-3.5 py-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDirectoryAssets.map((a) => {
                      const dep = getDepreciationInfo(a.depreciationEndDate);
                      const meta = repairMetaByAssetId.get(a.id) || { count: 0, cost: 0 };
                      const poleStats =
                        a.branch === 'GOLF_LIGHTING'
                          ? summarizeLightingCourse(a.lightingPoles || [])
                          : null;

                      return (
                        <tr
                          key={a.id}
                          onClick={() => selectAssetForView(a.id, null)}
                          className="hover:bg-slate-50/90 cursor-pointer transition-colors group"
                        >
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {a.isNameManaged ? (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-800 text-[10px] font-bold">
                                Theo tên
                              </span>
                            ) : (
                              <span className="font-mono font-extrabold text-slate-900">{a.code}</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 max-w-[280px]">
                            <p className="font-bold text-slate-900 group-hover:text-emerald-700 truncate transition-colors">
                              {a.name}
                            </p>
                            {a.subComponents && a.subComponents.length > 0 && (
                              <p className="text-[11px] font-semibold text-cyan-800 truncate">
                                {a.subComponents.length} cụm: {a.subComponents.map((c) => c.name).join(', ')}
                              </p>
                            )}
                            {(a.brand || a.model) && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {[a.brand, a.model].filter(Boolean).join(' · ')}
                              </p>
                            )}
                            {poleStats && poleStats.totalPoles > 0 && (
                              <p className="text-[11px] font-semibold text-amber-800">
                                {poleStats.totalPoles} trụ · {poleStats.okLamps}/{poleStats.totalLamps}{' '}
                                bóng sáng
                                {poleStats.brokenLamps > 0 ? ` (${poleStats.brokenLamps} hư)` : ''}
                              </p>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${getBranchMeta(a.branch).badgeClass}`}
                            >
                              {getBranchMeta(a.branch).shortLabel}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-700 font-medium whitespace-nowrap">
                            {a.location}
                          </td>
                          <td className="px-3.5 py-2.5 hidden xl:table-cell whitespace-nowrap">
                            {a.fixedAssetCode && (
                              <span className="block font-mono text-[11px] font-bold text-slate-700">
                                {a.fixedAssetCode}
                              </span>
                            )}
                            {a.depreciationEndDate && (
                              <span
                                className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${dep.badgeClass}`}
                              >
                                {dep.label}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold border ${OPERATING_STATUS_META[a.operatingStatus].badge}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${OPERATING_STATUS_META[a.operatingStatus].dot}`}
                              />
                              {OPERATING_STATUS_META[a.operatingStatus].label}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap tabular-nums">
                            <span className="font-bold text-slate-900">{meta.count} lần</span>
                            {meta.cost > 0 && (
                              <span className="block text-[10px] font-semibold text-slate-600">
                                {formatVnd(meta.cost)}
                              </span>
                            )}
                          </td>
                          <td
                            className="px-3.5 py-2.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openRepairModalForAsset(a)}
                                className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer transition-colors"
                                title="Ghi sửa chữa"
                                aria-label={`Ghi sửa chữa ${a.code}`}
                              >
                                <Wrench className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setQrAsset(a)}
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
                                title="Xem tem QR"
                                aria-label={`Xem tem QR ${a.code}`}
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAsset(a);
                                  setAssetModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-amber-50 hover:text-amber-700 cursor-pointer transition-colors"
                                title="Chỉnh sửa"
                                aria-label={`Chỉnh sửa ${a.code}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetAsset(a)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer transition-colors"
                                title="Xóa tài sản"
                                aria-label={`Xóa tài sản ${a.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* ==================== TAB 3: DASHBOARD THỐNG KÊ ==================== */}
      {subTab === 'DASHBOARD' && (
        <div className="space-y-4">
          {/* 4-Column Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => jumpToDirectoryWithFilter({})}
              className="bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-3 sm:p-4 text-left shadow-2xs cursor-pointer transition-colors min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  Tổng tài sản
                </span>
                <Package className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-1.5">
                {dashboardStats.total}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                <strong className="text-emerald-700">{dashboardStats.activeUse}</strong> đang SD ·{' '}
                {dashboardStats.disposedOrPending} thanh lý
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                jumpToDirectoryWithFilter({
                  op: dashboardStats.brokenCount > 0 ? 'BROKEN' : 'UNDER_REPAIR',
                })
              }
              className="bg-white rounded-2xl border border-slate-200 hover:border-rose-300 p-3 sm:p-4 text-left shadow-2xs cursor-pointer transition-colors min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  Hư / Đang sửa
                </span>
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${dashboardStats.needsRepair > 0 ? 'text-rose-500' : 'text-slate-400'}`}
                />
              </div>
              <p
                className={`text-xl sm:text-2xl font-black tabular-nums mt-1.5 ${
                  dashboardStats.needsRepair > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {dashboardStats.needsRepair}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                {dashboardStats.brokenCount} hư · {dashboardStats.underRepairCount} đang sửa
              </p>
            </button>

            <button
              type="button"
              onClick={() => jumpToDirectoryWithFilter({ dep: 'EXPIRED' })}
              className="bg-white rounded-2xl border border-slate-200 hover:border-amber-300 p-3 sm:p-4 text-left shadow-2xs cursor-pointer transition-colors min-w-0"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  Hết hạn KH
                </span>
                <Clock className="w-4 h-4 text-amber-500 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-black text-amber-900 tabular-nums mt-1.5">
                {dashboardStats.expiredDep}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                +{dashboardStats.expiringDep} sắp hết hạn
              </p>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  Chi phí sửa
                </span>
                <Activity className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
              <p className="text-base sm:text-xl font-black text-slate-900 tabular-nums mt-1.5 truncate">
                {formatVnd(dashboardStats.totalRepairCost)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums leading-snug">
                <strong>{dashboardStats.totalRepairs}</strong> lượt bảo trì
              </p>
            </div>
          </div>

          {/* Interactive Depreciation Audit Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                Kiểm toán Khấu hao (Bấm vào từng nhóm để lọc nhanh)
              </h3>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    key: 'VALID' as const,
                    label: 'Còn hạn khấu hao',
                    count: dashboardStats.validDep,
                    tone: 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:border-emerald-400',
                  },
                  {
                    key: 'EXPIRING_SOON' as const,
                    label: 'Sắp hết hạn (≤90 ngày)',
                    count: dashboardStats.expiringDep,
                    tone: 'border-amber-200 bg-amber-50/60 text-amber-900 hover:border-amber-400',
                  },
                  {
                    key: 'EXPIRED' as const,
                    label: 'Đã hết hạn khấu hao',
                    count: dashboardStats.expiredDep,
                    tone: 'border-rose-200 bg-rose-50/60 text-rose-900 hover:border-rose-400',
                  },
                  {
                    key: 'UNKNOWN' as const,
                    label: 'Chưa cập nhật ngày KH',
                    count: dashboardStats.unknownDep,
                    tone: 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400',
                  },
                ]
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => jumpToDirectoryWithFilter({ dep: item.key })}
                  className={`rounded-xl border px-3.5 py-2.5 text-left cursor-pointer transition-colors ${item.tone}`}
                >
                  <p className="text-[11px] font-semibold opacity-85">{item.label}</p>
                  <p className="text-lg font-black tabular-nums mt-0.5">{item.count}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Phân bổ theo Phân nhánh (Clickable) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-5 space-y-3 shadow-2xs overflow-hidden min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                  Phân bổ theo Phân nhánh
                </h3>
                <span className="text-[11px] text-slate-400 font-medium">Bấm để lọc danh mục</span>
              </div>
              <div className="space-y-2">
                {dashboardStats.byBranch.map((row) => {
                  const pct =
                    dashboardStats.total > 0 ? Math.round((row.count / dashboardStats.total) * 100) : 0;
                  return (
                    <button
                      key={row.branch.id}
                      type="button"
                      onClick={() => jumpToDirectoryWithFilter({ branch: row.branch.id })}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-50/50 hover:bg-slate-100/70 border border-transparent hover:border-slate-200 cursor-pointer transition-colors space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-bold text-slate-900 min-w-0 truncate">{row.branch.label}</span>
                        <span className="text-[11px] sm:text-xs text-slate-600 tabular-nums">
                          <strong className="text-slate-900">{row.count}</strong> ({pct}%) ·{' '}
                          {row.repairs} sửa ·{' '}
                          <strong className="text-emerald-700">{formatVnd(row.cost)}</strong>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-200/70 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-800 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Phân bổ theo Khu vực / Vị trí (Clickable) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                  Phân bổ theo Khu vực / Vị trí
                </h3>
                <span className="text-[11px] text-slate-400 font-medium">Số liệu thực tế 100%</span>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Khu vực</th>
                      <th className="px-3 py-2 text-right">Số TB</th>
                      <th className="px-3 py-2 text-right">Lượt sửa</th>
                      <th className="px-3 py-2 text-right">Chi phí</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboardStats.byLocation.map((r) => (
                      <tr
                        key={r.location}
                        onClick={() => jumpToDirectoryWithFilter({ location: r.location })}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-2 font-bold text-slate-800">{r.location}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-slate-900">
                          {r.count}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                          {r.repairs}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-700">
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
            <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
              Top Thiết Bị Sửa Chữa Nhiều / Chi Phí Cao (Hỗ trợ đánh giá Thanh lý)
            </h3>
            {dashboardStats.topProblemAssets.length === 0 ? (
              <p className="text-xs text-slate-500 py-5 text-center">
                Chưa có dữ liệu sửa chữa nào để xếp hạng.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {dashboardStats.topProblemAssets.map((item, i) => (
                  <button
                    key={item.asset.id}
                    type="button"
                    onClick={() => selectAssetForView(item.asset.id, null)}
                    className="w-full px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between gap-3 text-left text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-slate-900 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">
                          <span className="font-mono text-emerald-700 mr-1.5">
                            {item.asset.code}
                          </span>
                          {item.asset.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.asset.location}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-extrabold text-rose-700">{formatVnd(item.cost)}</p>
                      <p className="text-[11px] text-slate-600">{item.repairs} lần sửa</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      <AssetFormModal
        isOpen={assetModalOpen}
        editingAsset={editingAsset}
        branchConfigs={assetBranchConfig}
        onAddBranch={(params) => {
          const created = addAssetBranch(params);
          if (created) showToast(`Đã thêm phân nhánh "${created.shortLabel}".`);
          return created;
        }}
        onRenameBranch={(branchId, newName) => {
          renameAssetBranch(branchId, newName);
          showToast(`Đã đổi tên phân nhánh thành "${newName}".`);
        }}
        onDeleteBranch={(branchId) => {
          deleteAssetBranch(branchId);
          showToast('Đã xóa phân nhánh khỏi danh sách.');
        }}
        onAddLocation={(branchId, locName) => {
          addBranchLocation(branchId, locName);
          showToast(`Đã thêm vị trí "${locName}".`);
        }}
        onRenameLocation={(branchId, oldLoc, newLoc) => {
          renameBranchLocation(branchId, oldLoc, newLoc);
          showToast(`Đã đổi tên vị trí "${oldLoc}" → "${newLoc}".`);
        }}
        onDeleteLocation={(branchId, locName) => {
          deleteBranchLocation(branchId, locName);
          showToast(`Đã xóa vị trí "${locName}" khỏi danh sách gợi ý.`);
        }}
        onDeleteAsset={(target) => setDeleteTargetAsset(target)}
        onClose={() => setAssetModalOpen(false)}
        onSave={async (data) => {
          const res = await saveAsset(data);
          if (res.ok && res.asset) {
            selectAssetForView(res.asset.id, null);
            const label = res.asset.isNameManaged ? res.asset.name : res.asset.code;
            const subCount = res.asset.subComponents?.length || 0;
            showToast(
              editingAsset
                ? `Đã cập nhật ${label}.`
                : res.asset.isSystem && subCount > 0
                  ? `Đã tạo hệ thống ${label} (${subCount} thiết bị con).`
                  : `Đã thêm tài sản ${label}.`
            );
          }
          return res;
        }}
      />

      <RepairLogModal
        isOpen={repairModalOpen}
        asset={repairModalAsset || selectedAsset}
        editingLog={editingLog}
        prefillPole={prefillPole}
        prefillLamps={prefillLamps}
        prefillComponentId={
          !editingLog &&
          selectedAsset &&
          (!repairModalAsset || repairModalAsset.id === selectedAsset.id)
            ? selectedComponentFilterId
            : null
        }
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

      {/* Modal Xác Nhận Xóa Tài Sản (hoạt động ổn định trên cả mobile PWA & desktop) */}
      {deleteTargetAsset && (
        <div
          onClick={() => setDeleteTargetAsset(null)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Xác nhận xóa tài sản
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Bạn có chắc chắn muốn xóa tài sản{' '}
                    <strong className="text-slate-900">
                      {deleteTargetAsset.isNameManaged
                        ? deleteTargetAsset.name
                        : `${deleteTargetAsset.code} — ${deleteTargetAsset.name}`}
                    </strong>{' '}
                    ({deleteTargetAsset.location}) không?
                  </p>
                </div>
              </div>

              {(() => {
                const logCount = repairMetaByAssetId.get(deleteTargetAsset.id)?.count || 0;
                const compCount = deleteTargetAsset.subComponents?.length || 0;
                const poleCount = deleteTargetAsset.lightingPoles?.length || 0;
                return (
                  <div className="rounded-xl bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 space-y-1">
                    <p className="font-bold">Lưu ý: Thao tác này không thể hoàn tác.</p>
                    <p className="text-[11px] text-rose-800">
                      Toàn bộ dữ liệu liên quan sẽ bị xóa kèm:{' '}
                      <strong>{logCount}</strong> dòng lịch sử sửa chữa
                      {compCount > 0 ? `, ${compCount} thiết bị con` : ''}
                      {poleCount > 0 ? `, ${poleCount} trụ đèn` : ''}.
                    </p>
                  </div>
                );
              })()}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetAsset(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTargetAsset;
                  const remaining = assets.filter((a) => a.id !== target.id);
                  deleteAsset(target.id);
                  if (selectedAssetId === target.id) {
                    setSelectedAssetId(remaining[0]?.id || null);
                    setSelectedPoleFilterId(null);
                    setSelectedComponentFilterId(null);
                  }
                  setDeleteTargetAsset(null);
                  showToast(
                    `Đã xóa tài sản "${target.isNameManaged ? target.name : target.code}".`
                  );
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa vĩnh viễn</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
