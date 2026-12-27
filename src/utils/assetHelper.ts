import type {
  Asset,
  AssetBranch,
  AssetBranchConfigItem,
  AssetDisposalStatus,
  AssetOperatingStatus,
  AssetRepairLog,
  AssetRepairStatus,
  AssetRepairType,
  DefaultAssetBranch,
  LightingLampFace,
  LightingLampStatus,
  LightingLampType,
  LightingPole,
} from '@/types';
import { getVnDateString } from './eventHelper';

export interface AssetBranchFieldSpec {
  key: string;
  label: string;
  placeholder: string;
}

export interface AssetBranchMeta {
  id: AssetBranch;
  label: string;
  shortLabel: string;
  prefixHint: string;
  showAccountingByDefault: boolean;
  badgeClass: string;
  defaultLocations: string[];
  specFields: AssetBranchFieldSpec[];
  isCustom?: boolean;
}

export const ASSET_BRANCH_META: Record<DefaultAssetBranch, AssetBranchMeta> = {
  FNB: {
    id: 'FNB',
    label: 'FnB — Bếp & Bar',
    shortLabel: 'FnB (Bếp & Bar)',
    prefixHint: 'FB001',
    showAccountingByDefault: true,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    defaultLocations: ['Bếp Terrace', 'Bar Terrace', 'Bếp Cọ', 'Bar Cọ', 'Bếp NV', 'Canteen TX'],
    specFields: [
      { key: 'powerSource', label: 'Loại nguồn cấp', placeholder: 'VD: 220V - 1 Pha / 380V - 3 Pha / Gas' },
      { key: 'capacity', label: 'Dung tích / Quy cách', placeholder: 'VD: 7 khay / 6 cánh / 100 lít' },
      { key: 'refrigerant', label: 'Loại Gas lạnh (nếu có)', placeholder: 'VD: R404A / R134a / R290' },
    ],
  },
  DRIVING_RANGE: {
    id: 'DRIVING_RANGE',
    label: 'Sân tập (Driving Range)',
    shortLabel: 'Sân tập DR',
    prefixHint: 'DR01',
    showAccountingByDefault: false,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    defaultLocations: ['Sân tập', 'Sân tập - Tầng 1', 'Sân tập - Tầng 2', 'Khu rửa banh'],
    specFields: [
      { key: 'lineNumber', label: 'Số Line / Ô tập', placeholder: 'VD: Line 01 / Khu rửa banh' },
      { key: 'floor', label: 'Tầng / Khu vực', placeholder: 'VD: Tầng 1 / Tầng 2' },
      { key: 'machineType', label: 'Loại cơ cấu máy', placeholder: 'VD: Máy nhả banh tự động / Rửa banh / Gom banh' },
      { key: 'consumables', label: 'Linh kiện hay thay', placeholder: 'VD: Cảm biến quang, dây curoa, motor nâng' },
    ],
  },
  GOLF_LIGHTING: {
    id: 'GOLF_LIGHTING',
    label: 'Chiếu sáng Sân Golf',
    shortLabel: 'Đèn Sân Golf',
    prefixHint: 'DESERT',
    showAccountingByDefault: false,
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    defaultLocations: ['Sân Palm', 'Sân Desert', 'Sân Lotus', 'Đường xe điện'],
    specFields: [
      { key: 'holeCoverage', label: 'Phạm vi Hố phục vụ', placeholder: 'VD: 9 Hố (Hole 1 → Hole 9)' },
      { key: 'lampStandard', label: 'Chủng loại bóng chuẩn', placeholder: 'VD: LED 1000W / 1200W — Driver MeanWell' },
      { key: 'mainCabinet', label: 'Tủ điện điều khiển tổng', placeholder: 'VD: Trạm biến áp trung tâm / Tủ đèn sân' },
    ],
  },
  HVAC: {
    id: 'HVAC',
    label: 'Điện lạnh / HVAC',
    shortLabel: 'Điện lạnh HVAC',
    prefixHint: 'AC001',
    showAccountingByDefault: true,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    defaultLocations: ['Sông Bé Ballroom', 'Nhà hàng Terrace', 'Locker', 'Văn phòng', 'Proshop'],
    specFields: [
      { key: 'coolingCapacity', label: 'Công suất lạnh (HP / BTU)', placeholder: 'VD: 2.5 HP / 24.000 BTU / VRV 18HP' },
      { key: 'refrigerant', label: 'Loại Gas', placeholder: 'VD: R32 / R410A' },
      { key: 'outdoorLocation', label: 'Vị trí dàn nóng', placeholder: 'VD: Sân thượng khu A' },
    ],
  },
  UTILITIES: {
    id: 'UTILITIES',
    label: 'Trạm bơm',
    shortLabel: 'Trạm bơm',
    prefixHint: 'TB01',
    showAccountingByDefault: false,
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    defaultLocations: ['Trạm Nam', 'Trạm Bắc', 'Trạm Bơm PCCC', 'Nhà Bơm Sinh Hoạt', 'Giếng khoan'],
    specFields: [
      { key: 'motorPower', label: 'Công suất động cơ (kW / HP)', placeholder: 'VD: 15 kW / 20 HP' },
      { key: 'flowHead', label: 'Lưu lượng / Cột áp', placeholder: 'VD: 40 m³/h — H = 60m' },
      { key: 'controlPanel', label: 'Tủ điều khiển / Biến tần', placeholder: 'VD: Biến tần ABB 22kW' },
    ],
  },
  POWER: {
    id: 'POWER',
    label: 'Điện & Máy phát',
    shortLabel: 'Điện & Máy phát',
    prefixHint: 'GEN01',
    showAccountingByDefault: true,
    badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-300',
    defaultLocations: ['Trạm máy phát', 'Phòng điện trung tâm', 'Trạm biến áp'],
    specFields: [
      { key: 'ratedCapacity', label: 'Công suất định mức (kVA / kW)', placeholder: 'VD: 500 kVA' },
      { key: 'fuelOrVoltage', label: 'Nhiên liệu / Điện áp', placeholder: 'VD: Dầu DO / 380V-3P' },
      { key: 'atsSystem', label: 'Hệ thống chuyển nguồn (ATS)', placeholder: 'VD: ATS tự động 1250A' },
    ],
  },
  AUDIO_EVENT: {
    id: 'AUDIO_EVENT',
    label: 'Âm thanh — Ánh sáng Sự kiện',
    shortLabel: 'Âm thanh & Event',
    prefixHint: 'AV001',
    showAccountingByDefault: true,
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    defaultLocations: ['Sông Bé Ballroom', 'Bamboo', 'Art Gallery', 'The Library', 'Eagle Lounge'],
    specFields: [
      { key: 'equipmentRole', label: 'Chức năng', placeholder: 'VD: Loa Full / Mixer / Màn LED / Micro không dây' },
      { key: 'channelOrSize', label: 'Kênh / Kích thước', placeholder: 'VD: 16 Line / LED P3 4x2.5m' },
    ],
  },
  OTHER: {
    id: 'OTHER',
    label: 'Thiết bị / Tài sản khác',
    shortLabel: 'Khác',
    prefixHint: 'TS001',
    showAccountingByDefault: true,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    defaultLocations: ['Clubhouse', 'Kho Kỹ thuật', 'Sân Vườn'],
    specFields: [
      { key: 'usageDept', label: 'Bộ phận sử dụng', placeholder: 'VD: Housekeeping / Lễ tân / Kỹ thuật' },
    ],
  },
};

