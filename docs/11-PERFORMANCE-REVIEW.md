# Performance — số liệu tĩnh và giả thuyết cần đo

## Đã đo / quan sát

- Bản gói 19.288.308 byte, JS 15.372.215 byte, font Bold 2.144.300 byte: [inventory](../analysis/source-inventory.json).
- Ba content bundles cùng kích thước 3.802.973 byte nhưng khác hash/entry/module order. Manifest chỉ tự nạp một bundle. Chưa định lượng phần trăm code dùng chung bằng AST, không kết luận runtime tải cả ba.
- [Bridge](../1.4.6_0/content-script-inject.js), dòng 731, gọi getResult với batchSize 20. Đây là concurrency mỗi media trong đường Range song song, không phải global concurrency cap hoặc đo bandwidth. Nhánh batch ở listener khởi phát nhiều media không await tuần tự.
- [Scanner](../1.4.6_0/content-script.js), dòng 87569: MutationObserver subtree/attributes, debounce 300 ms và polling 3 giây ở bootstrap. Có cleanup khi context invalidated và guard tránh observer bị đăng ký lại nếu target không đổi.
- [Worker](../1.4.6_0/background.js), dòng 21650: cap 200 media metadata/session rows, 50 task/status bucket, TTL 24h; đã có chính sách giới hạn một phần.

## Rủi ro chưa benchmark

1. RAM theo tổng byte tải đồng thời: giữ buffers cho toàn bộ media rồi dựng Blob. Không được lấy kích thước JS trên đĩa làm RAM runtime hoặc khẳng định chính xác số bản copy buffer.
2. Nhiều media cùng tải có thể nhân số request vượt 20; cần đo global active requests và timeout/rate limiting.
3. Quét DOM + mutation do chính extension cập nhật progress có thể làm tăng công việc scanner; debounce/cleanup giảm một phần. Chưa đo CPU, long tasks hoặc loop tự kích hoạt.
4. Bundle có nhiều UI components/polyfills/Moment locale; cần kiểm tra loading/usage thực trước khi đề xuất tree-shaking hoặc bỏ dependency.

## Công cụ đã chạy

Archify tạo thư mục output lúc **23:48:11** và HTML lúc **23:48:53 ngày 25/11/2026**, khoảng **42 giây theo filesystem timestamps**. Đây là khoảng thời gian tạo artifact quan sát được; không đo riêng tổng CLI/CPU time, không phải benchmark extension hoặc tốc độ khởi động browser. Parse 8 JS không lỗi; 642 maintenance signals bao gồm vendor/wrapper. Công cụ không cung cấp CPU/memory/network profile của extension.

Đo tiếp sau Gate 1: idle/page mutation/scroll/đổi peer; ảnh nhỏ, video lớn và multi-file; reload/tab close; ghi peak memory, active requests, task latency, retry và data integrity. Chưa đề xuất stack tối ưu cuối cùng.
