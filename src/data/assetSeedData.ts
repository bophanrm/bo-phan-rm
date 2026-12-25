import type { Asset } from '@/types';

const SEED_ISO = '2026-12-25T09:00:00.000Z';

function makeFnbAsset(
  code: string,
  name: string,
  opts: {
    brand?: string;
    model?: string;
    fixedAssetCode?: string;
    location?: string;
    startDate?: string;
    depreciationEndDate?: string;
    powerWatt?: string;
  } = {}
): Asset {
  return {
    id: `asset-${code.toLowerCase()}`,
    code,
    fixedAssetCode: opts.fixedAssetCode || undefined,
    name,
    branch: 'FNB',
    location: opts.location || 'Bếp Terrace',
    brand: opts.brand || undefined,
    model: opts.model || undefined,
    powerWatt: opts.powerWatt || undefined,
    operatingStatus: 'NORMAL',
    startDate: opts.startDate || undefined,
    depreciationEndDate: opts.depreciationEndDate || undefined,
    disposalStatus: 'ACTIVE',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  };
}

/**
 * Danh mục 88 thiết bị khởi tạo chính xác theo Bảng 88 dòng đã dán tem thực tế của Bộ Phận RM:
 * - FB001 – FB030: Thiết bị Bếp & Bar (FnB)
 * - DR01 – DR55: 54 Máy banh tự động + Hệ thống rửa banh (Sân tập)
 * - PALM, DESERT, LOTUS: Hệ thống đèn 3 sân Golf
 */
