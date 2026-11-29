# API — endpoints quan sát từ client

Chỉ ghi nhận code; không gọi các endpoint, không thu token hoặc response của người dùng. Schema đầy đủ, rate limits, CORS, error contract và backend implementation chưa xác minh.

| Host / path | Method trong mã | Vai trò | Bằng chứng |
|---|---|---|---|
| accounts.google.com/o/oauth2/v2/auth | Web auth flow | OAuth, scope openid/email, response_type=token | [background](../1.4.6_0/background.js), dòng 22261 |
| tgvideodownload.com/extension/user/google-login | POST JSON access_token | Đổi Google token lấy tài khoản/token nhà cung cấp | [background](../1.4.6_0/background.js), dòng 22279 |
| tgvideodownload.com/extension/user/send-code | POST | Gửi mã email | [background](../1.4.6_0/background.js), dòng 22302 |
| tgvideodownload.com/extension/user/email-login | POST JSON loginInfo | Đăng nhập bằng email | [background](../1.4.6_0/background.js), dòng 22327 |
| tgvideodownload.com/extension/user/info | GET, authorization header | user_info/pay_info, refresh entitlement | [background](../1.4.6_0/background.js), dòng 22437 |
| tgvideodownload.com/extension/payment/clink-customer-portal | Có fetch; method/schema cần trace thêm | Portal quản lý tài khoản | [background](../1.4.6_0/background.js), dòng 22500 |
| tgvideodownload.com/extension/payment/kodecrypto-make-order | POST JSON price_id, currency XTR nếu chọn | Tạo order, nhận URL mở tab | [background](../1.4.6_0/background.js), dòng 22528 |
| tgvideodownload.com/extension/payment/get-transaction?transaction_id=... | GET, authorization header | Kiểm tra giao dịch rồi refresh user info | [price](../1.4.6_0/price.js), `updatePrice` dòng 1990, fetch dòng 2001 |
| gmplus.io/user/api-chrome-extension/get-remote-config | POST URL-encoded extension_id/language | freeUseCount, active/discount flags | [background](../1.4.6_0/background.js), dòng 22732 |
| web.telegram.org/k/stream/... | GET Range | URL nội bộ của Telegram Web K | [bridge](../1.4.6_0/content-script-inject.js), dòng 466 |
| web.telegram.org/a/progressive/document... | GET Range | URL nội bộ của Telegram Web A | [bridge](../1.4.6_0/content-script-inject.js), dòng 549 |

Hai route Telegram không được mô tả như public HTTP API ổn định; có thể gắn với app service worker/state/phiên đang mở. Không có đủ bằng chứng để kết luận không còn WebSocket/SSE ở tất cả code paths hoặc Telegram nền.

Đã thấy request headers authorization/Content-Type và kiểm tra `res.code === 100000`. Đây là contract client mong đợi, không xác nhận server thực sự trả như vậy. Không tái sử dụng credential/config private cho sản phẩm mới. Phân loại replacement/local/self-host/authorized-service còn chờ ma trận tính năng.

Host permissions chỉ có Telegram. Fetch backend cần kiểm tra đáp ứng CORS/quyền trong runtime; không kết luận chắc chắn lỗi chỉ từ manifest. Tham khảo [Chrome cross-origin requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests).
