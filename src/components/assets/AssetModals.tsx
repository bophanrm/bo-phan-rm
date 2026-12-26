'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  AlertCircle,
  Camera,
  Loader2,
  CheckCircle2,
  Upload,
  Download,
  Printer,
  Copy,
  Check,
  Wrench,
  Package,
  Lightbulb,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Layers,
} from 'lucide-react';
import type {
  Asset,
  AssetBranch,
  AssetBranchConfigItem,
  AssetDisposalStatus,
  AssetOperatingStatus,
  AssetRepairLog,
  AssetRepairStatus,
  AssetRepairType,
  AssetSubComponent,
  Attachment,
  LightingPole,
  User,
} from '@/types';
import {
  DISPOSAL_STATUS_META,
  OPERATING_STATUS_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  formatLightingSubLocation,
  getEffectiveBranchList,
  getEffectiveBranchMeta,
  getLampDisplayLabel,
  getPoleHoleLabel,
  parseWarehouseCodes,
  syncPoleLampStatuses,
} from '@/utils/assetHelper';
import {
  ParsedAssetImportResult,
  downloadAssetExcelTemplate,
  parseAssetExcelImport,
} from '@/utils/assetExportHelper';
import { getVnDateString } from '@/utils/eventHelper';
import { getPersonalName } from '@/utils/nameHelper';
import { compressImage } from '@/lib/imageCompression';

// ==================== 1. MODAL THÊM / SỬA TÀI SẢN ====================
interface AssetFormModalProps {
  isOpen: boolean;
  editingAsset: Asset | null;
  branchConfigs?: AssetBranchConfigItem[];
  onAddBranch?: (params: {
    name: string;
    prefixHint?: string;
    defaultLocation?: string;
  }) => AssetBranchConfigItem | null;
  onRenameBranch?: (branchId: string, newName: string) => void;
  onDeleteBranch?: (branchId: string) => void;
  onAddLocation?: (branchId: string, locationName: string) => void;
  onRenameLocation?: (branchId: string, oldLocation: string, newLocation: string) => void;
  onDeleteLocation?: (branchId: string, locationName: string) => void;
  onDeleteAsset?: (asset: Asset) => void;
  onClose: () => void;
  onSave: (
    data: Partial<Asset> & {
      id?: string;
      code?: string;
      name: string;
      branch: AssetBranch;
      location: string;
    }
  ) => Promise<{ ok: boolean; asset?: Asset; error?: string }>;
}