export const INITIAL_ASSETS: Asset[] = [
  // 1–30: Nhánh FnB (Bếp & Bar) theo đúng tem bảng 88 dòng
  makeFnbAsset('FB001', 'Kho mát', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB002', 'Kho Đông 1', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB003', 'Kho Đông 2', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB004', 'Lò nướng đa năng 7 khay', {
    brand: 'UNOX Cheftop Mind Maps',
    model: 'XEVC0711EPRM',
    fixedAssetCode: '130-1171',
    location: 'Bếp Terrace',
    startDate: '2023-02-03',
    depreciationEndDate: '2028-02-02',
    powerWatt: '11700',
  }),
  makeFnbAsset('FB005', 'Lò Hấp Nướng Đa Năng', {
    brand: 'Rotional',
    model: 'SCCWE62',
    fixedAssetCode: '190-0130',
    location: 'Bếp Terrace',
    startDate: '2015-08-01',
    depreciationEndDate: '2020-07-01',
    powerWatt: '22300',
  }),
  makeFnbAsset('FB006', 'Tủ Đông Và Mát 6 Cánh (Loại Tủ Đứng)', {
    brand: 'Berjaya',
    model: 'BS6DUC/Z',
    fixedAssetCode: '200-1140',
    location: 'Bếp Terrace',
    startDate: '2021-12-06',
    depreciationEndDate: '2026-12-05',
    powerWatt: '801 - 885',
  }),
  makeFnbAsset('FB007', 'Tủ mát 6 cánh inox BS 6DUC/Z', {
    brand: 'BERJAYA',
    model: 'BS6DUC/Z',
    fixedAssetCode: '170-0270',
    location: 'Bếp Terrace',
    startDate: '2024-02-01',
    depreciationEndDate: '2029-01-31',
    powerWatt: '801 - 885',
  }),
  makeFnbAsset('FB008', 'Lò nướng điện', {
    brand: 'Cooimes',
    model: 'MZE-1Y-2',
    location: 'Bếp Terrace',
    powerWatt: '6750',
  }),
  makeFnbAsset('FB009', 'Tủ đông Sanaky VH 1399HY3 (Bếp Tàu)', {
    brand: 'Sanaky',
    model: 'VH-1399HY3',
    fixedAssetCode: 'TTBRT268',
    location: 'Bếp Terrace',
    startDate: '2024-08-30',
    depreciationEndDate: '2026-07-31',
    powerWatt: '322',
  }),
  makeFnbAsset('FB010', 'Tủ bàn mát 2 cánh', {
    brand: 'Happys',
    model: 'HWI-1500S-H',
    fixedAssetCode: 'TTBRT284',
    location: 'Bếp Terrace',
    startDate: '2024-11-27',
    depreciationEndDate: '2026-10-31',
    powerWatt: '290',
  }),
  makeFnbAsset('FB011', 'Tủ bàn mát 1800 Gián Tiếp Happys HWI-1800TR (Bếp Việt)', {
    brand: 'Happys',
    model: 'HWI-1800TR',
    fixedAssetCode: '180-1133',
    location: 'Bếp Terrace',
    startDate: '2024-08-30',
    depreciationEndDate: '2029-08-29',
    powerWatt: '395',
  }),
  makeFnbAsset('FB012', 'Tủ bàn mát 6 ngăn', {
    brand: 'Cooimes',
    model: 'AWR1800D6',
    location: 'Bếp Terrace',
    powerWatt: '500',
  }),
  makeFnbAsset('FB013', 'Tủ bàn mát 9 ngăn', {
    brand: 'AWR1800D6',
    model: 'RTDW187MS4-333',
    location: 'Bếp Terrace',
    powerWatt: '63.7',
  }),
  makeFnbAsset('FB014', 'Tủ nằm 3 cánh (Salad)', {
    brand: "MO' DELUX",
    model: 'MDST-3D7-1800',
    fixedAssetCode: '200-1137',
    location: 'Bếp Terrace',
    startDate: '2017-01-01',
    depreciationEndDate: '2021-12-01',
    powerWatt: '280',
  }),
  makeFnbAsset('FB015', 'Bàn Mát 2 cánh', {
    brand: 'BERJAYA',
    fixedAssetCode: 'TBRT0050',
    location: 'Bếp Terrace',
    startDate: '2021-12-06',
    depreciationEndDate: '2024-11-30',
  }),
  makeFnbAsset('FB016', 'Tủ lưu mẫu', {
    brand: 'Alaska',
    model: 'VH-358WL',
    fixedAssetCode: 'TTBRT269',
    location: 'Bếp Terrace',
    startDate: '2024-08-30',
    depreciationEndDate: '2026-07-31',
    powerWatt: '204',
  }),
  makeFnbAsset('FB017', 'Tủ mát đứng', {
    brand: 'Alaska',
    model: 'VH-358WL',
    fixedAssetCode: 'TTBRT270',
    location: 'Bếp Terrace',
    startDate: '2024-08-30',
    depreciationEndDate: '2026-07-31',
    powerWatt: '204',
  }),
  makeFnbAsset('FB018', 'Tủ đông Sanaky VH-4099A3', {
    brand: 'Sanaky',
    model: 'VH-4099A3',
    fixedAssetCode: 'TTBRT218',
    location: 'Bếp Cọ',
    startDate: '2023-09-23',
    depreciationEndDate: '2025-08-31',
    powerWatt: '81',
  }),
  makeFnbAsset('FB019', 'Tủ mát', {
    brand: 'Sanaky',
    model: 'VH401K',
    location: 'Bếp Terrace',
    powerWatt: '245',
  }),
  makeFnbAsset('FB020', 'Lò nướng', {
    brand: 'Luxta',
    location: 'Bếp Terrace',
  }),
  makeFnbAsset('FB021', 'Tủ Mát 3 Cửa', {
    brand: 'Everest',
    model: 'EUF180-3',
    fixedAssetCode: '200-1135',
    location: 'Bar Terrace',
    startDate: '2014-11-01',
    depreciationEndDate: '2025-07-01',
    powerWatt: '600',
  }),
  makeFnbAsset('FB022', 'Tủ bàn mát 3 cánh kính', {
    brand: 'Coolmes',
    model: 'AWR2025G',
    location: 'Bar Terrace',
    powerWatt: '360',
  }),
  makeFnbAsset('FB023', 'Lò Hấp, Nướng Đa Năng 10 Khay', {
    brand: 'MKN',
    model: 'CGE110230 01',
    fixedAssetCode: '190-0126',
    location: 'Bếp Cọ',
    startDate: '2013-04-20',
    depreciationEndDate: '2024-01-01',
    powerWatt: '16500',
  }),
  makeFnbAsset('FB024', 'Bếp khò 3 họng', { location: 'Bếp Cọ' }),
  makeFnbAsset('FB025', 'Bếp khò 2 họng', { location: 'Bếp Cọ' }),
  makeFnbAsset('FB026', 'Tủ mát', {
    brand: 'Alaska',
    model: 'LC933C',
    location: 'Bar Cọ',
    powerWatt: '335',
  }),
  makeFnbAsset('FB027', 'Bếp khò 5 họng (Khu nấu tiệc)', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB028', 'Bếp khò 3 họng (Khu nấu tiệc)', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB029', 'Bếp khò 3 họng (Khu nấu món Á)', { location: 'Bếp Terrace' }),
  makeFnbAsset('FB030', 'Bếp khò 2 họng (Khu nấu món Á)', { location: 'Bếp Terrace' }),

  // 31–84: Nhánh Sân tập — 54 Máy banh tự động (DR01 – DR54)
  ...Array.from({ length: 54 }, (_, idx): Asset => {
    const num = idx + 1;
    const padded = String(num).padStart(2, '0');
    const code = `DR${padded}`;
    return {
      id: `asset-${code.toLowerCase()}`,
      code,
      name: `Máy banh tự động số ${num}`,
      branch: 'DRIVING_RANGE',
      location: 'Sân tập',
      customSpecs: {
        lineNumber: `Line ${padded}`,
        machineType: 'Máy nhả banh tự động',
      },
      operatingStatus: 'NORMAL',
      disposalStatus: 'ACTIVE',
      createdBy: 'admin',
      createdByName: 'Admin',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    };
  }),

  // 85: Hệ thống rửa banh (DR55)
  {
    id: 'asset-dr55',
    code: 'DR55',
    name: 'Hệ thống rửa banh',
    branch: 'DRIVING_RANGE',
    location: 'Sân tập',
    customSpecs: {
      lineNumber: 'Khu rửa banh',
      machineType: 'Hệ thống rửa & phân loại banh',
    },
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },

  // 86–88: Nhánh Chiếu sáng Sân Golf (PALM, DESERT, LOTUS)
  {
    id: 'asset-palm',
    code: 'PALM',
    name: 'Hệ thống đèn sân Palm',
    branch: 'GOLF_LIGHTING',
    location: 'Sân Palm',
    customSpecs: {
      holeCoverage: '3 Hố đèn đêm (Hố 7 – 8 – 9)',
    },
    lightingPoles: [],
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'asset-desert',
    code: 'DESERT',
    name: 'Hệ thống đèn sân Desert',
    branch: 'GOLF_LIGHTING',
    location: 'Sân Desert',
    customSpecs: {
      holeCoverage: '3 Hố đèn đêm (Hố 7 – 8 – 9)',
    },
    lightingPoles: [],
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'asset-lotus',
    code: 'LOTUS',
    name: 'Hệ thống đèn sân Lotus',
    branch: 'GOLF_LIGHTING',
    location: 'Sân Lotus',
    customSpecs: {
      holeCoverage: '3 Hố đèn đêm (Hố 7 – 8 – 9)',
    },
    lightingPoles: [],
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
];

