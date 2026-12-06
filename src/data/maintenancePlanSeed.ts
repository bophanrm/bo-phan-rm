import { MaintenanceFrequency, MaintenancePlanItem } from '@/types';

type SeedRow = {
  stt: string;
  groupName: string;
  title: string;
  description?: string;
  frequencyLabel: string;
  frequency: MaintenanceFrequency;
  isContractor?: boolean;
};

const RAW_ROWS: SeedRow[] = [
  // 1. Các thiết bị quạt
  { stt: '1.1', groupName: '1. Các thiết bị quạt', title: 'Vệ sinh quạt trần nhà hàng Terrace', description: 'Kiểm tra tụ điện, bạc đạn và làm sạch quạt', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '1.2', groupName: '1. Các thiết bị quạt', title: 'Vệ sinh quạt trần nhà hàng Cọ', description: 'Kiểm tra tụ điện, bạc đạn và làm sạch quạt', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },

  // 2. Các đèn chiếu sáng
  { stt: '2.1', groupName: '2. Các đèn chiếu sáng', title: 'Vệ sinh đèn chiếu sáng xung quanh CLB', description: 'Kiểm tra bóng đèn và làm sạch chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '2.2', groupName: '2. Các đèn chiếu sáng', title: 'Vệ sinh đèn khu vực nhà hàng Terrace', description: 'Kiểm tra bóng đèn và làm sạch chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '2.3', groupName: '2. Các đèn chiếu sáng', title: 'Kiểm tra và vệ sinh đèn thoát hiểm + khẩn cấp', description: 'Kiểm tra bóng đèn và làm sạch chóa đèn', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },

  // 3. Các thiết bị báo cháy
  { stt: '3.1', groupName: '3. Các thiết bị báo cháy', title: 'Kiểm tra và vệ sinh hệ thống báo cháy toàn công ty', description: 'Kiểm tra hoạt động của thiết bị, làm sạch các cảm biến và thân', frequencyLabel: '6 tháng/lần', frequency: 'SEMI_ANNUAL' },

  // 4. Các thiết bị lạnh
  { stt: '4.1', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra và vệ sinh các tủ đông trung tâm', description: 'Kiểm tra máy nén khí, bộ cảm biến và làm sạch các bộ tản nhiệt', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '4.2', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra và vệ sinh các tủ lạnh', description: 'Kiểm tra máy nén khí, bộ cảm biến và làm sạch các bộ tản nhiệt', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '4.3', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra và vệ sinh các tủ làm mát', description: 'Kiểm tra máy nén khí, bộ cảm biến và làm sạch các bộ tản nhiệt', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '4.4', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra và vệ sinh các tủ làm đá', description: 'Kiểm tra máy nén khí, bộ cảm biến và làm sạch các bộ tản nhiệt', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '4.5', groupName: '4. Các thiết bị lạnh', title: 'Vệ sinh bộ tản nhiệt các máy lạnh', description: 'Kiểm tra và làm sạch các bộ tản nhiệt máy lạnh', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '4.6', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra máy nén khí các máy lạnh', description: 'Kiểm tra máy nén khí và làm sạch các bộ tản nhiệt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '4.7', groupName: '4. Các thiết bị lạnh', title: 'Kiểm tra và vệ sinh máy lạnh trung tâm', description: 'Kiểm tra máy nén khí, bộ cảm biến, máy bơm nước, nước cấp và bộ tản nhiệt', frequencyLabel: '1 tuần/lần', frequency: 'WEEKLY' },

  // 5. Quạt hút khói, làm mát bếp
  { stt: '5.1', groupName: '5. Quạt hút khói, làm mát trong bếp', title: 'Kiểm tra và vệ sinh các quạt hút khói', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '5.2', groupName: '5. Quạt hút khói, làm mát trong bếp', title: 'Kiểm tra và vệ sinh các quạt thông gió', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 6. Các thiết bị bếp
  { stt: '6.1', groupName: '6. Các thiết bị bếp', title: 'Kiểm tra và vệ sinh các bếp khò bằng gas', description: 'Kiểm tra và vệ sinh các đầu béc và họng bếp', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '6.2', groupName: '6. Các thiết bị bếp', title: 'Kiểm tra và vệ sinh bếp công nghiệp bằng gas', description: 'Kiểm tra và vệ sinh các đầu béc và họng bếp', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '6.3', groupName: '6. Các thiết bị bếp', title: 'Kiểm tra và vệ sinh các lò nướng bằng điện', description: 'Kiểm tra và vệ sinh đầu cảm biến, điện trở đốt và bo mạch điện tử', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },

  // 7. Các thiết bị nước
  { stt: '7.1', groupName: '7. Các thiết bị nước', title: 'Kiểm tra và vệ sinh các thiết bị nước sinh hoạt', description: 'Kiểm tra và vệ sinh vòi nước, van, ống nước cấp và đường ống nước thoát', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '7.2', groupName: '7. Các thiết bị nước', title: 'Kiểm tra và vệ sinh thiết bị cấp nước nhà vệ sinh', description: 'Kiểm tra và vệ sinh vòi nước, van, ống nước cấp và đường ống nước thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '7.3', groupName: '7. Các thiết bị nước', title: 'Kiểm tra và vệ sinh thiết bị cấp nước phòng tắm', description: 'Kiểm tra và vệ sinh vòi sen, van, ống nước cấp và đường ống nước thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },

  // 8. Các công việc khác ở nhà CLB
  { stt: '8.1', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh các thiết bị tập GYM', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '8.2', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh hồ bơi', description: 'Kiểm tra chất lượng nước, vệ sinh hồ, bơm lọc, bồn lọc nước và tủ điện điều khiển', frequencyLabel: '1 tuần/lần', frequency: 'WEEKLY' },
  { stt: '8.3', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh hồ cá nhà hàng', description: 'Vệ sinh hồ cá, kiểm tra và vệ sinh bơm tạo oxy, kiểm tra hầm lọc nước', frequencyLabel: '2 lần/tuần', frequency: 'TWICE_WEEKLY' },
  { stt: '8.4', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh hồ cá locker', description: 'Vệ sinh hồ cá, kiểm tra và vệ sinh bơm tạo oxy, kiểm tra hầm lọc nước', frequencyLabel: '2 lần/tuần', frequency: 'TWICE_WEEKLY' },
  { stt: '8.5', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh máy hơi', description: 'Kiểm tra motor, bộ nén khí và xả nước trong bồn khí', frequencyLabel: '2 tuần/lần', frequency: 'BIWEEKLY' },
  { stt: '8.6', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh các súng xịt giày', description: 'Kiểm tra van khóa nước và khí, kiểm tra và vệ sinh súng xịt', frequencyLabel: '2 lần/tuần', frequency: 'TWICE_WEEKLY' },
  { stt: '8.7', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh thang máy CLB', description: 'Kiểm tra kết cấu, dây cáp thép, cửa đóng mở, hệ thống điện điều khiển, vệ sinh phòng thang máy', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '8.8', groupName: '8. Nhà CLB', title: 'Kiểm tra và vệ sinh tủ điện và đèn chiếu sáng CLB', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 9. Khu sân tập
  { stt: '9.1', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh các máy lạnh sân tập', description: 'Kiểm tra máy nén khí và làm sạch các bộ tản nhiệt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '9.2', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh các quạt gió sân tập', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '9.3', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh hệ thống banh tự động', description: 'Kiểm tra hệ thống rửa banh, băng chuyền đẩy banh, cấp banh cho bàn đánh banh', frequencyLabel: '1 tuần/lần', frequency: 'WEEKLY' },
  { stt: '9.4', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh thiết bị nhà vệ sinh sân tập', description: 'Kiểm tra và vệ sinh vòi nước, van, ống nước cấp và thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '9.5', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh đèn chiếu sáng sân tập', description: 'Kiểm tra bóng đèn và làm sạch chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '9.6', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh thiết bị coffee sân tập', description: 'Kiểm tra máy pha coffee, máy nước nóng, máy nén khí, tản nhiệt, vòi cấp & thoát nước', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '9.7', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh thang máy sân tập', description: 'Kiểm tra kết cấu, cáp thép, cửa, hệ thống điện điều khiển, vệ sinh phòng thang máy', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '9.8', groupName: '9. Khu sân tập', title: 'Kiểm tra và vệ sinh tủ điện và đèn chiếu sáng sân tập', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 10. Caddy Plaza & bếp ăn tập thể
  { stt: '10.1', groupName: '10. Caddy Plaza & Bếp ăn tập thể', title: 'Kiểm tra và vệ sinh thiết bị trong bếp', description: 'Kiểm tra hoạt động và vệ sinh các lò nấu nướng', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '10.2', groupName: '10. Caddy Plaza & Bếp ăn tập thể', title: 'Kiểm tra và vệ sinh thiết bị nhà vệ sinh & phòng tắm', description: 'Kiểm tra và vệ sinh vòi sen, van, ống nước cấp và thoát', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '10.3', groupName: '10. Caddy Plaza & Bếp ăn tập thể', title: 'Kiểm tra và vệ sinh các máy lạnh', description: 'Kiểm tra máy nén khí và làm sạch các bộ tản nhiệt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '10.4', groupName: '10. Caddy Plaza & Bếp ăn tập thể', title: 'Kiểm tra và vệ sinh các quạt làm mát', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '10.5', groupName: '10. Caddy Plaza & Bếp ăn tập thể', title: 'Kiểm tra và vệ sinh tủ điện và đèn chiếu sáng', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 11. Căn tin tài xế
  { stt: '11.1', groupName: '11. Khu vực căn tin tài xế', title: 'Kiểm tra và vệ sinh thiết bị trong bếp căn tin', description: 'Kiểm tra hoạt động và vệ sinh các lò nấu nướng', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '11.2', groupName: '11. Khu vực căn tin tài xế', title: 'Kiểm tra và vệ sinh thiết bị nhà vệ sinh căn tin', description: 'Kiểm tra và vệ sinh vòi nước, van, ống cấp và thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '11.3', groupName: '11. Khu vực căn tin tài xế', title: 'Kiểm tra và vệ sinh quạt làm mát căn tin', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '11.4', groupName: '11. Khu vực căn tin tài xế', title: 'Kiểm tra và vệ sinh tủ điện và đèn căn tin', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 12. Tòa nhà văn phòng mới
  { stt: '12.1', groupName: '12. Tòa nhà văn phòng mới', title: 'Kiểm tra và vệ sinh máy lạnh văn phòng mới', description: 'Kiểm tra máy nén khí và làm sạch các bộ tản nhiệt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '12.2', groupName: '12. Tòa nhà văn phòng mới', title: 'Kiểm tra và vệ sinh tủ điện và đèn văn phòng mới', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '12.3', groupName: '12. Tòa nhà văn phòng mới', title: 'Kiểm tra và vệ sinh thiết bị nhà vệ sinh VP mới', description: 'Kiểm tra và vệ sinh vòi nước, van, ống cấp và thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },

  // 13. Nhà xưởng duy tu
  { stt: '13.1', groupName: '13. Nhà xưởng duy tu', title: 'Kiểm tra và vệ sinh máy lạnh xưởng duy tu', description: 'Kiểm tra máy nén khí và làm sạch các bộ tản nhiệt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '13.2', groupName: '13. Nhà xưởng duy tu', title: 'Kiểm tra và vệ sinh tủ điện và đèn xưởng duy tu', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '13.3', groupName: '13. Nhà xưởng duy tu', title: 'Kiểm tra và vệ sinh quạt thông gió xưởng duy tu', description: 'Kiểm tra motor quạt và làm sạch cánh quạt', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '13.4', groupName: '13. Nhà xưởng duy tu', title: 'Kiểm tra và vệ sinh thiết bị nước xưởng duy tu', description: 'Kiểm tra và vệ sinh vòi nước, van, ống cấp và thoát', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },

  // 14. Khu vực sân golf
  { stt: '14.1', groupName: '14. Khu vực sân golf', title: 'Kiểm tra và vệ sinh tủ điện và đèn chiếu sáng sân golf', description: 'Kiểm tra dây dẫn điện, bộ biến thế, bóng đèn và chóa đèn', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '14.2', groupName: '14. Khu vực sân golf', title: 'Kiểm tra và vệ sinh thiết bị nước các điểm trong sân', description: 'Kiểm tra và vệ sinh vòi nước, van, ống cấp và thoát', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '14.3', groupName: '14. Khu vực sân golf', title: 'Kiểm tra và vệ sinh thiết bị nhà bán đồ uống (HWH)', description: 'Kiểm tra máy nén khí, tản nhiệt tủ làm mát, vòi nước và đường thoát bồn rửa', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },

  // 15. Khu vực đường đi
  { stt: '15.1', groupName: '15. Khu vực đường đi', title: 'Kiểm tra và vệ sinh tủ điện và đèn chiếu sáng đường đi', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },

  // 16. Khu vực Starter
  { stt: '16.1', groupName: '16. Khu vực Starter', title: 'Kiểm tra và vệ sinh thiết bị âm thanh & thiết bị điện', description: 'Kiểm tra hoạt động thiết bị điện và micro phát thanh', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '16.2', groupName: '16. Khu vực Starter', title: 'Kiểm tra và vệ sinh máy nước nóng lạnh Starter', description: 'Kiểm tra máy nén khí, bộ nấu nước nóng và van nóng lạnh', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '16.3', groupName: '16. Khu vực Starter', title: 'Kiểm tra và vệ sinh thiết bị nước sinh hoạt Starter', description: 'Kiểm tra các vòi và nước thoát bồn rửa tay', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 17. Villa 1
  { stt: '17.1', groupName: '17. Villa 1', title: 'Kiểm tra và vệ sinh tủ điện, thiết bị điện và đèn Villa 1', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '17.2', groupName: '17. Villa 1', title: 'Kiểm tra và vệ sinh thiết bị nước sinh hoạt & phòng tắm Villa 1', description: 'Kiểm tra và vệ sinh vòi sen, van, ống cấp và thoát', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 18. Villa 2
  { stt: '18.1', groupName: '18. Villa 2', title: 'Kiểm tra và vệ sinh tủ điện, thiết bị điện và đèn Villa 2', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '18.2', groupName: '18. Villa 2', title: 'Kiểm tra và vệ sinh thiết bị nước sinh hoạt & phòng tắm Villa 2', description: 'Kiểm tra và vệ sinh vòi sen, van, ống cấp và thoát', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 19. Villa 3
  { stt: '19.1', groupName: '19. Villa 3', title: 'Kiểm tra và vệ sinh tủ điện, thiết bị điện và đèn Villa 3', description: 'Kiểm tra dây dẫn điện, đầu nối CB, bóng đèn và chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '19.2', groupName: '19. Villa 3', title: 'Kiểm tra và vệ sinh thiết bị nước sinh hoạt & phòng tắm Villa 3', description: 'Kiểm tra và vệ sinh vòi sen, van, ống cấp và thoát', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 20. Khu vực cổng chính
  { stt: '20.1', groupName: '20. Khu vực cổng chính', title: 'Kiểm tra đèn và thác nước cổng chính', description: 'Kiểm tra hoạt động bóng đèn trang trí, bơm thác nước', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '20.2', groupName: '20. Khu vực cổng chính', title: 'Kiểm tra và vệ sinh đèn văn phòng bảo vệ cổng chính', description: 'Kiểm tra bóng đèn và vệ sinh chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },
  { stt: '20.3', groupName: '20. Khu vực cổng chính', title: 'Kiểm tra và vệ sinh thiết bị nước sinh hoạt cổng chính', description: 'Kiểm tra và vệ sinh vòi nước, van, ống cấp và thoát', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 21. Khu vực cổng phụ
  { stt: '21.1', groupName: '21. Khu vực cổng phụ', title: 'Kiểm tra và vệ sinh đèn văn phòng bảo vệ cổng phụ', description: 'Kiểm tra bóng đèn và vệ sinh chóa đèn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY' },

  // 22. Các hệ thống khác
  { stt: '22.1', groupName: '22. Các hệ thống khác', title: 'Kiểm tra và vệ sinh hệ thống bơm nước sinh hoạt', description: 'Kiểm tra bơm nước, tủ điều khiển, vệ sinh hồ chứa, bồn lọc, bơm hòa vôi', frequencyLabel: '1 tháng/lần', frequency: 'MONTHLY' },
  { stt: '22.2', groupName: '22. Các hệ thống khác', title: 'Kiểm tra và vệ sinh hệ thống bơm nước tưới cỏ', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '3 tháng/lần', frequency: 'QUARTERLY', isContractor: true },
  { stt: '22.3', groupName: '22. Các hệ thống khác', title: 'Kiểm tra và vệ sinh các giếng khoan', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '2 năm/lần', frequency: 'BIENNIAL', isContractor: true },
  { stt: '22.4', groupName: '22. Các hệ thống khác', title: 'Kiểm tra và vệ sinh hệ thống tại trạm bơm nước thải', description: 'Kiểm tra các bơm nước thải, hệ thống tủ điều khiển', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '22.5', groupName: '22. Các hệ thống khác', title: 'Kiểm tra và vệ sinh các hầm chứa nước thải', description: 'Kiểm tra và vệ sinh bơm nước thải', frequencyLabel: '2 tháng/lần', frequency: 'BIMONTHLY' },
  { stt: '22.6', groupName: '22. Các hệ thống khác', title: 'Kiểm tra hệ thống chống sét', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '1 lần/năm', frequency: 'ANNUAL', isContractor: true },
  { stt: '22.7', groupName: '22. Các hệ thống khác', title: 'Kiểm tra hệ thống cảnh báo sét', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '1 lần/năm', frequency: 'ANNUAL', isContractor: true },

  // 23. Bảo trì xe điện (xe buggy)
  { stt: '23.1', groupName: '23. Bảo trì xe điện (xe buggy)', title: 'Bảo trì các bộ phận cơ khí xe buggy', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '12 lần/năm', frequency: 'MONTHLY', isContractor: true },
  { stt: '23.2', groupName: '23. Bảo trì xe điện (xe buggy)', title: 'Bảo trì bình điện ắc quy xe buggy', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '4 lần/năm', frequency: 'QUARTERLY', isContractor: true },
  { stt: '23.3', groupName: '23. Bảo trì xe điện (xe buggy)', title: 'Bảo trì hệ thống điện cơ xe buggy', description: 'Hợp đồng với các công ty chuyên môn', frequencyLabel: '12 lần/năm', frequency: 'MONTHLY', isContractor: true },

  // 24. Bảo trì cơ sở hạ tầng
  { stt: '24.1', groupName: '24. Bảo trì cơ sở hạ tầng', title: 'Kiểm tra định kỳ đường xe buggy', frequencyLabel: '4 lần/năm', frequency: 'QUARTERLY' },
  { stt: '24.2', groupName: '24. Bảo trì cơ sở hạ tầng', title: 'Kiểm tra định kỳ đường nội bộ', frequencyLabel: '2 lần/năm', frequency: 'SEMI_ANNUAL' },
  { stt: '24.3', groupName: '24. Bảo trì cơ sở hạ tầng', title: 'Kiểm tra định kỳ các mương thoát nước', frequencyLabel: '2 lần/năm', frequency: 'SEMI_ANNUAL' },
  { stt: '24.5', groupName: '24. Bảo trì cơ sở hạ tầng', title: 'Kiểm tra định kỳ các hố ga', frequencyLabel: '2 lần/năm', frequency: 'SEMI_ANNUAL' },
];

export const INITIAL_MAINTENANCE_ITEMS: MaintenancePlanItem[] = RAW_ROWS.map((row, idx) => {
  const isCompletionBased =
    row.frequency === 'QUARTERLY' ||
    row.frequency === 'SEMI_ANNUAL' ||
    row.frequency === 'ANNUAL' ||
    row.frequency === 'BIENNIAL';

  return {
    id: `maint-${row.stt.replace(/\./g, '-')}`,
    stt: row.stt,
    groupName: row.groupName,
    title: row.title,
    description: row.description,
    frequencyLabel: row.frequencyLabel,
    frequency: row.frequency,
    targetPerWeek: row.frequency === 'TWICE_WEEKLY' ? 2 : 1,
    scheduleMode: isCompletionBased ? 'COMPLETION_BASED' : 'FIXED',
    isContractor: row.isContractor,
    isActive: true,
    orderIndex: idx,
  };
});
