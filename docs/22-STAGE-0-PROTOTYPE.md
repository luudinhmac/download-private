# Prototype độc lập giai đoạn 0

Ngày 2026-11-26, chủ dự án xác nhận kế hoạch kỹ thuật và yêu cầu dùng pnpm. Phạm vi triển khai hiện tại là prototype chứng minh đường lấy nguồn A/K, truyền chunk và ghi file; extension tham chiếu vẫn read-only.

Source và lệnh sử dụng nằm trong [dự án độc lập](../independent-downloader/README.md). Prototype không có subscription, giới hạn lượt theo ngày, đăng nhập riêng hoặc lời gọi backend nhà phát hành.

## Kết quả và phạm vi

0.1.0 thay UI theo concept A sau khi chủ dự án duyệt. [Báo cáo triển khai](24-UI-CONCEPT-A-IMPLEMENTATION.md) ghi UI/preferences/popup/task modules, conservative protection gate và giới hạn kiểm chứng. Phần0.0.x dưới đây là lịch sử, không mô tả đầy đủ UI hoặc eligibility policy hiện tại.

0.0.11 sửa lỗi ảnh Web K: resolver ảnh gọi client `downloadMedia` với variant đầy đủ, cả lịch sử và DOM; bỏ endpoint stream ảnh tự dựng và không lưu thumbnail DOM làm file. Variant progressive được bổ sung size cuối; Blob phải khớp byte, có MIME ảnh và giải mã bằng createImageBitmap thành công trước khi ghi. Giữ nguyên byte gốc, đóng bitmap kiểm tra ngay; giới hạn bộ đệm 16 MiB, ảnh codec Chromium không hỗ trợ bị từ chối có thông báo. Video streaming vẫn giữ luồng riêng.

`pnpm verify` 0.0.11 đạt lint, typecheck, 116 unit tests, hai build và 64 Chromium integration tests; production khoảng 85,93 kB. Diagnostics editor không báo lỗi ở source/test đã sửa. Không chạy lại benchmark hoặc phép thử video MP4 tùy chọn vì bản sửa tập trung ở resolver ảnh; regression video mặc định và batch ảnh/video đều đạt.

