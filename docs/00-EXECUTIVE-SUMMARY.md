# Kết luận Gate 1 — Extension hiện tại

## Phạm vi và kết luận

Đã đọc cuộc chat, kiểm kê toàn bộ workspace ban đầu gồm [analyst.md](../analyst.md) và [bản gốc](../1.4.6_0/), đọc manifest/HTML/localization, khảo sát các bundle và đối chiếu độc lập hai nhóm bằng chứng tính năng và security. Đây là **Phase 0 + khảo sát ban đầu**, chưa phải hoàn thành Phase 1–10, audit toàn diện hoặc thiết kế sản phẩm được duyệt.

Extension là **Private video downloader - Telegram Private Video Downloader**, phiên bản **1.4.6**, Manifest V3. ID suy ra từ public key trong manifest: `gdfhmpjihkjpkcgfoclondnjlignnaap`; trùng ID khai báo trong background. Không xác minh provenance chữ ký Chrome Web Store.

**Nhận định chính:** cơ chế tải media nằm trong trình duyệt và sử dụng trạng thái/URL nội bộ của Telegram Web A/K. Backend riêng được dùng cho đăng nhập, thông tin tài khoản, gói trả phí, cấu hình hạn mức và thanh toán. Vì vậy không có bằng chứng ban đầu rằng máy chủ nhà cung cấp là nơi xử lý byte media trong đường tải được khảo sát. Chưa thể từ đó kết luận toàn bộ tính năng có thể viết lại offline hoặc tất cả nội dung hạn chế đều tải được.

## Số liệu xác minh

| Hạng mục | Kết quả |
|---|---|
| Tổng tệp | 90 |
| Kích thước trên đĩa theo tổng độ dài tệp, chưa nén | 19.288.308 byte ≈ 18,39 MiB |
| JavaScript | 8 tệp, 15.372.215 byte ≈ 14,66 MiB |
| Localization | 52 thư mục, mỗi bộ có `name` và `desc`; không chứng minh UI dịch đủ 52 ngôn ngữ |
| Source map / WebAssembly | Không có `.map` / `.wasm`; không thấy comment sourceMappingURL thực trong 8 bundle |
| Mã dự án để build | Không có cây source độc lập, package manifest/lockfile/build config độc lập hoặc test suite; có package metadata nhúng trong popup bundle |
| Mức dễ đọc | Webpack bundles nhiều dòng, giữ tên hàm, import marker, nhiều component Vue; có đoạn thư viện minified |

Nguồn: [inventory đầy đủ](../analysis/SOURCE-INVENTORY.md), [số liệu và hash](../analysis/source-inventory.json), [marker module](../analysis/module-index.json).

## Công nghệ và ranh giới

- **Đã xác minh:** JavaScript, Webpack runtime, Vue **2.7.16**, Element UI **2.15.14**, Moment **2.30.1**, core-js **2.6.12** có trong vendor, Chrome Storage/local/session, Chrome Identity, DOM CustomEvent và Fetch/Range/Blob. Metadata nhúng khai báo Vue CLI `~4.5.15` và license `MIT`, không phải lockfile. Xem [bảng bằng chứng](02-TECHNOLOGY-STACK.md).
- **Chưa xác minh:** phiên bản resolved của Webpack/CLI/Babel/loader, package manager, ngôn ngữ source trước build, công nghệ backend, test coverage, HTTP headers thực tế và các phiên bản dependency ngoài những bản có banner/constant.
- **Manifest:** chỉ tự động nạp một content entry trên `https://web.telegram.org/*`; có popup và service worker, không khai báo options/side panel/offscreen/commands. Có các bundle A/K như tài nguyên có thể truy cập, không đồng nghĩa cả ba content bundle cùng chạy mỗi lần.

## Những chức năng đã thấy trong mã

Có xử lý tải lẻ và hàng loạt, danh sách media trong popup, tiến trình/trạng thái tải, media viewer/Stories, adapter A/K, xử lý ảnh/video/audio, đăng nhập Google/email, quản lý subscription và nhiều phương thức thanh toán. Bằng chứng chức năng này là code path, chưa là kết quả kiểm thử thực tế.

Giới hạn Free có mặc định 3 lượt, cập nhật theo cấu hình remote, và nhánh reset ngày ở background. Free bị chặn tải hàng loạt; ngay cả nút tải lẻ trong bảng popup cũng có gate trả phí riêng. Không nên mô tả đơn giản rằng “mọi nút tải lẻ đều miễn phí 3 lần/ngày”. Xem [ma trận sơ bộ](04-FEATURE-MATRIX.md) và [logic hạn mức](05-BUSINESS-LOGIC.md).

Mô tả tiếng Việt nhắc “chat bí mật”, nhưng manifest và code khảo sát chỉ chứng minh tương tác Telegram Web A/K; không chứng minh hỗ trợ Secret Chats. Không coi nội dung quảng cáo là acceptance test đã đạt.

## Vấn đề cần ưu tiên xác minh