// 2 Trạm bơm tưới đặc thù (quản lý bằng Tên, không dán tem mã số — thuộc nhánh Trạm bơm)
export const DEFAULT_PUMP_STATION_ASSETS: Asset[] = [
  {
    id: 'asset-tram-bom-nam',
    code: 'TRAM-BOM-TUOI-NAM',
    isNameManaged: true,
    name: 'Trạm Bơm Tưới Nam',
    branch: 'UTILITIES',
    location: 'Trạm Nam',
    specs: 'Hệ thống bơm tưới sân khu vực phía Nam (quản lý theo tên, không dán tem mã số).',
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    subComponents: [
      {
        id: 'comp-nam-panel',
        name: 'Tủ điều khiển Trạm Nam',
        category: 'Tủ điều khiển',
        status: 'NORMAL',
      },
      {
        id: 'comp-nam-pump-1',
        name: 'Bơm số 1',
        category: 'Máy bơm',
        status: 'NORMAL',
      },
      {
        id: 'comp-nam-pump-2',
        name: 'Bơm số 2',
        category: 'Máy bơm',
        status: 'NORMAL',
      },
      {
        id: 'comp-nam-pump-3',
        name: 'Bơm số 3',
        category: 'Máy bơm',
        status: 'NORMAL',
      },
    ],
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'asset-tram-bom-bac',
    code: 'TRAM-BOM-TUOI-BAC',
    isNameManaged: true,
    name: 'Trạm Bơm Tưới Bắc',
    branch: 'UTILITIES',
    location: 'Trạm Bắc',
    specs: 'Hệ thống bơm tưới sân khu vực phía Bắc (quản lý theo tên, không dán tem mã số).',
    operatingStatus: 'NORMAL',
    disposalStatus: 'ACTIVE',
    subComponents: [
      {
        id: 'comp-bac-panel',
        name: 'Tủ điều khiển Trạm Bắc',
        category: 'Tủ điều khiển',
        status: 'NORMAL',
      },
      {
        id: 'comp-bac-pump-1',
        name: 'Bơm số 1',
        category: 'Máy bơm',
        status: 'NORMAL',
      },
      {
        id: 'comp-bac-pump-2',
        name: 'Bơm số 2',
        category: 'Máy bơm',
        status: 'NORMAL',
      },
    ],
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
];

INITIAL_ASSETS.push(...DEFAULT_PUMP_STATION_ASSETS);
