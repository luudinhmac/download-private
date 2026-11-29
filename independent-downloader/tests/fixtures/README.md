# Media fixture

`review.webm` là video VP8 tổng hợp gồm nhiễu màu và chữ TEST, tạo bằng canvas và MediaRecorder của Chromium. Không chứa media Telegram hoặc dữ liệu người dùng. Fixture hiện tại dài khoảng bốn giây, kích thước 1.719.613 byte; dùng để kiểm tra decoder và player thực qua toàn bộ bridge.

Tạo lại từ thư mục dự án bằng `node scripts/create-review-fixture.mjs`, sử dụng Chromium đã cài trong `.cache/browsers`. Seed pixel cố định, nhưng timing/encoder có thể thay đổi byte và kích thước giữa các lần tạo. Kiểm thử đọc file hiện tại để tính hash đầu ra, không giả định byte của encoder ổn định.

Production build không bao gồm thư mục fixture này. MP4 riêng tư dùng trong thử nghiệm bổ sung được đọc từ workspace bên ngoài dự án độc lập, không được sao chép vào đây.
