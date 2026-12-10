# Quy Tắc Múi Giờ Chuẩn Hệ Thống (GMT+7 • Asia/Ho_Chi_Minh)

Toàn bộ logic thời gian, lịch làm việc, tăng ca, bảo trì, nhắc việc Zalo và hiển thị ngày/giờ trong dự án `taskmaster-pwa` **BẮT BUỘC** sử dụng múi giờ chuẩn Việt Nam **`Asia/Ho_Chi_Minh` (GMT+7)**:

1. **Không dùng trực tiếp `new Date().toISOString().slice(0, 10)` hoặc `getHours()`/`setHours()` theo giờ máy cục bộ cho nghiệp vụ ngày/ca**:
   - Server production (Vercel/Node) có thể chạy ở UTC+0, gây lệch 7 tiếng nếu dùng `setHours()` hoặc `toISOString().slice(0, 10)`.
2. **Luôn dùng các helper chuẩn tại `src/utils/shiftHelper.ts`**:
   - `VN_TIMEZONE` (`'Asia/Ho_Chi_Minh'`)
   - `formatLocalDate(d)` — định dạng `YYYY-MM-DD` theo GMT+7
   - `getVietnamNowParts(d)` — lấy `{ dateStr, hours, minutes, totalMinutes, timeStr }` theo GMT+7
   - `calculateShiftTimes(...)` — tính giờ ca làm việc & hạn nhắc nhở theo `+07:00`
   - `formatVnDateDisplay(d)` / `formatVnTimeDisplay(d)` — hiển thị ngày/giờ chuẩn `vi-VN` theo `timeZone: 'Asia/Ho_Chi_Minh'`
3. **Khi định dạng bằng `Intl.DateTimeFormat` hoặc `.toLocaleString('vi-VN', ...)`**:
   - Luôn truyền rõ `timeZone: 'Asia/Ho_Chi_Minh'`.
