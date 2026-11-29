# Independent Media Downloader

**0.1.0 — giao diện Thư viện media.** Giữ Manifest V3, TypeScript/WXT/pnpm và quyền `storage` cùng host Telegram. Có Light/Dark/System, Grid/List, sort theo tên/thứ tự quét, thumbnail size/density, windowing cho danh sách dài, preview dialog, ảnh đầy đủ theo click, lượt tải/lịch sử trong phiên, retry và popup đồng bộ với manager. Không thêm framework hoặc dependency. [Báo cáo UI và giới hạn kiểm chứng](../docs/24-UI-CONCEPT-A-IMPLEMENTATION.md).

**Sau cập nhật:** đóng manager/popup cũ, Reload extension tại `chrome://extensions`, reload tab Telegram và mở lại từ icon. Kiểm tra version **0.1.0**. Production nằm trong `.output/chrome-mv3-production`; không Load unpacked bản fixture.

**Quyền lưu:** 0.1.0 chặn thumbnail/review/read khi media được bảo vệ hoặc chưa xác minh được eligibility. K dùng policy native `canForward` như gate bảo thủ, cộng kiểm tra no-forwards/TTL, account và context. Đây không phải khẳng định đã chứng nhận mọi quyền tải trên Telegram thật. A chỉ chấp nhận cache có đủ context và trạng thái forwarding cho phép; thiếu schema/policy sẽ báo chưa xác minh và từ chối. Không có switch bỏ qua guard.

Popup hiển thị snapshot và tối đa 12 mục xem nhanh của manager đang sống; mở/focus manager khi cần quét/chọn nơi lưu. Đóng popup không hủy download, đóng manager vẫn dừng. Worker chỉ broker metadata UI và relay video review, không sở hữu writer. Lịch sử tối đa 200 kết quả hoàn tất chỉ ở RAM của manager, không giữ qua reload; không có Pause/Resume, saved-folder permission, Open file/folder hoặc general document UI.

Settings lưu schema version1 trong trusted `storage.local`: theme/view/density/thumbnail/motion/prefix/start; không lưu source descriptors, credentials, media bytes hoặc file handles. Toggle và mục chưa có chức năng không được đưa lên UI. Sort ngày/size, duration và estimated selected total chưa có vì DTO chưa cung cấp metadata đó.

Danh sách trên 250 mục dùng viewport+overscan và giữ focus item riêng; số card không tăng theo toàn bộ lịch sử. Queue thumbnail giữ active≤2, cache hoàn tất≤96 và encoded data URL budget4MiB. Đây không phải peak RAM: DOM/decoder/Blob/Base64 có allocation riêng. Journal transfer coalesce750ms; các trạng thái quan trọng vẫn ghi ngay. Ảnh full tối đa16MiB, header raster phải có dimensions≤32 megapixel trước decode; JPEG/PNG/WebP/GIF được kiểm tra, codec/format khác có thể bị từ chối.

Các ghi chú release dưới đây được giữ theo thời điểm; 0.0.x không mô tả toàn bộ behavior UI/eligibility của 0.1.0.

Extension Manifest V3 độc lập dùng pnpm, WXT và TypeScript. Prototype tải một file hoặc lần lượt nhiều mục được chọn trong Telegram Web A/K, kiểm tra byte range và ghi theo chunk có ACK. Không đặt quota theo ngày và không kết nối backend của nhà phát hành extension tham chiếu.

Adapter K và page bridge đã tải thử thành công một video thật 3.433.724 byte trong tab chủ dự án chia sẻ; file lưu trên máy khớp SHA-256. Xem [phạm vi phép thử thật](../docs/23-TELEGRAM-K-LIVE-TEST.md). Telegram A, toàn bộ UI/runtime port và batch trên Telegram thật, hộp thoại chọn file/thư mục Windows và file nhiều GiB vẫn cần kiểm chứng trực tiếp.

