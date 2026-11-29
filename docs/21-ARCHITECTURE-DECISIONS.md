# Decision log

## Quyết định cho prototype ngày 2026-11-26

| ID | Quyết định | Lý do | Trạng thái |
|---|---|---|---|
| ADR-P01 | pnpm với lockfile | Chủ dự án yêu cầu trực tiếp | Đã áp dụng |
| ADR-P02 | WXT và TypeScript, UI HTML/CSS | Tách entrypoints và giữ prototype nhỏ | Đã áp dụng cho giai đoạn 0 |
| ADR-P03 | Writer ở manager, page reader có ACK, worker không giữ bytes | Tránh phụ thuộc worker sống suốt download và gom toàn file vào RAM | Đã kiểm chứng bằng fixture; native picker còn cần thử |
| ADR-P04 | Không quota thương mại hoặc backend nhà phát hành | Mục tiêu extension độc lập không giới hạn lượt | Đã áp dụng vào prototype |
| ADR-P05 | Tách production và fixture build | OPFS test sink không đi vào bản dùng thử | Đã kiểm tra build output |

Xem [báo cáo hiện tại](22-STAGE-0-PROTOTYPE.md). Các quyết định dưới đây là lịch sử phân tích Gate 1.

| ID | Quyết định | Lý do | Trạng thái |
|---|---|---|---|
| ADR-A01 | Dùng 1.4.6_0 làm reference read-only, không đổi tên/di chuyển | Theo analyst, giữ evidence/hash/source references | Đã áp dụng |
| ADR-A02 | Ghi output ngoài bản gốc vào analysis/docs/.archify | Tách artifact và tránh mutation reference | Đã áp dụng |
| ADR-A03 | Đọc bundle hiện có trước, chưa cài deobfuscator | Bundle có line breaks/tên hàm/marker đủ khảo sát Gate 1 | Đã áp dụng; không từ bỏ phục hồi sâu khi cần |
| ADR-A04 | Phân biệt verified/inferred/unknown và code path/runtime | Tránh kết luận marketing/source tool thành hành vi thực | Đã áp dụng |
| ADR-A05 | Không chọn stack/backend hoặc triển khai mới trước gate | Giữ đúng phạm vi phân tích được yêu cầu | Đã áp dụng |
| ADR-A06 | Dùng SHA-256 snapshot thay commit pin | Workspace ban đầu không phải Git repo | Đã áp dụng; không xác nhận publisher authenticity |
| ADR-A07 | Dùng Archify Code Analysis hỗ trợ, đối chiếu tay logic trọng yếu | Tool nhận dạng syntax/complexity nhưng runtime bundler/messages cần đọc nguồn | Đã áp dụng; giới hạn tại [03](03-ARCHITECTURE-ANALYSIS.md) |

Các lựa chọn prototype mới nhất nằm ở ADR-P01–P05 phía trên. Những kết luận phân tích ban đầu không tự xác nhận khả năng tương thích runtime của adapter.
