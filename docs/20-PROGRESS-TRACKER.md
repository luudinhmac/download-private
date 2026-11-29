# Tiến độ và bàn giao

## Trạng thái

**Cập nhật 2026-11-26:** chủ dự án đã xác nhận kế hoạch và yêu cầu pnpm. Đã bắt đầu prototype độc lập giai đoạn 0; [báo cáo hiện tại](22-STAGE-0-PROTOTYPE.md) phân biệt fixture đã kiểm tra với Telegram thật còn cần xác minh. Chưa phát hành hoặc hoàn thành MVP.

Các bảng và handoff bên dưới là snapshot lúc kết thúc Gate 1, được giữ để đối chiếu lịch sử; không mô tả trạng thái triển khai mới nhất.

0.1.0 triển khai concept A đã được duyệt: Light/Dark/System, Grid/List, windowing, preview/full-image on demand, task/history trong phiên, settings và popup snapshot/reuse manager. Bổ sung conservative eligibility gate, account binding và raster dimension budget; không thêm dependency/quyền. [Báo cáo UI0.1.0](24-UI-CONCEPT-A-IMPLEMENTATION.md) nêu rõ A fail-closed compatibility, queue không durable và các phần chưa live-test. Floorplan giữ snapshot0.0.11, không được coi như graph mới nhất.

0.0.11 sửa tải ảnh Web K bằng full variant qua client Telegram, kiểm tra size/MIME/giải mã trước khi ghi, giữ nguyên byte. Regression bỏ mock photo stream thành công không đúng hợp đồng Web K; tái hiện lỗi cũ, kiểm tra hash JPEG thực và rollback/retry khi dữ liệu sai. Đạt lint/typecheck, 116 unit tests, hai build và 64 integration tests. Cần Reload extension/tab Telegram và thử lại ảnh lỗi trên Chrome thật; file rỗng cũ không tự phục hồi. Chi tiết [báo cáo hiện tại](22-STAGE-0-PROTOTYPE.md).

0.0.10 thêm tiền tố và số bắt đầu cho tên batch; để trống dùng tên gốc, giữ đuôi file, tên trùng bỏ qua số tương ứng. Đạt lint/typecheck, hai build, 116 unit tests và 58 integration tests, có kiểm tra hash nội dung và giữ file/thư mục sẵn có. Đã xem ảnh UI; native picker và lịch sử trên tài khoản Telegram thật vẫn cần kiểm chứng như các bản trước.

0.0.9 thêm quét lịch sử Web K không cuộn và Quét tiếp cộng dồn/chống trùng; giữ checkbox và nạp/tải media không có DOM. Đạt 105 unit tests, 55 integration tests, lint/typecheck và hai build. Fixture kiểm tra 230 mục, lỗi trang/đổi account, thumbnail, phát video và tải ảnh cũ sau cache eviction. Cần thử getHistory trên phiên Web K thật; Web A hiện giữ quét DOM 200 mục/lần. Không lưu checkpoint lịch sử qua reload.

0.0.8 đưa thông báo tác vụ lên dải ngang dưới phần chọn tab, tăng cỡ chữ và độ nổi bật của lỗi kết nối. Đạt lint/typecheck, hai build và 5 regression tập trung trên desktop/mobile. Phạm vi kiểm chứng đầy đủ gần nhất vẫn là 0.0.7 bên dưới.

Phiên bản 0.0.7 đạt 94 unit tests, 50 integration tests, lint/typecheck và hai build; thêm 3 phép thử playback MP4 cục bộ. Đã tích hợp Phát thử chỉ lấy nguồn sau click, player trong khung review với relay Range riêng. Regression kiểm tra frame thực qua bridge, hủy/đổi mục, lỗi codec và chuyển sang batch đúng hash. Nguồn Range phát trước khi đủ file; fallback K tối đa 16 MiB chuẩn bị đủ Blob rồi phát. Ảnh chụp player production đã được xem. Giữ chọn nhiều, batch, tên trùng, gallery responsive và sửa tab/chat. [Kiểm chứng K thật](23-TELEGRAM-K-LIVE-TEST.md) trước đó tải được một video và đối chiếu hash. Profile Chrome riêng cần thử lại bản mới; playback/batch trên Telegram thật, A và native file/directory picker còn mở; chưa resume queue sau reload.

