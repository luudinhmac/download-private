# Business logic — ghi nhận ban đầu

## Tải media

1. Scanner tìm media và gắn UI theo Telegram Web A/K; fallback dựa DOM/viewer khi URL chưa sẵn sàng.
2. UI/content kiểm tra hạn mức theo đường gọi. Popup có gate riêng cho nút tải trong bảng.
3. CustomEvent mang media metadata sang page bridge; bridge normalize task và resolve URL.
4. K đọc message qua `window.rootScope.managers.appMessagesManager`; A đọc IndexedDB `tt-data`. Đây là phụ thuộc implementation của Telegram Web, chưa chứng minh API công khai ổn định.
5. Bridge fetch Range, ghép Blob, kích hoạt anchor download, phát status.
6. Content forward status cho worker; worker lưu local buckets và thông báo popup.

Nguồn chính: [content](../1.4.6_0/content-script.js), dòng 87594/87766/88268; [bridge](../1.4.6_0/content-script-inject.js), dòng 466/495/566/694; [popup](../1.4.6_0/popup.js), dòng 1204.

## Hạn mức và tài khoản

`getFreeCount` trong [content](../1.4.6_0/content-script.js), dòng 87766, kiểm tra user_type, export_used_count, export_count và activeFreeUserCount. Với Free, batch bị chặn kể cả còn lượt thông thường. Lượt dùng được tăng ở nhánh cho phép, trước khi có xác nhận file hoàn tất; cần kiểm tra thất bại tải có hoàn quota hay không, chưa có kết luận mọi đường.

`kodepaySuccess` trong [background](../1.4.6_0/background.js), dòng 22548, dựng installinfo từ subscription đã nhận, kết hợp config remote. Có nhánh tạo khóa ngày `YYYY-MM-DD_useKey` để reset export_used_count khi cập nhật user info và chưa có khóa ngày đó (dòng 22630). Đây là reset theo thời điểm hàm được gọi, chưa chứng minh có scheduler chạy đúng 00:00 hoặc timezone server.

Quota mặc định 3 được thay bởi freeUseCount khi config phù hợp. Do đó nhãn UI “3 downloads per day” không phải schema cố định cho mọi người dùng. Monthly/Quarterly/Lifetime là tên nhánh trong client, không xác nhận chính sách server hiện tại.

Chưa hoàn tất call graph, dead code, toàn bộ feature flags, policy ngày hết hạn và điều kiện thanh toán. Không sửa entitlement hoặc kiểm tra subscription.