Phiên bản **0.0.11** sửa tải ảnh Web K: dùng client Telegram lấy variant đầy đủ thay vì gửi ảnh vào endpoint stream dành cho document hoặc lưu Blob thumbnail DOM. Kiểm tra đúng kích thước, MIME ảnh và giải mã được trước khi ghi; giữ nguyên byte gốc, không nén lại. Bản này cần thử lại ảnh báo lỗi trên profile Chrome của chủ dự án; chưa có file hỏng để đối chiếu trực tiếp.

`pnpm verify` 0.0.11 đạt lint, typecheck, 116 unit tests, hai build và 64 Chromium integration tests. Production khoảng 85,93 kB. Phép thử mới chặn stream ảnh giả lập, kiểm tra JPEG nhiều chunk mở được/đúng hash, dữ liệu sai không commit, retry, bảo toàn đích cũ và giới hạn bộ đệm.

Phiên bản 0.0.10 thêm tiền tố tên file tùy chọn và số bắt đầu cho batch. Ví dụ tiền tố `image`, bắt đầu `1` tạo `image-001.jpg`, `image-002.jpg`…; đuôi file gốc được giữ. Để trống tiền tố giữ tên gốc. Có xem trước tên; tên trùng chuyển sang số tiếp theo. Đã đạt lint, typecheck, hai build, 116 unit tests và 58 Chromium integration tests.

Phiên bản 0.0.9 thêm **Quét lịch sử** cho Web K và **Quét tiếp** cộng dồn không trùng, không cần cuộn tab Telegram. Quét đang hiện cho A/K vẫn giữ giới hạn 200 mỗi lần. Phép thử lịch sử nạp 230 mục không có media DOM, giữ lựa chọn qua các trang, tải ảnh cũ sau khi cache bị xóa và phát video qua bridge. Cần thử thêm giao diện lịch sử trên phiên Telegram thật.

Phiên bản 0.0.8 đưa thông báo tác vụ lên dải ngang ngay dưới phần chọn tab Telegram, tăng cỡ chữ và thêm tiêu đề/icon/màu trạng thái để dễ thấy lỗi kết nối. Chi tiết byte và tiến độ batch vẫn nằm bên phải.

Phiên bản 0.0.7 thêm **Phát thử** video trong khung review. Chỉ bấm Play mới resolve nguồn video; nguồn hỗ trợ Range được đọc theo từng phần, có pause, tua và điều khiển toàn màn hình native. Bộ kiểm tra đầy đủ ở 0.0.7 đạt 94 unit tests, 50 Chromium integration tests và 3 phép thử bổ sung với MP4 cục bộ; player trên tài khoản Telegram thật và hộp thoại chọn file/thư mục Windows vẫn cần kiểm chứng trực tiếp. Giữ chọn nhiều và tải batch của 0.0.6.

Bộ quét gộp các biểu diễn DOM theo phiên bản Telegram, chat, message, loại và vị trí media. Với video có cả poster và player, ưu tiên poster để resolver lấy document thật thay vì blob MediaSource đang phát. Không gộp toàn chat theo tên file hoặc URL; các media khác nhau trong album và cùng file xuất hiện ở message khác vẫn được giữ riêng.

## Cài và kiểm tra

Môi trường đã dùng: Node 24.22.3, pnpm 10.33.0. Dùng lockfile được lưu cùng source.

```powershell
pnpm install --frozen-lockfile
pnpm browsers:install
pnpm verify
```

Chromium dùng cho test nằm trong `.cache/browsers`, không yêu cầu tài khoản Telegram. Test fulfill fixture dưới origin Telegram, chặn mọi request website khác và không tải code Telegram thực. Route thử nghiệm, IndexedDB và manager mock được tạo bởi dự án này.

| Lệnh | Chức năng |
|---|---|
| `pnpm lint` | Biome lint source, test và cấu hình |
| `pnpm typecheck` | TypeScript kiểm tra kiểu |
| `pnpm test` | Kiểm tra range, retry, ACK, cancel, protocol và tên file |
| `pnpm build` | Build dùng để load unpacked, không bật OPFS fixture sink |
| `pnpm build:fixture` | Build riêng cho integration tests |
| `pnpm test:e2e` | Chromium integration tests với OPFS thật và SHA-256 đầu ra |
| `pnpm verify:review` | Lint/typecheck và các phép thử playback bổ sung, cần production build và MP4 cục bộ; thiếu MP4 thì skip |
| `pnpm verify` | Chạy lint, typecheck, unit, hai build và integration |