Đã tái hiện trên bản cũ: fixture từ chối photo stream cho ra “Failed to fetch”; quét ảnh đang hiện lưu hash của thumbnail khác ảnh đầy đủ. Fixture lịch sử cũ đã mô phỏng thành công đường stream ảnh không phù hợp với hợp đồng Web K nên bỏ sót lỗi. Regression mới lấy JPEG thực 960×720 lớn hơn một chunk, đối chiếu hash và kích thước giải mã; kiểm tra fetch lỗi, thiếu byte, dữ liệu hỏng và MIME sai đều không commit, retry thành công; bảo toàn đích cũ và từ chối ảnh vượt 16 MiB trước khi tải. [Giải thích và nguồn đối chiếu](../independent-downloader/README.md#sửa-lỗi-ảnh-không-mở-được). Chưa nhận file hỏng hoặc trace trực tiếp từ profile Chrome của chủ dự án, nên chưa xác nhận mọi trường hợp lỗi ảnh thực đều đã hết.

0.0.10 bổ sung tiền tố tùy chọn/số bắt đầu cho batch, có ví dụ tên và giữ đuôi file gốc. Để trống giữ tên gốc; chế độ số tự tăng bỏ qua số đã có file/thư mục. Chốt cách đặt tên trước khi mở picker, khóa các ô trong lúc chạy và hiển thị tên đích thực tế ở kết quả. Đạt lint, typecheck, hai build, 116 unit tests và 58 integration tests; production khoảng 84,86 kB. Regression kiểm tra file/thư mục trùng, ba tên liên tiếp, hash byte giữ nguyên, input sai không bắt đầu batch và tải một file vẫn hoạt động. Ảnh chụp giao diện đặt tên đã được xem.

0.0.9 thêm **Quét lịch sử** và **Quét tiếp** cho Web K. Adapter dùng phiên Web K hiện tại qua getHistory với bộ lọc PhotoVideo, mỗi trang khoảng 50 message; metadata cộng dồn theo định danh peer/message/loại/media, không cần cuộn và không còn trần 200 cho tổng lịch sử. Quét DOM A/K vẫn giới hạn 200/lần. Lựa chọn/filter được giữ khi Quét tiếp, cursor chỉ commit sau trang hoàn tất, dừng ở isEnd.top và chặn FLOOD_WAIT kể cả qua phiên quét lại. Account/group và media ID được kiểm tra khi đọc/tải; cache thiếu có thể reload đúng message. Thumbnail lịch sử chỉ lấy variant riêng nhỏ, cache hoàn tất giới hạn 96 mục.

`pnpm verify` 0.0.9 đạt lint, typecheck, hai build, 105 unit tests và 55 Chromium integration tests. Production khoảng 81,91 kB. Regression mới nạp 230 mục không có img/video DOM và scrollY bằng 0, bỏ trùng các trang giao nhau, giữ checkbox; ảnh cũ vẫn tải đúng hash sau xóa cache, video từ lịch sử phát được qua bridge. Có case lỗi trang giữ cursor/danh sách, đổi account/media và Web A báo rõ chỉ hỗ trợ quét DOM. Ảnh chụp thư viện lịch sử đã được xem. Đây là fixture do dự án tạo theo hợp đồng source Web K công khai; API lịch sử trên tài khoản Telegram thật chưa được thử.

0.0.8 điều chỉnh vị trí thông báo: dải ngang dưới phần chọn tab, chữ 16 px, tiêu đề/icon và màu nền/viền theo trạng thái. Lỗi kết nối có hướng dẫn tiếng Việt; tiến độ byte và kết quả batch giữ ở cột phải. Đã đạt lint, typecheck, hai build và 5 regression tập trung; kiểm tra bố cục 1600/390 px và ảnh chụp lỗi kết nối. Bộ kiểm tra đầy đủ bên dưới là snapshot 0.0.7.

`pnpm verify` phiên bản 0.0.7 đã đạt: Biome lint, TypeScript typecheck, 94 unit tests, build production, build fixture và 50 integration tests Chromium. Production build tổng khoảng 69,87 kB. `pnpm verify:review` đạt thêm 3 phép thử playback với MP4 cục bộ, gồm UI production qua bridge. Sau khi ẩn thông báo thumbnail trong lúc phát, đã build lại hai bản và chạy lại hai regression UI cùng phép thử production MP4; đều đạt. Thời gian bộ test không phải benchmark throughput tải file.

0.0.7 tích hợp **Phát thử** video vào khung review: chỉ resolve nguồn khi bấm Play, dùng reader ngẫu nhiên độc lập và relay HTTP Range trong worker để native player phát, pause, tua và toàn màn hình. Không thêm host permission hoặc endpoint backend. Relay private theo token ngẫu nhiên; một chunk tối đa 256 KiB cho mỗi yêu cầu đọc, tối đa hai HTTP stream. Nguồn Blob K dự phòng vẫn cần chuẩn bị đủ file tối đa 16 MiB trước khi phát, không được gọi là streaming trước khi đủ dữ liệu. Đổi mục/quét/tab nguồn hoặc bắt đầu tải file/batch sẽ đóng review; lỗi codec không chặn tải file.

Regression kiểm tra click mới lấy dữ liệu, phát video WebM tổng hợp thật qua bridge, relay HTTP Range, ngắt review đang chờ rồi tải batch đúng hash, range lỗi, đổi sang ảnh, đóng tab nguồn và codec lỗi vẫn tải được. Unit tests kiểm tra range/suffix, metadata, giới hạn chunk, identity và validator khi seek. Phép thử MP4 production qua bridge đã phát trước khi giao đủ file: 1.926.396 / 3.433.724 byte duy nhất tại thời điểm quan sát đang chạy, pause/tua tới giây 11/đóng đều đạt. Đây là source Telegram giả lập bằng dữ liệu cục bộ, không phải streaming trên tài khoản thật. Ảnh chụp UI player đã được xem.

0.0.6 thêm checkbox batch trên từng thẻ, chọn tất cả kết quả hiện tại và bỏ chọn tất cả. Lựa chọn batch giữ khi lọc/tìm kiếm, xóa khi quét hoặc thay nguồn; preview và tải một file vẫn độc lập với checkbox. Một lần chọn thư mục đích cấp handle ở extension origin; hàng đợi tải lần lượt, dùng đường reader/ACK/writer cũ. File đã tồn tại được tránh bằng hậu tố số, có kiểm tra cả tên trùng thư mục. Không có thao tác tạo tên độc quyền với ứng dụng ngoài; các tên được kiểm tra rồi mới tạo.

Regression mới tải chung hai video cùng tên và một ảnh: so hash từng file, giữ file đích có sẵn, kiểm tra thứ tự byte range và kết quả sau close. Các case khác kiểm tra lựa chọn qua bộ lọc, hủy/permission của picker không đọc nguồn, lỗi file thứ hai giữ file đầu, hủy file đang chạy và không mở file kế tiếp. Unit tests kiểm tra picker thư mục gọi ngay trước khi yield và giữ receiver, hậu tố tên, lỗi quyền và lỗi tạo writable; integration kiểm tra user activation trong browser. Đã xem ảnh chụp fixture có checkbox và bố cục màn hình hẹp. Picker dùng stub trả OPFS thật; batch trên Telegram thật và hộp thoại thư mục Windows chưa được xác nhận.

0.0.5 thay dropdown media bằng gallery thumbnail, sử dụng chiều ngang desktop với khung xem trước và tải bên phải. Màn hình nhỏ chuyển thành một cột; có bộ lọc ảnh/video/âm thanh và tìm kiếm theo tên hoặc mã message. Chọn thẻ quyết định mục xem trước và mục tải; tìm kiếm không có kết quả xóa lựa chọn và khóa nút tải một file. Thumbnail chỉ lấy từ pixel DOM đã tải, nạp khi thẻ gần vùng nhìn thấy với tối đa hai request đồng thời; dùng chung cache trong lần quét giữa thẻ và preview. Không giữ cache khi đổi/scan/ngắt nguồn; kết quả thiếu hoặc lỗi có thể thử lại khi chọn. Batch được thêm ở 0.0.6.

Regression mới kiểm tra lọc kết hợp tìm kiếm, tải đúng message khi bấm thẻ thứ hai và hash đầu ra, bố cục rộng 1600 px và không tràn ngang ở 390 px. Unit tests kiểm tra giới hạn đồng thời, ưu tiên thumbnail đang chọn, chia sẻ cache và loại phản hồi cũ khi thay nguồn. Ảnh chụp fixture desktop/mobile đã được xem trực tiếp; chưa xác nhận bố cục trên profile Chrome riêng của chủ dự án.

0.0.4 sửa mục video trùng khi Telegram giữ cả poster và player trong DOM. Bộ quét gộp theo chat/message/loại/slot và chọn một đại diện; không gộp các slot album hoặc message khác nhau. Regression kiểm tra hai thứ tự player/poster trên K, poster/player trên A, album, hai ảnh khác nhau trong cùng message và cùng video ở message khác. Ba case tải A/K so sánh byte/hash đầu ra sau khi gộp. Không xem regression scan album là xác nhận hoàn chỉnh download album trên Telegram thật.

0.0.3 thêm preview theo lựa chọn: thumbnail ảnh/video lấy từ pixel DOM đã có, không gọi resolver full document. Thumbnail giới hạn cạnh 480 pixel và data URL 128 KiB; chỉ raster JPEG/PNG/WebP. Unit tests kiểm tra phản hồi cũ không đè lựa chọn mới; integration tests kiểm tra đổi ảnh bằng màu pixel, video không yêu cầu full document, nguồn không có thumbnail, rescan rỗng và tab nguồn đóng. Ảnh chụp UI fixture đã được xem trực tiếp. Phép thử pixel riêng trên hai media trong tab K thật tạo thumbnail được trong ngân sách; chưa thay thế end-to-end UI trên profile Chrome riêng.

0.0.2 sửa hai trường hợp có thể làm quét rỗng: manager mặc định lấy tab đầu tiên khi nhiều tab Telegram cùng tên, và selector header lấy peer của chat cũ theo DOM order. Popup hiện giữ tab nguồn, tự quét; scanner chỉ xét chat active. UI có nhãn URL hash, nút quay về tab nguồn, làm mới danh sách và hướng dẫn khi quét rỗng. Cả hai lỗi được kiểm chứng bằng regression trong Chromium; kết quả trên profile Chrome riêng của chủ dự án cần thử lại sau Reload extension và tab Telegram.

[Kiểm tra Telegram K thật](23-TELEGRAM-K-LIVE-TEST.md) đã tải được một video và xác minh file trên máy có cùng SHA-256. Phép thử dùng page bridge và OPFS trong tab được chia sẻ; chưa đóng acceptance cho toàn bộ extension UI/runtime và native picker trên Telegram thật.

| Hạng mục | Kết quả đã kiểm tra |
|---|---|
| A/K source adapter | Fixture A đọc message từ IndexedDB riêng; fixture K đọc document từ manager mock. Không dùng Telegram thật hoặc code gốc. |
| Transport | Page MessagePort chuyển ArrayBuffer sang content script; runtime port chuyển từng Base64 envelope; manager kiểm tra offset và chiều dài sau decode. |
| Writer | OPFS writer thực sự trong extension origin; so sánh kích thước và SHA-256 sau close. Save button được thử qua picker stub có kiểm tra user activation và trả handle OPFS thật; hộp thoại OS vẫn cần kiểm chứng trực tiếp. |
| Retry | Giữ offset chunk lỗi, không bỏ hoặc ghi trùng byte; retry hữu hạn với backoff. Cooldown dài hơn ngân sách tự động dừng thay vì retry sớm. |
| HTTP và integrity | Từ chối HTTP permanent errors, sai Content-Range, truncated body, đổi validator, preview video sai MIME và full-body response không phù hợp. |
| Cancel | Abort reader và writer; fixture file mới không được hoàn tất với nội dung thiếu. |
| Reload manager | Tác vụ đang tải được chuyển sang interrupted; không tự resume từ journal metadata. |
| Background worker | Dừng worker bằng Chrome DevTools Protocol; xác minh worker target không còn và file vẫn hoàn tất với hash đúng. |
| Buffer | Fixture 16 MiB cộng 17 byte qua 65 chunk/request không lỗi; payload mỗi chunk tối đa 256 KiB. Không suy ra số đo tổng RAM. |
| Picker cancellation và permission | Stub lần lượt ném AbortError/NotAllowedError; không có fetch nguồn. Chỉ AbortError từ picker được phân loại hủy; lỗi writer không bị phân loại nhầm. |
| Write failure | Giả lập QuotaExceededError ở chunk thứ hai; writer abort và giữ nguyên hash của file đích có sẵn. Chưa kiểm tra ổ đĩa thực hết dung lượng. |
| Chat và DOM reuse | Đổi peer sau scan hoặc tái sử dụng DOM message giữa transfer đều dừng tác vụ; kiểm tra identity trước/sau mỗi read và trước ACK. |
| Source tab close | Đóng tab nguồn làm runtime port ngắt; writer abort, không hoàn tất file thiếu. |

Các integration test tự động dùng route interception và chặn request website ngoài fixture. Chúng không truy cập Telegram hoặc API của extension tham chiếu. Phép thử Telegram thật là lượt riêng được chủ dự án yêu cầu và được ghi tại báo cáo 23. Bản fixture có sink OPFS phục vụ test, tách đường output khỏi build dùng thử.

90/90 file trong extension tham chiếu vẫn khớp SHA-256 baseline, không có file thêm hoặc thay đổi. Production JavaScript không chứa OPFS test sink hoặc domain backend nhà phát hành.

## Quyết định kỹ thuật đã áp dụng

- pnpm 10.33.0 và lockfile; WXT 0.21.5, TypeScript 7.0.2, Vite 8.3.8, Vitest 5.1.2, Playwright 1.65.1, Biome 2.6.9.
- Một tác vụ trên mỗi manager connection, một chunk chưa ACK; batch tuần tự trong manager đang mở. Lỗi/hủy dừng hàng đợi, abort file hiện tại và giữ file đã close; chưa resume queue sau reload.
- File handle chỉ thuộc trang quản lý extension. Không ghi byte file vào Chrome Storage hoặc chuyển file handle cho page.
- Service worker đặt access level của storage và relay các chunk playback có backpressure. Writer và luồng tải file không qua worker; không dùng polling để giữ worker sống. Worker dừng có thể ngắt review, không làm hỏng file đang tải.
- Quyền `storage` và host Telegram; chưa cần quyền downloads/identity hoặc host bên ngoài.
- TypeScript dùng cấu hình WXT cho multi-entry bundler thay vì rootDir/outDir của một ứng dụng tsc đơn entry.

## Công việc còn lại trước khi đóng giai đoạn 0

1. Mở rộng kiểm chứng K và kiểm tra A trên nội dung chủ tài khoản được phép tải; hiện mới xác minh tải một video K bằng page bridge. Player và streaming qua tài khoản Telegram thật còn cần thử.
2. Xác minh native file/directory picker, batch, cancel picker, disk full, quyền ghi và file nhiều GiB trên Windows/Chrome.
3. Đo throughput, tổng RAM, overhead Base64; không dùng peak chunk làm benchmark RAM.
4. Kiểm tra lỗi context và chuyển chat trên DOM Telegram thật; hạn chế rõ loại nguồn chưa hỗ trợ.

[Checklist thử trực tiếp](../independent-downloader/README.md#checklist-kiểm-chứng-trực-tiếp) ghi các thao tác cần xác minh. Fixture picker không đóng các mục native dialog, ổ đĩa thực hoặc quyền ghi Windows.

Sau các kiểm chứng đó mới mở rộng phase nền tảng và MVP theo [kế hoạch](15-IMPLEMENTATION-ROADMAP.md), gồm batch phục hồi được và các loại nguồn còn thiếu. Prototype fixture đạt không đồng nghĩa toàn bộ MVP hoặc release đã đạt.
