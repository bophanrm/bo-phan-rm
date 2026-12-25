# Implementation Plan (v4): Quản Lý Tài Sản Đa Nhánh & Sơ Đồ Trụ Đèn Sân Golf

## Overview
Xây dựng phân hệ **Tài sản (`AssetBoard`)** cho Bộ Phận RM với kiến trúc **Lõi Chung + Thông Số Động Theo Phân Nhánh (`customSpecs`) + Sơ Đồ Trụ & Từng Bóng Đèn Trực Quan (`lightingPoles`)**: giữ nguyên 100% tem mã bếp FnB đã dán (`FB001`–`FB101`), quản lý dãy máy banh Sân tập (`DR01`–`DR55`) dạng lưới Line, và quản lý hệ thống chiếu sáng sân Golf (`PALM`, `DESERT`, `LOTUS`) trực quan theo 3 tầng **Sân → 9 Hố → Trụ đèn (số bóng linh hoạt riêng từng trụ) → Dãy ô từng Bóng đèn (`#1..#N`)**.

## Architecture Decisions
- **Phân nhánh động (`AssetBranch` + `ASSET_BRANCH_SPECS`):** Hỗ trợ FnB, Driving Range, Chiếu sáng Sân Golf, HVAC, Cấp thoát nước/Bơm, Điện/Máy phát, Âm thanh-Sự kiện, Khác + thông số tùy biến.
- **Sơ đồ Trụ đèn & Bóng đèn trực quan (`LightingPole[]`):**
  - Mỗi trụ lưu `holeNumber` (1–9 / Khu chung), `code` (VD: `D3-T2`), `zone` (Tee/Fairway/Green/Hồ/Đường xe điện), `lampCount` (tùy biến từng trụ), `lampSpecs`, `cabinetName`, `lampStatuses` (`OK` | `BROKEN` | `DIM`).
  - Kỹ thuật viên thao tác trên điện thoại: bấm trực tiếp vào bóng để báo hư 1 chạm, hoặc chọn 1/nhiều bóng trên trụ để ghi Nhật ký sửa chữa (nhập PXK, bảo hành bóng/driver, ảnh hiện trường) → tự đổi trạng thái bóng về `OK`.
  - Bộ lọc **"Chỉ xem trụ có bóng hư"** giúp gom lịch xe nâng & xuất vật tư 1 lượt.
- **2 khóa Cloud tách biệt (`assets`, `asset_repair_logs`)** trên `app_sync_store` (đối chiếu `updated_at`) + `offloadAttachmentList` cho ảnh.
- **Tra cứu đa chiều:** Mã QL, Mã Tài Sản Cố Định, Mã Trụ đèn (`D3-T2`), Số PXK (`PXK-045`), Mã phiếu YC, Tên thiết bị, Model, Vị trí.
- **Khấu hao tự tính động GMT+7 + 1 chạm In PDF / Xuất Word `.doc` A4 + Import/Export Excel (thiết bị & trụ đèn) + Liên kết 2 chiều `Task` + In tem QR.**

## Task List

### Phase 1: Foundation (Types, Branch Schemas, Lighting Pole Model, Permissions, Tests)
- [ ] Task 1: Định nghĩa `AssetBranch`, `LightingPole`, `LightingLampStatus`, `Asset`, `AssetRepairLog`, `Task.assetId/assetCode/assetName` trong `src/types/index.ts` và xây dựng `src/utils/assetHelper.ts` (schema đa nhánh, chuẩn hóa mã, tra cứu cả mã trụ, tính khấu hao GMT+7, thống kê 6 chỉ số & tổng bóng sáng/hư theo Hố/Sân).
- [ ] Task 2: Phân quyền trong `src/utils/permissions.ts` & Unit tests trong `tests/core-logic.test.ts`.

### Checkpoint 1: Foundation
- [ ] `npm test` & `npx tsc --noEmit` pass 100%.

### Phase 2: Cloud Sync & Core Multi-Branch UI + Lighting Pole Matrix
- [ ] Task 3: Cloud Sync (`assets`, `asset_repair_logs`) & CRUD (`saveAsset`, `bulkImportAssets`, `deleteAsset`, `updateAssetLightingPoles`, `saveAssetRepairLog`, `deleteAssetRepairLog`) trong `src/context/AppContext.tsx`.
- [ ] Task 4: Giao diện Tra cứu đa chiều, Hồ sơ chi tiết theo nhánh & **Sơ đồ 9 Hố → Trụ đèn → Dãy ô từng Bóng đèn** (báo hư 1 chạm, lọc trụ có bóng hư, ghi sửa chữa nhiều bóng trên 1 trụ, lọc lịch sử theo Hố/Trụ) trong `src/components/assets/AssetBoard.tsx`.
- [ ] Task 5: Tab Danh mục tổng hợp (có Sơ đồ lưới Line `DR`), Tab Dashboard chuẩn 100%, Modal Thêm/Sửa Tài sản & Thêm/Sửa Trụ đèn, Modal Ghi Nhật ký sửa chữa (mobile camera + nhiều PXK), gắn Tab **Tài sản** vào `Navbar.tsx` + `page.tsx`.

### Checkpoint 2: Core Multi-Branch & Lighting Flow Verified
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` pass.

### Phase 3: Export Word/PDF, Import Excel (Thiết bị + Trụ đèn), Task Link & QR
- [ ] Task 6: `src/utils/assetExportHelper.ts` — In PDF / Xuất Word `.doc` A4 theo nhánh (có tùy chọn xuất riêng Hố/Trụ đèn) + Import Excel cho cả danh mục thiết bị và bảng danh sách Trụ đèn + Export Excel.
- [ ] Task 7: Liên kết 2 chiều với `CreateTaskModal.tsx` & `page.tsx` (tạo việc sửa thiết bị/trụ đèn + 1 chạm chốt việc đã duyệt vào Nhật ký).
- [ ] Task 8: Tạo & in tem nhãn QR (`/?assetCode=...`).

### Checkpoint 3: Complete
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` exit 0.
- [ ] Review UX mobile/desktop, commit, push `origin/main`, cập nhật `walkthrough.md` và khởi động lại server.
