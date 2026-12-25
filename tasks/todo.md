# Todo List (v4): Quản Lý Tài Sản Đa Nhánh & Sơ Đồ Trụ Đèn Sân Golf

## Phase 1: Nền tảng Đa nhánh, Mô hình Trụ–Bóng đèn & Phân quyền

### Task 1: Types, Branch Schemas & Lighting Pole Helpers (`src/types/index.ts`, `src/utils/assetHelper.ts`)
**Description:** Định nghĩa `AssetBranch`, `LightingPole`, `LightingLampStatus`, `Asset`, `AssetRepairLog` (có `poleId`, `poleCode`, `holeNumber`, `lampNumbers`, `subLocation`, `requestCode`, `warehouseIssueCodes`, `warrantyUntil`, `attachments`, `linkedTaskId`), và xây dựng `src/utils/assetHelper.ts`.

**Acceptance criteria:**
- [ ] `LightingPole` hỗ trợ số lượng bóng đèn tùy biến (`lampCount`) và mảng trạng thái từng bóng (`OK` / `BROKEN` / `DIM`).
- [ ] Tra cứu tìm ra thiết bị khi nhập Mã QL (`DESERT`, `FB004`), Mã Tài Sản (`130-1171`), Mã Trụ đèn (`D3-T2`) hoặc số `PXK`.
- [ ] `summarizeLightingCourse` tính đúng tổng trụ, tổng bóng sáng/hư/chập chờn theo từng Hố (1–9) và toàn sân.
- [ ] `getDepreciationStatus` tính đúng theo ngày hiện tại GMT+7.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Typecheck: `npx tsc --noEmit`

**Dependencies:** None

**Files likely touched:**
- `src/types/index.ts`
- `src/utils/assetHelper.ts`

**Estimated scope:** Small (2 files)

---

### Task 2: Phân quyền & Unit Tests
**Description:** Bổ sung `canManageAssets`, `canAddAssetRepairLog`, `canDeleteAssetRepairLog` vào `src/utils/permissions.ts` và thêm unit test cho toàn bộ logic FnB, DR, Đèn sân (trụ/bóng/tra cứu mã trụ), khấu hao GMT+7 và PXK.

**Acceptance criteria:**
- [ ] Phân quyền khớp đúng quy tắc người dùng chốt.
- [ ] Unit test kiểm tra cả 3 nhánh, cập nhật trạng thái bóng đèn trên trụ và tra cứu ngược theo mã trụ/PXK.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Typecheck: `npx tsc --noEmit`

**Dependencies:** Task 1

**Files likely touched:**
- `src/utils/permissions.ts`
- `tests/core-logic.test.ts`

**Estimated scope:** Small (2 files)

---

### Checkpoint: After Tasks 1-2
- [ ] `npm test` pass 100%
- [ ] `npx tsc --noEmit` exit code 0

---

## Phase 2: Cloud Sync, Sơ đồ Trụ–Bóng Đèn & Giao diện Đa nhánh

### Task 3: Cloud Sync & CRUD trong `AppContext.tsx`
**Description:** Tích hợp `assets` & `asset_repair_logs` vào Supabase `app_sync_store`, `localStorage`, Backup Drive; triển khai `saveAsset`, `bulkImportAssets`, `deleteAsset`, `updateAssetLightingPoles`, `saveAssetRepairLog` (tự offload ảnh & tự đổi bóng đã sửa sang `OK`), `deleteAssetRepairLog`.

**Acceptance criteria:**
- [ ] Chống trùng Mã QL (`code`), cảnh báo rõ nếu trùng Mã TS cố định.
- [ ] Lưu nhật ký sửa chữa hoàn tất cho các `lampNumbers` trên `poleId` tự động cập nhật trạng thái những bóng đó về `OK`.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Typecheck: `npx tsc --noEmit`

**Dependencies:** Tasks 1, 2

**Files likely touched:**
- `src/context/AppContext.tsx`

**Estimated scope:** Medium (1 file)

---

### Task 4: Tra cứu tức thì, Hồ sơ Đa nhánh & Sơ đồ Trụ–Bóng Đèn (`AssetBoard.tsx`)
**Description:** Xây dựng ô tra cứu đa chiều + Hồ sơ chi tiết tự đổi theo nhánh; riêng nhánh Chiếu sáng Sân Golf có Sơ đồ 9 Hố → Thẻ từng Trụ đèn → Dãy ô tròn đánh số từng Bóng (`#1..#N`), bộ lọc `"Chỉ xem trụ có bóng hư"`, bấm bóng để báo hư 1 chạm hoặc mở form ghi sửa chữa nhiều bóng, và lọc lịch sử theo Hố / Trụ.