## Thử trên Telegram của bạn

1. Chạy `pnpm build`.
2. Mở `chrome://extensions`, bật Developer mode, chọn Load unpacked và chọn `.output/chrome-mv3-production`.
3. Mở Telegram Web A hoặc K, vào chat có media bạn được quyền truy cập và reload trang sau khi cài extension.
4. Khi tab Telegram đúng đang được chọn, bấm icon extension hoặc dòng tên extension trong menu Extensions, rồi chọn **Quét tab Telegram đang mở**. Trình quản lý mới sẽ chọn đúng tab đó và tự quét.
5. Trên Web K, bấm **Quét lịch sử** để lấy ảnh/video không cần cuộn, rồi **Quét tiếp** để cộng thêm các mục cũ hơn. **Quét đang hiện** là chế độ DOM A/K. Bấm thumbnail của media cần tải rồi **Chọn nơi lưu và tải**. Dùng bộ lọc hoặc tìm kiếm để thu hẹp danh sách. Nếu có nhiều tab Telegram, đối chiếu phần `#...` trong danh sách với thanh địa chỉ; **Đến tab Telegram** giúp kiểm tra nguồn.
6. Giữ tab Telegram và trang quản lý mở cho đến khi hoàn tất.

Sau cập nhật, mở `chrome://extensions`, bấm Reload trên extension và tải lại tab Telegram trước khi quét. Bản cũ mặc định chọn tab đầu tiên; 0.0.2 giữ tab nguồn từ popup, ưu tiên chat active và giải thích khi không thấy media. Nút **Làm mới tab** cập nhật các tab mới mở trong cùng cửa sổ Chrome.

## Xem trước ảnh và video

Sau khi quét, các mục xuất hiện trong lưới; mục đầu tiên được xem trước. Bấm một thẻ để đổi khung xem trước và đích của nút **Chọn nơi lưu và tải**. Thẻ đang xem có viền sáng. Bộ lọc/tìm kiếm giữ mục xem trước nếu còn hiển thị, nếu không xem mục đầu tiên trong kết quả; không có kết quả thì xóa preview và vô hiệu hóa nút tải một file. Checkbox là lựa chọn riêng dành cho batch.

Thumbnail nạp dần khi thẻ tới gần vùng nhìn thấy, tối đa hai yêu cầu đồng thời. Thẻ và khung xem trước dùng chung cache; chọn mục được ưu tiên trong hàng đợi. Cache giữ tối đa 96 kết quả hoàn tất, dùng gần đây nhất. **Quét tiếp** giữ cache, bộ lọc và checkbox; bắt đầu quét lại hoặc đổi/ngắt nguồn xóa cache/lựa chọn. Thumbnail không sẵn có có thể được yêu cầu lại khi bấm chọn. Không có thumbnail không tự chặn tải file.

Chế độ đang hiện tạo thumbnail từ pixel DOM đã tải. Chế độ lịch sử chọn thumbnail nhỏ có kích thước công bố tối đa 64 KiB và cạnh tối đa 480 pixel, nhờ client Telegram lấy đúng variant; không chọn bản ảnh gốc hoặc tải video đầy đủ để tạo thumbnail. Nếu không có variant riêng đủ nhỏ thì hiện placeholder. Kết quả là ảnh raster cạnh tối đa 480 pixel và data URL tối đa 128 KiB; không dùng URL ảnh tùy ý hoặc lưu preview vào journal. Khi tab nguồn mất kết nối, lưới và preview bị xóa, nút tải bị vô hiệu hóa.