export const ASSET_BRANCH_LIST: AssetBranchMeta[] = Object.values(ASSET_BRANCH_META);

const CUSTOM_BRANCH_BADGE_CLASS = 'bg-slate-100 text-slate-800 border-slate-300';

/**
 * Hợp nhất 8 phân nhánh mặc định với cấu hình tùy biến (đổi tên phân nhánh, thêm phân nhánh mới, thêm/sửa vị trí).
 */
export function getEffectiveBranchList(
  customConfigs?: AssetBranchConfigItem[]
): AssetBranchMeta[] {
  const byId = new Map<string, AssetBranchConfigItem>();
  for (const cfg of customConfigs || []) {
    if (cfg?.id) byId.set(cfg.id, cfg);
  }

  const list: AssetBranchMeta[] = [];
  for (const base of ASSET_BRANCH_LIST) {
    const override = byId.get(base.id);
    if (override?.hidden) continue;
    if (!override) {
      list.push(base);
      continue;
    }
    list.push({
      ...base,
      label: override.label?.trim() || base.label,
      shortLabel: override.shortLabel?.trim() || base.shortLabel,
      prefixHint: override.prefixHint?.trim() || base.prefixHint,
      defaultLocations: Array.isArray(override.locations)
        ? override.locations
        : base.defaultLocations,
      showAccountingByDefault:
        override.showAccountingByDefault !== undefined
          ? override.showAccountingByDefault
          : base.showAccountingByDefault,
      isCustom: false,
    });
  }

  for (const cfg of customConfigs || []) {
    if (!cfg?.id || cfg.hidden || cfg.id in ASSET_BRANCH_META) continue;
    list.push({
      id: cfg.id,
      label: cfg.label?.trim() || cfg.shortLabel?.trim() || cfg.id,
      shortLabel: cfg.shortLabel?.trim() || cfg.label?.trim() || cfg.id,
      prefixHint: cfg.prefixHint?.trim() || 'TS001',
      showAccountingByDefault: cfg.showAccountingByDefault ?? true,
      badgeClass: CUSTOM_BRANCH_BADGE_CLASS,
      defaultLocations: Array.isArray(cfg.locations) ? cfg.locations : [],
      specFields: [
        { key: 'usageDept', label: 'Bộ phận phụ trách', placeholder: 'VD: Kỹ thuật / Vận hành / Clubhouse' },
      ],
      isCustom: true,
    });
  }

  return list;
}

export function getEffectiveBranchMeta(
  branchId: string,
  customConfigs?: AssetBranchConfigItem[]
): AssetBranchMeta {
  const list = getEffectiveBranchList(customConfigs);
  const found = list.find((b) => b.id === branchId);
  if (found) return found;
  const hiddenCfg = (customConfigs || []).find((c) => c?.id === branchId);
  const defaultBase =
    branchId in ASSET_BRANCH_META ? ASSET_BRANCH_META[branchId as DefaultAssetBranch] : undefined;
  if (defaultBase) {
    return {
      ...defaultBase,
      label: hiddenCfg?.label?.trim() || defaultBase.label,
      shortLabel: hiddenCfg?.shortLabel?.trim() || defaultBase.shortLabel,
      defaultLocations: Array.isArray(hiddenCfg?.locations)
        ? hiddenCfg.locations
        : defaultBase.defaultLocations,
    };
  }
  return {
    ...ASSET_BRANCH_META.OTHER,
    id: branchId || 'OTHER',
    label: hiddenCfg?.label?.trim() || branchId || ASSET_BRANCH_META.OTHER.label,
    shortLabel: hiddenCfg?.shortLabel?.trim() || branchId || ASSET_BRANCH_META.OTHER.shortLabel,
    isCustom: true,
  };
}