| Phase / Gate | Trạng thái | Evidence |
|---|---|---|
| Phase 0 — Discovery/inventory | Hoàn thành | [01](01-SOURCE-INVENTORY.md), inventory 90 tệp/SHA-256 |
| Initial technology/architecture | Hoàn thành khảo sát ban đầu | [02](02-TECHNOLOGY-STACK.md), [03](03-ARCHITECTURE-ANALYSIS.md) |
| Initial limitations/gaps | Hoàn thành | [00](00-EXECUTIVE-SUMMARY.md), [17](17-RISK-ASSESSMENT.md) |
| Phase 1 — Source recovery | Chưa hoàn tất | Có module marker index; chưa AST reconstruction/dead-code inventory |
| Phase 2–7 — Full analysis | Chưa hoàn tất | Hồ sơ 02–12 mới ghi nhận sơ bộ |
| Gate 2 — Full feature/premium feasibility | Chờ | Chưa phân loại toàn bộ tính năng |
| Gate 3 — Stack/architecture | Chờ | Chưa chọn stack |
| Gate 4 — Requirements/roadmap | Chờ | Chưa có implementation backlog được duyệt |
| Gate 5/6 — Implementation/release | Chưa bắt đầu | Không code sản phẩm mới |

## Phân công trong lượt này

| Vai trò | Phạm vi | Quyền ghi |
|---|---|---|
| Agent chính | Inventory, architecture, tổng hợp/check documentation | Chỉ analysis/docs và output Archify ngoài bản gốc |
| Agent security | Đối chiếu worker/content/bridge/auth và lỗi chunk | Read-only, không sửa tệp |
| Agent features/technology | Đối chiếu popup/price/adapters/dependency evidence | Read-only, không sửa tệp |

Đây là đối chiếu độc lập theo chủ đề, không là approval của principal reviewer cho kiến trúc sản phẩm chưa được thiết kế. Không có Implementation Agent hoạt động hoặc concurrent edits vào cùng tài liệu.

## Kiểm tra và handoff

- Syntax: 8 JS parse được; JSON: 55 parse được.
- Archify: status ok, 8 JS, không parse error; locale en do công cụ không có UI vi. Metrics chứa thư viện/wrapper và không khôi phục toàn bộ runtime dependency graph.
- SHA baseline và lệnh verify: [inspect-source](../analysis/inspect-source.mjs). Không chạy bản gốc như Node module.
- [Validation receipt](../analysis/verification.json): đủ 22 hồ sơ đánh số + README, không có broken local links, 90 hash source trùng baseline. Workbench HTML đã mở được trong browser dưới dạng offline snapshot; chưa thực hiện perceptual screenshot review.
- Đối chiếu theo chủ đề đã xác nhận REL-01/02 bằng đọc code độc lập; bổ sung package metadata nhúng/license MIT và phân biệt declared ranges với version trong vendor. Đây không là phê duyệt thiết kế mới.
- Workspace ban đầu không có Git repository; không tạo commit/branch hoặc đổi cấu trúc thư mục gốc.
- Chưa chạy build/unit/integration/runtime/benchmark.

Sau duyệt Gate 1: phục hồi module vào analysis riêng nếu cần, hoàn thiện feature/API/storage matrix, kiểm tra rủi ro REL-01/02 và chuẩn bị yêu cầu quan sát runtime; trình Gate 2 với bằng chứng và các unknown còn lại. Chủ dự án chưa cần duyệt stack hay triển khai ở Gate 1.
