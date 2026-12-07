# ETOE Remote

Ứng dụng React Native (Expo **prebuild / bare workflow**) điều khiển máy chiếu thông minh **ETOE** chạy
**Android TV / Google TV** (E3 Pro, Whale Pro, Seal Pro, Dolphin, Starfish, D2 Pro…) qua Wi-Fi nội bộ.

- Giao thức: **Android TV Remote Protocol v2** (TLS/TCP, cổng **6467** ghép nối, **6466** điều khiển). *Không dùng ADB.*
- Tìm máy: mDNS / Zeroconf `_androidtvremote2._tcp`, có nhập IP thủ công.
- Nhiều máy chiếu, tự sinh chứng chỉ TLS client (lưu trong Keychain/SecureStore) → mở app là tự kết nối lại, không nhập lại PIN.
- Giao diện Dark Mode, rung Haptic mỗi lần bấm, **Demo Mode** không cần máy chiếu thật.
- Nhập chữ từ bàn phím iPhone (gõ trực tiếp / dán & gửi) và tìm kiếm bằng giọng nói (có dự phòng Speech-to-Text vi-VN).

## Yêu cầu

- macOS + **Xcode 16+**, CocoaPods, Node 20+
- iPhone **thật** (iOS 16.4+) cùng Wi-Fi với máy chiếu. Simulator thường không thấy mDNS/mạng cục bộ.
- Tài khoản Apple (miễn phí đủ để chạy thử trên máy mình).

## Build & cài lên iPhone

```bash
npm install
npx expo prebuild --platform ios      # sinh thư mục ios/ và chạy pod install (trên macOS)
open ios/ETOERemote.xcworkspace       # mở WORKSPACE (không phải .xcodeproj)
```

Trong Xcode:

1. Chọn target **ETOERemote** → **Signing & Capabilities** → chọn **Team** của bạn (đổi Bundle Identifier nếu bị trùng).
2. Cắm iPhone, chọn nó ở thanh thiết bị phía trên, bấm **Run (▶)**.
3. Lần đầu: iPhone → Cài đặt → Cài đặt chung → **VPN & Quản lý thiết bị** → tin cậy chứng chỉ nhà phát triển.

Hoặc dùng một lệnh: `npx expo run:ios --device`.

> Sau khi đổi `app.json` hoặc thêm thư viện native: chạy lại `npx expo prebuild --clean --platform ios`.
> Android: `npx expo prebuild --platform android && npx expo run:android`.

## Sử dụng

1. Mở app → cho phép **Mạng cục bộ** và **Micro** khi iOS hỏi.
2. Chọn máy chiếu trong danh sách (hoặc nhập IP) → máy chiếu hiện **mã PIN 6 ký tự** → nhập vào app → đặt tên (VD “Phòng khách”).
3. Từ lần sau app tự kết nối lại. Bấm **tên máy chiếu** ở góc phải trên cùng để đổi máy, **⚙** để quản lý.
4. Chưa có máy chiếu? Bấm **Chế độ dùng thử (Demo Mode)**.

### Bàn phím (icon QWERTY)

- **Gõ trực tiếp**: mở ô tìm kiếm trên máy chiếu rồi gõ; chữ (kể cả tiếng Việt có dấu) nhảy sang máy chiếu ngay
  qua `RemoteImeBatchEdit`. Phím *Tìm kiếm* gửi Enter; Backspace khi ô trống gửi phím Xoá.
- **Dán & Gửi**: dán mật khẩu Wi-Fi / tên phim dài rồi bấm **Gửi** (tuỳ chọn tự Enter).

### Giọng nói (icon Micro)

- Bấm một lần để bật/tắt, hoặc **nhấn giữ** để nói rồi thả.
- App gửi `KEYCODE_SEARCH`; nếu máy chiếu mở luồng audio (`RemoteVoiceBegin`) thì PCM 16 kHz / mono / 16-bit
  được đẩy thẳng qua socket tới Google Assistant.
- Nếu sau ~3 giây máy chiếu không mở luồng audio → tự chuyển sang **nhận diện trên iPhone (vi-VN)**, rồi điền chữ vào
  ô tìm kiếm và bấm Enter.

## Cấu trúc

```
App.tsx                         điều hướng, tự kết nối lại
src/protocol/protobuf.ts        mã hoá/giải mã protobuf tối giản + tách khung
src/protocol/messages.ts        message pairing / remote (Android TV Remote v2)
src/protocol/keycodes.ts        mã phím Android
src/protocol/keymap.ts          ánh xạ nút giao diện → mã phím (sửa tại đây nếu một nút không ăn)
src/services/RemoteProtocolService.ts   mDNS, ghép nối (6467), điều khiển (6466), Demo
src/services/CertificateService.ts      sinh/lưu chứng chỉ TLS client, tính mã băm ghép nối
src/services/DeviceStore.ts             danh sách máy chiếu đã lưu
src/services/VoiceInputService.ts       micro, luồng PCM, dự phòng Speech-to-Text
src/components/KeyboardInputModal.tsx   nhập chữ từ iPhone
src/screens/{Connect,Remote,Settings}Screen.tsx
```

## Quyền iOS (đã khai báo trong `app.json` → `Info.plist`)

`NSLocalNetworkUsageDescription`, `NSBonjourServices = ["_androidtvremote2._tcp"]`,
`NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription`.

## Lưu ý trung thực về mức độ kiểm chứng

Mã được kiểm tra bằng: TypeScript `tsc --noEmit` sạch, bundle Metro/Hermes iOS thành công, `expo prebuild` sinh đúng
`Info.plist`, và test khói mã hoá/giải mã protobuf. **Chưa chạy được trên iPhone/máy chiếu thật** (môi trường phát triển
là Linux, không có Xcode). Vì vậy hãy kiểm tra trên thiết bị thật các phần sau:

- **Ghép nối PIN & TLS client cert**: phụ thuộc `react-native-tcp-socket` (`key`/`cert` dạng PEM, `getPeerCertificate()`).
- **Gõ trực tiếp & luồng giọng nói**: số hiệu trường protobuf của `RemoteImeBatchEdit` / `RemoteVoice*` theo tài liệu
  reverse-engineering công khai; vài dòng máy có thể chặn audio qua socket (đã có đường dự phòng) hoặc xử lý khác đi.
- **Ánh xạ nút** (`EXIT`, `INPUT`, `Source`, `SLEEP`) có thể khác nhau giữa các model — chỉnh ở `src/protocol/keymap.ts`.
- Nếu bị lỗi kết nối kéo dài: Cài đặt → **Đặt lại chứng chỉ bảo mật**, rồi ghép nối lại.

Ứng dụng này không liên kết với, và không được ETOE hay Google chứng nhận.
