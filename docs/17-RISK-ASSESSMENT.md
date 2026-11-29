# Rủi ro và thông tin chưa biết

| ID | Rủi ro | Bằng chứng / mức chắc chắn | Việc cần làm |
|---|---|---|---|
| R01 | Media hỏng/thiếu byte trong nhánh lỗi | Static logic REL-01/02; chưa tái hiện runtime | Mock chunk + byte comparison |
| R02 | Telegram cập nhật DOM/state làm adapter lỗi | Có selector/rootScope/IndexedDB phụ thuộc nội bộ | Compatibility matrix và fallback testing |
| R03 | CORS/auth/backend không tương thích khi chạy unpacked | API origins khác host permission; headers/server chưa biết | Profile thử, quan sát request/redirect có phép |
| R04 | Credential và DOM bridge có phạm vi trust quá rộng | SEC-01/02; chưa chứng minh leak | Threat model, schema, storage boundaries |
| R05 | RAM/network khi batch file lớn | Buffers + 20 chunk mỗi media; chưa đo | Benchmark concurrency/streaming |
| R06 | Không build lại được từ package hiện có | Không có source/config/lockfile | Recovery giới hạn, thiết kế độc lập sau duyệt |
| R07 | License scope/asset/provenance chưa xác minh | Package nhúng khai báo MIT và có library notices; chưa xác minh license text/copyright/scope từng asset | Xác minh provenance/quyền, dùng assets độc lập |
| R08 | Kết luận quá mức từ marketing/static tool | “Secret chat”, 642 signals, cùng size bundle dễ hiểu sai | Giữ verified/inferred/unknown rõ ràng |

Chưa đưa xác suất % hoặc chi phí tài chính vì không có số đo. Mọi dependency version, business plan và thông tin marketing ở đây phản ánh artifact 1.4.6, không chứng minh trạng thái nhà cung cấp hiện tại.