**Acceptance criteria:**
- [ ] Mỗi trụ hiển thị đúng số lượng bóng riêng (`4`, `6`, `8`, `12`...) bằng nút chạm tối ưu cho điện thoại.
- [ ] Lọc `"Chỉ xem trụ có bóng hư"` gom chính xác mọi trụ và số bóng cần thay trên cả sân.

**Verification:**
- [ ] Typecheck: `npx tsc --noEmit`

**Dependencies:** Task 3

**Files likely touched:**
- `src/components/assets/AssetBoard.tsx`

**Estimated scope:** Medium (1 file)

---

### Task 5: Danh mục, Sơ đồ Line DR, Dashboard, Modals CRUD & Gắn Tab Navbar
**Description:** Xây dựng tab Danh mục tổng hợp (kèm Sơ đồ lưới Line cho nhánh `DR`), tab Dashboard thống kê thực tế, Modal Thêm/Sửa Tài sản (đổi trường theo nhánh), Modal Thêm/Sửa Trụ đèn, Modal Ghi Nhật ký sửa chữa (chọn nhiều bóng trên trụ + nhiều PXK + camera điện thoại), và gắn tab **Tài sản** vào `Navbar.tsx` + `page.tsx`.

**Acceptance criteria:**
- [ ] Thêm/sửa/xóa trụ đèn & đổi số lượng bóng hoạt động trơn tru trên điện thoại và máy tính.
- [ ] Dashboard tính đúng 100% không đếm dòng trống.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Build succeeds: `npm run build`

**Dependencies:** Task 4

**Files likely touched:**
- `src/components/assets/AssetBoard.tsx`
- `src/components/layout/Navbar.tsx`
- `src/app/page.tsx`

**Estimated scope:** Medium (3 files)

---

### Checkpoint: After Tasks 3-5
- [ ] `npm test` & `npm run build` pass
- [ ] End-to-end quản lý FnB, DR và Sơ đồ Trụ–Bóng Đèn hoạt động mượt

---

## Phase 3: Xuất Word/PDF A4, Import Excel (Thiết bị + Trụ đèn), Liên kết Công việc & QR

### Task 6: Xuất Word/PDF A4 & Import/Export Excel (`assetExportHelper.ts`)
**Description:** 1 chạm In PDF & tải file Word `.doc` chuẩn A4 theo nhánh (có tùy chọn lọc theo Hố/Trụ cho đèn sân); Import Excel hỗ trợ nạp cả danh sách thiết bị (từ cấu trúc file mẫu + cảnh báo trùng mã) và file danh sách Trụ đèn sân Golf; Export Excel.

**Acceptance criteria:**
- [ ] File Excel mẫu cho danh sách Trụ đèn tải được và nạp thẳng các trụ với số bóng khác nhau vào đúng sân.
- [ ] Biểu mẫu A4 xuất ra đẹp, đủ 3 ô chữ ký & danh sách PXK xuống dòng.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Build succeeds: `npm run build`

**Dependencies:** Task 5

**Files likely touched:**
- `src/utils/assetExportHelper.ts`
- `src/components/assets/AssetBoard.tsx`

**Estimated scope:** Medium (2 files)

---

### Task 7: Liên kết 2 chiều với Công việc (`Task`)
**Description:** Nút **"Tạo việc sửa chữa"** ngay từ hồ sơ thiết bị hoặc từ 1 Trụ đèn có bóng hư đẩy sẵn thông tin sang `CreateTaskModal.tsx`; 1 chạm chốt công việc đã duyệt vào Nhật ký thiết bị.

**Acceptance criteria:**
- [ ] Tạo việc sửa từ Trụ `D3-T2` tự điền sẵn tên sân, Hố, Mã trụ và các bóng đang hư sang form Giao việc.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Build succeeds: `npm run build`

**Dependencies:** Task 5

**Files likely touched:**
- `src/components/tasks/CreateTaskModal.tsx`
- `src/components/assets/AssetBoard.tsx`
- `src/app/page.tsx`

**Estimated scope:** Medium (3 files)

---

### Task 8: Tạo & In Tem Nhãn QR
**Description:** Tạo & in tem nhãn QR cho thiết bị hoặc tủ điện từng trụ đèn (`/?assetCode=<CODE>`).

**Acceptance criteria:**
- [ ] Quét QR mở thẳng hồ sơ thiết bị hoặc nhảy đúng vào Trụ đèn tương ứng.

**Verification:**
- [ ] Tests pass: `npm test`
- [ ] Build succeeds: `npm run build`

**Dependencies:** Task 5

**Files likely touched:**
- `src/components/assets/AssetBoard.tsx`
- `src/app/page.tsx`

**Estimated scope:** Small (2 files)

---

### Checkpoint: Complete
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` exit code 0
- [ ] Commit, push `origin/main`, cập nhật `walkthrough.md` và khởi động lại server