export const OPERATING_STATUS_META: Record<
  AssetOperatingStatus,
  { label: string; badge: string; dot: string }
> = {
  NORMAL: {
    label: 'Hoạt động bình thường',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  UNDER_REPAIR: {
    label: 'Đang sửa chữa',
    badge: 'bg-amber-50 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
  },
  BROKEN: {
    label: 'Hư hỏng chờ xử lý',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
  },
  STOPPED: {
    label: 'Ngưng sử dụng',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    dot: 'bg-slate-400',
  },
};

export const DISPOSAL_STATUS_META: Record<
  AssetDisposalStatus,
  { label: string; badge: string }
> = {
  ACTIVE: {
    label: 'Chưa thanh lý',
    badge: 'bg-slate-50 text-slate-700 border-slate-200',
  },
  PENDING_DISPOSAL: {
    label: 'Chờ thanh lý',
    badge: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  DISPOSED: {
    label: 'Đã thanh lý',
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export const REPAIR_TYPE_LABELS: Record<AssetRepairType, string> = {
  REPAIR: 'Sửa chữa đột xuất',
  PREVENTIVE: 'Bảo trì định kỳ',
  PART_REPLACEMENT: 'Thay thế linh kiện',
  WARRANTY: 'Bảo hành hãng',
  CONTRACTOR: 'Nhà thầu ngoài',
};

export const REPAIR_STATUS_META: Record<
  AssetRepairStatus,
  { label: string; badge: string }
> = {
  COMPLETED: {
    label: 'Đã hoàn tất',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  IN_PROGRESS: {
    label: 'Đang xử lý',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  WAITING_PARTS: {
    label: 'Chờ vật tư',
    badge: 'bg-amber-50 text-amber-900 border-amber-300',
  },
};

export const LIGHTING_POLE_ZONES = [
  'Tee-box',
  'Fairway',
  'Giữa 2 Fairway',
  'Giữa Green & Tee',
  'Giữa Green & Fairway',
  'Green',
  'Bunker / Hồ',
  'Đường xe điện',
  'Khu vực khác',
] as const;

/**
 * Chuẩn hóa mã thiết bị / mã tài sản / mã trụ: bỏ khoảng trắng thừa đầu cuối & in hoa.
 */
export function normalizeAssetCode(raw?: string | null): string {
  return (raw || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

/**
 * Tách danh sách nhiều số Phiếu Xuất Vật Tư (VD: "PXK-045, PXK-046\nPXK-047") thành mảng gọn sạch, không trùng.
 */
export function parseWarehouseCodes(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[,;\n]+/);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of items) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

export type DepreciationState = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN';

export interface DepreciationInfo {
  state: DepreciationState;
  label: string;
  badgeClass: string;
  remainingDays?: number;
}

/**
 * Tự động tính tình trạng khấu hao theo ngày hiện tại GMT+7 (Asia/Ho_Chi_Minh).
 */
export function getDepreciationInfo(
  depreciationEndDate?: string,
  now: Date = new Date()
): DepreciationInfo {
  const endYmd = (depreciationEndDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endYmd)) {
    return {
      state: 'UNKNOWN',
      label: 'Chưa cập nhật',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  const todayYmd = getVnDateString(now);
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / (24 * 60 * 60 * 1000)
  );

  if (diffDays < 0) {
    return {
      state: 'EXPIRED',
      label: 'Hết hạn khấu hao',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
      remainingDays: diffDays,
    };
  }
  if (diffDays <= 90) {
    return {
      state: 'EXPIRING_SOON',
      label: `Sắp hết hạn (${diffDays} ngày)`,
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
      remainingDays: diffDays,
    };
  }
  return {
    state: 'VALID',
    label: 'Còn hạn',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    remainingDays: diffDays,
  };
}

/**
 * Đảm bảo mảng trạng thái bóng đèn của trụ luôn khớp đúng với `lampCount`.
 */
export function syncPoleLampStatuses(
  lampCount: number,
  current?: LightingLampStatus[]
): LightingLampStatus[] {
  const safeCount = Math.max(1, Math.min(36, Math.round(lampCount || 1)));
  const arr: LightingLampStatus[] = [];
  for (let i = 0; i < safeCount; i++) {
    const existing = current?.[i];
    arr.push(existing === 'BROKEN' || existing === 'DIM' || existing === 'OK' ? existing : 'OK');
  }
  return arr;
}

export const LAMP_TYPE_META: Record<
  LightingLampType,
  {
    label: string;
    shortLabel: string;
    detail: string;
    badgeClass: string;
    quickParts: string[];
  }
> = {
  LED: {
    label: 'Đèn LED',
    shortLabel: 'LED',
    detail: 'Dùng nguồn Driver LED',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    quickParts: ['Thay bóng đèn LED', 'Thay nguồn Driver LED', 'Kiểm tra / đấu nối lại nguồn'],
  },
  HALOGEN: {
    label: 'Đèn Halogen',
    shortLabel: 'HAL',
    detail: 'Dùng kèm tụ & tăng phô',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    quickParts: [
      'Thay bóng Halogen',
      'Thay tụ kích / tụ bù',
      'Thay tăng phô (chấn lưu)',
      'Thay bộ tụ + tăng phô + bóng Halogen',
      'Chuyển đổi thay sang đèn LED mới',
    ],
  },
};

export function inferDefaultLampType(specs?: string): LightingLampType {
  const s = (specs || '').toLowerCase();
  if (s.includes('halogen') || s.includes('metal') || s.includes('tăng phô') || s.includes('tang pho')) {
    return 'HALOGEN';
  }
  return 'LED';
}

/**
 * Đảm bảo mảng loại bóng đèn (`LED` | `HALOGEN`) của trụ luôn khớp đúng với `lampCount`.
 */
export function syncPoleLampTypes(
  lampCount: number,
  current?: LightingLampType[],
  fallbackSpecs?: string
): LightingLampType[] {
  const safeCount = Math.max(1, Math.min(36, Math.round(lampCount || 1)));
  const fallback = inferDefaultLampType(fallbackSpecs);
  const arr: LightingLampType[] = [];
  for (let i = 0; i < safeCount; i++) {
    const existing = current?.[i];
    arr.push(existing === 'HALOGEN' || existing === 'LED' ? existing : fallback);
  }
  return arr;
}

export interface LightingCourseSummary {
  totalPoles: number;
  totalLamps: number;
  okLamps: number;
  brokenLamps: number;
  dimLamps: number;
  ledLamps: number;
  halogenLamps: number;
  polesWithIssues: number;
  byHole: Record<
    number,
    {
      poles: number;
      totalLamps: number;
      okLamps: number;
      brokenLamps: number;
      dimLamps: number;
      ledLamps: number;
      halogenLamps: number;
    }
  >;
}

export function summarizeLightingCourse(poles: LightingPole[] = []): LightingCourseSummary {
  const summary: LightingCourseSummary = {
    totalPoles: poles.length,
    totalLamps: 0,
    okLamps: 0,
    brokenLamps: 0,
    dimLamps: 0,
    ledLamps: 0,
    halogenLamps: 0,
    polesWithIssues: 0,
    byHole: {},
  };

  for (const pole of poles) {
    const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
    const types = syncPoleLampTypes(pole.lampCount, pole.lampTypes, pole.lampSpecs);
    const hole = Number.isFinite(pole.holeNumber) ? pole.holeNumber : 0;
    if (!summary.byHole[hole]) {
      summary.byHole[hole] = {
        poles: 0,
        totalLamps: 0,
        okLamps: 0,
        brokenLamps: 0,
        dimLamps: 0,
        ledLamps: 0,
        halogenLamps: 0,
      };
    }
    let poleBroken = 0;
    let poleDim = 0;
    let poleOk = 0;
    let poleLed = 0;
    let poleHal = 0;
    for (let i = 0; i < statuses.length; i++) {
      const st = statuses[i];
      if (st === 'BROKEN') poleBroken++;
      else if (st === 'DIM') poleDim++;
      else poleOk++;
      if (types[i] === 'HALOGEN') poleHal++;
      else poleLed++;
    }
    summary.totalLamps += statuses.length;
    summary.okLamps += poleOk;
    summary.brokenLamps += poleBroken;
    summary.dimLamps += poleDim;
    summary.ledLamps += poleLed;
    summary.halogenLamps += poleHal;
    if (poleBroken > 0 || poleDim > 0) summary.polesWithIssues++;

    summary.byHole[hole].poles++;
    summary.byHole[hole].totalLamps += statuses.length;
    summary.byHole[hole].okLamps += poleOk;
    summary.byHole[hole].brokenLamps += poleBroken;
    summary.byHole[hole].dimLamps += poleDim;
    summary.byHole[hole].ledLamps += poleLed;
    summary.byHole[hole].halogenLamps += poleHal;
  }

  return summary;
}

/**
 * Bỏ dấu tiếng Việt & chuẩn hóa chữ thường để tìm kiếm bằng tên nhanh chóng (vd "tram nam" khớp "Trạm Bơm Tưới Nam").
 */
export function stripVietnameseAccents(input: string | undefined | null): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sinh mã định danh nội bộ duy nhất từ tên thiết bị khi tài sản quản lý bằng Tên (không dán tem).
 */
export function buildInternalCodeFromName(name: string, existingCodes: Set<string>): string {
  const baseSlug = stripVietnameseAccents(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase()
    .slice(0, 24);
  const seed = baseSlug || `TS-${Date.now().toString(36).toUpperCase()}`;
  if (!existingCodes.has(seed)) return seed;
  let seq = 2;
  while (existingCodes.has(`${seed}-${seq}`)) seq++;
  return `${seed}-${seq}`;
}

export function getAssetDisplayTitle(asset: Pick<Asset, 'code' | 'name' | 'isNameManaged'>): string {
  return asset.isNameManaged ? asset.name : `${asset.code} — ${asset.name}`;
}

export const SUB_COMPONENT_QUICK_PARTS: Record<string, string[]> = {
  'Máy bơm': [
    'Thay phớt cơ khí (seal)',
    'Thay bạc đạn / vòng bi',
    'Quấn lại motor bơm',
    'Vệ sinh cánh bơm / buồng bơm',
    'Thay van 1 chiều / rọ bơm',
  ],
  'Tủ điều khiển': [
    'Thay Contactor / Khởi động từ',
    'Thay Rơ-le nhiệt / CB',
    'Sửa / cài đặt lại Biến tần',
    'Thay phao / cảm biến áp suất',
    'Siết lại đầu cos & vệ sinh tủ điện',
  ],
  'Biến tần': [
    'Reset lỗi & cài đặt thông số biến tần',
    'Thay quạt làm mát biến tần',
    'Sửa board mạch công suất',
    'Thay biến tần mới',
  ],
};

export interface AssetLookupResult {
  asset: Asset;
  matchedBy: 'CODE' | 'FIXED_ASSET_CODE' | 'POLE_CODE' | 'PXK_CODE' | 'NAME';
  matchedPole?: LightingPole;
}

/**
 * Tra cứu tức thì theo:
 * 1. Mã QL Thiết Bị (`FB004`, `DR01`, `DESERT`)
 * 2. Mã Tài Sản Cố Định (`130-1171`, `TTBRT268`)
 * 3. Mã Trụ đèn (`D3-T2`)
 * 4. Số Phiếu Xuất Vật Tư (`PXK-045`) hoặc Mã phiếu YC
 * 5. Tên chính xác không dấu (`tram bom tuoi nam`)
 */
export function findAssetByExactQuery(
  rawQuery: string,
  assets: Asset[],
  repairLogs: AssetRepairLog[] = []
): AssetLookupResult | null {
  const q = normalizeAssetCode(rawQuery);
  if (!q) return null;

  // 1. Khớp chính xác Mã QL Thiết Bị
  const byCode = assets.find((a) => normalizeAssetCode(a.code) === q);
  if (byCode) return { asset: byCode, matchedBy: 'CODE' };

  // 2. Khớp chính xác Mã Tài Sản Cố Định
  const byFixed = assets.find((a) => a.fixedAssetCode && normalizeAssetCode(a.fixedAssetCode) === q);
  if (byFixed) return { asset: byFixed, matchedBy: 'FIXED_ASSET_CODE' };

  // 3. Khớp chính xác Mã Trụ đèn trong hệ thống đèn sân Golf
  for (const a of assets) {
    const pole = (a.lightingPoles || []).find((p) => normalizeAssetCode(p.code) === q);
    if (pole) return { asset: a, matchedBy: 'POLE_CODE', matchedPole: pole };
  }

  // 4. Khớp chính xác số Phiếu Xuất Vật Tư (PXK) hoặc Mã phiếu yêu cầu
  const matchedLog = repairLogs.find(
    (log) =>
      normalizeAssetCode(log.requestCode) === q ||
      (log.warehouseIssueCodes || []).some((c) => normalizeAssetCode(c) === q)
  );
  if (matchedLog) {
    const logAsset = assets.find((a) => a.id === matchedLog.assetId);
    if (logAsset) return { asset: logAsset, matchedBy: 'PXK_CODE' };
  }

  // 5. Khớp chính xác Tên thiết bị (không dấu tiếng Việt)
  const qName = stripVietnameseAccents(rawQuery);
  if (qName) {
    const byExactName = assets.find((a) => stripVietnameseAccents(a.name) === qName);
    if (byExactName) return { asset: byExactName, matchedBy: 'NAME' };
  }

  return null;
}

export interface AssetRepairSummary {
  totalRepairs: number;
  totalCost: number;
  avgCost: number;
  lastRepairDate?: string;
  lastRepairStatus?: AssetRepairStatus;
  openRepairs: number;
  recent6MonthRepairs: number;
  isHighFrequencyFailure: boolean;
}

/**
 * Tính 6 chỉ số thống kê bảo trì & sửa chữa cho 1 thiết bị (có thể gộp cả thiết bị con nếu truyền mảng IDs).
 */
export function summarizeAssetRepairHistory(
  logs: AssetRepairLog[],
  now: Date = new Date()
): AssetRepairSummary {
  const sorted = [...logs].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
  const totalRepairs = sorted.length;
  const totalCost = sorted.reduce((sum, l) => sum + (Number(l.cost) || 0), 0);
  const avgCost = totalRepairs > 0 ? Math.round(totalCost / totalRepairs) : 0;
  const openRepairs = sorted.filter((l) => l.status !== 'COMPLETED').length;

  const todayYmd = getVnDateString(now);
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const sixMonthsMs = 180 * 24 * 60 * 60 * 1000;
  const recent6MonthRepairs = sorted.filter((l) => {
    const [ly, lm, ld] = (l.date || '').slice(0, 10).split('-').map(Number);
    if (!ly || !lm || !ld) return false;
    const diff = todayUtc - Date.UTC(ly, lm - 1, ld);
    return diff >= 0 && diff <= sixMonthsMs;
  }).length;

  return {
    totalRepairs,
    totalCost,
    avgCost,
    lastRepairDate: sorted[0]?.date,
    lastRepairStatus: sorted[0]?.status,
    openRepairs,
    recent6MonthRepairs,
    isHighFrequencyFailure: recent6MonthRepairs >= 3,
  };
}

export function inferAssetBranchFromCode(code: string, location?: string): AssetBranch {
  const c = normalizeAssetCode(code);
  const loc = (location || '').toLowerCase();
  if (c.startsWith('FB')) return 'FNB';
  if (c.startsWith('DR')) return 'DRIVING_RANGE';
  if (c === 'PALM' || c === 'DESERT' || c === 'LOTUS' || loc.includes('sân palm') || loc.includes('sân desert') || loc.includes('sân lotus')) {
    return 'GOLF_LIGHTING';
  }
  if (c.startsWith('AC') || c.startsWith('DH') || c.startsWith('HVAC')) return 'HVAC';
  if (c.startsWith('PUMP') || c.startsWith('BM')) return 'UTILITIES';
  if (c.startsWith('GEN') || c.startsWith('MP')) return 'POWER';
  if (c.startsWith('AV')) return 'AUDIO_EVENT';
  return 'OTHER';
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0)) + ' ₫';
}

export const GOLF_LIGHTING_DEFAULT_HOLES = [7, 8, 9] as const;

export interface GolfCourseMapConfig {
  courseKey: 'PALM' | 'DESERT' | 'LOTUS';
  courseName: string;
  prefix: string;
  courseMapUrl: string;
  holeMaps: Record<number, string>;
  defaultLightingHoles: number[];
}

const GOLF_COURSE_MAP_REGISTRY: Record<'PALM' | 'DESERT' | 'LOTUS', GolfCourseMapConfig> = {
  PALM: {
    courseKey: 'PALM',
    courseName: 'Sân Palm (Hố 7 – 8 – 9)',
    prefix: 'P',
    courseMapUrl: '/maps/golf/palm-789.png',
    holeMaps: {
      7: '/maps/golf/P7.png',
      8: '/maps/golf/P8.png',
      9: '/maps/golf/P9.png',
    },
    defaultLightingHoles: [7, 8, 9],
  },
  DESERT: {
    courseKey: 'DESERT',
    courseName: 'Sân Desert (Hố 7 – 8 – 9)',
    prefix: 'D',
    courseMapUrl: '/maps/golf/desert-789.png',
    holeMaps: {
      7: '/maps/golf/D7.png',
      8: '/maps/golf/D8.png',
      9: '/maps/golf/D9.png',
    },
    defaultLightingHoles: [7, 8, 9],
  },
  LOTUS: {
    courseKey: 'LOTUS',
    courseName: 'Sân Lotus (Hố 7 – 8 – 9)',
    prefix: 'L',
    courseMapUrl: '/maps/golf/lotus-789.png',
    holeMaps: {
      7: '/maps/golf/L7.png',
      8: '/maps/golf/L8.png',
      9: '/maps/golf/L9.png',
    },
    defaultLightingHoles: [7, 8, 9],
  },
};

export function getGolfCourseMapByKey(key: 'PALM' | 'DESERT' | 'LOTUS'): GolfCourseMapConfig {
  return GOLF_COURSE_MAP_REGISTRY[key];
}

export function getGolfCourseMaps(
  assetCode: string,
  assetName?: string,
  assetLocation?: string
): GolfCourseMapConfig | null {
  const combined = stripVietnameseAccents(
    `${assetCode || ''} ${assetName || ''} ${assetLocation || ''}`
  );
  if (combined.includes('palm')) return GOLF_COURSE_MAP_REGISTRY.PALM;
  if (combined.includes('desert')) return GOLF_COURSE_MAP_REGISTRY.DESERT;
  if (combined.includes('lotus')) return GOLF_COURSE_MAP_REGISTRY.LOTUS;
  return null;
}

export function getPoleAllHoles(pole: Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers'>): number[] {
  const set = new Set<number>();
  if (Number.isFinite(pole.holeNumber)) set.add(pole.holeNumber);
  for (const h of pole.sharedHoleNumbers || []) {
    if (Number.isFinite(h) && h > 0 && h !== pole.holeNumber) {
      set.add(h);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getPoleHoleLabel(pole: Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers'>): string {
  const holes = getPoleAllHoles(pole).filter((h) => h > 0);
  if (holes.length === 0) return 'Khu chung';
  if (holes.length === 1) return `Hố ${holes[0]}`;
  return `Hố ${holes.join(' & ')}`;
}

export function poleMatchesHoleFilter(
  pole: Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers'>,
  holeNumber: number
): boolean {
  if (pole.holeNumber === holeNumber) return true;
  return (pole.sharedHoleNumbers || []).includes(holeNumber);
}

/**
 * Lấy danh sách số bóng của từng tầng (Tầng 1 -> Tầng N) trên 1 mặt giàn đèn.
 * Tương thích ngược với cấu trúc cũ chỉ có `rows` và `cols` đồng đều.
 */
export function getFaceTierCols(face: Pick<LightingLampFace, 'rows' | 'cols' | 'tierCols'>): number[] {
  const rows = Math.max(1, Math.min(6, Math.round(face.rows || 1)));
  const fallbackCols = Math.max(1, Math.min(12, Math.round(face.cols || 1)));
  if (Array.isArray(face.tierCols) && face.tierCols.length > 0) {
    return Array.from({ length: rows }, (_, idx) => {
      const raw = face.tierCols?.[idx];
      const val = Number.isFinite(raw) ? Number(raw) : fallbackCols;
      return Math.max(1, Math.min(12, Math.round(val)));
    });
  }
  return Array.from({ length: rows }, () => fallbackCols);
}

export function computeFaceLampCount(face: Pick<LightingLampFace, 'rows' | 'cols' | 'tierCols'>): number {
  return getFaceTierCols(face).reduce((sum, c) => sum + c, 0);
}

export function formatFaceLayoutSummary(face: Pick<LightingLampFace, 'rows' | 'cols' | 'tierCols'>): string {
  const tierCounts = getFaceTierCols(face);
  const allEqual = tierCounts.every((c) => c === tierCounts[0]);
  if (allEqual) {
    return `${tierCounts.length} tầng × ${tierCounts[0]} bóng`;
  }
  const total = tierCounts.reduce((s, c) => s + c, 0);
  return `${tierCounts.length} tầng (${tierCounts.join('-')} = ${total} bóng)`;
}

export function normalizeLampFaces(faces?: LightingLampFace[]): LightingLampFace[] {
  if (!faces || faces.length === 0) return [];
  return faces.map((f, idx) => {
    const tierCounts = getFaceTierCols(f);
    const hasVariableTiers = tierCounts.some((c) => c !== tierCounts[0]);
    const maxCols = Math.max(...tierCounts);
    return {
      id: f.id || `face-${idx + 1}`,
      label: (f.label || '').trim() || (faces.length === 1 ? 'Mặt chính' : `Mặt ${idx + 1}`),
      rows: tierCounts.length,
      cols: maxCols,
      ...(hasVariableTiers ? { tierCols: tierCounts } : {}),
    };
  });
}

export function computeTotalLampsFromFaces(faces?: LightingLampFace[]): number {
  const norm = normalizeLampFaces(faces);
  return norm.reduce((sum, f) => sum + computeFaceLampCount(f), 0);
}

/**
 * Chuyển đổi chính xác tổng số bóng (cho các trụ cũ chưa cấu hình Giàn Tầng × Cột)
 * thành 1 mặt giàn cân đối mà không làm sai lệch tổng số bóng (VD: 7 → [4, 3], 6 → 2×3).
 */
export function buildDefaultMatrixFaceForCount(
  label: string,
  totalCount: number
): LightingLampFace {
  const safeTotal = Math.max(1, Math.min(36, Math.round(totalCount || 1)));
  const rows =
    safeTotal <= 4 ? 1 : safeTotal <= 8 ? 2 : safeTotal <= 12 ? 3 : Math.min(6, Math.ceil(safeTotal / 4));
  const base = Math.floor(safeTotal / rows);
  const rem = safeTotal % rows;
  const tierCols = Array.from({ length: rows }, (_, idx) => base + (idx < rem ? 1 : 0));
  const isUniform = tierCols.every((c) => c === tierCols[0]);
  return {
    id: 'face-1',
    label: label.trim() || 'Mặt chính',
    rows,
    cols: Math.max(...tierCols),
    ...(isUniform ? {} : { tierCols }),
  };
}

/**
 * Khi người dùng thay đổi số mặt, số tầng hoặc số bóng của từng tầng trong form cấu hình trụ,
 * giữ nguyên đúng loại bóng (LED / Halogen) theo từng vị trí (Mặt, Tầng, Cột) để không bị lệch bóng.
 */
export function remapLampTypesForFaceChange(
  prevFaces: LightingLampFace[],
  nextFaces: LightingLampFace[],
  prevTypes: LightingLampType[],
  specs?: string
): LightingLampType[] {
  const fallback = inferDefaultLampType(specs);
  const prevNorm = normalizeLampFaces(prevFaces);
  const prevTotal = computeTotalLampsFromFaces(prevNorm);
  const safePrevTypes = syncPoleLampTypes(Math.max(1, prevTotal), prevTypes, specs);

  // Lập bản đồ (faceIndex, tierIndex, colIndex) -> LightingLampType
  const byPos = new Map<string, LightingLampType>();
  const lastByTier = new Map<string, LightingLampType>();
  let prevCursor = 0;
  for (let fi = 0; fi < prevNorm.length; fi++) {
    const tiers = getFaceTierCols(prevNorm[fi]);
    for (let ti = 0; ti < tiers.length; ti++) {
      for (let ci = 0; ci < tiers[ti]; ci++) {
        const lt = safePrevTypes[prevCursor] || fallback;
        byPos.set(`${fi}:${ti}:${ci}`, lt);
        lastByTier.set(`${fi}:${ti}`, lt);
        prevCursor++;
      }
    }
  }

  const nextNorm = normalizeLampFaces(nextFaces);
  const nextTypes: LightingLampType[] = [];
  for (let fi = 0; fi < nextNorm.length; fi++) {
    const tiers = getFaceTierCols(nextNorm[fi]);
    for (let ti = 0; ti < tiers.length; ti++) {
      for (let ci = 0; ci < tiers[ti]; ci++) {
        const preserved = byPos.get(`${fi}:${ti}:${ci}`) ?? lastByTier.get(`${fi}:${ti}`) ?? fallback;
        nextTypes.push(preserved);
      }
    }
  }
  return nextTypes;
}

export type SharedPoleRelation = 'FAIRWAY_FAIRWAY' | 'GREEN_TEE' | 'GREEN_FAIRWAY';

/**
 * Tạo nhanh bộ 2 mặt đèn chuẩn cho trụ đứng ở vị trí giao giữa 2 hố:
 * - FAIRWAY_FAIRWAY: Giữa 2 Fairway (VD: Fairway Hố 7 & Fairway Hố 8)
 * - GREEN_TEE: Giữa Green hố trước & Tee hố sau (VD: Green Hố 7 & Tee Hố 8)
 * - GREEN_FAIRWAY: Giữa Green & Fairway hố lân cận
 */
export function buildSharedPolePresetFaces(
  holeA: number,
  holeB: number,
  relation: SharedPoleRelation
): LightingLampFace[] {
  const low = Math.min(holeA, holeB);
  const high = Math.max(holeA, holeB);

  if (relation === 'GREEN_TEE') {
    return [
      { id: 'f1', label: `Mặt chiếu Green Hố ${low}`, rows: 2, cols: 3 },
      { id: 'f2', label: `Mặt chiếu Tee Hố ${high}`, rows: 2, cols: 3 },
    ];
  }
  if (relation === 'GREEN_FAIRWAY') {
    return [
      { id: 'f1', label: `Mặt chiếu Green Hố ${holeA}`, rows: 2, cols: 3 },
      { id: 'f2', label: `Mặt chiếu Fairway Hố ${holeB}`, rows: 2, cols: 3 },
    ];
  }
  return [
    { id: 'f1', label: `Mặt chiếu Fairway Hố ${low}`, rows: 2, cols: 3 },
    { id: 'f2', label: `Mặt chiếu Fairway Hố ${high}`, rows: 2, cols: 3 },
  ];
}

export interface LampMatrixPosition {
  faceIndex: number;
  faceLabel: string;
  row: number; // 1-based (1 = Tầng trên cùng)
  col: number; // 1-based (1 = Bên trái ngoài cùng)
  shortCode: string; // VD: "T1-2" hoặc "A1-2"
  fullLabel: string; // VD: "Tầng 1 - Bóng 2" hoặc "Mặt Hố 7 · T1-2"
}

/**
 * Quy đổi số thứ tự bóng (1-based) sang vị trí đọc từ dưới đất (Mặt chiếu · Tầng · Trái->Phải).
 * Hỗ trợ số bóng linh hoạt khác nhau giữa các tầng (`tierCols`).
 */
export function getLampMatrixPosition(
  pole: Pick<LightingPole, 'lampLayoutMode' | 'lampFaces'>,
  lampNo: number
): LampMatrixPosition | null {
  if (pole.lampLayoutMode !== 'MATRIX' || !pole.lampFaces || pole.lampFaces.length === 0) {
    return null;
  }
  const faces = normalizeLampFaces(pole.lampFaces);
  let cursor = 0;
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    const tierCounts = getFaceTierCols(f);
    const cap = tierCounts.reduce((s, c) => s + c, 0);
    if (lampNo > cursor && lampNo <= cursor + cap) {
      const localIdx = lampNo - cursor - 1;
      let rowOffset = 0;
      let row = 1;
      let col = 1;
      for (let r = 0; r < tierCounts.length; r++) {
        const cnt = tierCounts[r];
        if (localIdx < rowOffset + cnt) {
          row = r + 1;
          col = localIdx - rowOffset + 1;
          break;
        }
        rowOffset += cnt;
      }
      const multiFace = faces.length > 1;
      const facePrefix = multiFace ? String.fromCharCode(65 + fi) : 'T';
      const shortCode = `${facePrefix}${row}-${col}`;
      const fullLabel = multiFace
        ? `${f.label} · T${row}-${col}`
        : `Tầng ${row} - Bóng ${col}`;
      return {
        faceIndex: fi,
        faceLabel: f.label,
        row,
        col,
        shortCode,
        fullLabel,
      };
    }
    cursor += cap;
  }
  return null;
}

export function getLampDisplayLabel(
  pole: Pick<LightingPole, 'lampLayoutMode' | 'lampFaces'> | undefined,
  lampNo: number
): string {
  if (pole) {
    const pos = getLampMatrixPosition(pole, lampNo);
    if (pos) return pos.fullLabel;
  }
  return `#${lampNo}`;
}

export function formatLightingSubLocation(
  holeNumber?: number,
  poleCode?: string,
  lampNumbers?: number[],
  pole?: Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers' | 'lampLayoutMode' | 'lampFaces'>
): string {
  const parts: string[] = [];
  if (pole) {
    parts.push(getPoleHoleLabel(pole));
  } else if (holeNumber !== undefined && holeNumber !== null) {
    parts.push(holeNumber === 0 ? 'Khu chung' : `Hố ${holeNumber}`);
  }
  if (poleCode) parts.push(`Trụ ${poleCode}`);
  if (lampNumbers && lampNumbers.length > 0) {
    const sorted = [...lampNumbers].sort((a, b) => a - b);
    const labels = sorted.map((n) => getLampDisplayLabel(pole, n));
    parts.push(`Bóng ${labels.join(', ')}`);
  }
  return parts.join(' • ');
}