Sau khi nâng lên **0.0.11**, đóng trang quản lý cũ, Reload extension và tab Telegram, rồi mở lại từ popup. Trang quản lý phải hiển thị phiên bản 0.0.11. Quét lại và tải lại ảnh đã báo lỗi; file rỗng/hỏng từ lần trước không tự phục hồi.

## Quét lịch sử không cần cuộn — Web K

1. Giữ tab Telegram Web K đăng nhập và mở đúng group/chat cần quét. Không cần cuộn hoặc mở ảnh/video trước.
2. Bấm **Quét lịch sử**. Mỗi trang yêu cầu khoảng 50 message ảnh/video bằng client Telegram đang đăng nhập.
3. Bấm **Quét tiếp** để nối trang cũ hơn vào cùng danh sách. Trùng ở ranh giới trang được bỏ; các message khác nhau chứa cùng file vẫn giữ riêng. Bộ đếm có thể vượt 200 và checkbox đã tích được giữ. Khi gặp cuối lịch sử khả dụng, nút Quét tiếp bị khóa.
4. Quét lịch sử lần nữa bắt đầu lại từ mới nhất và xóa lựa chọn cũ. Đổi group/tài khoản cần bắt đầu phiên mới; không trộn các group vào cùng danh sách. Đóng manager hoặc mất kết nối không tự resume vị trí quét.

Chế độ này gọi `appMessagesManager.getHistory` với `inputMessagesFilterPhotoVideo` qua page bridge, không đọc lịch sử bằng DOM hoặc lấy khóa đăng nhập. Chỉ metadata ảnh/video cần thiết được đưa về manager; không export nội dung text toàn chat. Khóa chống trùng gồm phiên bản, peer, message, loại media và ID media. Tải/preview lấy lại message đã chọn, đối chiếu ID media và tài khoản; nếu cache của message đó đã bị gỡ, có thể dùng `reloadMessage` để nạp lại đúng một message. Ảnh đầy đủ dùng `appDownloadManager.downloadMedia({media, thumb: variant})`; video dùng document stream, không phụ thuộc DOM node còn hiện.

### Sửa lỗi ảnh không mở được

Ảnh Web K ở cả hai chế độ quét được tải bằng client Telegram, chọn variant có số byte lớn nhất. Variant progressive bổ sung `size` từ phần tử cuối `sizes[]` để client biết toàn bộ độ dài. Blob ảnh tối đa 16 MiB, phải khớp số byte công bố và có MIME ảnh; `createImageBitmap` phải giải mã thành công trước khi writer nhận dữ liệu. Bitmap kiểm tra được đóng ngay; file lưu giữ nguyên byte của Blob. Ảnh với codec không được Chromium giải mã sẽ bị từ chối và báo lỗi, không tự chuyển định dạng.

