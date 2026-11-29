# Kiểm tra video trên Telegram Web K

Ngày 2026-11-26, video trong chat Telegram Web K do chủ dự án chia sẻ đã được tải bằng adapter và page bridge của prototype, ghi vào OPFS, xuất qua trình duyệt và được chủ dự án lưu thành [telegram-k-live-test.mp4](../telegram-k-live-test.mp4). File trên máy khớp kích thước và SHA-256 của đầu ra trong tab.

| Thuộc tính | Kết quả |
|---|---|
| Kích thước file | 3.433.724 byte |
| SHA-256 trong tab và trên máy | `ac9e17abd1f71b599dc73bf766fe2ddc8c73f34dc5eda313a3e049f7cff5e2f5` |
| MP4 container | Có các box `ftyp`, `mdat`, `moov` |
| Duration từ movie header | 16,3 giây |
| Payload chunk lớn nhất | 262.144 byte |
| Nguồn lấy file | `client-blob` qua client Telegram trong tab hiện tại |
| Môi trường tab thật | VS Code/Electron; không có Service Worker controller tại thời điểm thử |
| Regression kiểm tra lại | Lint/typecheck, 49 unit tests, 20 Chromium integration tests và cả hai build đạt |
| Extension tham chiếu | 90/90 file vẫn khớp SHA-256 baseline |

## Các lỗi phát hiện và sửa

1. Telegram K đang dùng cần peer ID và message ID dạng số. Truyền chuỗi trả về không có message; adapter hiện validate và chuyển sang safe integer trước khi gọi manager.
2. Video chưa phát có thể chỉ render `img.media-photo` trong `.bubble.video`. Adapter hiện nhận diện đó là video và không tải blob thumbnail làm file video.
3. URL `/k/stream/` không được xử lý bởi Service Worker trong tab tích hợp này, dẫn tới HTTP 302. Adapter hiện dùng client download manager cho document có kích thước biết trước tối đa 16 MiB khi không có controller.

Fallback lấy đầy đủ Blob từ client Telegram, kiểm tra kích thước/type rồi đọc các slice tối đa 256 KiB và ghi với ACK. Nó không phải streaming từ server với RAM độc lập kích thước file: Telegram có thể chuẩn bị hoặc cache toàn bộ Blob. Không dùng fallback này cho document vượt 16 MiB. Việc chuẩn bị cache của client Telegram có thể tiếp tục sau khi tác vụ ghi của prototype bị hủy.

Interface `downloadMedia` trả Blob được đối chiếu với [source Telegram Web K](https://github.com/morethanwords/tweb/blob/master/src/lib/appDownloadManager.ts) và kết quả runtime của media đã chọn. Không sao chép implementation Telegram hoặc dùng API của nhà phát hành extension tham chiếu.

## Giới hạn của phép thử

Code bridge từ production build được nạp vào tab đã chia sẻ; writer thử nghiệm nằm ở OPFS của Telegram origin. Đây là kiểm chứng adapter, reader và dữ liệu file trên Telegram thật, không phải end-to-end của popup, isolated content script, Chrome runtime port và native file picker trên Telegram thật. Đường đầy đủ của extension vẫn được kiểm chứng bằng fixture trong Chromium.

File được xuất bằng browser download và chủ dự án chọn nơi lưu. Điều này không xác minh `showSaveFilePicker()` của trang quản lý extension. Việc đọc MP4 movie header không thay thế kiểm tra giải mã/phát toàn bộ video. Telegram A, file lớn, batch và resume trên môi trường thật chưa được kiểm chứng trong lượt này.

[Bản dùng thử mới](../independent-downloader/.output/chrome-mv3-production/) và [hướng dẫn load unpacked](../independent-downloader/README.md) đã bao gồm các sửa lỗi trên.
