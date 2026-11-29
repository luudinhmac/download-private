# Thử nghiệm phát video trước khi nhận đủ file

## Tích hợp 0.0.7

Player đã được tích hợp vào sản phẩm ở 0.0.7. `pnpm verify:review` hiện chạy lint/typecheck riêng và 3 phép thử: hai spike HTTP ban đầu bên dưới, cộng phép thử UI production qua page bridge/content/runtime port/worker relay với MP4 cục bộ. Bộ regression mặc định đạt 94 unit tests và 50 integration tests, dùng WebM tổng hợp thay vì video riêng tư.

Phép thử production dùng source K giả lập, chặn request website ngoài fixture và không gọi Telegram thật. Trước click chưa có request nguồn video; đã render frame và tiến currentTime khi mới giao 1.926.396 / 3.433.724 byte duy nhất vào luồng. Pause, tua tới giây 11 và đóng player đạt. Ảnh chụp UI production đã được xem. Các con số đo tại lúc test quan sát đang phát, không phải snapshot tại đúng frame đầu tiên hoặc số đo tổng RAM.

Nguồn Range hỗ trợ progressive playback. Fallback K thiếu Service Worker controller vẫn cần Telegram chuẩn bị đủ Blob tối đa 16 MiB trước khi phát. Chưa kiểm chứng streaming trên Telegram thật, mọi codec, video lớn hoặc đầy đủ hành vi rate limit. Native player có thể đệm sau pause; Đóng phát thử mới ngắt nguồn. Tải file/batch tự dừng review và không đi qua worker relay.

## Snapshot thử nghiệm ban đầu trước tích hợp

Ngày thử: 2026-11-27. Hai phép thử Chromium đã đạt trong 11,3 giây, với video MP4 cục bộ 3.433.724 byte, thời lượng 16,3 giây, kích thước hình 464 × 848. SHA-256: `ac9e17abd1f71b599dc73bf766fe2ddc8c73f34dc5eda313a3e049f7cff5e2f5`.

Đây là phép thử HTTP Range và player HTML native. Mã sản phẩm và production build 0.0.6 không thay đổi. Một player tạm được chèn bởi test vào trang cục bộ và trang manager của extension để kiểm tra hai môi trường origin; không phải chức năng mới trong UI.

## Kết quả quan sát

| Kiểm tra | Trang cục bộ | Trang manager extension |
|---|---:|---:|
| Request video trước khi bấm Play | 0 | 0 |
| Byte duy nhất đã được server ghi khi test quan sát video đang chạy | 1.074.428 / 3.433.724 | 484.604 / 3.433.724 |
| Callback frame đầu tiên sau click | Khoảng 488 ms | Khoảng 375 ms |
| Frame thực sự được trình bày và currentTime tăng | Đạt | Đạt |
| Pause giữ currentTime | Đạt | Đạt |
| Tua tới 11,41 giây rồi phát tiếp | Đạt | Đạt |
| Đóng review: xóa src, đóng các response và không phát sinh request mới trong cửa sổ kiểm tra 250 ms | Đạt | Đạt |

Nguồn trả 64 KiB mỗi 100 ms qua HTTP Range trên loopback. Chromium đọc đầu file, yêu cầu vùng cuối chứa metadata, rồi đọc tiếp phần nội dung và các vùng cần cho thao tác tua. Video đã trình bày frame và tiến thời gian trong khi server chưa gửi toàn bộ file; đây là bằng chứng phát progressive cho file thử này, không phải nạp đủ Blob rồi phát.

Các con số byte được đo lúc vòng kiểm tra quan sát video đang chạy, sau frame đầu tiên, không phải snapshot byte tại chính callback frame đầu tiên. Server đếm byte đã đưa cho HTTP, không khẳng định đó là số byte đã đến decoder. Chưa gửi hết byte nhưng đã phát được đủ để xác nhận không cần toàn bộ file trong phép thử. Băng thông và startup time không phải benchmark Telegram.

## Phạm vi còn thiếu

- Không gọi Telegram hoặc API của nhà phát hành, không dùng code extension tham chiếu. Tất cả request trang ngoài loopback và extension origin đều bị chặn trong browser context.
- Chưa kiểm tra đường media qua page bridge/runtime port, service worker Telegram, đăng nhập, các codec khác, video lớn hoặc playback đồng thời với batch.
- Nguồn HTTP của test được đưa trực tiếp vào player. Không suy ra rằng manager có thể dùng trực tiếp URL stream hoặc Blob URL của Telegram.
- Nút Phát thử và điều phối reader chưa được tích hợp vào sản phẩm; 0.0.6 vẫn chỉ preview thumbnail.

## Chạy lại

Chạy từ thư mục dự án độc lập; cần production build và Chromium đã có sẵn. Test mặc định đọc video nằm ngoài thư mục dự án độc lập tại `../telegram-k-live-test.mp4`. Có thể đặt biến `MEDIA_PREVIEW_SAMPLE` thành đường dẫn tuyệt đối tới MP4 khác; không có file thì test skip, không tự tải media.

```powershell
node scripts/browser-tools.mjs test --config experiments/preview-streaming/playwright.config.ts
pnpm exec tsc --noEmit -p experiments/preview-streaming/tsconfig.json
pnpm exec biome lint experiments/preview-streaming
```

Test tự dừng server và đóng browser. Kết quả và ảnh nằm trong `test-results-preview-streaming/`; đây là output tạm sẽ được Playwright thay khi chạy lại. Cấu hình riêng giữ phép thử dùng file cục bộ này ngoài bộ regression mặc định, không yêu cầu đưa video riêng tư vào source fixture.
