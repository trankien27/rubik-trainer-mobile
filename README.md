# rubik-trainer-mobile

Ứng dụng di động **RubikTrainer** xây dựng bằng **React Native (Expo SDK 58 + TypeScript)** theo ngôn ngữ thiết kế **Stackmat Pure**.

## Tính năng chính
- **WCA Timer**: Đồng hồ bấm giờ chuẩn WCA (hỗ trợ Inspection 15s, nhấn giữ 0.3s sẵn sàng, rung Haptic, ẩn HUD khi chạy), Scramble 3×3 chữ lớn dễ đọc, lưới 2D 54 sticker, đánh dấu `OK / +2 / DNF`, tính tự động `Ao5 / Ao12 / Best` và Bottom Sheet lịch sử.
- **Daily Ao5**: Thử thách 5 lượt giải cố định mỗi ngày, nộp kết quả lên BXH Daily.
- **Solo 1v1**: Hỗ trợ **Local 1v1** (chia đôi màn hình 180° chơi 2 người trên 1 máy) và **Online 1v1**.
- **Cẩm nang CFOP**: Đầy đủ 41 F2L + 57 OLL + 21 PLL tiếng Việt, tìm kiếm nhanh & đánh dấu đã thuộc.
- **Bảng xếp hạng**: Daily Ao5, Best Single, Ao5, Ao12 với bục Top 3.
- **Tự động kiểm tra & cập nhật qua GitHub Releases**:
  - Tự động kiểm tra `releases/latest` khi mở app nếu có mạng.
  - Hiện popup hỏi người dùng có muốn cập nhật không.
  - Tải ngầm file `.apk` trong nền không làm gián đoạn quá trình dùng app, tải xong hiện popup xác nhận cài đặt ngay.

## Chạy thử bằng Expo Go
```bash
npm install
npm start
```

## Phát hành phiên bản mới (GitHub Release + Build APK tự động)
1. Tăng `"version"` và `"android.versionCode"` trong `app.json` (ví dụ `1.0.1`, `versionCode: 2`).
2. Commit và đẩy tag:
```bash
git tag v1.0.1
git push origin main --tags
```
GitHub Actions (`.github/workflows/release.yml`) sẽ tự động build song song cả **Android (`RubikTrainer-vX.Y.Z.apk`)** và **iOS (`RubikTrainer-vX.Y.Z-unsigned.ipa`)**, rồi đính kèm lên GitHub Release.
- **Android**: tải file `.apk` cài trực tiếp (và từ bản sau app tự phát hiện, tải ngầm & hiện popup cài đặt).
- **iOS**: tải file `-unsigned.ipa` và cài lên iPhone bằng **Sideloadly / AltStore / SideStore / TrollStore**.
