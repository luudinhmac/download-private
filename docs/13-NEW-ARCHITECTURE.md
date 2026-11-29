# Kiến trúc prototype độc lập

**Cập nhật 2026-11-26:** chủ dự án xác nhận kế hoạch kỹ thuật. Đã áp dụng WXT, TypeScript và pnpm cho prototype giai đoạn 0; chưa coi khả năng tương thích Telegram hiện tại hoặc MVP là hoàn tất.

Adapter A/K và page reader chạy trong Telegram context. Isolated content script chuyển từng chunk qua runtime port tới manager ở extension origin. Manager giữ file handle và ACK sau khi write; chỉ close thành công mới báo completed. Background worker không giữ bytes đang tải.

Chrome Storage chỉ giữ metadata journal của từng manager session. MVP dự kiến không đặt quota theo ngày và không dùng backend thương mại. Prototype hiện chỉ có một file trên một connection; queue toàn cục, resume và retention hoàn chỉnh nằm trong các phase sau.

Xem [source và hướng dẫn](../independent-downloader/README.md), [kết quả và giới hạn fixture](22-STAGE-0-PROTOTYPE.md), [roadmap](15-IMPLEMENTATION-ROADMAP.md). File sink qua native picker và adapter trên Telegram thật vẫn là acceptance gate của giai đoạn 0.
