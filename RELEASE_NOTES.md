## v1.3.2
- Bổ sung chế độ Solo Luyện Tập Với Bot (3 đối thủ: Minh Quân Sub-25, Gia Huy Sub-20, Hoàng Nam Sub-15) mô phỏng nhịp độ & tâm lý người thật (khựng F2L, vào tay, áp lực match point, +2/DNF), đủ 3 thể thức FT5 / BO5 / Ao5 và tự lưu lượt vào phiên "Solo vs Bot".
- Hỗ trợ chọn phạt +2 và DNF chủ động (cùng nút Bỏ lượt DNF) trong cả Solo Online 1v1 và Solo 2 người cùng 1 máy trước khi gửi kết quả.
- Các lượt giải Online Solo 1v1 nay được tự động lưu vào phiên riêng "Solo 1v1" và cộng vào tổng lượt giải, PB & Bảng xếp hạng.

## v1.3.1
- Đồng bộ giao diện Solo 1v1 mới theo phong cách phẳng tối giản: chọn thể thức kèm mô tả (FT5 / BO5 / WCA Ao5), phòng chờ Custom Lobby chọn Bên Xanh / Bên Đỏ, đổi bên cho chủ phòng, khu vực Khán giả, nút chia sẻ mã phòng, lịch sử từng ván và dải sticker/emoji nhanh ngay trong chat.
- Nâng cấp toàn bộ 472 công thức ZBLL với lối vào trực tiếp trong Trung tâm Luyện tập, sơ đồ tầng cuối 2D sắc nét, bộ lọc nhanh theo 7 nhóm OCLL (T, U, L, H, Pi, S, AS), bộ lọc Chưa thuộc / Đã thuộc và nút lướt Trước / Tiếp ngay trong modal chi tiết.
- Tích hợp kết nối thời gian thực toàn ứng dụng: banner mời đấu Solo 1v1 hiển thị ở mọi màn hình, xác nhận Sẵn sàng trước trận và tự động gửi lại kết quả khi mạng chập chờn.
- Đồng bộ thêm các công cụ luyện tập từ bản Web: Combo OLL + PLL, CFOP Lab, Phân tích người chơi và tìm kiếm bạn bè theo tên hiển thị có/không dấu.

## v1.3.0
- Thêm tab "Khác" gom các tính năng phụ trợ riêng biệt (OLL + PLL Daily, Quản lý lượt giải, Đo 4 pha CFOP, Đồng bộ & Cập nhật).
- Thêm tính năng OLL + PLL Daily: mỗi ngày random 1 cặp OLL + PLL chưa thuộc kèm Setup Scramble chuẩn, bấm giờ luyện tập và tự động đổi sang case chưa thuộc khác khi đánh dấu Đã thuộc (chuyển sang chế độ random kiểm tra khi đã thuộc hết).
- Thêm màn hình Quản lý tất cả lượt giải Rubik từ mọi phiên với sắp xếp theo thời gian nhanh nhất / chậm nhất, lọc theo phiên và penalty, sửa +2/DNF hoặc xoá trực tiếp.
- Nâng cấp cơ chế tải cập nhật APK: lưu cố định trong thư mục updates/, tự xoá file sau khi cài xong, giữ nguyên khi ấn "Để sau" và bật thẳng popup cài đặt ở lần mở app kế tiếp thay vì tải lại.

## v1.2.2
- Đồng bộ cài đặt WCA Timer sang màn Đo 4 pha CFOP: hỗ trợ đếm ngược 15s xem đề (có cảnh báo rung mốc 8s/12s và nút Hủy xem đề Esc).
- Hỗ trợ chế độ Ẩn thời gian khi đang giải trong màn Đo 4 pha CFOP.

## v1.2.1
- Bổ sung gắn công thức OLL / PLL trực tiếp cho từng lượt đo 4 pha bằng bộ chọn lưới hình ảnh (57 OLL, 21 PLL).
- Thêm bảng Ranking OLL chậm nhất và Ranking PLL chậm nhất (TB, Best, Worst, số lượt) để tìm nhanh case cần luyện thêm.

