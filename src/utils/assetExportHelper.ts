import ExcelJS from 'exceljs';
import type {
  Asset,
  AssetBranch,
  AssetDisposalStatus,
  AssetRepairLog,
  LightingPole,
} from '@/types';
import {
  DISPOSAL_STATUS_META,
  OPERATING_STATUS_META,
  REPAIR_STATUS_META,
  REPAIR_TYPE_LABELS,
  formatVnd,
  getDepreciationInfo,
  getEffectiveBranchMeta,
  inferAssetBranchFromCode,
  normalizeAssetCode,
  summarizeAssetRepairHistory,
  summarizeLightingCourse,
  syncPoleLampStatuses,
} from './assetHelper';
import { formatVnDateShort } from './eventHelper';

function escapeHtml(raw?: string | number | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildAssetProfileHtml(
  asset: Asset,
  logs: AssetRepairLog[],
  filterLabel?: string
): string {
  const branchMeta = getEffectiveBranchMeta(asset.branch);
  const dep = getDepreciationInfo(asset.depreciationEndDate);
  const summary = summarizeAssetRepairHistory(logs);
  const sortedLogs = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const lightingStats =
    asset.branch === 'GOLF_LIGHTING' ? summarizeLightingCourse(asset.lightingPoles || []) : null;

  const customSpecRows = branchMeta.specFields
    .map((f) => {
      const val = asset.customSpecs?.[f.key];
      return val ? `<tr><th>${escapeHtml(f.label)}</th><td colspan="3">${escapeHtml(val)}</td></tr>` : '';
    })
    .filter(Boolean)
    .join('');

  const showAccounting =
    branchMeta.showAccountingByDefault ||
    Boolean(asset.fixedAssetCode || asset.startDate || asset.depreciationEndDate || asset.disposalStatus !== 'ACTIVE');

  const logRowsHtml =
    sortedLogs.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;font-style:italic;padding:14px;">Chưa có nhật ký bảo trì / sửa chữa nào được ghi nhận.</td></tr>`
      : sortedLogs
          .map((log, idx) => {
            const pxkHtml =
              log.warehouseIssueCodes && log.warehouseIssueCodes.length > 0
                ? log.warehouseIssueCodes.map((c) => escapeHtml(c)).join('<br/>')
                : '-';
            const who = [
              ...(log.performedByNames || []),
              ...(log.externalUnit ? [log.externalUnit] : []),
            ].join(', ');
            const subLocHtml = log.subLocation
              ? `<div style="font-weight:700;color:#1d4ed8;margin-bottom:2px;">[${escapeHtml(log.subLocation)}]</div>`
              : '';
            const warrantyHtml = log.warrantyUntil
              ? `<div style="font-size:10px;color:#047857;">BH đến: ${escapeHtml(formatVnDateShort(log.warrantyUntil))}</div>`
              : '';
            return `
              <tr>
                <td style="text-align:center;white-space:nowrap;"><strong>#${sortedLogs.length - idx}</strong><br/>${escapeHtml(formatVnDateShort(log.date))}</td>
                <td style="text-align:center;">${escapeHtml(log.requestCode || '-')}</td>
                <td style="white-space:nowrap;font-family:monospace;font-size:11px;">${pxkHtml}</td>
                <td>${subLocHtml}<div><strong>${escapeHtml(REPAIR_TYPE_LABELS[log.maintenanceType])}</strong></div><div>${escapeHtml(log.issueDescription)}</div></td>
                <td>${escapeHtml(log.repairAction)}</td>
                <td><div>${escapeHtml(who || '-')}</div><div style="font-size:10px;color:#334155;">${escapeHtml(REPAIR_STATUS_META[log.status].label)}</div>${warrantyHtml}</td>
                <td style="text-align:right;white-space:nowrap;font-weight:700;">${escapeHtml(formatVnd(log.cost))}</td>
              </tr>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hồ sơ thiết bị ${escapeHtml(asset.code)} — ${escapeHtml(asset.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 12mm; }
    body { font-family: "Times New Roman", Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.45; margin: 0; padding: 12px; }
    .header { text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 12px; }
    .header .org { font-size: 11px; font-weight: 700; color: #334155; text-transform: uppercase; letter-spacing: 0.5px; }
    .header h1 { font-size: 16px; margin: 4px 0; color: #0f172a; text-transform: uppercase; }
    .header .sub { font-size: 11px; color: #475569; }
    h2 { font-size: 13px; background: #eff6ff; color: #1e3a8a; padding: 5px 8px; border-left: 4px solid #2563eb; margin: 12px 0 6px; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; text-align: left; }
    th { background: #f8fafc; font-weight: 700; color: #1e293b; width: 22%; }
    .log-table th { width: auto; background: #1e3a8a; color: #ffffff; text-align: center; font-size: 11px; }
    .total-row td { background: #f1f5f9; font-weight: 700; font-size: 12px; }
    .signs { width: 100%; margin-top: 22px; border: none; }
    .signs td { border: none; text-align: center; width: 33.3%; padding: 6px; }
    .signs .title { font-weight: 700; text-transform: uppercase; font-size: 11px; }
    .signs .hint { font-style: italic; font-size: 10px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div class="org">SÔNG BÉ GOLF RESORT — BỘ PHẬN KỸ THUẬT &amp; QUẢN LÝ TÀI SẢN (RM)</div>
    <h1>HỒ SƠ LÝ LỊCH &amp; LỊCH SỬ SỬA CHỮA THIẾT BỊ</h1>
    <div class="sub">
      Mã QL: <strong>${escapeHtml(asset.code)}</strong>
      ${asset.fixedAssetCode ? ` | Mã TS Cố Định: <strong>${escapeHtml(asset.fixedAssetCode)}</strong>` : ''}
      | Phân nhánh: <strong>${escapeHtml(branchMeta.shortLabel)}</strong>
      ${filterLabel ? ` | Phạm vi: <strong>${escapeHtml(filterLabel)}</strong>` : ''}
    </div>
  </div>

  <h2>I. Thông tin kỹ thuật, Vận hành &amp; Tổng hợp bảo trì</h2>
  <table>
    <tr>
      <th>Mã quản lý thiết bị</th><td><strong>${escapeHtml(asset.code)}</strong></td>
      <th>Vị trí / Khu vực</th><td>${escapeHtml(asset.location)}</td>
    </tr>
    <tr>
      <th>Tên thiết bị / Hệ thống</th><td colspan="3"><strong>${escapeHtml(asset.name)}</strong></td>
    </tr>
    <tr>
      <th>Hãng / Thương hiệu</th><td>${escapeHtml(asset.brand || '-')}</td>
      <th>Model / Số Serial</th><td>${escapeHtml([asset.model, asset.serialNumber].filter(Boolean).join(' / ') || '-')}</td>
    </tr>
    <tr>
      <th>Điện năng tiêu thụ (W)</th><td>${escapeHtml(asset.powerWatt || '-')}</td>
      <th>Trạng thái vận hành</th><td>${escapeHtml(OPERATING_STATUS_META[asset.operatingStatus].label)}</td>
    </tr>
    ${customSpecRows}
    ${
      lightingStats
        ? `<tr>
            <th>Quy mô Trụ &amp; Bóng đèn</th>
            <td colspan="3"><strong>${lightingStats.totalPoles} trụ</strong> • Tổng <strong>${lightingStats.totalLamps} bóng</strong> (Đang sáng: ${lightingStats.okLamps}, Hư: ${lightingStats.brokenLamps}, Chập chờn: ${lightingStats.dimLamps})</td>
          </tr>`
        : ''
    }
    ${
      showAccounting
        ? `<tr>
            <th>Mã tài sản cố định</th><td>${escapeHtml(asset.fixedAssetCode || 'Chưa cấp mã')}</td>
            <th>Tình trạng khấu hao</th><td>${escapeHtml(dep.label)}</td>
          </tr>
          <tr>
            <th>Ngày bắt đầu sử dụng</th><td>${escapeHtml(asset.startDate ? formatVnDateShort(asset.startDate) : '-')}</td>
            <th>Ngày kết thúc khấu hao</th><td>${escapeHtml(asset.depreciationEndDate ? formatVnDateShort(asset.depreciationEndDate) : '-')}</td>
          </tr>
          <tr>
            <th>Tình trạng thanh lý</th><td>${escapeHtml(DISPOSAL_STATUS_META[asset.disposalStatus].label)}</td>
            <th>Ngày / Ghi chú thanh lý</th><td>${escapeHtml([asset.disposalDate ? formatVnDateShort(asset.disposalDate) : '', asset.disposalNote || ''].filter(Boolean).join(' — ') || 'Chưa phát sinh')}</td>
          </tr>`
        : ''
    }
    <tr>
      <th>Tổng số lần sửa chữa</th><td><strong>${summary.totalRepairs}</strong> lần (${summary.openRepairs} đang xử lý)</td>
      <th>Tổng chi phí lũy kế</th><td><strong>${escapeHtml(formatVnd(summary.totalCost))}</strong> (TB: ${escapeHtml(formatVnd(summary.avgCost))}/lần)</td>
    </tr>
  </table>

  <h2>II. Chi tiết lịch sử bảo trì, sửa chữa &amp; Đối soát phiếu xuất vật tư</h2>
  <table class="log-table">
    <thead>
      <tr>
        <th style="width:10%;">Lần / Ngày</th>
        <th style="width:10%;">Phiếu YC</th>
        <th style="width:14%;">Phiếu Xuất VT (PXK)</th>
        <th style="width:22%;">Sự cố &amp; Vị trí chi tiết</th>
        <th style="width:22%;">Xử lý &amp; Linh kiện thay</th>
        <th style="width:12%;">Thực hiện &amp; TT</th>
        <th style="width:10%;">Chi phí</th>
      </tr>
    </thead>
    <tbody>
      ${logRowsHtml}
      <tr class="total-row">
        <td colspan="6" style="text-align:right;">TỔNG CHI PHÍ SỬA CHỮA LŨY KẾ:</td>
        <td style="text-align:right;">${escapeHtml(formatVnd(summary.totalCost))}</td>
      </tr>
    </tbody>
  </table>

  <table class="signs">
    <tr>
      <td><div class="title">Người lập báo cáo</div><div class="hint">(Ký, ghi rõ họ tên)</div><div style="height:56px;"></div></td>
      <td><div class="title">Bộ phận Kỹ thuật / Bảo trì</div><div class="hint">(Ký, ghi rõ họ tên)</div><div style="height:56px;"></div></td>
      <td><div class="title">Trưởng Bộ Phận Sử Dụng / Phê Duyệt</div><div class="hint">(Ký, ghi rõ họ tên)</div><div style="height:56px;"></div></td>
    </tr>
  </table>
</body>
</html>`;
}

export function exportAssetProfileDocument(
  asset: Asset,
  logs: AssetRepairLog[],
  mode: 'PRINT' | 'WORD',
  filterLabel?: string
) {
  const html = buildAssetProfileHtml(asset, logs, filterLabel);
  if (mode === 'WORD') {
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HoSo_${asset.code}_${new Date().toISOString().slice(0, 10)}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const win = window.open('', '_blank', 'width=920,height=1100');
  if (!win) {
    alert('Trình duyệt đang chặn cửa sổ bật lên (popup). Vui lòng cho phép popup để in / xuất PDF.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 350);
}

function triggerBufferDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadAssetExcelTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DanhMucThietBi');
  ws.columns = [
    { header: 'Mã số quản lý thiết bị', key: 'code', width: 20 },
    { header: 'Tên Thiết bị', key: 'name', width: 36 },
    { header: 'Phân nhánh (FNB/DRIVING_RANGE/GOLF_LIGHTING/HVAC/UTILITIES/POWER/AUDIO_EVENT/OTHER)', key: 'branch', width: 22 },
    { header: 'Vị trí', key: 'location', width: 20 },
    { header: 'Tên hãng', key: 'brand', width: 20 },
    { header: 'Mã sản phẩm (Model)', key: 'model', width: 22 },
    { header: 'Mã tài sản', key: 'fixedAssetCode', width: 18 },
    { header: 'Điện năng tiêu thụ (W)', key: 'powerWatt', width: 18 },
    { header: 'Ngày bắt đầu (YYYY-MM-DD)', key: 'startDate', width: 18 },
    { header: 'Ngày kết thúc KH (YYYY-MM-DD)', key: 'depreciationEndDate', width: 20 },
    { header: 'Tình trạng thanh lý', key: 'disposalStatus', width: 18 },
    { header: 'Ghi chú', key: 'specs', width: 28 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({
    code: 'FB031',
    name: 'Tủ mát 4 cánh Inox',
    branch: 'FNB',
    location: 'Bếp Terrace',
    brand: 'Berjaya',
    model: 'BS4DUC/Z',
    fixedAssetCode: '170-0299',
    powerWatt: '850',
    startDate: '2025-01-15',
    depreciationEndDate: '2030-01-14',
    disposalStatus: 'Chưa thanh lý',
    specs: 'Nguồn 220V - 1 Pha',
  });
  const buf = await wb.xlsx.writeBuffer();
  triggerBufferDownload(buf as ArrayBuffer, 'Mau_Nhap_Danh_Muc_Tai_San_RM.xlsx');
}

export async function downloadLightingPolesExcelTemplate(courseCode: string) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DanhSachTruDen');
  ws.columns = [
    { header: 'Hố (7-9, 0=Khu chung)', key: 'holeNumber', width: 22 },
    { header: 'Mã Trụ', key: 'code', width: 16 },
    {
      header: 'Vị trí trên hố (Tee-box/Fairway/Giữa 2 Fairway/Giữa Green & Tee/Green)',
      key: 'zone',
      width: 38,
    },
    { header: 'Số bóng đèn trên trụ', key: 'lampCount', width: 20 },
    { header: 'Loại bóng & Driver', key: 'lampSpecs', width: 28 },
    { header: 'Tủ điện / CB cấp nguồn', key: 'cabinetName', width: 24 },
    { header: 'Ghi chú / Mốc nhận diện', key: 'note', width: 28 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({
    holeNumber: 7,
    code: `${courseCode.slice(0, 1)}7-T1`,
    zone: 'Tee-box',
    lampCount: 6,
    lampSpecs: 'LED 1000W — Driver MeanWell',
    cabinetName: 'Tủ điện Hố 7 - CB1',
    note: 'Cạnh khu phát bóng Hố 7',
  });
  ws.addRow({
    holeNumber: 7,
    code: `${courseCode.slice(0, 1)}7/8-F1`,
    zone: 'Giữa 2 Fairway',
    lampCount: 12,
    lampSpecs: 'LED 1000W — Driver MeanWell',
    cabinetName: 'Tủ điện Hố 7-8 - CB2',
    note: 'Chiếu chung giữa Fairway Hố 7 & 8',
  });
  ws.addRow({
    holeNumber: 9,
    code: `${courseCode.slice(0, 1)}9-G1`,
    zone: 'Green',
    lampCount: 8,
    lampSpecs: 'LED 1000W — Driver MeanWell',
    cabinetName: 'Tủ điện Hố 9 - CB1',
    note: 'Cạnh Green Hố 9',
  });
  const buf = await wb.xlsx.writeBuffer();
  triggerBufferDownload(buf as ArrayBuffer, `Mau_Tru_Den_${courseCode}.xlsx`);
}

function cellToString(val: any): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'object' && 'text' in val) return String(val.text || '').trim();
  if (typeof val === 'object' && 'result' in val) return cellToString(val.result);
  return String(val).trim();
}

function normalizeExcelDate(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return undefined;
}

function parseDisposalStatus(raw: string): AssetDisposalStatus {
  const low = raw.toLowerCase();
  if (low.includes('đã thanh lý') || low === 'disposed') return 'DISPOSED';
  if (low.includes('chờ thanh lý') || low === 'pending_disposal') return 'PENDING_DISPOSAL';
  return 'ACTIVE';
}

function parseBranch(raw: string, code: string, location: string): AssetBranch {
  const upper = raw.trim().toUpperCase();
  const valid: AssetBranch[] = [
    'FNB',
    'DRIVING_RANGE',
    'GOLF_LIGHTING',
    'HVAC',
    'UTILITIES',
    'POWER',
    'AUDIO_EVENT',
    'OTHER',
  ];
  if (valid.includes(upper as AssetBranch)) return upper as AssetBranch;
  return inferAssetBranchFromCode(code, location);
}

export interface ParsedAssetImportResult {
  rows: Array<Partial<Asset> & { code: string; name: string; branch: AssetBranch; location: string }>;
  warnings: string[];
}

export async function parseAssetExcelImport(
  file: File,
  existingAssets: Asset[]
): Promise<ParsedAssetImportResult> {
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);

  const ws = wb.worksheets[0];
  if (!ws) return { rows: [], warnings: ['File Excel không có trang tính (sheet) nào.'] };

  // Tự động dò dòng tiêu đề trong 10 dòng đầu tiên
  let headerRowIdx = 1;
  const colMap: Record<string, number> = {};
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const vals: string[] = [];
    row.eachCell((cell, colNumber) => {
      const t = cellToString(cell.value).toLowerCase();
      vals.push(t);
      if (t.includes('mã số quản lý') || t.includes('mã ql')) colMap.code = colNumber;
      else if (t.includes('tên thiết bị')) colMap.name = colNumber;
      else if (t.includes('phân nhánh')) colMap.branch = colNumber;
      else if (t.includes('tên hãng') || t.includes('thương hiệu')) colMap.brand = colNumber;
      else if (t.includes('mã sản phẩm') || t.includes('model')) colMap.model = colNumber;
      else if (t.includes('mã tài sản')) colMap.fixedAssetCode = colNumber;
      else if (t.includes('vị trí') || t.includes('khu vực')) colMap.location = colNumber;
      else if (t.includes('ngày bắt đầu')) colMap.startDate = colNumber;
      else if (t.includes('ngày kết thúc')) colMap.depreciationEndDate = colNumber;
      else if (t.includes('điện năng')) colMap.powerWatt = colNumber;
      else if (t.includes('tình trạng') && t.includes('thanh lý')) colMap.disposalStatus = colNumber;
      else if (t.includes('ghi chú')) colMap.specs = colNumber;
    });
    if (colMap.code && colMap.name) {
      headerRowIdx = r;
      break;
    }
  }

  if (!colMap.code || !colMap.name) {
    return {
      rows: [],
      warnings: [
        'Không tìm thấy cột "Mã số quản lý thiết bị" và "Tên Thiết bị" trong 10 dòng đầu. Hãy tải file Excel mẫu để đối chiếu.',
      ],
    };
  }

  const rows: ParsedAssetImportResult['rows'] = [];
  const warnings: string[] = [];
  const seenCodesInFile = new Set<string>();
  const existingFixedMap = new Map<string, string>();
  existingAssets.forEach((a) => {
    if (a.fixedAssetCode) existingFixedMap.set(normalizeAssetCode(a.fixedAssetCode), a.code);
  });

  for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const codeRaw = cellToString(row.getCell(colMap.code).value);
    const nameRaw = cellToString(row.getCell(colMap.name).value);
    if (!codeRaw && !nameRaw) continue;
    if (codeRaw.toLowerCase().includes('tổng cộng') || nameRaw.toLowerCase().includes('tổng cộng')) continue;

    const cleanCode = normalizeAssetCode(codeRaw);
    if (!cleanCode || !nameRaw) {
      warnings.push(`Dòng ${r}: Thiếu mã QL hoặc tên thiết bị — đã bỏ qua.`);
      continue;
    }
    if (seenCodesInFile.has(cleanCode)) {
      warnings.push(`Dòng ${r}: Mã "${cleanCode}" bị trùng lặp ngay trong file Excel.`);
    }
    seenCodesInFile.add(cleanCode);

    const location = colMap.location ? cellToString(row.getCell(colMap.location).value) : '';
    const branchRaw = colMap.branch ? cellToString(row.getCell(colMap.branch).value) : '';
    const fixedRaw = colMap.fixedAssetCode ? cellToString(row.getCell(colMap.fixedAssetCode).value) : '';
    if (fixedRaw) {
      const existingOwner = existingFixedMap.get(normalizeAssetCode(fixedRaw));
      if (existingOwner && existingOwner !== cleanCode) {
        warnings.push(
          `Dòng ${r}: Mã tài sản kế toán "${fixedRaw}" của "${cleanCode}" trùng với thiết bị "${existingOwner}" hiện có.`
        );
      }
    }

    rows.push({
      code: cleanCode,
      name: nameRaw,
      branch: parseBranch(branchRaw, cleanCode, location),
      location: location || 'Chưa phân bổ',
      brand: colMap.brand ? cellToString(row.getCell(colMap.brand).value) || undefined : undefined,
      model: colMap.model ? cellToString(row.getCell(colMap.model).value) || undefined : undefined,
      fixedAssetCode: fixedRaw ? normalizeAssetCode(fixedRaw) : undefined,
      powerWatt: colMap.powerWatt ? cellToString(row.getCell(colMap.powerWatt).value) || undefined : undefined,
      startDate: colMap.startDate ? normalizeExcelDate(cellToString(row.getCell(colMap.startDate).value)) : undefined,
      depreciationEndDate: colMap.depreciationEndDate
        ? normalizeExcelDate(cellToString(row.getCell(colMap.depreciationEndDate).value))
        : undefined,
      disposalStatus: colMap.disposalStatus
        ? parseDisposalStatus(cellToString(row.getCell(colMap.disposalStatus).value))
        : 'ACTIVE',
      specs: colMap.specs ? cellToString(row.getCell(colMap.specs).value) || undefined : undefined,
    });
  }

  return { rows, warnings };
}

export async function parseLightingPolesExcelImport(file: File): Promise<{
  poles: LightingPole[];
  warnings: string[];
}> {
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return { poles: [], warnings: ['File Excel trống.'] };

  const poles: LightingPole[] = [];
  const warnings: string[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const holeRaw = cellToString(row.getCell(1).value);
    const codeRaw = cellToString(row.getCell(2).value);
    if (!holeRaw && !codeRaw) continue;
    const code = normalizeAssetCode(codeRaw);
    if (!code) {
      warnings.push(`Dòng ${r}: Thiếu Mã Trụ — đã bỏ qua.`);
      continue;
    }
    const holeNumber = Math.max(0, Math.min(18, Number(holeRaw.replace(/[^0-9]/g, '')) || 0));
    const zone = cellToString(row.getCell(3).value) || 'Fairway';
    const lampCount = Math.max(1, Math.min(36, Number(cellToString(row.getCell(4).value)) || 6));
    const lampSpecs = cellToString(row.getCell(5).value) || undefined;
    const cabinetName = cellToString(row.getCell(6).value) || undefined;
    const note = cellToString(row.getCell(7).value) || undefined;

    poles.push({
      id: `pole-${code.toLowerCase()}-${Date.now()}-${r}`,
      code,
      holeNumber,
      zone,
      lampCount,
      lampSpecs,
      cabinetName,
      lampStatuses: syncPoleLampStatuses(lampCount),
      note,
    });
  }
  return { poles, warnings };
}

export async function exportAssetsAndLogsToExcel(assets: Asset[], repairLogs: AssetRepairLog[]) {
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Danh mục Tài sản
  const wsAssets = wb.addWorksheet('DanhMucTaiSan');
  wsAssets.columns = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'Mã QL Thiết Bị', key: 'code', width: 16 },
    { header: 'Tên Thiết Bị', key: 'name', width: 34 },
    { header: 'Phân Nhánh', key: 'branch', width: 18 },
    { header: 'Vị Trí', key: 'location', width: 18 },
    { header: 'Hãng', key: 'brand', width: 18 },
    { header: 'Model', key: 'model', width: 18 },
    { header: 'Mã Tài Sản Cố Định', key: 'fixedAssetCode', width: 18 },
    { header: 'Điện năng (W)', key: 'powerWatt', width: 14 },
    { header: 'Ngày Bắt Đầu', key: 'startDate', width: 14 },
    { header: 'Ngày Kết Thúc KH', key: 'depreciationEndDate', width: 16 },
    { header: 'Tình Trạng Khấu Hao (Tự động)', key: 'depStatus', width: 22 },
    { header: 'Trạng Thái Vận Hành', key: 'opStatus', width: 20 },
    { header: 'Thanh Lý', key: 'disposal', width: 16 },
    { header: 'Số Lần Sửa', key: 'repairs', width: 12 },
    { header: 'Tổng Chi Phí Sửa (VNĐ)', key: 'cost', width: 20 },
  ];
  wsAssets.getRow(1).font = { bold: true };

  assets.forEach((a, idx) => {
    const logs = repairLogs.filter((l) => l.assetId === a.id);
    const sum = summarizeAssetRepairHistory(logs);
    const dep = getDepreciationInfo(a.depreciationEndDate);
    wsAssets.addRow({
      stt: idx + 1,
      code: a.code,
      name: a.name,
      branch: getEffectiveBranchMeta(a.branch).shortLabel,
      location: a.location,
      brand: a.brand || '',
      model: a.model || '',
      fixedAssetCode: a.fixedAssetCode || '',
      powerWatt: a.powerWatt || '',
      startDate: a.startDate || '',
      depreciationEndDate: a.depreciationEndDate || '',
      depStatus: dep.label,
      opStatus: OPERATING_STATUS_META[a.operatingStatus].label,
      disposal: DISPOSAL_STATUS_META[a.disposalStatus].label,
      repairs: sum.totalRepairs,
      cost: sum.totalCost,
    });
  });

  // Sheet 2: Nhật ký sửa chữa & PXK
  const wsLogs = wb.addWorksheet('NhatKySuaChua');
  wsLogs.columns = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'Ngày Sửa', key: 'date', width: 14 },
    { header: 'Mã QL Thiết Bị', key: 'assetCode', width: 16 },
    { header: 'Tên Thiết Bị', key: 'assetName', width: 30 },
    { header: 'Vị Trí Chi Tiết (Hố/Trụ/Bóng)', key: 'subLocation', width: 26 },
    { header: 'Mã Phiếu YC', key: 'requestCode', width: 16 },
    { header: 'Các Số Phiếu Xuất VT (PXK)', key: 'pxk', width: 24 },
    { header: 'Phân Loại', key: 'type', width: 20 },
    { header: 'Mô Tả Sự Cố', key: 'issue', width: 30 },
    { header: 'Nội Dung Xử Lý / Linh Kiện', key: 'action', width: 32 },
    { header: 'Kỹ Thuật Viên / Đơn Vị', key: 'who', width: 22 },
    { header: 'Chi Phí (VNĐ)', key: 'cost', width: 16 },
    { header: 'Trạng Thái', key: 'status', width: 16 },
  ];
  wsLogs.getRow(1).font = { bold: true };

  repairLogs.forEach((l, idx) => {
    const asset = assets.find((a) => a.id === l.assetId);
    wsLogs.addRow({
      stt: idx + 1,
      date: l.date,
      assetCode: l.assetCode,
      assetName: asset?.name || '',
      subLocation: l.subLocation || '',
      requestCode: l.requestCode || '',
      pxk: (l.warehouseIssueCodes || []).join(', '),
      type: REPAIR_TYPE_LABELS[l.maintenanceType],
      issue: l.issueDescription,
      action: l.repairAction,
      who: [...(l.performedByNames || []), ...(l.externalUnit ? [l.externalUnit] : [])].join(', '),
      cost: l.cost,
      status: REPAIR_STATUS_META[l.status].label,
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  triggerBufferDownload(
    buf as ArrayBuffer,
    `QuanLyTaiSan_BoPhanRM_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
