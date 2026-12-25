import type {
  Asset,
  AssetBranch,
  AssetDisposalStatus,
  AssetOperatingStatus,
  AssetRepairLog,
  AssetRepairStatus,
  AssetRepairType,
  LightingLampStatus,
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
}

export const ASSET_BRANCH_META: Record<AssetBranch, AssetBranchMeta> = {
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
    label: 'Cấp thoát nước & Bơm tưới',
    shortLabel: 'Nước & Bơm',
    prefixHint: 'PUMP01',
    showAccountingByDefault: true,
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    defaultLocations: ['Trạm bơm chính', 'Giếng khoan', 'Hồ chứa nước', 'Khu xử lý nước thải'],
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

export interface LightingCourseSummary {
  totalPoles: number;
  totalLamps: number;
  okLamps: number;
  brokenLamps: number;
  dimLamps: number;
  polesWithIssues: number;
  byHole: Record<
    number,
    { poles: number; totalLamps: number; okLamps: number; brokenLamps: number; dimLamps: number }
  >;
}

export function summarizeLightingCourse(poles: LightingPole[] = []): LightingCourseSummary {
  const summary: LightingCourseSummary = {
    totalPoles: poles.length,
    totalLamps: 0,
    okLamps: 0,
    brokenLamps: 0,
    dimLamps: 0,
    polesWithIssues: 0,
    byHole: {},
  };

  for (const pole of poles) {
    const statuses = syncPoleLampStatuses(pole.lampCount, pole.lampStatuses);
    const hole = Number.isFinite(pole.holeNumber) ? pole.holeNumber : 0;
    if (!summary.byHole[hole]) {
      summary.byHole[hole] = { poles: 0, totalLamps: 0, okLamps: 0, brokenLamps: 0, dimLamps: 0 };
    }
    let poleBroken = 0;
    let poleDim = 0;
    let poleOk = 0;
    for (const st of statuses) {
      if (st === 'BROKEN') poleBroken++;
      else if (st === 'DIM') poleDim++;
      else poleOk++;
    }
    summary.totalLamps += statuses.length;
    summary.okLamps += poleOk;
    summary.brokenLamps += poleBroken;
    summary.dimLamps += poleDim;
    if (poleBroken > 0 || poleDim > 0) summary.polesWithIssues++;

    summary.byHole[hole].poles++;
    summary.byHole[hole].totalLamps += statuses.length;
    summary.byHole[hole].okLamps += poleOk;
    summary.byHole[hole].brokenLamps += poleBroken;
    summary.byHole[hole].dimLamps += poleDim;
  }

  return summary;
}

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

export function formatLightingSubLocation(
  holeNumber?: number,
  poleCode?: string,
  lampNumbers?: number[]
): string {
  const parts: string[] = [];
  if (holeNumber !== undefined && holeNumber !== null) {
    parts.push(holeNumber === 0 ? 'Khu chung' : `Hố ${holeNumber}`);
  }
  if (poleCode) parts.push(`Trụ ${poleCode}`);
  if (lampNumbers && lampNumbers.length > 0) {
    const sorted = [...lampNumbers].sort((a, b) => a - b);
    parts.push(`Bóng ${sorted.map((n) => `#${n}`).join(', ')}`);
  }
  return parts.join(' • ');
}