Lý do bỏ stream cho ảnh: [stream worker Web K](https://github.com/morethanwords/tweb/blob/master/src/lib/serviceWorker/stream.ts) chuyển yêu cầu phần file theo `docId`; [requestDocPart](https://github.com/morethanwords/tweb/blob/master/src/lib/appManagers/appDocsManager.ts) tra document cache và tạo document location. Descriptor `inputPhotoFileLocation` tự dựng không bảo đảm đi tới bộ tải ảnh. [Photo download options](https://github.com/morethanwords/tweb/blob/master/src/lib/appManagers/utils/photos/getPhotoDownloadOptions.ts) xác nhận variant ảnh cần `thumb_size` và kích thước đầy đủ. Đây là đối chiếu source công khai, không phải trace mạng từ tài khoản của chủ dự án.

Fixture lịch sử cũ chấp nhận stream ảnh giả lập nên không phát hiện sai hợp đồng này. Fixture mới chủ động từ chối stream ảnh; dùng JPEG thực 960×720 lớn hơn một chunk, so SHA-256 và giải mã file lưu. Có regression ảnh lỗi fetch/thiếu byte/hỏng nội dung/sai MIME, thử lại thành công, giữ nội dung đích cũ và chặn ảnh vượt ngân sách trước khi tải Blob. Abort có thể để lại file mới rỗng; chỉ trạng thái **Đã lưu** sau close mới là hoàn tất.

Lỗi trang mới giữ danh sách cũ và không tiến cursor nếu xử lý trang chưa hoàn tất. Cursor phải tiến tới message cũ hơn; trang ngắn không tự được coi là hết lịch sử. `FLOOD_WAIT` hiển thị thời gian chờ và chặn gọi tiếp trong cooldown, kể cả khi bấm bắt đầu quét lại. Chỉ quét lịch sử tài khoản có quyền đọc; không có vòng tự động quét hết group.

Web A hiện chỉ hỗ trợ **Quét đang hiện**. Nếu Web K thay đổi giao diện manager nội bộ, ứng dụng báo không tương thích; không âm thầm coi kết quả DOM là toàn bộ lịch sử. Hợp đồng adapter được đối chiếu với [getHistory/HistoryResult của Web K](https://github.com/morethanwords/tweb/blob/master/src/lib/appManagers/appMessagesManager.ts), [downloadMedia](https://github.com/morethanwords/tweb/blob/master/src/lib/appDownloadManager.ts) và [pagination Telegram](https://core.telegram.org/api/offsets). Chưa xác nhận trên phiên Web K thật của chủ dự án.

## Phát thử video

1. Chọn thumbnail video để xem thông tin. Chỉ chọn mục hoặc quét danh sách không resolve/download toàn bộ video.
2. Bấm **▶ Phát thử**. Video mở ngay trong khung review; dùng controls native để pause, tua, đổi âm lượng hoặc toàn màn hình. Nếu trình duyệt yêu cầu thêm thao tác, bấm nút Play trong player.
3. Bấm **Đóng phát thử** để ngắt nguồn và trở lại thumbnail. Chọn media khác, quét lại, đổi/ngắt tab nguồn hoặc đóng manager cũng hủy phiên review. Bắt đầu tải một file hoặc batch tự dừng review, và khóa nút Phát thử trong lúc tải.

Nguồn Range được probe tối đa một chunk 256 KiB để lấy metadata, sau đó đọc các vị trí do player yêu cầu. Các chunk đi từ Telegram page qua content/runtime port về manager, rồi qua relay riêng trong extension service worker tới player. Native player có thể lấy thêm dữ liệu đệm sau khi pause; dùng **Đóng phát thử** nếu muốn ngắt yêu cầu đọc. Nguồn không hỗ trợ streaming có thể dùng fallback K tối đa 16 MiB: client Telegram chuẩn bị đủ Blob trước, UI ghi rõ chế độ dự phòng. Đây không phải phát trước khi nhận đủ dữ liệu.

Relay nhận token ngẫu nhiên theo phiên từ manager của cùng extension, không nhận URL tùy ý và không được public qua web-accessible resources. Mỗi HTTP body có một yêu cầu chunk đang chờ; tối đa hai HTTP stream đồng thời, mỗi payload tối đa 256 KiB. Reader phát video độc lập với reader tải file. Token, source URL và byte video không ghi vào journal. Khi worker dừng, player cần mở lại; tải file vẫn không phụ thuộc relay.

Các giới hạn chunk không phải số đo tổng RAM: browser có buffer/decoder, messaging có bản sao Base64, và fallback Telegram có thể giữ Blob đầy đủ. Không tái dùng cache review để lưu file; thao tác tải vẫn đi qua reader/writer và kiểm tra identity riêng. Codec hoặc nguồn lỗi sẽ ngừng player và cho phép tải file bình thường. Thay chat hoặc DOM được phát hiện khi resolve/read; nếu video đã đệm, chưa có cơ chế phát hiện tức thời mọi thay đổi DOM trong tab Telegram.

Đã kiểm tra player với WebM tổng hợp qua bridge trong regression mặc định. Phép thử production bổ sung dùng MP4 3.433.724 byte, source Telegram giả lập bị chặn mạng ngoài: phát được khi mới giao khoảng 1.926.396 byte duy nhất cho luồng; pause/tua/đóng đạt. Đây là dữ liệu cục bộ đi qua bridge, không thay thế test đăng nhập và streaming trên Telegram thật. Xem [báo cáo playback](experiments/preview-streaming/README.md).

## Tải nhiều mục vào thư mục

1. Tích checkbox ở góc phải thumbnail của các ảnh/video cần tải. Có thể trộn loại media trong cùng lượt.
2. Dùng **Chọn tất cả đang hiện** để thêm các kết quả của bộ lọc/tìm kiếm hiện tại trong danh sách đã nạp. Đổi bộ lọc giữ các checkbox đã chọn trước đó, kể cả mục đang ẩn; bộ đếm và nút tải tính toàn bộ các mục đã chọn. **Bỏ chọn tất cả** xóa toàn bộ lựa chọn. Quét tiếp giữ lựa chọn; bắt đầu quét lại hoặc đổi/ngắt nguồn xóa lựa chọn.
3. Bấm **Tải N mục đã chọn**, chọn thư mục đích một lần. Nút tải một file trong khung xem trước chỉ tải mục đang xem, không tải toàn bộ checkbox.
4. Giữ tab Telegram, chat hiện tại và trang quản lý mở. Extension tải theo thứ tự danh sách đã nạp, một file và một chunk chưa ACK mỗi lần. Batch không tự cuộn hoặc gọi Quét tiếp; có thể nạp thêm các trang trước khi chọn tải.

Trong chế độ giữ tên gốc, tên đã tồn tại được thêm hậu tố `(1)`, `(2)` trước phần mở rộng, kể cả trường hợp tên cũ là thư mục. Việc kiểm tra tên và tạo file là hai thao tác File System Access API, không phải cơ chế đặt tên độc quyền với ứng dụng khác đang ghi cùng thư mục.

### Đặt tên hàng loạt

- **Tiền tố tên file**: để trống hoặc chỉ nhập khoảng trắng để giữ tên gốc; nhập `image` để đặt số tự tăng. Chỉ nhập tiền tố, không cần gõ `xxx`.
- **Bắt đầu từ**: số nguyên dương, mặc định `1`; tên có ít nhất ba chữ số, ví dụ `image-001.jpg`, `image-002.jpg`, từ `1000` vẫn giữ đủ chữ số.
- Xem dòng ví dụ ngay dưới ô nhập để biết kết quả. Giữ đuôi file của từng mục, nên cùng một lượt có thể có `image-001.jpg` và `image-002.webm`; tiền tố không đổi định dạng nội dung.
- Thứ tự số theo thứ tự các mục được chọn trong danh sách quét, dùng chung một bộ đếm cho ảnh/video/âm thanh. Nếu tên đã có file hoặc thư mục, bỏ qua số đó và dùng số tiếp theo. Ví dụ đã có `image-007.mp4`, bắt đầu từ 7 sẽ thử 8 cho mục đầu tiên, rồi tăng tiếp từ số thực tế đã dùng.
- Tiền tố được làm sạch ký tự không hợp lệ và giới hạn chiều dài; số bắt đầu sai làm khóa nút tải batch, không gọi picker hoặc đọc nguồn. Tải một file bằng nút riêng vẫn dùng tên gốc và hộp thoại cho phép sửa tên.
- Cách đặt tên được chốt cho từng lượt tải; ô nhập bị khóa khi đang tải. Sau lỗi/hủy, file đang ghi bị abort như trước; có thể còn file rỗng nên lần thử lại sẽ bỏ qua tên đã tồn tại. Các thiết lập không tự lưu qua đóng/reload manager.

Tiến độ tổng đếm các file đã `close()` thành công; thanh tiến độ file hiển thị byte của mục hiện tại. Các mục hoàn tất được bỏ checkbox để tránh tải lại khi thử các mục còn lại. Gặp lỗi hoặc bấm **Hủy** sẽ abort file đang ghi và dừng trước mục tiếp theo; file đã hoàn tất được giữ. File mới tạo trước khi lỗi/hủy có thể còn rỗng, nhưng không được báo đã tải thành công. Trang hiển thị kết quả từng mục; các mục chưa bắt đầu vẫn ghi **Chưa tải**. Không tự tiếp tục sau reload hoặc đổi chat.

Hủy hộp thoại không bắt đầu tạo file hoặc đọc nguồn. Trình duyệt không hỗ trợ chọn thư mục sẽ hiện hướng dẫn tải từng file; không tự tải nhiều file gây liên tiếp hộp thoại. Kiểm thử tự động stub picker thư mục, kiểm tra user activation/native receiver và trả thư mục OPFS thật; không thay thế phép thử hộp thoại Windows.

Prototype chưa có batch chạy nền sau đóng manager, Stories, tự mở viewer, nguồn CDN bên ngoài Telegram hoặc resume sau reload/browser restart. Blob gắn với MediaSource có thể không phải nguồn file tải được. Nguồn không hỗ trợ range chỉ được nhận khi toàn bộ response vừa một chunk tối đa 256 KiB. Giới hạn 200 mục áp dụng cho chế độ DOM; lịch sử Web K cộng dồn theo trang. Các buffer vẫn có giới hạn bảo vệ tài nguyên, không có bộ đếm lượt tải.

Ảnh K luôn dùng Blob đầy đủ tối đa 16 MiB từ client Telegram; video/audio K dùng cơ chế này dự phòng khi không có Service Worker controller. Kiểm tra size/type trước khi ghi; không dùng thumbnail làm video. Giới hạn này bảo vệ bộ nhớ, không phải quota lượt tải. Client Telegram có thể giữ toàn bộ Blob trong cache và tiếp tục chuẩn bị cache dù tác vụ ghi bị hủy; metric chunk không phản ánh lượng bộ nhớ đó. Bộ đếm range request không tính các request nội bộ của client Telegram.

## Cấu trúc và trách nhiệm

- [Adapter](src/adapters/telegram.ts): phát hiện media trong DOM, đọc đúng message A/K, resolve nguồn trong page context. IndexedDB A chỉ đọc, không export toàn bộ chat.
- [History scanner](src/adapters/history.ts): phân trang metadata Web K, chống trùng, cursor commit, account/group guard và cooldown. [Media helpers](src/adapters/telegram-media.ts) và [thumbnail lịch sử](src/adapters/history-thumbnail.ts) xử lý nguồn không có DOM.
- [Range reader](src/core/range-reader.ts): kiểm tra status, range, body length, validator; retry đúng offset và chờ ACK trước chunk tiếp theo.
- [Blob reader](src/core/blob-reader.ts): đọc source Blob có giới hạn kích thước theo slice, dùng cùng hợp đồng read/ACK/cancel.
- [Page bridge](src/entrypoints/page-bridge.ts): scan/thumbnail, reader tải file và phiên playback theo mediaId; không cung cấp arbitrary URL fetch.
- [Content script](src/entrypoints/telegram.content.ts): nhận port từ manager của extension, chuyển ArrayBuffer từ page sang Base64 cho Chrome runtime messaging.
- [Manager](src/entrypoints/manager/main.ts): giữ file handle, ghi chunk, xác nhận ACK và hoàn tất file; byte tải file không qua worker.
- [Video review](src/manager/video-review.ts), [playback reader](src/core/playback-reader.ts) và [relay](src/core/playback-relay.ts): phát khi bấm, đọc Range ngẫu nhiên trong page và đưa HTTP response có backpressure cho native player trong extension origin.
- [Gallery](src/manager/gallery.ts) và [thumbnail queue](src/manager/thumbnail-queue.ts): checkbox batch, chọn thẻ xem trước, lọc/tìm kiếm và nạp thumbnail có giới hạn đồng thời trong session.
- [User file writer](src/manager/file-writer.ts): gọi picker file/thư mục ngay trong user gesture, giữ đúng native receiver, phân biệt hủy picker với lỗi tạo/ghi file và tìm tên trống khi tải batch.
- [Integration tests](tests/e2e/download.spec.ts): kiểm tra đầu ra OPFS, hash, lỗi nguồn, cancel, reload và dừng background worker.

## Vòng đời và dữ liệu

Reader chỉ giữ một chunk chưa ACK. ACK được gửi sau `write()` vào file tạm; file chỉ được coi là hoàn tất sau `close()`. ACK không phải cam kết file đã durable sau browser crash. Khi gặp lỗi hoặc hủy, writer abort; reload manager đánh dấu journal đang chạy thành interrupted và yêu cầu tải lại từ đầu.

Mỗi chunk được kiểm tra với context đã chọn trước và sau khi đọc. Chế độ DOM kiểm tra cả node/message bị tái sử dụng; chế độ lịch sử kiểm tra scope group, tài khoản/manager và ID media khi resolve. Thay chat/tài khoản hoặc đóng tab nguồn dừng tác vụ khi kiểm tra phát hiện thay đổi. Picker bị hủy không được coi là lỗi tải, và không bắt đầu fetch nguồn trước khi có file handle.

Journal chỉ lưu state, số byte và timestamp trong Chrome Storage với access level trusted contexts. Source descriptor và file handle không được gửi vào journal. Metadata thuộc từng manager session; prototype chưa có cơ chế dọn journal cũ tự động.

Page bridge được coi là dữ liệu không tin cậy. Tên channel không phải authentication với JavaScript cùng page. File handle ở extension origin; page không nhận quyền chọn/ghi file và không thể yêu cầu extension fetch origin tùy ý. Source URL đã resolve được giới hạn vào origin Telegram hiện tại.

## Giới hạn bằng chứng hiệu năng

Integration test dùng file tổng hợp 16 MiB cộng 17 byte và xác minh SHA-256 đầu ra. Metric `peakChunkBytes` là payload chunk lớn nhất, không đo tổng RAM, bộ nhớ Base64, bản sao giữa context hoặc peak memory của Chromium. Chưa có benchmark nhiều GiB, throughput thực tế hoặc rate limit Telegram.

Xem [báo cáo giai đoạn 0](../docs/22-STAGE-0-PROTOTYPE.md) và [roadmap](../docs/15-IMPLEMENTATION-ROADMAP.md).

## Checklist kiểm chứng trực tiếp

| Kiểm chứng | Thao tác | Kết quả cần có |
|---|---|---|
| Picker thật | Bấm Chọn nơi lưu và tải, hủy hộp thoại Windows | Trở về UI, trạng thái hủy; chưa bắt đầu tải nguồn |
| Batch trên Chrome thật | Tích hai video và một ảnh, chọn thư mục bằng Tải N mục đã chọn | Ba file đúng nội dung; thử tên trùng, hủy giữa lượt và kiểm tra file hoàn tất được giữ |
| Phát thử trên Telegram thật | Chọn video, bấm Phát thử, pause/tua/đóng; sau đó tải batch | Đúng video, không lấy nguồn trước click; review dừng trước batch; ghi rõ Range hay fallback Blob |
| Ghi file thật | Chọn media bạn được phép tải, chọn file đích trong thư mục thử nghiệm | Chỉ báo hoàn tất sau khi đóng writer; kiểm tra kích thước và phát/mở file, đối chiếu hash nếu biết trước |
| Telegram A/K | Thử từng phiên bản trên chat và media đã chọn | Đúng loại media/message; ghi rõ phiên bản và thông báo lỗi nếu adapter không phù hợp |
| Context | Đổi chat hoặc đóng tab nguồn giữa lúc tải | Tác vụ dừng, file tạm không được báo hoàn tất |
| File lớn | Chọn file thử có kích thước biết trước | Kiểm tra đầu ra và đo tổng RAM; không dùng peak chunk để thay số đo RAM |

Không cần cung cấp token, cookie hoặc toàn bộ nội dung chat cho việc báo lỗi. Giới hạn quan sát thủ công ở media đã chọn; checklist này chưa được đánh dấu hoàn tất bằng fixture.