| ID | Mức sơ bộ | Phát hiện / điều kiện | Bằng chứng |
|---|---|---|---|
| REL-01 | HIGH | Khi chunk trả lỗi khác 408, đường tải song song vẫn đọc body để ghép file; thiếu kiểm tra HTTP status/range từng chunk | [inject bridge](../1.4.6_0/content-script-inject.js), dòng 694, 716, 727 |
| REL-02 | HIGH | Khi một chunk giữa batch trả 408, retry có thể bỏ các chunk đầu batch vì Promise.all không trả phần thành công nhưng index chuyển đến chunk lỗi | [getResult](../1.4.6_0/content-script-inject.js), dòng 748 |
| SEC-01 | MEDIUM | DOM event channel cho phép thiếu channel, chưa có schema/origin/capability boundary đủ chặt; có thể giả trạng thái tải trong page context | [event validator](../1.4.6_0/content-script-inject.js), dòng 149; [status listener](../1.4.6_0/content-script.js), dòng 88268 |
| SEC-02 | MEDIUM | Token tài khoản được lưu trong local storage của extension; chưa thấy hạn chế quyền truy cập storage của content script | [googleLogin](../1.4.6_0/background.js), dòng 22278 |
| INT-01 | MEDIUM | Backend/config/payment không nằm trong host_permissions; cần quan sát CORS thực tế, chưa đủ căn cứ nói request chắc chắn bị chặn | [manifest](../1.4.6_0/manifest.json), dòng 18; [fetch config](../1.4.6_0/background.js), dòng 22736 |
| PERF-01 | MEDIUM | Buffer toàn bộ media trước khi Blob; 20 range requests cho mỗi media ở một đường tải; quét DOM theo mutation và mỗi 3 giây | [download](../1.4.6_0/content-script-inject.js), dòng 731; [scanner](../1.4.6_0/content-script.js), dòng 87569 |

Mức độ là đánh giá phân loại ban đầu. Không chứng minh đã có khai thác, thất thoát dữ liệu, lỗi mọi lần tải, hoặc vấn đề CPU/RAM đo được. Xem [chi tiết và cách xác minh](10-SECURITY-REVIEW.md).

## Khả năng phục hồi và thông tin thiếu

Có thể tiếp tục phân tích tĩnh, lần call graph và tách ranh giới module từ bundle. [Package metadata nhúng](../analysis/embedded-package.json), trích bằng JSON decoding từ popup dòng 2461, giữ dependency ranges, scripts và trường license MIT. Một số dependency khai báo khác version trong vendor; không coi metadata là môi trường build resolved. Không thể cam kết khôi phục nguyên bản Vue SFC, cấu hình dự án, tên biến đã mất hoặc backend từ các tệp này. Các marker `./src/...` có thể thuộc thư viện chứ không phải source ứng dụng; không dùng số marker như số module nghiệp vụ.

Cần phiên Telegram A/K với media kiểm thử được phép, DevTools/Network đã loại thông tin cá nhân, tình huống lỗi chunk, hành vi refresh worker/tab và subscription hợp lệ nếu kiểm tra tính năng trả phí. Không truy cập endpoint của nhà cung cấp trong lượt này và không đọc profile Chrome cá nhân.

## Kiểm tra thực sự đã thực hiện

- Kiểm kê/hash SHA-256 toàn bộ 90 tệp; đối chiếu cuối lượt để bảo đảm bản gốc không đổi.
- `node --check`: cả 8 tệp JS thành công. Đây là kiểm tra cú pháp, không xác nhận Chrome runtime hoạt động.
- Parse JSON: 55/55 tệp thành công.
- Kiểm tra hồ sơ: đủ 22 tài liệu đánh số và trang chỉ mục; không có liên kết nội bộ hỏng; SHA-256 90/90 tệp gốc không đổi. [Biên bản máy đọc](../analysis/verification.json).
- Archify đã phân tích 8 tệp JS, không có parse error; 642 tín hiệu cấu trúc/độ phức tạp, bao gồm thư viện và wrapper Webpack. **Không phải 642 lỗi sản phẩm hoặc 642 lỗ hổng**. Không có static import edge không chứng minh không có phụ thuộc vì runtime Webpack/DOM/message không được dựng đầy đủ.
- Chưa chạy unit/integration/E2E, build hoặc benchmark; gói không cung cấp các cấu hình này.

## Quyết định đề nghị tại Gate 1

Chấp nhận bản gốc đủ cho phân tích tĩnh và cho tiếp tục phục hồi module, ma trận tính năng đầy đủ, API/storage/security review và đánh giá premium độc lập. Chưa chốt framework mới hoặc nhu cầu backend. Giữ nguyên bản gốc; mọi sản phẩm phân tích đặt ngoài thư mục phiên bản.

Theo [analyst.md](../analyst.md), dòng 523–550, dừng tại Gate 1 để chủ dự án duyệt trước khi tiến hành các phase kế tiếp. Bộ tài liệu đã tạo đủ 22 hồ sơ, với trạng thái từng hồ sơ tại [progress tracker](20-PROGRESS-TRACKER.md).