export function AssetFormModal({
  isOpen,
  editingAsset,
  branchConfigs,
  onAddBranch,
  onRenameBranch,
  onDeleteBranch,
  onAddLocation,
  onRenameLocation,
  onDeleteLocation,
  onDeleteAsset,
  onClose,
  onSave,
}: AssetFormModalProps) {
  const [assetMode, setAssetMode] = useState<'SINGLE' | 'SYSTEM'>('SINGLE');
  const [branch, setBranch] = useState<AssetBranch>('FNB');
  const [code, setCode] = useState('');
  const [isNameManaged, setIsNameManaged] = useState(false);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [subComponents, setSubComponents] = useState<AssetSubComponent[]>([]);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [powerWatt, setPowerWatt] = useState('');
  const [specs, setSpecs] = useState('');
  const [customSpecs, setCustomSpecs] = useState<Record<string, string>>({});
  const [operatingStatus, setOperatingStatus] = useState<AssetOperatingStatus>('NORMAL');
  const [showAccounting, setShowAccounting] = useState(true);
  const [fixedAssetCode, setFixedAssetCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [depreciationEndDate, setDepreciationEndDate] = useState('');
  const [disposalStatus, setDisposalStatus] = useState<AssetDisposalStatus>('ACTIVE');
  const [disposalDate, setDisposalDate] = useState('');
  const [disposalNote, setDisposalNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quản lý trực tiếp Phân nhánh & Vị trí ngay tại Phần 1
  const [addingBranch, setAddingBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchPrefix, setNewBranchPrefix] = useState('');
  const [manageBranchesMode, setManageBranchesMode] = useState(false);
  const [renamingBranchId, setRenamingBranchId] = useState<string | null>(null);
  const [renameBranchInput, setRenameBranchInput] = useState('');

  const [addingLocation, setAddingLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const [manageLocationsMode, setManageLocationsMode] = useState(false);
  const [renamingLocationOld, setRenamingLocationOld] = useState<string | null>(null);
  const [renameLocationInput, setRenameLocationInput] = useState('');

  const effectiveBranchList = getEffectiveBranchList(branchConfigs);

  useEffect(() => {
    if (!isOpen) return;
    if (editingAsset) {
      const initialIsSystem = Boolean(
        editingAsset.isSystem || (editingAsset.subComponents && editingAsset.subComponents.length > 0)
      );
      setAssetMode(initialIsSystem ? 'SYSTEM' : 'SINGLE');
      setBranch(editingAsset.branch);
      setIsNameManaged(Boolean(editingAsset.isNameManaged));
      setCode(editingAsset.isNameManaged ? '' : editingAsset.code);
      setName(editingAsset.name);
      setLocation(editingAsset.location);
      setSubComponents(
        (editingAsset.subComponents || []).map((c) => ({
          ...c,
        }))
      );
      setBrand(editingAsset.brand || '');
      setModel(editingAsset.model || '');
      setSerialNumber(editingAsset.serialNumber || '');
      setPowerWatt(editingAsset.powerWatt || '');
      setSpecs(editingAsset.specs || '');
      setCustomSpecs(editingAsset.customSpecs || {});
      setOperatingStatus(editingAsset.operatingStatus || 'NORMAL');
      setFixedAssetCode(editingAsset.fixedAssetCode || '');
      setStartDate(editingAsset.startDate || '');
      setDepreciationEndDate(editingAsset.depreciationEndDate || '');
      setDisposalStatus(editingAsset.disposalStatus || 'ACTIVE');
      setDisposalDate(editingAsset.disposalDate || '');
      setDisposalNote(editingAsset.disposalNote || '');
      setPhotoUrl(editingAsset.photoUrl);
      const hasAcc = Boolean(
        (!initialIsSystem &&
          getEffectiveBranchMeta(editingAsset.branch, branchConfigs).showAccountingByDefault) ||
          editingAsset.fixedAssetCode ||
          editingAsset.startDate ||
          editingAsset.depreciationEndDate ||
          editingAsset.disposalStatus !== 'ACTIVE'
      );
      setShowAccounting(hasAcc);
    } else {
      const firstBranchId = effectiveBranchList[0]?.id || 'FNB';
      const firstMeta = getEffectiveBranchMeta(firstBranchId, branchConfigs);
      setAssetMode('SINGLE');
      setBranch(firstBranchId);
      setIsNameManaged(firstBranchId === 'UTILITIES');
      setCode('');
      setName('');
      setLocation(firstMeta.defaultLocations[0] || '');
      setSubComponents([]);
      setBrand('');
      setModel('');
      setSerialNumber('');
      setPowerWatt('');
      setSpecs('');
      setCustomSpecs({});
      setOperatingStatus('NORMAL');
      setFixedAssetCode('');
      setStartDate('');
      setDepreciationEndDate('');
      setDisposalStatus('ACTIVE');
      setDisposalDate('');
      setDisposalNote('');
      setPhotoUrl(undefined);
      setShowAccounting(true);
    }
    setAddingBranch(false);
    setManageBranchesMode(false);
    setRenamingBranchId(null);
    setAddingLocation(false);
    setManageLocationsMode(false);
    setRenamingLocationOld(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingAsset]);

  if (!isOpen) return null;

  const branchMeta = getEffectiveBranchMeta(branch, branchConfigs);

  const createBlankSubComponent = (): AssetSubComponent => ({
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    specs: '',
    status: 'NORMAL',
  });

  const handleModeSwitch = (nextMode: 'SINGLE' | 'SYSTEM') => {
    setAssetMode(nextMode);
    if (nextMode === 'SYSTEM') {
      setSubComponents((prev) => (prev.length === 0 ? [createBlankSubComponent()] : prev));
    }
    if (!editingAsset) {
      if (nextMode === 'SYSTEM') {
        setIsNameManaged(true);
        setShowAccounting(false);
      } else {
        setIsNameManaged(branch === 'UTILITIES');
        setShowAccounting(branchMeta.showAccountingByDefault);
      }
    }
  };

  const handleAddSubComponentRow = () => {
    setSubComponents((prev) => [...prev, createBlankSubComponent()]);
  };

  const handleUpdateSubComponentRow = (id: string, patch: Partial<AssetSubComponent>) => {
    setSubComponents((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleRemoveSubComponentRow = (id: string) => {
    setSubComponents((prev) => prev.filter((c) => c.id !== id));
  };

  const handleBranchChange = (nextBranch: AssetBranch) => {
    setBranch(nextBranch);
    setRenamingLocationOld(null);
    setAddingLocation(false);
    const nextMeta = getEffectiveBranchMeta(nextBranch, branchConfigs);
    if (!editingAsset) {
      if (assetMode === 'SYSTEM') {
        setShowAccounting(false);
        setIsNameManaged(true);
      } else {
        setShowAccounting(nextMeta.showAccountingByDefault);
        if (nextBranch === 'UTILITIES') {
          setIsNameManaged(true);
        }
      }
      if (nextMeta.defaultLocations.length > 0) {
        setLocation(nextMeta.defaultLocations[0]);
      }
    }
  };

  const handleConfirmAddBranch = () => {
    const clean = newBranchName.trim();
    if (!clean || !onAddBranch) return;
    const created = onAddBranch({
      name: clean,
      prefixHint: newBranchPrefix.trim() || undefined,
      defaultLocation: clean,
    });
    if (created) {
      setBranch(created.id);
      if (!editingAsset) setLocation(created.locations[0] || clean);
    }
    setNewBranchName('');
    setNewBranchPrefix('');
    setAddingBranch(false);
  };

  const handleConfirmRenameBranch = () => {
    if (!renamingBranchId || !renameBranchInput.trim() || !onRenameBranch) return;
    onRenameBranch(renamingBranchId, renameBranchInput.trim());
    setRenamingBranchId(null);
    setRenameBranchInput('');
  };

  const handleConfirmAddLocation = () => {
    const clean = newLocationName.trim();
    if (!clean || !onAddLocation) return;
    onAddLocation(branch, clean);
    setLocation(clean);
    setNewLocationName('');
    setAddingLocation(false);
  };

  const handleConfirmRenameLocation = () => {
    if (!renamingLocationOld || !renameLocationInput.trim() || !onRenameLocation) return;
    const nextName = renameLocationInput.trim();
    onRenameLocation(branch, renamingLocationOld, nextName);
    if (location.trim() === renamingLocationOld.trim()) {
      setLocation(nextName);
    }
    setRenamingLocationOld(null);
    setRenameLocationInput('');
  };

  const handlePhotoSelect = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setUploadingPhoto(true);
    try {
      const comp = await compressImage(files[0], 960, 960, 0.72);
      setPhotoUrl(comp.dataUrl);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const cleanedCustom: Record<string, string> = {};
    Object.entries(customSpecs).forEach(([k, v]) => {
      if (v && v.trim()) cleanedCustom[k] = v.trim();
    });

    const cleanedSubComponents: AssetSubComponent[] = subComponents
      .map((c) => ({
        ...c,
        id: c.id || `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: c.name.trim(),
        category: c.category?.trim() || undefined,
        specs: c.specs?.trim() || undefined,
        status: c.status || 'NORMAL',
      }))
      .filter((c) => Boolean(c.name));

    const res = await onSave({
      id: editingAsset?.id,
      code: isNameManaged ? '' : code,
      isNameManaged: isNameManaged || !code.trim(),
      isSystem: assetMode === 'SYSTEM',
      subComponents: assetMode === 'SYSTEM' ? cleanedSubComponents : editingAsset?.subComponents,
      name,
      branch,
      location,
      brand,
      model,
      serialNumber,
      powerWatt,
      specs,
      customSpecs: Object.keys(cleanedCustom).length > 0 ? cleanedCustom : undefined,
      operatingStatus,
      fixedAssetCode: showAccounting ? fixedAssetCode : editingAsset?.fixedAssetCode,
      startDate: showAccounting ? startDate : editingAsset?.startDate,
      depreciationEndDate: showAccounting ? depreciationEndDate : editingAsset?.depreciationEndDate,
      disposalStatus: showAccounting ? disposalStatus : editingAsset?.disposalStatus || 'ACTIVE',
      disposalDate: showAccounting && disposalStatus !== 'ACTIVE' ? disposalDate : undefined,
      disposalNote: showAccounting && disposalStatus !== 'ACTIVE' ? disposalNote : undefined,
      photoUrl,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Không thể lưu tài sản.');
      return;
    }
    onClose();
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-3xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                assetMode === 'SYSTEM'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {assetMode === 'SYSTEM' ? <Layers className="w-5 h-5" /> : <Package className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900 truncate">
                {editingAsset
                  ? `Chỉnh sửa ${editingAsset.isNameManaged ? editingAsset.name : editingAsset.code}`
                  : assetMode === 'SYSTEM'
                    ? 'Thêm Hệ Thống Nhiều Thiết Bị'
                    : 'Thêm Tài Sản / Thiết Bị Mới'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {assetMode === 'SYSTEM'
                  ? 'Khai báo tên hệ thống và toàn bộ thiết bị con bên trong trên cùng 1 màn hình'
                  : 'Thông số tự thích ứng theo Phân nhánh (FnB, Sân tập DR, Đèn sân Golf, Trạm bơm...)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 sm:px-5 py-4 sm:py-5 space-y-4 sm:space-y-5 bg-slate-50/70 text-sm">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-bold text-rose-800"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Chọn Kiểu tài sản: Thiết bị đơn lẻ vs Hệ thống nhiều thiết bị */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleModeSwitch('SINGLE')}
                className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer flex items-start gap-3 ${
                  assetMode === 'SINGLE'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    assetMode === 'SINGLE'
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Package className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold tracking-tight">Thiết bị đơn lẻ</p>
                  <p
                    className={`text-[11px] mt-0.5 leading-snug ${
                      assetMode === 'SINGLE' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    Tủ mát, Lò nướng, Máy banh, Đèn sân...
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeSwitch('SYSTEM')}
                className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer flex items-start gap-3 ${
                  assetMode === 'SYSTEM'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    assetMode === 'SYSTEM'
                      ? 'bg-white/15 text-white'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                  }`}
                >
                  <Layers className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold tracking-tight">Hệ thống nhiều thiết bị</p>
                  <p
                    className={`text-[11px] mt-0.5 leading-snug ${
                      assetMode === 'SYSTEM' ? 'text-emerald-100' : 'text-slate-500'
                    }`}
                  >
                    Trạm bơm, Phòng máy phát, Cụm lạnh... (khai báo luôn thiết bị con)
                  </p>
                </div>
              </button>
            </section>

            {/* Chọn Phân nhánh & Quản lý Vị trí */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-extrabold text-slate-800 uppercase">
                    1. Phân nhánh thiết bị *
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Cấp 1 (Nhóm lớn / Bộ phận) — dùng để lọc danh mục. Bấm &ldquo;Sửa / Xóa nhánh&rdquo; để đổi tên hoặc xóa bớt nhánh có sẵn.
                  </p>
                </div>
                {(onAddBranch || onRenameBranch || onDeleteBranch) && (
                  <div className="flex items-center gap-1.5">
                    {onAddBranch && (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingBranch((v) => !v);
                          setRenamingBranchId(null);
                        }}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          addingBranch
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm phân nhánh</span>
                      </button>
                    )}
                    {(onRenameBranch || onDeleteBranch) && (
                      <button
                        type="button"
                        onClick={() => {
                          setManageBranchesMode((v) => !v);
                          setRenamingBranchId(null);
                          setAddingBranch(false);
                        }}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          manageBranchesMode
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{manageBranchesMode ? 'Xong' : 'Sửa / Xóa nhánh'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Form mini thêm phân nhánh mới */}
              {addingBranch && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmAddBranch();
                        }
                      }}
                      placeholder="Tên phân nhánh mới (VD: Khu Buggy / Clubhouse)..."
                      className="sm:col-span-2 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                    />
                    <input
                      type="text"
                      value={newBranchPrefix}
                      onChange={(e) => setNewBranchPrefix(e.target.value)}
                      placeholder="Mã gợi ý (VD: BG01)"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-xs uppercase outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingBranch(false);
                        setNewBranchName('');
                        setNewBranchPrefix('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmAddBranch}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Lưu phân nhánh
                    </button>
                  </div>
                </div>
              )}

              {/* Form mini sửa tên phân nhánh đang chọn sửa */}
              {renamingBranchId && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={renameBranchInput}
                    onChange={(e) => setRenameBranchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmRenameBranch();
                      }
                    }}
                    placeholder="Nhập tên mới cho phân nhánh..."
                    className="flex-1 min-w-0 w-full sm:w-auto min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmRenameBranch}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Lưu tên
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingBranchId(null)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {effectiveBranchList.map((b) => {
                  const active = branch === b.id;
                  return (
                    <div key={b.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => handleBranchChange(b.id)}
                        className={`min-h-[38px] px-3 py-1.5 border text-xs font-bold transition-colors cursor-pointer ${
                          manageBranchesMode ? 'rounded-l-xl border-r-0' : 'rounded-xl'
                        } ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {b.shortLabel}
                      </button>
                      {manageBranchesMode && (
                        <div className="inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingBranchId(b.id);
                              setRenameBranchInput(b.shortLabel);
                            }}
                            title={`Đổi tên phân nhánh "${b.shortLabel}"`}
                            className={`min-h-[38px] px-2 border border-slate-200 bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer ${
                              onDeleteBranch && effectiveBranchList.length > 1
                                ? 'border-r-0'
                                : 'rounded-r-xl'
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {onDeleteBranch && effectiveBranchList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Xóa phân nhánh "${b.shortLabel}" khỏi danh sách?`)) {
                                  const fallback = effectiveBranchList.find((x) => x.id !== b.id);
                                  onDeleteBranch(b.id);
                                  if (branch === b.id && fallback) {
                                    setBranch(fallback.id);
                                    if (!editingAsset) {
                                      setLocation(fallback.defaultLocations[0] || '');
                                    }
                                  }
                                }
                              }}
                              title={`Xóa phân nhánh "${b.shortLabel}"`}
                              className="min-h-[38px] px-2 rounded-r-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quản lý Vị trí thuộc phân nhánh đang chọn */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Vị trí con thuộc &ldquo;{branchMeta.shortLabel}&rdquo;</span>
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Cấp 2 (Khu vực đặt máy bên trong nhánh đang chọn) — bấm để điền nhanh vào ô Vị trí.
                    </p>
                  </div>
                  {(onAddLocation || onRenameLocation || onDeleteLocation) && (
                    <div className="flex items-center gap-1.5">
                      {onAddLocation && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingLocation((v) => !v);
                            setRenamingLocationOld(null);
                          }}
                          className={`min-h-[28px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            addingLocation
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                          <span>Thêm vị trí</span>
                        </button>
                      )}
                      {(onRenameLocation || onDeleteLocation) && (
                        <button
                          type="button"
                          onClick={() => {
                            setManageLocationsMode((v) => !v);
                            setRenamingLocationOld(null);
                            setAddingLocation(false);
                          }}
                          className={`min-h-[28px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            manageLocationsMode
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{manageLocationsMode ? 'Xong' : 'Sửa / Xóa vị trí'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {addingLocation && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmAddLocation();
                        }
                      }}
                      placeholder={`Nhập tên vị trí mới cho nhánh ${branchMeta.shortLabel}...`}
                      className="flex-1 min-w-0 w-full sm:w-auto min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmAddLocation}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Lưu vị trí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingLocation(false);
                        setNewLocationName('');
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                )}

                {renamingLocationOld && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={renameLocationInput}
                      onChange={(e) => setRenameLocationInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmRenameLocation();
                        }
                      }}
                      placeholder="Nhập tên vị trí mới..."
                      className="flex-1 min-w-0 w-full sm:w-auto min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmRenameLocation}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Lưu tên mới
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingLocationOld(null)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {branchMeta.defaultLocations.map((loc) => {
                    const selected = location.trim().toLowerCase() === loc.trim().toLowerCase();
                    return (
                      <div key={loc} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => setLocation(loc)}
                          className={`min-h-[32px] px-2.5 py-1 border text-xs font-bold cursor-pointer transition-colors ${
                            manageLocationsMode ? 'rounded-l-lg border-r-0' : 'rounded-lg'
                          } ${
                            selected
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {loc}
                        </button>
                        {manageLocationsMode && (
                          <div className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingLocationOld(loc);
                                setRenameLocationInput(loc);
                              }}
                              title={`Đổi tên vị trí "${loc}"`}
                              className={`min-h-[32px] px-1.5 border border-slate-200 bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer ${
                                onDeleteLocation ? 'border-r-0' : 'rounded-r-lg'
                              }`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {onDeleteLocation && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Xóa vị trí "${loc}" khỏi gợi ý nhánh này?`)) {
                                    onDeleteLocation(branch, loc);
                                  }
                                }}
                                title={`Xóa vị trí "${loc}"`}
                                className="min-h-[32px] px-1.5 rounded-r-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {branchMeta.defaultLocations.length === 0 && (
                    <span className="text-xs text-slate-400">
                      Chưa có vị trí gợi ý. Bấm &ldquo;+ Thêm vị trí&rdquo; để tạo mới.
                    </span>
                  )}
                </div>
              </div>
            </section>

            {/* Thông tin lõi */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold text-slate-800 uppercase">
                  {assetMode === 'SYSTEM'
                    ? '2. Thông tin Hệ thống & Vị trí'
                    : '2. Thông tin định danh & Vị trí'}
                </h4>
                <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNameManaged}
                    onChange={(e) => setIsNameManaged(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                  />
                  <span>Quản lý bằng Tên (Không cần dán mã tem)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {!isNameManaged && (
                  <div>
                    <label htmlFor="ast-code" className="block text-xs font-bold text-slate-700 mb-1">
                      Mã số quản lý (Tem dán)
                    </label>
                    <input
                      id="ast-code"
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder={`VD: ${branchMeta.prefixHint} (bỏ trống = theo tên)`}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold uppercase text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                )}
                <div className={isNameManaged ? 'sm:col-span-3' : 'sm:col-span-2'}>
                  <label htmlFor="ast-name" className="block text-xs font-bold text-slate-700 mb-1">
                    {assetMode === 'SYSTEM' ? 'Tên Hệ thống / Cụm thiết bị' : 'Tên thiết bị / Hệ thống'}{' '}
                    <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="ast-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      assetMode === 'SYSTEM' || isNameManaged
                        ? 'VD: Trạm Bơm Tưới Nam / Trạm Bơm Tưới Bắc / Phòng Máy Phát...'
                        : 'VD: Lò nướng đa năng 7 khay / Máy banh số 1...'
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                  {isNameManaged && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      {assetMode === 'SYSTEM'
                        ? 'Quản lý trực tiếp bằng tên, không cần dán mã tem — khai báo luôn các thiết bị con ở Mục 3 bên dưới.'
                        : 'Tài sản quản lý theo tên không cần nhập mã tem.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ast-loc" className="block text-xs font-bold text-slate-700 mb-1">
                    Khu vực / Vị trí lắp đặt *
                  </label>
                  <input
                    id="ast-loc"
                    type="text"
                    list="asset-location-suggestions"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="VD: Bếp Terrace / Sân tập / Sân Desert..."
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <datalist id="asset-location-suggestions">
                    {branchMeta.defaultLocations.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label htmlFor="ast-op-status" className="block text-xs font-bold text-slate-700 mb-1">
                    Trạng thái vận hành
                  </label>
                  <select
                    id="ast-op-status"
                    value={operatingStatus}
                    onChange={(e) => setOperatingStatus(e.target.value as AssetOperatingStatus)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {OPERATING_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ảnh đại diện thiết bị */}
              <div className="flex items-center gap-3 pt-1">
                {photoUrl && (
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0">
                    <img src={photoUrl} alt="Ảnh thiết bị" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotoUrl(undefined)}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <label className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-2 cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <Camera className="w-4 h-4 text-blue-600" />
                  )}
                  <span>{photoUrl ? 'Đổi ảnh thiết bị' : 'Chụp / Tải ảnh thiết bị'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handlePhotoSelect(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </section>

            {/* Mục 3: Danh sách thiết bị con (khi chọn Hệ thống) HOẶC Thông số kỹ thuật (khi chọn Thiết bị đơn lẻ) */}
            {assetMode === 'SYSTEM' && branch !== 'GOLF_LIGHTING' ? (
              <section className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900 uppercase inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-emerald-600" />
                      <span>3. Danh sách thiết bị bên trong hệ thống</span>
                      {subComponents.filter((c) => c.name.trim()).length > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[11px] tabular-nums">
                          {subComponents.filter((c) => c.name.trim()).length} thiết bị
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Nhập từng thiết bị con bên trong hệ thống — bấm Lưu 1 lần là xong.
                    </p>
                  </div>
                </div>

                {/* Danh sách dòng thiết bị con nhập trực tiếp */}
                {subComponents.length > 0 && (
                  <div className="space-y-2">
                    {subComponents.map((comp, idx) => (
                      <div
                        key={comp.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center"
                      >
                        <div className="sm:col-span-6 flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-slate-900 text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={comp.name}
                            onChange={(e) =>
                              handleUpdateSubComponentRow(comp.id, { name: e.target.value })
                            }
                            placeholder="Tên thiết bị (VD: Tủ điều khiển, Bơm số 1...)"
                            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 outline-none focus:border-emerald-600"
                          />
                          <button
                            type="button"
                            aria-label={`Xóa dòng ${idx + 1}`}
                            onClick={() => handleRemoveSubComponentRow(comp.id)}
                            className="sm:hidden min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="sm:col-span-5 min-w-0">
                          <input
                            type="text"
                            value={comp.specs || ''}
                            onChange={(e) =>
                              handleUpdateSubComponentRow(comp.id, { specs: e.target.value })
                            }
                            placeholder="Thông số (tùy chọn)"
                            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div className="hidden sm:flex sm:col-span-1 justify-end">
                          <button
                            type="button"
                            aria-label={`Xóa dòng ${idx + 1}`}
                            onClick={() => handleRemoveSubComponentRow(comp.id)}
                            className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Nút thêm dòng thiết bị */}
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={handleAddSubComponentRow}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm thiết bị</span>
                  </button>
                </div>

                {/* Ghi chú ngắn cho hệ thống */}
                <div className="pt-2 border-t border-slate-100">
                  <label htmlFor="ast-specs" className="block text-xs font-bold text-slate-700 mb-1">
                    Ghi chú chung của hệ thống (tùy chọn)
                  </label>
                  <input
                    id="ast-specs"
                    type="text"
                    value={specs}
                    onChange={(e) => setSpecs(e.target.value)}
                    placeholder="VD: Nguồn cấp 3 pha 380V, khu vực phục vụ..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:border-emerald-600"
                  />
                </div>
              </section>
            ) : (
              <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
                <h4 className="text-xs font-extrabold text-slate-800 uppercase">
                  3. Thông số kỹ thuật ({branchMeta.shortLabel})
                </h4>

                {branch === 'GOLF_LIGHTING' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900">
                    <strong>Lưu ý nhánh Chiếu sáng sân Golf:</strong> Sau khi bấm Lưu, bạn sẽ thêm từng <strong>Trụ đèn</strong> và <strong>Bóng đèn (LED / Halogen)</strong> trực tiếp trên bản đồ hố 7–8–9.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="ast-brand" className="block text-xs font-bold text-slate-700 mb-1">
                      Hãng / Thương hiệu
                    </label>
                    <input
                      id="ast-brand"
                      type="text"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="VD: Berjaya / UNOX"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="ast-model" className="block text-xs font-bold text-slate-700 mb-1">
                      Mã sản phẩm (Model)
                    </label>
                    <input
                      id="ast-model"
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="VD: BS6DUC/Z"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="ast-serial" className="block text-xs font-bold text-slate-700 mb-1">
                      Số Serial
                    </label>
                    <input
                      id="ast-serial"
                      type="text"
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder="Tùy chọn"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="ast-power" className="block text-xs font-bold text-slate-700 mb-1">
                      Điện năng tiêu thụ (W)
                    </label>
                    <input
                      id="ast-power"
                      type="text"
                      value={powerWatt}
                      onChange={(e) => setPowerWatt(e.target.value)}
                      placeholder="VD: 11700 hoặc 801 - 885"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {branchMeta.specFields.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {branchMeta.specFields.map((field) => (
                      <div key={field.key}>
                        <label
                          htmlFor={`spec-${field.key}`}
                          className="block text-xs font-bold text-indigo-900 mb-1"
                        >
                          {field.label}
                        </label>
                        <input
                          id={`spec-${field.key}`}
                          type="text"
                          value={customSpecs[field.key] || ''}
                          onChange={(e) =>
                            setCustomSpecs((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50/30 text-xs sm:text-sm outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label htmlFor="ast-specs" className="block text-xs font-bold text-slate-700 mb-1">
                    Ghi chú kỹ thuật bổ sung
                  </label>
                  <textarea
                    id="ast-specs"
                    rows={2}
                    value={specs}
                    onChange={(e) => setSpecs(e.target.value)}
                    placeholder="Thông số đặc biệt, lưu ý an toàn, nhà cung cấp bảo hành..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </section>
            )}

            {/* Khối Kế toán, Khấu hao & Thanh lý (có thể bật/tắt tùy nhánh) */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <span className="block text-xs font-extrabold text-slate-800 uppercase">
                    4. Thông tin Kế toán, Khấu hao &amp; Thanh lý
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Tự động tính tình trạng khấu hao theo ngày GMT+7 (có thể tắt nếu thiết bị không theo dõi khấu hao riêng)
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={showAccounting}
                  onChange={(e) => setShowAccounting(e.target.checked)}
                  className="w-5 h-5 rounded text-blue-600 cursor-pointer shrink-0"
                />
              </label>

              {showAccounting && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="ast-fixed" className="block text-xs font-bold text-slate-700 mb-1">
                        Mã tài sản cố định (Kế toán)
                      </label>
                      <input
                        id="ast-fixed"
                        type="text"
                        value={fixedAssetCode}
                        onChange={(e) => setFixedAssetCode(e.target.value)}
                        placeholder="VD: 130-1171 / TTBRT268"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs sm:text-sm uppercase outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="ast-start" className="block text-xs font-bold text-slate-700 mb-1">
                        Ngày bắt đầu sử dụng
                      </label>
                      <input
                        id="ast-start"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="ast-end" className="block text-xs font-bold text-slate-700 mb-1">
                        Ngày kết thúc khấu hao
                      </label>
                      <input
                        id="ast-end"
                        type="date"
                        value={depreciationEndDate}
                        onChange={(e) => setDepreciationEndDate(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="ast-disp" className="block text-xs font-bold text-slate-700 mb-1">
                        Tình trạng thanh lý
                      </label>
                      <select
                        id="ast-disp"
                        value={disposalStatus}
                        onChange={(e) => setDisposalStatus(e.target.value as AssetDisposalStatus)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {(Object.keys(DISPOSAL_STATUS_META) as AssetDisposalStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {DISPOSAL_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {disposalStatus !== 'ACTIVE' && (
                      <>
                        <div>
                          <label htmlFor="ast-disp-date" className="block text-xs font-bold text-slate-700 mb-1">
                            Ngày thanh lý
                          </label>
                          <input
                            id="ast-disp-date"
                            type="date"
                            value={disposalDate}
                            onChange={(e) => setDisposalDate(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label htmlFor="ast-disp-note" className="block text-xs font-bold text-slate-700 mb-1">
                            Số QĐ / Ghi chú thanh lý
                          </label>
                          <input
                            id="ast-disp-note"
                            type="text"
                            value={disposalNote}
                            onChange={(e) => setDisposalNote(e.target.value)}
                            placeholder="VD: QĐ-2026/05..."
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>

          <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center">
              {editingAsset && onDeleteAsset && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDeleteAsset(editingAsset);
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Xóa</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-4 sm:px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span>
                  {editingAsset
                    ? 'Lưu thay đổi'
                    : assetMode === 'SYSTEM'
                      ? subComponents.filter((c) => c.name.trim()).length > 0
                        ? `Lưu Hệ Thống (${subComponents.filter((c) => c.name.trim()).length})`
                        : 'Lưu Hệ Thống'
                      : 'Lưu Tài sản'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== 2. MODAL GHI / SỬA NHẬT KÝ SỬA CHỮA ====================
export const SYSTEM_GENERAL_COMPONENT_SCOPE = '__SYSTEM_GENERAL__';

interface RepairLogModalProps {
  isOpen: boolean;
  asset: Asset | null;
  editingLog: AssetRepairLog | null;
  prefillPole?: LightingPole | null;
  prefillLamps?: number[];
  prefillComponentId?: string | null;
  prefillFromTask?: {
    linkedTaskId: string;
    date: string;
    issueDescription: string;
    repairAction: string;
    performedByIds: string[];
    performedByNames: string[];
    attachments?: Attachment[];
  } | null;
  staffUsers: User[];
  onClose: () => void;
  onSave: (
    data: Partial<AssetRepairLog> & {
      id?: string;
      assetId: string;
      date: string;
      issueDescription: string;
      repairAction: string;
      nextOperatingStatus?: AssetOperatingStatus;
      nextComponentStatus?: AssetOperatingStatus;
    }
  ) => Promise<AssetRepairLog | null>;
}

export function RepairLogModal({
  isOpen,
  asset,
  editingLog,
  prefillPole,
  prefillLamps,
  prefillComponentId,
  prefillFromTask,
  staffUsers,
  onClose,
  onSave,
}: RepairLogModalProps) {
  const [date, setDate] = useState(getVnDateString(new Date()));
  const [requestCode, setRequestCode] = useState('');
  const [pxkRaw, setPxkRaw] = useState('');
  const [maintenanceType, setMaintenanceType] = useState<AssetRepairType>('REPAIR');
  const [issueDescription, setIssueDescription] = useState('');
  const [repairAction, setRepairAction] = useState('');
  const [cost, setCost] = useState<string>('0');
  const [status, setStatus] = useState<AssetRepairStatus>('COMPLETED');
  const [warrantyUntil, setWarrantyUntil] = useState('');
  const [performedByIds, setPerformedByIds] = useState<string[]>([]);
  const [externalUnit, setExternalUnit] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [selectedPoleId, setSelectedPoleId] = useState<string>('');
  const [selectedLamps, setSelectedLamps] = useState<number[]>([]);
  const [selectedComponentScope, setSelectedComponentScope] = useState<string>('');
  const [generalPartName, setGeneralPartName] = useState<string>('');
  const [nextComponentStatus, setNextComponentStatus] = useState<AssetOperatingStatus | ''>('');
  const [nextOperatingStatus, setNextOperatingStatus] = useState<AssetOperatingStatus | ''>('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !asset) return;
    const hasSubComps =
      asset.branch !== 'GOLF_LIGHTING' && (asset.subComponents?.length || 0) > 0;
    if (editingLog) {
      setDate(editingLog.date || getVnDateString(new Date()));
      setRequestCode(editingLog.requestCode || '');
      setPxkRaw((editingLog.warehouseIssueCodes || []).join(', '));
      setMaintenanceType(editingLog.maintenanceType || 'REPAIR');
      setIssueDescription(editingLog.issueDescription || '');
      setRepairAction(editingLog.repairAction || '');
      setCost(String(editingLog.cost || 0));
      setStatus(editingLog.status || 'COMPLETED');
      setWarrantyUntil(editingLog.warrantyUntil || '');
      setPerformedByIds(editingLog.performedByIds || []);
      setExternalUnit(editingLog.externalUnit || '');
      setSubLocation(editingLog.subLocation || '');
      setSelectedPoleId(editingLog.poleId || '');
      setSelectedLamps(editingLog.lampNumbers || []);
      if (hasSubComps) {
        if (editingLog.componentId) {
          setSelectedComponentScope(editingLog.componentId);
          setGeneralPartName('');
        } else {
          setSelectedComponentScope(SYSTEM_GENERAL_COMPONENT_SCOPE);
          const rawSub = (editingLog.subLocation || '').trim();
          if (rawSub === 'Phần chung hệ thống') {
            setGeneralPartName('');
          } else if (rawSub.startsWith('Phần chung — ')) {
            setGeneralPartName(rawSub.slice('Phần chung — '.length));
          } else {
            setGeneralPartName(rawSub);
          }
        }
      } else {
        setSelectedComponentScope('');
        setGeneralPartName('');
      }
      setNextComponentStatus('');
      setAttachments(editingLog.attachments || []);
      setNextOperatingStatus('');
    } else if (prefillFromTask) {
      setDate(prefillFromTask.date || getVnDateString(new Date()));
      setRequestCode('');
      setPxkRaw('');
      setMaintenanceType('REPAIR');
      setIssueDescription(prefillFromTask.issueDescription);
      setRepairAction(prefillFromTask.repairAction);
      setCost('0');
      setStatus('COMPLETED');
      setWarrantyUntil('');
      setPerformedByIds(prefillFromTask.performedByIds || []);
      setExternalUnit('');
      setSubLocation('');
      setSelectedPoleId('');
      setSelectedLamps([]);
      setSelectedComponentScope(hasSubComps && prefillComponentId ? prefillComponentId : '');
      setGeneralPartName('');
      setNextComponentStatus('');
      setAttachments(prefillFromTask.attachments || []);
      setNextOperatingStatus('NORMAL');
    } else {
      setDate(getVnDateString(new Date()));
      setRequestCode('');
      setPxkRaw('');
      setMaintenanceType(prefillPole ? 'PART_REPLACEMENT' : 'REPAIR');
      setIssueDescription(
        prefillPole && prefillLamps && prefillLamps.length > 0
          ? `Hư bóng ${prefillLamps.map((n) => getLampDisplayLabel(prefillPole, n)).join(', ')} tại Trụ ${prefillPole.code}`
          : ''
      );
      setRepairAction('');
      setCost('0');
      setStatus('COMPLETED');
      setWarrantyUntil('');
      setPerformedByIds([]);
      setExternalUnit('');
      setSubLocation('');
      setSelectedPoleId(prefillPole?.id || '');
      setSelectedLamps(prefillLamps || []);
      setSelectedComponentScope(hasSubComps && prefillComponentId ? prefillComponentId : '');
      setGeneralPartName('');
      setNextComponentStatus('');
      setAttachments([]);
      setNextOperatingStatus('');
    }
    setError(null);
  }, [isOpen, asset, editingLog, prefillPole, prefillLamps, prefillComponentId, prefillFromTask]);

  if (!isOpen || !asset) return null;

  const poles = asset.lightingPoles || [];
  const selectedPole = poles.find((p) => p.id === selectedPoleId);
  const subComponents = asset.subComponents || [];
  const hasSubComponents = asset.branch !== 'GOLF_LIGHTING' && subComponents.length > 0;
  const selectedSubComponent =
    hasSubComponents &&
    selectedComponentScope &&
    selectedComponentScope !== SYSTEM_GENERAL_COMPONENT_SCOPE
      ? subComponents.find((c) => c.id === selectedComponentScope) || null
      : null;
  const isGeneralSystemScope =
    hasSubComponents && selectedComponentScope === SYSTEM_GENERAL_COMPONENT_SCOPE;
  const parsedPxk = parseWarehouseCodes(pxkRaw);

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const next: Attachment[] = [];
      for (let i = 0; i < Math.min(files.length, 4); i++) {
        const f = files[i];
        const comp = await compressImage(f, 960, 960, 0.72);
        next.push({
          id: `rphoto-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          name: f.name || `repair-${i + 1}.jpg`,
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
    if (hasSubComponents && !selectedComponentScope) {
      setError('Vui lòng chọn Thiết bị con hoặc "Phần chung của hệ thống" trước khi lưu.');
      return;
    }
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

    const poleSubLoc = selectedPole
      ? formatLightingSubLocation(selectedPole.holeNumber, selectedPole.code, selectedLamps, selectedPole)
      : hasSubComponents
        ? selectedSubComponent
          ? selectedSubComponent.name
          : generalPartName.trim()
            ? `Phần chung — ${generalPartName.trim()}`
            : 'Phần chung hệ thống'
        : subLocation.trim();

    await onSave({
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
      subLocation: poleSubLoc || undefined,
      poleId: selectedPole?.id,
      poleCode: selectedPole?.code,
      holeNumber: selectedPole?.holeNumber,
      lampNumbers: selectedPole && selectedLamps.length > 0 ? selectedLamps : undefined,
      ...(hasSubComponents
        ? {
            componentId: selectedSubComponent?.id,
            componentName: selectedSubComponent?.name,
            nextComponentStatus: selectedSubComponent && nextComponentStatus ? nextComponentStatus : undefined,
          }
        : {}),
      attachments,
      linkedTaskId: editingLog?.linkedTaskId || prefillFromTask?.linkedTaskId,
      nextOperatingStatus: nextOperatingStatus || undefined,
    });
    setSaving(false);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 truncate">
                {editingLog
                  ? 'Sửa Nhật Ký Sửa Chữa'
                  : `Ghi Nhật Ký Sửa Chữa — ${asset.isNameManaged ? asset.name : asset.code}`}
              </h3>
              <p className="text-xs text-slate-500 truncate">{asset.name} • {asset.location}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 sm:px-5 py-4 space-y-4 bg-slate-50/70 text-sm">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800"
              >
                {error}
              </div>
            )}

            {/* Chọn Thiết bị con HOẶC Phần chung hệ thống (cho tài sản hệ thống có nhiều thiết bị con) */}
            {hasSubComponents && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-3">
                <div className="space-y-0.5">
                  <label
                    htmlFor="rlog-subcomp-scope"
                    className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950"
                  >
                    <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Đối tượng sửa chữa trong hệ thống <span className="text-rose-600">*</span>
                    </span>
                  </label>
                  <p className="text-[11px] text-emerald-900/80">
                    Chọn đúng thiết bị con để cập nhật lịch sử riêng, hoặc chọn &ldquo;Phần chung của hệ thống&rdquo; nếu sửa đường ống, van tổng, dây nguồn...
                  </p>
                </div>

                <select
                  id="rlog-subcomp-scope"
                  required
                  value={selectedComponentScope}
                  onChange={(e) => {
                    setSelectedComponentScope(e.target.value);
                    setNextComponentStatus('');
                    if (error) setError(null);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs sm:text-sm font-bold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                >
                  <option value="">-- Chọn thiết bị con hoặc Phần chung hệ thống --</option>
                  <optgroup label={`Thiết bị con đã khai báo (${subComponents.length})`}>
                    {subComponents.map((comp) => (
                      <option key={comp.id} value={comp.id}>
                        {comp.name}
                        {comp.specs ? ` (${comp.specs})` : ''} —{' '}
                        {OPERATING_STATUS_META[comp.status]?.label || 'Bình thường'}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Hạ tầng / Linh kiện ngoài thiết bị con">
                    <option value={SYSTEM_GENERAL_COMPONENT_SCOPE}>
                      Phần chung của hệ thống (không thuộc thiết bị con)
                    </option>
                  </optgroup>
                </select>

                {selectedSubComponent && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                    <div className="text-[11px] text-emerald-900 bg-white/80 border border-emerald-200 rounded-xl px-3 py-2">
                      Lịch sử &amp; chi phí sẽ tự động cộng vào thẻ{' '}
                      <strong>{selectedSubComponent.name}</strong>.
                    </div>
                    <div>
                      <label
                        htmlFor="rlog-next-comp-st"
                        className="block text-[11px] font-bold text-slate-700 mb-1"
                      >
                        Trạng thái riêng của {selectedSubComponent.name}
                      </label>
                      <select
                        id="rlog-next-comp-st"
                        value={nextComponentStatus}
                        onChange={(e) =>
                          setNextComponentStatus(e.target.value as AssetOperatingStatus | '')
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-emerald-600"
                      >
                        <option value="">
                          {status === 'COMPLETED'
                            ? 'Tự chuyển về Hoạt động bình thường'
                            : 'Giữ nguyên hiện tại'}
                        </option>
                        {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {OPERATING_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {isGeneralSystemScope && (
                  <div>
                    <label
                      htmlFor="rlog-general-part"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Bộ phận / Linh kiện chung đã sửa (tùy chọn)
                    </label>
                    <input
                      id="rlog-general-part"
                      type="text"
                      value={generalPartName}
                      onChange={(e) => setGeneralPartName(e.target.value)}
                      placeholder="VD: Đường ống góp chính, Van tổng, Đồng hồ áp suất, Dây nguồn..."
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:border-emerald-600"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Chọn Trụ & Vị trí Bóng đèn (riêng cho nhánh Đèn Sân Golf) */}
            {asset.branch === 'GOLF_LIGHTING' && poles.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                  <Lightbulb className="w-4 h-4 text-amber-600" />
                  <span>Vị trí Trụ đèn &amp; Số bóng đã sửa</span>
                </div>
                <select
                  value={selectedPoleId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedPoleId(pid);
                    const p = poles.find((x) => x.id === pid);
                    if (p) {
                      const broken = syncPoleLampStatuses(p.lampCount, p.lampStatuses)
                        .map((st, idx) => (st !== 'OK' ? idx + 1 : 0))
                        .filter(Boolean);
                      setSelectedLamps(broken);
                    } else {
                      setSelectedLamps([]);
                    }
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs sm:text-sm font-bold outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">-- Chung toàn sân / Không chọn trụ riêng --</option>
                  {poles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getPoleHoleLabel(p)} • Trụ {p.code} ({p.zone} — {p.lampCount} bóng)
                    </option>
                  ))}
                </select>

                {selectedPole && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-900">
                      Chọn các vị trí bóng đã sửa / thay trên Trụ {selectedPole.code} (khi Lưu hoàn tất sẽ tự chuyển trạng thái sang Sáng tốt):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: selectedPole.lampCount }, (_, i) => i + 1).map((lampNo) => {
                        const checked = selectedLamps.includes(lampNo);
                        return (
                          <button
                            key={lampNo}
                            type="button"
                            onClick={() =>
                              setSelectedLamps((prev) =>
                                prev.includes(lampNo)
                                  ? prev.filter((x) => x !== lampNo)
                                  : [...prev, lampNo].sort((a, b) => a - b)
                              )
                            }
                            className={`min-h-[38px] min-w-[38px] px-2.5 rounded-xl border text-xs font-extrabold cursor-pointer transition-colors ${
                              checked
                                ? 'bg-amber-600 text-white border-amber-700 shadow-2xs'
                                : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            {getLampDisplayLabel(selectedPole, lampNo)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="rlog-date" className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày sửa chữa *
                </label>
                <input
                  id="rlog-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="rlog-type" className="block text-xs font-bold text-slate-700 mb-1">
                  Phân loại bảo trì
                </label>
                <select
                  id="rlog-type"
                  value={maintenanceType}
                  onChange={(e) => setMaintenanceType(e.target.value as AssetRepairType)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {(Object.keys(REPAIR_TYPE_LABELS) as AssetRepairType[]).map((t) => (
                    <option key={t} value={t}>
                      {REPAIR_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rlog-status" className="block text-xs font-bold text-slate-700 mb-1">
                  Trạng thái xử lý
                </label>
                <select
                  id="rlog-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AssetRepairStatus)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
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
                <label htmlFor="rlog-req" className="block text-xs font-bold text-slate-700 mb-1">
                  Mã phiếu yêu cầu (Bộ phận / Kỹ thuật)
                </label>
                <input
                  id="rlog-req"
                  type="text"
                  value={requestCode}
                  onChange={(e) => setRequestCode(e.target.value)}
                  placeholder="VD: YC-2026-045"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="rlog-pxk" className="block text-xs font-bold text-slate-700 mb-1">
                  Số Phiếu Xuất Vật Tư Kế toán (nhiều phiếu cách dấu phẩy)
                </label>
                <input
                  id="rlog-pxk"
                  type="text"
                  value={pxkRaw}
                  onChange={(e) => setPxkRaw(e.target.value)}
                  placeholder="VD: PXK-045, PXK-046"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {parsedPxk.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {parsedPxk.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[11px] font-bold"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!selectedPole && !hasSubComponents && (
              <div>
                <label htmlFor="rlog-subloc" className="block text-xs font-bold text-slate-700 mb-1">
                  Vị trí chi tiết / Cụm bộ phận hư hỏng (tùy chọn)
                </label>
                <input
                  id="rlog-subloc"
                  type="text"
                  value={subLocation}
                  onChange={(e) => setSubLocation(e.target.value)}
                  placeholder="VD: Block lạnh / Board mạch điều khiển / Cảm biến khay banh..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            <div>
              <label htmlFor="rlog-issue" className="block text-xs font-bold text-slate-700 mb-1">
                Mô tả sự cố / Tình trạng hư hỏng *
              </label>
              <textarea
                id="rlog-issue"
                rows={2}
                required
                value={issueDescription}
                onChange={(e) => setIssueDescription(e.target.value)}
                placeholder="VD: Tủ không đạt nhiệt độ âm, báo lỗi E02..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="rlog-action" className="block text-xs font-bold text-slate-700 mb-1">
                Nội dung xử lý / Linh kiện thay thế *
              </label>
              <textarea
                id="rlog-action"
                rows={2}
                required
                value={repairAction}
                onChange={(e) => setRepairAction(e.target.value)}
                placeholder="VD: Thay cảm biến nhiệt độ, vệ sinh dàn nóng, nạp thêm gas R404A..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="rlog-cost" className="block text-xs font-bold text-slate-700 mb-1">
                  Chi phí sửa chữa (VNĐ)
                </label>
                <input
                  id="rlog-cost"
                  type="number"
                  min={0}
                  step={1000}
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="rlog-warranty" className="block text-xs font-bold text-slate-700 mb-1">
                  Hạn bảo hành sửa chữa
                </label>
                <input
                  id="rlog-warranty"
                  type="date"
                  value={warrantyUntil}
                  onChange={(e) => setWarrantyUntil(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="rlog-nextop" className="block text-xs font-bold text-slate-700 mb-1">
                  Cập nhật trạng thái máy
                </label>
                <select
                  id="rlog-nextop"
                  value={nextOperatingStatus}
                  onChange={(e) => setNextOperatingStatus(e.target.value as AssetOperatingStatus | '')}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">Giữ nguyên hiện tại</option>
                  {(Object.keys(OPERATING_STATUS_META) as AssetOperatingStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {OPERATING_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Kỹ thuật viên & Nhà thầu */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
              <label className="block text-xs font-bold text-slate-700">
                Kỹ thuật viên RM thực hiện ({performedByIds.length} đã chọn)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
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
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {getPersonalName(u.name, false)}
                    </button>
                  );
                })}
              </div>
              <div>
                <label htmlFor="rlog-ext" className="block text-[11px] font-bold text-slate-600 mb-1">
                  Hoặc Đơn vị / Nhà thầu ngoài thực hiện
                </label>
                <input
                  id="rlog-ext"
                  type="text"
                  value={externalUnit}
                  onChange={(e) => setExternalUnit(e.target.value)}
                  placeholder="VD: Công ty Điện lạnh ABC / Hãng UNOX..."
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Ảnh hiện trường */}
            <div className="space-y-2">
              <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                ) : (
                  <Camera className="w-4 h-4 text-emerald-600" />
                )}
                <span>{uploading ? 'Đang nén ảnh...' : 'Chụp / Đính kèm ảnh hiện trường'}</span>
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

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div key={att.id} className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200">
                      <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{editingLog ? 'Lưu nhật ký' : 'Ghi Nhận Sửa Chữa'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== 3. MODAL IMPORT EXCEL TÀI SẢN ====================
interface AssetImportModalProps {
  isOpen: boolean;
  existingAssets: Asset[];
  onClose: () => void;
  onConfirmImport: (
    rows: ParsedAssetImportResult['rows'],
    mode: 'MERGE' | 'REPLACE'
  ) => { added: number; updated: number; skipped: number };
}

export function AssetImportModal({
  isOpen,
  existingAssets,
  onClose,
  onConfirmImport,
}: AssetImportModalProps) {
  const [parsed, setParsed] = useState<ParsedAssetImportResult | null>(null);
  const [mode, setMode] = useState<'MERGE' | 'REPLACE'>('MERGE');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setLoading(true);
    try {
      const res = await parseAssetExcelImport(f, existingAssets);
      setParsed(res);
    } catch (err: any) {
      setParsed({ rows: [], warnings: [`Lỗi đọc file: ${err?.message || 'Không hợp lệ'}`] });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-extrabold text-base text-slate-900">Import Danh Mục Tài Sản Từ Excel</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4 text-xs sm:text-sm">
          <p className="text-xs text-slate-600">
            Hỗ trợ đọc trực tiếp file <strong>.xlsx</strong> theo cấu trúc cột của bạn (<em>Mã số quản lý thiết bị, Tên Thiết bị, Hãng, Model, Mã tài sản, Vị trí, Khấu hao...</em>) hoặc tải file mẫu chuẩn bên dưới.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadAssetExcelTemplate()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Tải file Excel mẫu</span>
            </button>
            <label className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>Chọn file .xlsx để đọc</span>
              <input type="file" accept=".xlsx" className="hidden" onChange={handleFile} />
            </label>
          </div>

          {parsed && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-900">
                Đọc được <strong>{parsed.rows.length}</strong> thiết bị hợp lệ từ file Excel.
              </div>

              {parsed.warnings.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 max-h-36 overflow-y-auto">
                  <p className="text-xs font-extrabold text-amber-900">
                    Cảnh báo phát hiện ({parsed.warnings.length}):
                  </p>
                  {parsed.warnings.map((w, i) => (
                    <p key={i} className="text-[11px] text-amber-800">
                      • {w}
                    </p>
                  ))}
                </div>
              )}

              {parsed.rows.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Chế độ nhập:</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('MERGE')}
                      className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                        mode === 'MERGE'
                          ? 'bg-blue-50 border-blue-500 text-blue-950 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="block font-extrabold">Gộp &amp; Cập nhật (Khuyên dùng)</span>
                      <span className="text-[11px] opacity-80">Giữ thiết bị cũ, cập nhật mã trùng &amp; thêm mã mới</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('REPLACE')}
                      className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                        mode === 'REPLACE'
                          ? 'bg-rose-50 border-rose-500 text-rose-950 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="block font-extrabold">Thay thế toàn bộ</span>
                      <span className="text-[11px] opacity-80">Xóa danh mục hiện tại &amp; thay bằng file này</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
          {parsed && parsed.rows.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onConfirmImport(parsed.rows, mode);
                setParsed(null);
                onClose();
              }}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
            >
              Xác nhận nạp {parsed.rows.length} thiết bị
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ==================== 4. MODAL IN TEM NHÃN QR ====================
interface AssetQrModalProps {
  asset: Asset | null;
  onClose: () => void;
}

export function AssetQrModal({ asset, onClose }: AssetQrModalProps) {
  const [copied, setCopied] = useState(false);
  if (!asset) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const targetUrl = `${origin}/?assetCode=${encodeURIComponent(asset.code)}`;
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(targetUrl)}`;

  const handlePrintSticker = () => {
    const win = window.open('', '_blank', 'width=420,height=520');
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Tem QR ${asset.code}</title>
      <style>body{font-family:Arial,sans-serif;display:flex;justify-content:center;padding:16px;}
      .card{border:2px solid #0f172a;border-radius:12px;padding:14px;width:260px;text-align:center;}
      .org{font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;}
      .code{font-size:24px;font-weight:900;font-family:monospace;margin:6px 0 2px;letter-spacing:1px;}
      .name{font-size:13px;font-weight:700;margin-bottom:4px;}
      .loc{font-size:11px;color:#475569;margin-bottom:8px;}
      </style></head><body><div class="card">
      <div class="org">BỘ PHẬN RM — SÔNG BÉ GOLF RESORT</div>
      <div class="code">${asset.code}</div>
      <div class="name">${asset.name}</div>
      <div class="loc">${asset.location}${asset.fixedAssetCode ? ` • TS: ${asset.fixedAssetCode}` : ''}</div>
      <img src="${qrImgUrl}" width="180" height="180" />
      <div style="font-size:10px;color:#64748b;margin-top:6px;">Quét QR để tra lý lịch &amp; lịch sử sửa chữa</div>
      </div><script>window.onload=function(){setTimeout(function(){window.print();},350);}</script></body></html>`);
    win.document.close();
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-slate-900">Tem Nhãn QR — {asset.code}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center text-center space-y-3">
          <div className="border-2 border-slate-900 rounded-2xl p-4 w-full max-w-[260px] bg-white space-y-1.5">
            <p className="text-[10px] font-bold uppercase text-slate-500 tracking-wide">
              Bộ Phận RM • Sông Bé Golf Resort
            </p>
            <p className="text-2xl font-black font-mono text-slate-900 tracking-wider">{asset.code}</p>
            <p className="text-xs font-bold text-slate-800 leading-snug">{asset.name}</p>
            <p className="text-[11px] text-slate-500">
              {asset.location}
              {asset.fixedAssetCode ? ` • TS: ${asset.fixedAssetCode}` : ''}
            </p>
            <div className="flex justify-center pt-1">
              <img src={qrImgUrl} alt={`QR ${asset.code}`} className="w-44 h-44 rounded-lg border border-slate-100" />
            </div>
          </div>

          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(targetUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Đã copy link' : 'Copy link QR'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintSticker}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In tem nhãn</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
