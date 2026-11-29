# Roadmap triển khai extension độc lập

**Cập nhật 2026-11-26:** kế hoạch kỹ thuật trong chat đã được chủ dự án xác nhận. Source độc lập và dependencies pnpm đã được tạo cho [prototype giai đoạn 0](22-STAGE-0-PROTOTYPE.md). Bảng dưới là snapshot roadmap Gate 1; bản gốc không bị chỉnh sửa.

| Bước | Deliverable trước khi chuyển tiếp | Trạng thái |
|---|---|---|
| P0 — Inventory và khảo sát | Inventory đủ, evidence, gaps, initial architecture | Hoàn thành, chờ Gate 1 |
| Phân tích sâu | Source recovery, mọi feature/gate/flag, API/storage, security/performance | Chưa thực hiện đầy đủ |
| Feasibility | A/B/C/D/E cho premium-equivalent, independence/cost/risks | Chờ Gate 2 |
| Stack và kiến trúc | So sánh lựa chọn, ADR, API/protocol/schema | Chờ Gate 3 |
| Product và kế hoạch | P0/P1/P2/P3; tasks, files, acceptance, tests, rollback từng stage | Chờ Gate 4 |
| Implementation/testing | Incremental implementation và validation theo stage | Chưa được phép bắt đầu |
| Release | Packaging/compliance/readiness | Chờ Gate 5/6 |

Các nhãn P0 cho rủi ro cần nghiên cứu hiện tại: integrity chunk, trust boundary, khả năng tương thích A/K và dữ liệu đa tab. Đây là ưu tiên phân tích, chưa là backlog phát triển có estimate.

## Kế hoạch hiện tại đã được xác nhận trong chat

| Giai đoạn | Deliverable và module | Acceptance và kiểm tra | Ước lượng |
|---|---|---|---|
| 0 — Feasibility | Adapter A/K, page bridge, range reader, manager/file sink | Fixture có SHA đúng, retry/cancel/reload/worker stop; tiếp theo kiểm chứng Telegram thật và native picker | 2–3 ngày |
| 1 — Nền tảng | Protocol, task state machine, journal schema/migration | Message sai bị từ chối, ownership theo tab/document, state recovery rõ | 1–2 ngày |
| 2 — Single download | Discovery và resolver A/K, metadata/tên file | Đúng file/chat, không nhầm preview, không trộn dữ liệu khi đổi chat | 3–5 ngày |
| 3 — Download engine | Writer lớn, retry, cancel, checkpoint và source refresh | Đúng byte, bounded buffers; thử disk full, source expired, file nhiều GiB | 3–5 ngày |
| 4 — Batch và UI | Queue toàn cục, chọn nhiều mục, progress/history | Không quota lượt; concurrency có kiểm soát; popup đóng không ngắt tải | 2–3 ngày |
| 5 — Hardening | Integration, permissions/privacy, đóng gói và hướng dẫn | Lint/type/unit/integration/build đạt và review khả năng tương thích | 3–4 ngày |

MVP ước lượng 14–22 ngày công cho một developer, phụ thuộc feasibility. Audio/voice/Stories dự kiến thêm 3–6 ngày sau MVP khi nguồn được xác minh. Hiện chỉ triển khai giai đoạn 0; không đánh dấu toàn bộ MVP đã đạt vì fixture pass.

Dependency giữa các bước theo thứ tự bảng. Khi thay đổi adapter hoặc storage, giữ build đã xác minh trước đó để rollback; schema mới cần migration thử trên bản sao dữ liệu. Chức năng chưa đạt được đặt dưới capability flag hoặc chưa đưa vào build dùng thử, không fallback sang nguồn sai loại.

Không chuyển qua bước lớn tiếp theo khi acceptance còn mở. [README dự án](../independent-downloader/README.md) chứa scripts pnpm thực tế; [báo cáo giai đoạn 0](22-STAGE-0-PROTOTYPE.md) ghi kết quả hiện tại.