## v1.2.0
- Thêm tab luyện tập riêng "Đo 4 pha CFOP" (Cross → F2L → OLL → PLL) trong mục CFOP, tách biệt hoàn toàn không tính vào BXH.
- Phân tích tỷ trọng màu 4 pha so với tỷ lệ vàng CFOP (12% / 50% / 16.5% / 21.5%), tự chỉ ra điểm nghẽn mất nhiều thời gian nhất & gợi ý luyện tập.
- Tính Kỷ lục tiềm năng (Potential PB = Best Cross + Best F2L + Best OLL + Best PLL) kèm lịch sử đo lưu riêng trên máy.

## v1.1.2
- Giữ nguyên tiến độ Daily Ao5 đang giải dở khi chuyển tab hoặc thoát app vào lại (không còn bị reset về 0/5).
- Đồng bộ chuẩn ngày Daily Ao5 theo giờ Việt Nam (UTC+7) khớp tuyệt đối với máy chủ.

## v1.1.1
- Khắc phục triệt để lỗi hay bị đăng xuất trên Mobile: tự động refresh token khi gọi /api/auth/me.
- Bổ sung khóa single-flight refresh token chống đụng độ khi nhiều request chạy song song.
- Chủ động gia hạn JWT trước khi hết hạn cho cả REST API, SignalR Solo 1v1 và khi mở lại app từ nền.

## v1.1.0
- Thêm nút "Hủy xem đề (Esc)" khi đang đếm ngược 15s Inspection ở cả màn Bấm giờ và Daily Ao5.
- Bổ sung cảnh báo rung + màu sắc chuẩn WCA ở mốc 8 giây và 12 giây.
- Giữ màn hình luôn sáng (Keep Awake) khi luyện tập, có công tắc bật/tắt trong Cài đặt.
- Thêm Chế độ tối Midnight OLED (#000000) đồng bộ toàn bộ 6 màn hình.
- Hỗ trợ chuyển đổi & tạo mới nhiều Phiên bấm giờ (Session Switcher).
- Thêm biểu đồ xu hướng 20 lượt gần nhất + Best Ao5 / Best Ao12 / Mean trong Lịch sử.
- Thêm mini-timer luyện bấm giờ riêng từng công thức CFOP (Best / Ao5 / Số lượt).
- Bổ sung màn hình Đăng ký tài khoản mới (Register) ngay trên app.
- Kết nối SignalR thật (/hubs/solo) cho Online Solo 1v1 đấu real-time chéo với bản Web.

## v1.0.5
- Hiển thị danh sách "Có gì mới" dạng gạch đầu dòng rõ ràng ngay trong popup thông báo cập nhật.
- Tự động đính kèm ghi chú cập nhật tiếng Việt chi tiết cho mỗi bản GitHub Release mới.

## v1.0.4
- Bổ sung cơ chế Offline-First: bấm giờ, sửa +2/DNF, xóa lượt, đánh dấu CFOP và giải Daily Ao5 hoàn toàn ngoại tuyến.
- Tự động đồng bộ hàng đợi lên máy chủ ngay khi có mạng Wi-Fi/4G trở lại hoặc mở lại app.
- Lưu cache Bảng xếp hạng và Daily Ao5 để xem nhanh ngay cả khi mất mạng.
- Thêm mục theo dõi trạng thái đồng bộ và nút "Đồng bộ" thủ công trong Cài đặt.

## v1.0.3
- Áp dụng bộ App Icon mới (Mẫu 04: Khối Rubik 3×3 + Huy hiệu Đồng hồ bấm giờ).
- Ẩn logo màn hình chờ Splash Screen trên Android 12+ để vào thẳng màn hình Bấm giờ.

## v1.0.2
- Cẩm nang CFOP dạng lưới 3 cột hiển thị hình preview lớn (đóng gói sẵn offline toàn bộ 119 ảnh F2L/OLL/PLL), chạm vào từng ô để xem công thức.
