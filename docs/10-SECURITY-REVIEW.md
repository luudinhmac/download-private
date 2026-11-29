# Security và độ tin cậy — phát hiện sơ bộ

Đây là static review giới hạn Gate 1. Không có khai thác runtime, không gọi backend, không kiểm tra credential thực hoặc quét CVE đầy đủ. Severity dựa trên hậu quả tiềm năng và điều kiện nêu rõ, chưa phải báo cáo pentest.

## REL-01 — HIGH — thiếu kiểm tra response của từng chunk

- **Bằng chứng:** [bridge](../1.4.6_0/content-script-inject.js), `handleFetchDownload` dòng 694, nhánh `if (408 === res.status)` dòng 716 và `return res.arrayBuffer()` dòng 727. `fetchUrl` kiểm tra probe response.ok nhưng không thay thế kiểm tra các fetch sau.
- **Điều kiện/tác động:** nếu probe thành công rồi một chunk trả HTTP 403/404/429/500 hoặc trả 200 bỏ qua Range, code không xác nhận status/Content-Range/chiều dài trước khi ghép. Có thể lưu file lỗi, lặp hoặc thiếu byte trong khi task báo success.
- **Nguyên nhân:** chỉ special-case 408 và giả định các response còn lại chứa đúng segment.
- **Khuyến nghị:** thiết kế độc lập nên validate response, range continuity, kích thước expected và integrity; phân biệt HTTP/retryable/source-expired.
- **Xác minh tiếp:** fixture mock response cho 206 đúng, 200 full, 403, 429, 500, truncated body và offset sai; kiểm tra byte output. Chưa thực hiện runtime fixture.

## REL-02 — HIGH — retry có thể bỏ phần đầu batch

- **Bằng chứng:** [bridge](../1.4.6_0/content-script-inject.js), `getResult` dòng 748; `Promise.all` rồi push values; catch đổi `index` thành `e.cause.index`.
- **Ví dụ static:** batch gồm segment 0–19. Segment 5 trả 408, Promise.all reject nên không push segment 0–4 vào result. Catch đặt index=5; nếu batch kế tiếp thành công, result bắt đầu ở segment 5. File mất segment 0–4. Với batch sau, phần đầu batch lỗi cũng có cùng vấn đề.
- **Phạm vi:** đây là lỗi logic có điều kiện trong nhánh retry 408, không phải khẳng định mọi download bị hỏng hoặc lỗi mạng khác đều tự retry. Request trong Promise.all bị reject không tự cancel các request còn lại.
- **Khuyến nghị:** kết quả theo index cố định và retry đúng segment, hoặc retry nguyên batch với checkpoint an toàn; kiểm tra offset/length trước khi finalize.
- **Xác minh tiếp:** fixture 408 ở đầu/giữa/cuối batch, nhiều lỗi đồng thời, quá 5 retry; so sánh byte-for-byte. Chưa chạy fixture này.

## SEC-01 — MEDIUM — DOM event chưa là trust boundary

- **Bằng chứng:** [bridge](../1.4.6_0/content-script-inject.js), `isVestMediaEvent` dòng 149 trả true khi channel thiếu; listener dòng 171 nhận detail.type/video_src. [content](../1.4.6_0/content-script.js), dòng 88268 chuyển status event thành runtime messages.
- **Tác động:** script trong cùng page context có thể phát event giống tên/channel để yêu cầu thao tác hoặc giả status. Channel name không phải authentication. Chưa chứng minh đọc token hoặc truy cập origin bất kỳ chỉ bằng event này.
- **Nguyên nhân:** thiếu schema đầy đủ và thiếu kiểm chứng message/task đã được UI tạo.
- **Khuyến nghị:** typed protocol, validate action/URL/size/task ownership, hạn chế nội dung gửi qua DOM; thiết kế page bridge với giả định page có thể giả mạo event. Nonce ở page không tự tạo ranh giới bí mật trước script cùng context.
- **Xác minh tiếp:** malformed events, unknown task IDs, sai type/URL và dữ liệu lớn; quan sát chỉ các hành động đã cấp quyền được chấp nhận.

## SEC-02 — MEDIUM — token trong storage truy cập rộng giữa contexts

- **Bằng chứng:** [worker](../1.4.6_0/background.js), dòng 22290 lưu googleInfo.email/token vào chrome.storage.local; chưa thấy `setAccessLevel` trong 8 JS.
- **Giới hạn:** không gọi đây là token leak ra website. Chrome local storage của extension mặc định cho content script truy cập, trong khi website thông thường không trực tiếp có Chrome extension APIs: [Chrome Storage](https://developer.chrome.com/docs/extensions/reference/api/storage).
- **Tác động:** khi content script hoặc cầu nối đặc quyền có lỗi, phạm vi tiếp cận credential lớn hơn cần thiết. Chưa có bằng chứng đã khai thác.
- **Khuyến nghị:** giữ auth ở trusted contexts, chỉ truyền entitlement tối thiểu cho content; tách dữ liệu công khai với credential, kiểm tra logout/account switch. Không giả định mã hóa với key nhúng sẽ bảo vệ trước code cùng quyền.
- **Xác minh tiếp:** DevTools test quyền đọc từ các context và malformed bridge messages trong profile thử nghiệm.

## AUTH-01 — MEDIUM, cần xác minh — OAuth client không thấy state validation

- **Bằng chứng:** [worker](../1.4.6_0/background.js), `google_login` dòng 22261 dựng URL gồm client_id/response_type/redirect_uri/scope, đọc access_token từ fragment, chưa thấy state matching trong function.
- **Tác động:** cần rà correlation/cancel/error/redirect flow. Chưa chứng minh account takeover hay server chấp nhận token không hợp lệ.
- **Khuyến nghị:** thiết kế auth độc lập theo provider được ủy quyền, xác nhận request/response correlation và kiểm tra redirect/error; xem xét authorization code/PKCE nếu phù hợp. Chưa lựa chọn auth stack mới.
- **Xác minh tiếp:** login song song/cancel, sai state, callback errors và backend token verification theo tài liệu provider ở phase auth.

## INT-01 — MEDIUM — host permissions không khớp dịch vụ gọi từ worker

- **Bằng chứng:** [manifest](../1.4.6_0/manifest.json), dòng 18 chỉ có Telegram; [worker](../1.4.6_0/background.js) gọi backend/config ngoài host đó.
- **Diễn giải:** extension không có host permission để vượt CORS cho các origin đó, nhưng server có thể cho CORS. Vì vậy chưa khẳng định network luôn thất bại. [Chrome network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests).
- **Khuyến nghị:** xác định origin thực sự cần dùng, validate URL và quyền tối thiểu hoặc CORS được thiết kế rõ; tránh mở quyền tất cả website.
- **Xác minh tiếp:** Network log với response headers/status trong Chrome thử nghiệm; không tự thêm permissions vào bản gốc.

## Những phần chưa hoàn tất

Chưa có audit mọi runtime message/sender, CSP effective, dynamic HTML/payment rendering và sanitization, race conditions storage, telemetry, supply chain, dependency advisories/reachability hoặc dữ liệu backend. Không xem việc manifest không khai báo CSP riêng là lỗi tự thân; cần đánh giá policy mặc định/effective và từng execution context. Có helper safeStorage/cleanup/context invalidation và account guard; không bỏ qua các biện pháp sẵn có này khi đánh giá.
